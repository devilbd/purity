import { Component, ViewChild, computed, effect, signal, untrack } from '@purity/core';
import { drag } from '@behaviors/draggable/draggable';
import './slider.component.scss';
import {
    applySoftLimits,
    clamp,
    computeConnectSegments,
    computeTooltipClusters,
    formatSliderValue,
    generatePips,
    getStepsForHandles,
    normalizePadding,
    parseSliderValueInput,
    percentToValue,
    resolveDomainBounds,
    roundPrecision,
    snapValue,
    solveDragRange,
    solveHandleMove,
    valueToPercent,
} from './slider.engine';
import type {
    SliderBehaviourFlag,
    SliderChangePayload,
    SliderConnectSegment,
    SliderDirection,
    SliderFormat,
    SliderHandleShape,
    SliderOrientation,
    SliderPipItem,
    SliderPipsConfig,
    SliderRangeConfig,
    SliderTone,
    SliderTooltipOption,
    SliderVariant,
} from './slider.types';

interface ActiveDragState {
    mode: 'handle' | 'connect';
    handleIndex: number;
    leftIndex: number;
    rightIndex: number;
    pointerId: number;
    startPercent: number;
    initialValues: number[];
    isTap: boolean;
    didMove: boolean;
    trackRect: DOMRect | null;
    trackSpan: number;
}

const VALID_VARIANTS = new Set<SliderVariant>(['slider', 'range', 'progress']);
const VALID_ORIENTATIONS = new Set<SliderOrientation>(['horizontal', 'vertical']);
const VALID_DIRECTIONS = new Set<SliderDirection>(['ltr', 'rtl']);
const VALID_TONES = new Set<SliderTone>(['accent', 'success', 'warn', 'error', 'info']);
const VALID_SHAPES = new Set<SliderHandleShape>(['round', 'pill', 'square']);
const VALID_BEHAVIOURS = new Set<SliderBehaviourFlag>([
    'tap',
    'drag',
    'drag-fixed',
    'snap',
    'unconstrained',
    'none',
]);

function parseBoolFlag(raw: string | null): boolean | null {
    if (raw === null) return null;
    const trimmed = raw.trim().toLowerCase();
    if (trimmed === '') return true;
    if (trimmed === 'false' || trimmed === '0' || trimmed === 'null' || trimmed === 'undefined') {
        return false;
    }
    return true;
}

function parseNumberList(raw: unknown): number[] | null {
    if (Array.isArray(raw)) {
        const parsed = raw.map((item) => Number(item)).filter((n) => Number.isFinite(n));
        return parsed.length > 0 ? parsed : null;
    }
    if (typeof raw === 'string') {
        const trimmed = raw.trim();
        if (!trimmed) return null;
        if (trimmed.startsWith('[')) {
            try {
                const json = JSON.parse(trimmed);
                if (Array.isArray(json)) {
                    const parsed = json.map((item) => Number(item)).filter((n) => Number.isFinite(n));
                    return parsed.length > 0 ? parsed : null;
                }
            } catch {
                // Fall back to comma parsing
            }
        }
        const parts = trimmed
            .replace(/^\[|\]$/g, '')
            .split(',')
            .map((part) => parseFloat(part.trim()))
            .filter((n) => Number.isFinite(n));
        return parts.length > 0 ? parts : null;
    }
    if (typeof raw === 'number' && Number.isFinite(raw)) {
        return [raw];
    }
    return null;
}

function parseTooltipInput(raw: SliderTooltipOption | string): SliderTooltipOption {
    if (typeof raw === 'string') {
        const trimmed = raw.trim();
        const lower = trimmed.toLowerCase();
        if (lower === 'active') return 'active';
        if (lower === 'true' || trimmed === '') return true;
        if (lower === 'false' || lower === 'null' || lower === '0') return false;
        if (trimmed.startsWith('[')) {
            try {
                const parsed = JSON.parse(trimmed);
                if (Array.isArray(parsed)) return parsed as SliderTooltipOption;
            } catch {
                // Ignore malformed JSON
            }
        }
    }
    return raw as SliderTooltipOption;
}

function parseConnectInput(raw: boolean | 'lower' | 'upper' | boolean[] | string): boolean | 'lower' | 'upper' | boolean[] {
    if (typeof raw === 'string') {
        const trimmed = raw.trim();
        const lower = trimmed.toLowerCase();
        if (lower === 'lower') return 'lower';
        if (lower === 'upper') return 'upper';
        if (lower === 'true' || trimmed === '') return true;
        if (lower === 'false' || lower === '0' || lower === 'null') return false;
        if (trimmed.startsWith('[')) {
            try {
                const parsed = JSON.parse(trimmed);
                if (Array.isArray(parsed)) return parsed.map(Boolean);
            } catch {
                // Fall back to comma list
            }
        }
        if (trimmed.includes(',')) {
            return trimmed.split(',').map((s) => {
                const v = s.trim().toLowerCase();
                return v === 'true' || v === '1';
            });
        }
    }
    return raw as boolean | 'lower' | 'upper' | boolean[];
}

function parseBehavioursInput(raw: SliderBehaviourFlag[] | string): SliderBehaviourFlag[] {
    if (Array.isArray(raw)) {
        return raw.filter((b): b is SliderBehaviourFlag => VALID_BEHAVIOURS.has(b));
    }
    if (typeof raw === 'string') {
        const trimmed = raw.trim();
        if (!trimmed) return ['tap'];
        if (trimmed.startsWith('[')) {
            try {
                const parsed = JSON.parse(trimmed);
                if (Array.isArray(parsed)) {
                    return parsed.filter((b): b is SliderBehaviourFlag => VALID_BEHAVIOURS.has(b));
                }
            } catch {
                // Fall back to delimiter split
            }
        }
        const parts = trimmed
            .split(/[\s,|]+/)
            .map((p) => p.trim().toLowerCase())
            .filter((p): p is SliderBehaviourFlag => VALID_BEHAVIOURS.has(p as SliderBehaviourFlag));
        return parts.length > 0 ? parts : ['tap'];
    }
    return ['tap'];
}

@Component({
    selector: 'slider-component',
    templateUrl: './slider.component.html',
})
export class SliderComponent {
    // Core Reactive Signals
    public label = signal<string>('');
    public value = signal<number>(0);
    public values = signal<number[]>([0]);
    public startValue = signal<number>(0);
    public endValue = signal<number>(100);
    public min = signal<number>(0);
    public max = signal<number>(100);
    public step = signal<number>(1);
    public steps = this.step;

    // Variant, Layout & Appearance Signals
    public range = signal<boolean>(false);
    public variant = signal<SliderVariant>('slider');
    public orientation = signal<SliderOrientation>('horizontal');
    public direction = signal<SliderDirection>('ltr');
    public disabled = signal<boolean>(false);
    public disabledHandles = signal<boolean[]>([]);
    public hiddenHandles = signal<boolean[]>([]);
    public readonly = signal<boolean>(false);
    public tone = signal<SliderTone>('accent');
    public handleShape = signal<SliderHandleShape>('round');
    public showValue = signal<boolean>(false);
    public animate = signal<boolean>(true);
    public indeterminate = signal<boolean>(false);

    // Connect & Behavior Signals
    public connect = signal<boolean | 'lower' | 'upper' | boolean[]>('lower');
    public connectColors = signal<string[]>([]);
    public connectFromCenter = signal<boolean>(false);
    public behaviours = signal<SliderBehaviourFlag[]>(['tap']);

    // Constraints & Scale Signals
    public margin = signal<number>(0);
    public limit = signal<number>(Infinity);
    public padding = signal<number | [number, number]>(0);
    public softLimits = signal<[number, number] | null>(null);
    public snap = signal<boolean>(false);
    public rangeConfig = signal<SliderRangeConfig | null>(null);
    public options = signal<Array<string | number> | null>(null);
    public format = signal<SliderFormat | null>(null);

    // Tooltips & Pips Signals
    public tooltips = signal<SliderTooltipOption>(false);
    public mergeTooltips = signal<boolean>(false);
    public mergeThreshold = signal<number>(15);
    public mergeSeparator = signal<string>(' - ');
    public pips = signal<SliderPipsConfig | null>(null);
    public clickablePips = signal<boolean>(false);
    public verticalPips = signal<boolean>(false);

    // Interaction Telemetry & Structural Signals
    public isDragging = signal<boolean>(false);
    public activeHandleIndex = signal<number | null>(null);
    public hoveredHandleIndex = signal<number | null>(null);
    public focusedHandleIndex = signal<number | null>(null);

    public handleIndices = signal<number[]>([0]);
    public connectSegmentIndices = signal<number[]>([0, 1]);

    // Derived Computed Signals
    public isProgressMode = computed<boolean>(() => this.variant() === 'progress');
    public isRangeMode = computed<boolean>(() => this.variant() === 'range' || this.range());

    public normalizedValues = computed<number[]>(() => {
        const raw = this.values() as unknown;
        const parsed = parseNumberList(raw);
        if (parsed && parsed.length > 0) {
            return parsed;
        }
        return [Number.isFinite(this.value()) ? this.value() : 0];
    });

    public percentages = computed<number[]>(() => {
        const vals = this.normalizedValues();
        const min = this.min();
        const max = this.max();
        const rc = this.rangeConfig();
        const opts = this.options();
        return vals.map((v) => roundPrecision(valueToPercent(v, min, max, rc, opts), 4));
    });

    public formattedValues = computed<string[]>(() => {
        const vals = this.normalizedValues();
        const fmt = this.format();
        const opts = this.options();
        const st = this.step();
        return vals.map((v) => formatSliderValue(v, fmt, opts, st));
    });

    public formattedValue = computed<string>(() => {
        const arr = this.formattedValues();
        return arr[0] ?? '';
    });

    public readoutText = computed<string>(() => {
        if (!this.showValue()) return '';
        if (this.isProgressMode()) {
            if (this.indeterminate()) {
                return this.format() ? this.formattedValue() : 'Working…';
            }
            if (this.format()) {
                return this.formattedValue();
            }
            const pct = Math.round(this.percentages()[0] ?? 0);
            return `${pct}%`;
        }
        const sep = this.mergeSeparator() || ' - ';
        return this.formattedValues().join(sep);
    });

    public pipItems = computed<SliderPipItem[]>(() => {
        return generatePips(this.pips(), {
            min: this.min(),
            max: this.max(),
            step: this.step(),
            rangeConfig: this.rangeConfig(),
            options: this.options(),
            format: this.format(),
        });
    });

    public connectSegments = computed<SliderConnectSegment[]>(() => {
        const pcts = this.percentages();
        const effectiveConnect = parseConnectInput(this.connect() as unknown as string | boolean);
        const isProgress = this.isProgressMode();
        const behaviors = parseBehavioursInput(this.behaviours() as unknown as SliderBehaviourFlag[] | string);
        const min = this.min();
        const max = this.max();
        const rc = this.rangeConfig();
        const opts = this.options();
        const { domainMin, domainMax } = resolveDomainBounds(min, max, rc, opts);
        const originVal = domainMin < 0 && domainMax > 0 ? 0 : (domainMin + domainMax) / 2;
        const originPct = valueToPercent(originVal, min, max, rc, opts);

        return computeConnectSegments(
            pcts,
            isProgress ? 'lower' : effectiveConnect,
            this.connectColors(),
            behaviors,
            this.connectFromCenter(),
            originPct,
        );
    });

    // ViewChild DOM References (Zero querySelector calls in component logic)
    @ViewChild('.slider-header')
    private headerEl?: HTMLElement | null;

    @ViewChild('.slider-label-slot')
    private labelSlotEl?: HTMLElement | null;

    @ViewChild('.slider-track')
    private trackEl?: HTMLElement | null;

    @ViewChild('.slider-connects')
    private connectsEl?: HTMLElement | null;

    @ViewChild('.slider-handles')
    private handlesEl?: HTMLElement | null;

    @ViewChild('.slider-pips')
    private pipsEl?: HTMLElement | null;

    // Lifecycle & Interaction Callbacks
    public onStart?: (payload: SliderChangePayload) => void;
    public onSlide?: (payload: SliderChangePayload) => void;
    public onUpdate?: (payload: SliderChangePayload) => void;
    public onChange?: (payload: SliderChangePayload) => void;
    public onEnd?: (payload: SliderChangePayload) => void;

    // Internal State
    private hostEl: HTMLElement | null = null;
    private cachedHeaderEl: HTMLElement | null = null;
    private cachedLabelSlotEl: HTMLElement | null = null;
    private cachedTrackEl: HTMLElement | null = null;
    private cachedConnectsEl: HTMLElement | null = null;
    private cachedHandlesEl: HTMLElement | null = null;
    private cachedPipsEl: HTMLElement | null = null;
    private trackDrag?: { destroy: () => void };
    private handleDrags: Array<{ destroy: () => void }> = [];
    private connectDrags: Array<{ destroy: () => void }> = [];
    private hasExplicitConnect = false;
    private isInternalSync = false;
    private initialValuesSnapshot: number[] = [0];
    private activeDrag: ActiveDragState | null = null;
    private prevSyncValue = 0;
    private prevSyncStart = 0;
    private prevSyncEnd = 100;
    private prevSyncValues: number[] = [0];

    protected onInit(): void {
        this.hostEl = this as unknown as HTMLElement;
        this.cacheDomRefs();

        untrack(() => {
            this.ingestInitialAttributes();

            const initVals = this.clampAndSnapAll(this.normalizedValues());
            this.initialValuesSnapshot = [...initVals];
            this.applyValuesInternal(initVals);
        });

        // 1. Two-way synchronization between external signal writes to value, startValue/endValue, and values
        effect(() => {
            if (this.isInternalSync) return;

            const rawValues = this.values() as unknown;
            const rawValue = Number(this.value());
            const rawStart = Number(this.startValue());
            const rawEnd = Number(this.endValue());
            const isRange = this.isRangeMode();

            untrack(() => {
                const parsedList = parseNumberList(rawValues);
                const valuesChanged =
                    typeof rawValues === 'string' ||
                    (parsedList !== null && !this.arraysEqual(parsedList, this.prevSyncValues));

                if (valuesChanged && parsedList) {
                    let target = parsedList;
                    if (isRange && target.length === 1) {
                        const bounds = this.getEffectiveBounds();
                        target = [target[0], bounds.effMax];
                    }
                    const solved = this.clampAndSnapAll(target);
                    this.applyValuesInternal(solved);
                    return;
                }

                if (isRange && (rawStart !== this.prevSyncStart || rawEnd !== this.prevSyncEnd)) {
                    const current = this.normalizedValues();
                    const next = [...current];
                    if (next.length < 2) {
                        next.length = 2;
                        next[0] = rawStart;
                        next[1] = rawEnd;
                    } else {
                        next[0] = rawStart;
                        next[next.length - 1] = rawEnd;
                    }
                    const solved = this.clampAndSnapAll(next);
                    this.applyValuesInternal(solved);
                    return;
                }

                if (Number.isFinite(rawValue) && rawValue !== this.prevSyncValue) {
                    const current = this.normalizedValues();
                    const next = current.length > 0 ? [...current] : [rawValue];
                    next[0] = rawValue;
                    const solved = this.clampAndSnapAll(next);
                    this.applyValuesInternal(solved);
                }
            });
        }, 'Slider Value Synchronization');

        // 2. Keep handleIndices & connectSegmentIndices count-stable and bind Purity drag behavior to structural nodes
        effect(() => {
            const vals = this.normalizedValues();
            const isRange = this.isRangeMode();
            const targetCount = isRange ? Math.max(2, vals.length) : Math.max(1, vals.length);

            untrack(() => {
                if (isRange && !this.hasExplicitConnect && this.connect() === 'lower') {
                    this.connect.set(true);
                }

                if (isRange && vals.length < 2) {
                    const bounds = this.getEffectiveBounds();
                    const start = clamp(this.startValue(), bounds.effMin, bounds.effMax);
                    const rawEnd = this.endValue() > start ? this.endValue() : bounds.effMax;
                    const end = clamp(rawEnd, start, bounds.effMax);
                    this.applyValuesInternal(this.clampAndSnapAll([start, end]));
                }

                let structureChanged = false;
                if (this.handleIndices().length !== targetCount) {
                    this.handleIndices.set(Array.from({ length: targetCount }, (_, i) => i));
                    structureChanged = true;
                }
                if (this.connectSegmentIndices().length !== targetCount + 1) {
                    this.connectSegmentIndices.set(Array.from({ length: targetCount + 1 }, (_, i) => i));
                    structureChanged = true;
                }

                if (structureChanged || (this.handleDrags.length === 0 && this.connectDrags.length === 0)) {
                    this.bindElementDrags();
                }
            });
        }, 'Slider Structural Index Stability');

        this.bindTrackDrag();

        // 3. Synchronize Host classes & progressbar ARIA attributes
        effect(() => {
            const host = this.hostEl;
            if (!host || !host.classList) return;

            const orient = VALID_ORIENTATIONS.has(this.orientation()) ? this.orientation() : 'horizontal';
            const dir = VALID_DIRECTIONS.has(this.direction()) ? this.direction() : 'ltr';
            const variant: SliderVariant = this.isProgressMode()
                ? 'progress'
                : this.isRangeMode()
                  ? 'range'
                  : 'slider';
            const tone = VALID_TONES.has(this.tone()) ? this.tone() : 'accent';
            const shape = VALID_SHAPES.has(this.handleShape()) ? this.handleShape() : 'round';
            const disabled = Boolean(this.disabled());
            const readonly = Boolean(this.readonly());
            const dragging = Boolean(this.isDragging());
            const animated = Boolean(this.animate());
            const indeterminate = Boolean(this.indeterminate());
            const pipsCfg = this.pips();
            const hasPips = Boolean(pipsCfg && pipsCfg.mode !== 'none' && this.pipItems().length > 0);
            const hasVertPips = Boolean(this.verticalPips());
            const hasClickPips = Boolean(this.clickablePips());
            const parsedTooltip = parseTooltipInput(this.tooltips() as unknown as string | SliderTooltipOption);
            const tooltipsAlways = parsedTooltip === true || (typeof parsedTooltip === 'object' && !Array.isArray(parsedTooltip));
            const tooltipsActive = parsedTooltip === 'active';
            const hasAttrLabel = this.label().trim().length > 0;
            const slotEl = this.getLabelSlotEl();
            const hasSlotLabel = Boolean(slotEl && slotEl.textContent?.trim().length);
            const hasLabel = hasAttrLabel || hasSlotLabel;
            const showHeader = hasLabel || Boolean(this.showValue());

            host.classList.toggle('orientation-horizontal', orient === 'horizontal');
            host.classList.toggle('orientation-vertical', orient === 'vertical');
            host.classList.toggle('direction-ltr', dir === 'ltr');
            host.classList.toggle('direction-rtl', dir === 'rtl');
            host.classList.toggle('variant-slider', variant === 'slider');
            host.classList.toggle('variant-range', variant === 'range');
            host.classList.toggle('variant-progress', variant === 'progress');

            for (const t of VALID_TONES) {
                host.classList.toggle(`tone-${t}`, tone === t);
            }
            for (const s of VALID_SHAPES) {
                host.classList.toggle(`shape-${s}`, shape === s);
            }

            host.classList.toggle('is-disabled', disabled);
            host.classList.toggle('is-readonly', readonly);
            host.classList.toggle('is-dragging', dragging);
            host.classList.toggle('is-animated', animated);
            host.classList.toggle('is-indeterminate', indeterminate);
            host.classList.toggle('has-pips', hasPips);
            host.classList.toggle('has-vertical-pips', hasVertPips);
            host.classList.toggle('has-clickable-pips', hasClickPips);
            host.classList.toggle('tooltips-always', tooltipsAlways);
            host.classList.toggle('tooltips-active', tooltipsActive);
            host.classList.toggle('has-label', hasLabel);

            const hdr = this.getHeaderEl();
            if (hdr) {
                hdr.style.setProperty('display', showHeader ? 'flex' : 'none');
            }

            if (variant === 'progress') {
                const { domainMin, domainMax } = resolveDomainBounds(
                    this.min(),
                    this.max(),
                    this.rangeConfig(),
                    this.options(),
                );
                host.setAttribute('role', 'progressbar');
                host.setAttribute('aria-valuemin', String(domainMin));
                host.setAttribute('aria-valuemax', String(domainMax));
                if (indeterminate) {
                    host.removeAttribute('aria-valuenow');
                    host.setAttribute('aria-valuetext', this.readoutText() || 'Loading');
                } else {
                    const currentVal = this.normalizedValues()[0] ?? domainMin;
                    host.setAttribute('aria-valuenow', String(currentVal));
                    host.setAttribute('aria-valuetext', this.formattedValue());
                }
            } else {
                if (host.getAttribute('role') === 'progressbar') {
                    host.removeAttribute('role');
                    host.removeAttribute('aria-valuemin');
                    host.removeAttribute('aria-valuemax');
                    host.removeAttribute('aria-valuenow');
                    host.removeAttribute('aria-valuetext');
                }
            }
        }, 'Slider Host State & Accessibility');

        // 4. Mutate stable connect segments, handles, tooltips, and pips in-place (runs once per update, zero drag reflow)
        effect(() => {
            // Subscribe directly to source signals so each update executes this effect once
            this.values();
            this.min();
            this.max();
            this.step();
            this.rangeConfig();
            this.options();
            this.format();
            this.connect();
            this.connectColors();
            this.connectFromCenter();
            this.behaviours();
            this.pips();
            this.handleIndices();
            this.connectSegmentIndices();

            const orient = this.orientation();
            const dir = this.direction();
            const disabled = Boolean(this.disabled());
            const readonly = Boolean(this.readonly());
            const isProgress = this.isProgressMode();
            const disabledList = this.disabledHandles();
            const hiddenList = this.hiddenHandles();
            const activeIdx = this.activeHandleIndex();
            const hoveredIdx = this.hoveredHandleIndex();
            const focusedIdx = this.focusedHandleIndex();
            const dragging = Boolean(this.isDragging());
            const tooltipsOpt = parseTooltipInput(this.tooltips() as unknown as string | SliderTooltipOption);
            const mergeTooltips = Boolean(this.mergeTooltips());
            const mergeThreshold = this.mergeThreshold();
            const mergeSeparator = this.mergeSeparator();

            untrack(() => {
                const pcts = this.percentages();
                const vals = this.normalizedValues();
                const formatted = this.formattedValues();
                const segs = this.connectSegments();
                const pipsList = this.pipItems();

                const { domainMin, domainMax } = resolveDomainBounds(
                    this.min(),
                    this.max(),
                    this.rangeConfig(),
                    this.options(),
                );

                // Update connect segments in-place
                const connectsContainer = this.getConnectsEl();
                if (connectsContainer) {
                    const segEls = connectsContainer.children;
                    for (let i = 0; i < segs.length && i < segEls.length; i++) {
                        const seg = segs[i];
                        const segEl = segEls[i] as HTMLElement;
                        segEl.classList.toggle('is-connected', seg.connected);
                        segEl.classList.toggle('is-draggable', seg.draggable && !disabled && !readonly);
                        segEl.classList.add(`connect-color-${i}`);
                        segEl.style.setProperty('--connect-start', `${seg.startPercent}%`);
                        segEl.style.setProperty('--connect-size', `${seg.sizePercent}%`);
                        if (seg.color) {
                            segEl.style.setProperty('--connect-color', seg.color);
                        } else {
                            segEl.style.removeProperty('--connect-color');
                        }
                    }
                }

                // Compute tooltip clusters (including merged tooltips)
                const effectiveActiveIdx = activeIdx ?? focusedIdx;
                const { perHandle } = computeTooltipClusters({
                    values: vals,
                    percentages: pcts,
                    formatted,
                    tooltips: tooltipsOpt,
                    mergeTooltips,
                    mergeThreshold,
                    mergeSeparator,
                    activeHandleIndex: effectiveActiveIdx,
                    hoveredHandleIndex: hoveredIdx,
                    isDragging: dragging,
                });

                let trackSpan = this.activeDrag?.trackSpan ?? 0;
                if (trackSpan <= 0 && mergeTooltips) {
                    const track = this.getTrackEl();
                    const rect = track?.getBoundingClientRect();
                    trackSpan = orient === 'vertical' ? (rect?.height ?? 0) : (rect?.width ?? 0);
                }

                // Update handles & tooltips in-place
                const handlesContainer = this.getHandlesEl();
                if (handlesContainer) {
                    const originEls = handlesContainer.children;
                    for (let i = 0; i < pcts.length && i < originEls.length; i++) {
                        const originEl = originEls[i] as HTMLElement;
                        const pct = pcts[i] ?? 0;
                        const val = vals[i] ?? domainMin;
                        const text = formatted[i] ?? String(val);

                        originEl.style.setProperty('--slider-pos', `${pct}%`);

                        const handleEl = originEl.children[0] as HTMLElement | undefined;
                        const tooltipEl = originEl.children[1] as HTMLElement | undefined;

                        const isHandleDis = disabled || Boolean(disabledList[i]);
                        const isHidden = Boolean(hiddenList[i]);
                        const isActive = (dragging && activeIdx === i) || focusedIdx === i;

                        if (handleEl) {
                            handleEl.classList.toggle('is-active', isActive && !isHandleDis);
                            handleEl.classList.toggle('is-handle-disabled', isHandleDis);
                            handleEl.classList.toggle('is-hidden-handle', isHidden);

                            if (isHandleDis || readonly || isProgress || isHidden) {
                                handleEl.setAttribute('tabindex', '-1');
                            } else {
                                handleEl.setAttribute('tabindex', '0');
                            }

                            if (isHandleDis) {
                                handleEl.setAttribute('aria-disabled', 'true');
                            } else {
                                handleEl.removeAttribute('aria-disabled');
                            }

                            handleEl.setAttribute('aria-orientation', orient);
                            handleEl.setAttribute('aria-valuemin', String(domainMin));
                            handleEl.setAttribute('aria-valuemax', String(domainMax));
                            handleEl.setAttribute('aria-valuenow', String(val));
                            handleEl.setAttribute('aria-valuetext', text);
                        }

                        if (tooltipEl) {
                            const tt = perHandle[i];
                            tooltipEl.textContent = tt?.text ?? '';
                            tooltipEl.classList.toggle('is-visible', Boolean(tt?.visible));
                            tooltipEl.classList.toggle('is-merged', Boolean(tt?.isMerged));
                            tooltipEl.classList.toggle('is-hidden', Boolean(tt?.isHidden));

                            const deltaPct = tt?.deltaPercent ?? 0;
                            let signedOffsetPx = 0;
                            if (deltaPct !== 0 && trackSpan > 0) {
                                const rawPx = (trackSpan * deltaPct) / 100;
                                if (orient === 'horizontal') {
                                    signedOffsetPx = dir === 'rtl' ? -rawPx : rawPx;
                                } else {
                                    signedOffsetPx = dir === 'rtl' ? rawPx : -rawPx;
                                }
                            }
                            tooltipEl.style.setProperty('--tooltip-offset', `${roundPrecision(signedOffsetPx, 2)}px`);
                        }
                    }
                }

                // Update pips positioning & active highlighting in-place
                const pipsContainer = this.getPipsEl();
                if (pipsContainer) {
                    const pipEls = pipsContainer.children;
                    for (let i = 0; i < pipsList.length && i < pipEls.length; i++) {
                        const pip = pipsList[i];
                        const pipEl = pipEls[i] as HTMLElement;
                        pipEl.style.setProperty('--pip-pos', `${pip.percent}%`);

                        const isActivePip = pcts.some((p) => Math.abs(p - pip.percent) <= 0.6);
                        pipEl.classList.toggle('is-active', isActivePip);
                    }
                }
            });
        }, 'Slider DOM & CSS Var Synchronizer');
    }

    protected onDestroy(): void {
        this.trackDrag?.destroy();
        this.trackDrag = undefined;
        this.destroyElementDrags();
        this.activeDrag = null;
    }

    // =========================================================================
    // Public Programmatic API
    // =========================================================================

    public set(valueOrValues: number | string | Array<number | string>, fireEvents = false): void {
        const fmt = this.format();
        const opts = this.options();
        let nextList: number[];

        if (Array.isArray(valueOrValues)) {
            const parsed = valueOrValues
                .map((item) => parseSliderValueInput(item, fmt, opts))
                .filter((n): n is number => n !== null);
            if (parsed.length === 0) return;
            nextList = parsed;
        } else if (typeof valueOrValues === 'string' && valueOrValues.includes(',')) {
            const parts = valueOrValues
                .replace(/^\[|\]$/g, '')
                .split(',')
                .map((s) => parseSliderValueInput(s.trim(), fmt, opts))
                .filter((n): n is number => n !== null);
            if (parts.length === 0) return;
            nextList = parts;
        } else {
            const single = parseSliderValueInput(valueOrValues, fmt, opts);
            if (single === null) return;
            const current = this.normalizedValues();
            nextList = current.length > 1 ? [single, ...current.slice(1)] : [single];
        }

        const solved = this.clampAndSnapAll(nextList);
        this.applyValuesInternal(solved);

        if (fireEvents) {
            const payload = this.buildPayload(0, false);
            this.onUpdate?.(payload);
            this.onChange?.(payload);
        }
    }

    public setHandle(index: number, value: number | string, fireEvents = false): void {
        const current = this.normalizedValues();
        if (index < 0 || index >= current.length) return;

        const parsed = parseSliderValueInput(value, this.format(), this.options());
        if (parsed === null) return;

        const next = solveHandleMove(current, index, parsed, {
            min: this.min(),
            max: this.max(),
            step: this.step(),
            margin: this.margin(),
            limit: this.limit(),
            padding: this.padding(),
            unconstrained: this.isUnconstrained(),
            rangeConfig: this.rangeConfig(),
            snap: this.snap(),
            options: this.options(),
        });

        this.applyValuesInternal(next);
        if (fireEvents) {
            const payload = this.buildPayload(index, false);
            this.onUpdate?.(payload);
            this.onChange?.(payload);
        }
    }

    public get(): string | string[] {
        const arr = this.formattedValues();
        return this.isRangeMode() || arr.length > 1 ? arr : (arr[0] ?? '');
    }

    public getRaw(): number | number[] {
        const arr = this.normalizedValues();
        return this.isRangeMode() || arr.length > 1 ? [...arr] : (arr[0] ?? 0);
    }

    public getSteps(): Array<[number | null, number | null]> {
        return getStepsForHandles(
            this.normalizedValues(),
            this.min(),
            this.max(),
            this.step(),
            this.rangeConfig(),
            this.snap(),
            this.options(),
        );
    }

    public reset(fireEvents = false): void {
        const solved = this.clampAndSnapAll(this.initialValuesSnapshot);
        this.applyValuesInternal(solved);
        if (fireEvents) {
            const payload = this.buildPayload(0, false);
            this.onUpdate?.(payload);
            this.onChange?.(payload);
        }
    }

    public disable(handleIndex?: number): void {
        if (handleIndex === undefined) {
            this.disabled.set(true);
            return;
        }
        const current = [...this.disabledHandles()];
        while (current.length <= handleIndex) {
            current.push(false);
        }
        current[handleIndex] = true;
        this.disabledHandles.set(current);
    }

    public enable(handleIndex?: number): void {
        if (handleIndex === undefined) {
            this.disabled.set(false);
            return;
        }
        const current = [...this.disabledHandles()];
        if (handleIndex < current.length) {
            current[handleIndex] = false;
            this.disabledHandles.set(current);
        }
    }

    public stepUp(handleIndex = 0, multiplier = 1): void {
        this.stepBy(handleIndex, Math.abs(multiplier));
    }

    public stepDown(handleIndex = 0, multiplier = 1): void {
        this.stepBy(handleIndex, -Math.abs(multiplier));
    }

    // =========================================================================
    // Purity Drag Behavior Orchestration & Declarative Handlers
    // =========================================================================

    private cacheDomRefs(): void {
        this.cachedHeaderEl = this.headerEl ?? null;
        this.cachedLabelSlotEl = this.labelSlotEl ?? null;
        this.cachedTrackEl = this.trackEl ?? null;
        this.cachedConnectsEl = this.connectsEl ?? null;
        this.cachedHandlesEl = this.handlesEl ?? null;
        this.cachedPipsEl = this.pipsEl ?? null;
    }

    private getHeaderEl(): HTMLElement | null {
        if (this.cachedHeaderEl?.isConnected) return this.cachedHeaderEl;
        return (this.cachedHeaderEl = this.headerEl ?? null);
    }

    private getLabelSlotEl(): HTMLElement | null {
        if (this.cachedLabelSlotEl?.isConnected) return this.cachedLabelSlotEl;
        return (this.cachedLabelSlotEl = this.labelSlotEl ?? null);
    }

    private getTrackEl(): HTMLElement | null {
        if (this.cachedTrackEl?.isConnected) return this.cachedTrackEl;
        return (this.cachedTrackEl = this.trackEl ?? null);
    }

    private getConnectsEl(): HTMLElement | null {
        if (this.cachedConnectsEl?.isConnected) return this.cachedConnectsEl;
        return (this.cachedConnectsEl = this.connectsEl ?? null);
    }

    private getHandlesEl(): HTMLElement | null {
        if (this.cachedHandlesEl?.isConnected) return this.cachedHandlesEl;
        return (this.cachedHandlesEl = this.handlesEl ?? null);
    }

    private getPipsEl(): HTMLElement | null {
        if (this.cachedPipsEl?.isConnected) return this.cachedPipsEl;
        return (this.cachedPipsEl = this.pipsEl ?? null);
    }

    private destroyElementDrags(): void {
        for (const d of this.handleDrags) {
            d.destroy();
        }
        this.handleDrags = [];
        for (const d of this.connectDrags) {
            d.destroy();
        }
        this.connectDrags = [];
    }

    private bindTrackDrag(): void {
        this.trackDrag?.destroy();
        const track = this.getTrackEl();
        if (!track) return;

        this.trackDrag = drag({
            target: track,
            threshold: 0,
            applyTransform: false,
            ignoreInteractive: false,
            preventScroll: true,
            shouldStart: () => !this.isInteractionBlocked() && !this.getActiveBehaviours().includes('none'),
            onDragStart: (_el, event) => {
                if (event) this.startTrackOrGapDrag(event);
            },
            onDragMove: (_el, _x, _y, event) => {
                if (event) this.handleActiveDragMove(event);
            },
            onDragEnd: (_el, event, cancelled) => {
                if (event) this.finishPointerSession(event, !cancelled);
            },
        });
    }

    private bindElementDrags(): void {
        this.destroyElementDrags();

        const handlesContainer = this.getHandlesEl();
        if (handlesContainer) {
            const originEls = handlesContainer.children;
            for (let i = 0; i < originEls.length; i++) {
                const handleEl = originEls[i]?.children[0] as HTMLElement | undefined;
                if (!handleEl) continue;
                const handleIndex = i;
                const instance = drag({
                    target: handleEl,
                    threshold: 0,
                    applyTransform: false,
                    ignoreInteractive: false,
                    preventScroll: true,
                    stopPropagation: true,
                    shouldStart: () =>
                        !this.isInteractionBlocked() &&
                        !this.isHandleDisabled(handleIndex) &&
                        !this.getActiveBehaviours().includes('none'),
                    onDragStart: (el, event) => {
                        if (event) this.startHandleDrag(el, event, handleIndex);
                    },
                    onDragMove: (_el, _x, _y, event) => {
                        if (event) this.handleActiveDragMove(event);
                    },
                    onDragEnd: (_el, event, cancelled) => {
                        if (event) this.finishPointerSession(event, !cancelled);
                    },
                });
                this.handleDrags.push(instance);
            }
        }

        const connectsContainer = this.getConnectsEl();
        if (connectsContainer) {
            const segEls = connectsContainer.children;
            for (let i = 0; i < segEls.length; i++) {
                const segEl = segEls[i] as HTMLElement | undefined;
                if (!segEl) continue;
                const segIdx = i;
                const instance = drag({
                    target: segEl,
                    threshold: 0,
                    applyTransform: false,
                    ignoreInteractive: false,
                    preventScroll: true,
                    stopPropagation: true,
                    shouldStart: () => {
                        const seg = this.connectSegments()[segIdx];
                        if (!seg || !seg.draggable || this.isInteractionBlocked()) return false;
                        const leftIdx = segIdx - 1;
                        const rightIdx = segIdx;
                        return !this.isHandleDisabled(leftIdx) && !this.isHandleDisabled(rightIdx);
                    },
                    onDragStart: (_el, event) => {
                        if (event) this.startConnectDrag(event, segIdx);
                    },
                    onDragMove: (_el, _x, _y, event) => {
                        if (event) this.handleActiveDragMove(event);
                    },
                    onDragEnd: (_el, event, cancelled) => {
                        if (event) this.finishPointerSession(event, !cancelled);
                    },
                });
                this.connectDrags.push(instance);
            }
        }
    }

    private snapshotTrackGeometry(): { trackRect: DOMRect | null; trackSpan: number } {
        const track = this.getTrackEl();
        const trackRect = track ? track.getBoundingClientRect() : null;
        const orient = this.orientation();
        const trackSpan = orient === 'vertical' ? (trackRect?.height ?? 0) : (trackRect?.width ?? 0);
        return { trackRect, trackSpan };
    }

    private startTrackOrGapDrag(event: PointerEvent): void {
        if (this.isInteractionBlocked()) return;

        const behaviours = this.getActiveBehaviours();
        if (behaviours.includes('none')) return;

        const { trackRect, trackSpan } = this.snapshotTrackGeometry();
        const clickPercent = this.getPointerPercent(event, trackRect);

        // If the pointer lands inside a draggable connect segment (including via the enlarged track touch band),
        // initiate a continuous range-drag session rather than jumping a single handle.
        const segs = this.connectSegments();
        const draggableSegIdx = segs.findIndex(
            (seg, idx) =>
                seg.draggable &&
                idx > 0 &&
                idx < this.normalizedValues().length &&
                clickPercent >= seg.startPercent &&
                clickPercent <= seg.startPercent + seg.sizePercent &&
                !this.isHandleDisabled(idx - 1) &&
                !this.isHandleDisabled(idx),
        );

        if (draggableSegIdx !== -1) {
            const leftIdx = draggableSegIdx - 1;
            const rightIdx = draggableSegIdx;

            this.activeDrag = {
                mode: 'connect',
                handleIndex: leftIdx,
                leftIndex: leftIdx,
                rightIndex: rightIdx,
                pointerId: event.pointerId ?? 0,
                startPercent: clickPercent,
                initialValues: [...this.normalizedValues()],
                isTap: false,
                didMove: false,
                trackRect,
                trackSpan,
            };

            this.isDragging.set(true);
            this.activeHandleIndex.set(leftIdx);

            const payload = this.buildPayload(leftIdx, false);
            this.onStart?.(payload);
            return;
        }

        if (!behaviours.includes('tap')) return;

        const targetVal = percentToValue(
            clickPercent,
            this.min(),
            this.max(),
            this.rangeConfig(),
            this.options(),
        );

        const nearestIdx = this.findNearestEnabledHandle(clickPercent);
        if (nearestIdx === -1) return;

        const current = this.normalizedValues();
        const next = this.moveSingleHandle(current, nearestIdx, targetVal);

        this.activeDrag = {
            mode: 'handle',
            handleIndex: nearestIdx,
            leftIndex: nearestIdx,
            rightIndex: nearestIdx,
            pointerId: event.pointerId ?? 0,
            startPercent: clickPercent,
            initialValues: [...current],
            isTap: true,
            didMove: false,
            trackRect,
            trackSpan,
        };

        this.isDragging.set(true);
        this.activeHandleIndex.set(nearestIdx);
        this.applyValuesInternal(next);

        const payload = this.buildPayload(nearestIdx, true);
        this.onStart?.(payload);
        this.onSlide?.(payload);
        this.onUpdate?.(payload);
    }

    private startHandleDrag(handleEl: HTMLElement, event: PointerEvent, handleIndex: number): void {
        if (this.isInteractionBlocked() || this.isHandleDisabled(handleIndex)) return;

        const behaviours = this.getActiveBehaviours();
        if (behaviours.includes('none')) return;

        try {
            handleEl.focus?.({ preventScroll: true });
        } catch {
            handleEl.focus?.();
        }

        const { trackRect, trackSpan } = this.snapshotTrackGeometry();
        const startPct = this.getPointerPercent(event, trackRect);

        this.activeDrag = {
            mode: 'handle',
            handleIndex,
            leftIndex: handleIndex,
            rightIndex: handleIndex,
            pointerId: event.pointerId ?? 0,
            startPercent: startPct,
            initialValues: [...this.normalizedValues()],
            isTap: false,
            didMove: false,
            trackRect,
            trackSpan,
        };

        this.isDragging.set(true);
        this.activeHandleIndex.set(handleIndex);

        const payload = this.buildPayload(handleIndex, false);
        this.onStart?.(payload);
    }

    private startConnectDrag(event: PointerEvent, segmentIndex: number): void {
        const seg = this.connectSegments()[segmentIndex];
        if (!seg || !seg.draggable || this.isInteractionBlocked()) return;

        const leftIdx = segmentIndex - 1;
        const rightIdx = segmentIndex;
        if (this.isHandleDisabled(leftIdx) || this.isHandleDisabled(rightIdx)) return;

        const { trackRect, trackSpan } = this.snapshotTrackGeometry();
        const startPct = this.getPointerPercent(event, trackRect);

        this.activeDrag = {
            mode: 'connect',
            handleIndex: leftIdx,
            leftIndex: leftIdx,
            rightIndex: rightIdx,
            pointerId: event.pointerId ?? 0,
            startPercent: startPct,
            initialValues: [...this.normalizedValues()],
            isTap: false,
            didMove: false,
            trackRect,
            trackSpan,
        };

        this.isDragging.set(true);
        this.activeHandleIndex.set(leftIdx);

        const payload = this.buildPayload(leftIdx, false);
        this.onStart?.(payload);
    }

    private handleActiveDragMove(event: PointerEvent): void {
        if (!this.activeDrag) return;
        if (event.pointerId !== undefined && this.activeDrag.pointerId !== event.pointerId) return;

        const currentPct = this.getPointerPercent(event, this.activeDrag.trackRect);
        const currentVals = this.normalizedValues();
        let nextVals: number[];

        if (this.activeDrag.mode === 'connect') {
            const deltaPct = currentPct - this.activeDrag.startPercent;
            nextVals = solveDragRange(
                this.activeDrag.initialValues,
                this.activeDrag.leftIndex,
                this.activeDrag.rightIndex,
                deltaPct,
                {
                    min: this.min(),
                    max: this.max(),
                    step: this.step(),
                    margin: this.margin(),
                    padding: this.padding(),
                    rangeConfig: this.rangeConfig(),
                    snap: this.snap(),
                    options: this.options(),
                },
            );
        } else {
            const rawVal = percentToValue(
                currentPct,
                this.min(),
                this.max(),
                this.rangeConfig(),
                this.options(),
            );
            nextVals = this.moveSingleHandle(currentVals, this.activeDrag.handleIndex, rawVal);
        }

        if (!this.arraysEqual(nextVals, currentVals)) {
            this.activeDrag.didMove = true;
            this.applyValuesInternal(nextVals);
            const payload = this.buildPayload(this.activeDrag.handleIndex, false);
            this.onSlide?.(payload);
            this.onUpdate?.(payload);
        }
    }

    public onHandlePointerEnter(handleIndex: number): void {
        this.hoveredHandleIndex.set(handleIndex);
    }

    public onHandlePointerLeave(handleIndex: number): void {
        if (this.hoveredHandleIndex() === handleIndex) {
            this.hoveredHandleIndex.set(null);
        }
    }

    public onHandleFocus(handleIndex: number): void {
        if (this.isInteractionBlocked() || this.isHandleDisabled(handleIndex)) return;
        this.focusedHandleIndex.set(handleIndex);
        this.activeHandleIndex.set(handleIndex);
    }

    public onHandleBlur(handleIndex: number): void {
        if (this.focusedHandleIndex() === handleIndex) {
            this.focusedHandleIndex.set(null);
        }
        if (!this.isDragging() && this.activeHandleIndex() === handleIndex) {
            this.activeHandleIndex.set(null);
        }
    }

    public onHandleKeydown(event: KeyboardEvent, handleIndex: number): void {
        if (this.isInteractionBlocked() || this.isHandleDisabled(handleIndex)) return;

        const orient = this.orientation();
        const isRtl = this.direction() === 'rtl';
        const { domainMin, domainMax } = resolveDomainBounds(
            this.min(),
            this.max(),
            this.rangeConfig(),
            this.options(),
        );

        let directionMultiplier = 0;
        let jumpTo: 'min' | 'max' | null = null;

        switch (event.key) {
            case 'ArrowRight':
                directionMultiplier = orient === 'horizontal' && isRtl ? -1 : 1;
                break;
            case 'ArrowLeft':
                directionMultiplier = orient === 'horizontal' && isRtl ? 1 : -1;
                break;
            case 'ArrowUp':
                directionMultiplier = orient === 'vertical' && isRtl ? -1 : 1;
                break;
            case 'ArrowDown':
                directionMultiplier = orient === 'vertical' && isRtl ? 1 : -1;
                break;
            case 'PageUp':
                directionMultiplier = 5;
                break;
            case 'PageDown':
                directionMultiplier = -5;
                break;
            case 'Home':
                jumpTo = 'min';
                break;
            case 'End':
                jumpTo = 'max';
                break;
            default:
                return;
        }

        event.preventDefault();
        event.stopPropagation();

        const current = this.normalizedValues();
        let targetVal = current[handleIndex] ?? domainMin;

        if (jumpTo === 'min') {
            targetVal = domainMin;
        } else if (jumpTo === 'max') {
            targetVal = domainMax;
        } else {
            const stepsTuple = this.getSteps()[handleIndex] ?? [null, null];
            const deltaStep = directionMultiplier > 0 ? stepsTuple[1] : stepsTuple[0];
            const stepAmt = deltaStep ?? (this.step() > 0 ? this.step() : (domainMax - domainMin) / 100);
            targetVal = targetVal + stepAmt * directionMultiplier;
        }

        const next = this.moveSingleHandle(current, handleIndex, targetVal);
        if (!this.arraysEqual(next, current)) {
            this.applyValuesInternal(next);
            const payload = this.buildPayload(handleIndex, false);
            this.onStart?.(payload);
            this.onSlide?.(payload);
            this.onUpdate?.(payload);
            this.onChange?.(payload);
            this.onEnd?.(payload);
        }
    }

    public onPipClick(pip: SliderPipItem): void {
        if (!this.clickablePips() || this.isInteractionBlocked()) return;

        const nearestIdx = this.findNearestEnabledHandle(pip.percent);
        if (nearestIdx === -1) return;

        const current = this.normalizedValues();
        const next = this.moveSingleHandle(current, nearestIdx, pip.value);
        this.applyValuesInternal(next);

        const payload = this.buildPayload(nearestIdx, true);
        this.onStart?.(payload);
        this.onSlide?.(payload);
        this.onUpdate?.(payload);
        this.onChange?.(payload);
        this.onEnd?.(payload);
    }

    // =========================================================================
    // Internal Helpers
    // =========================================================================

    private ingestInitialAttributes(): void {
        const host = this.hostEl;
        if (!host || typeof host.getAttribute !== 'function') return;

        const labelAttr = host.getAttribute('label');
        if (labelAttr !== null) this.label.set(labelAttr);

        const variantAttr = host.getAttribute('variant')?.trim().toLowerCase() as SliderVariant | undefined;
        if (variantAttr && VALID_VARIANTS.has(variantAttr)) this.variant.set(variantAttr);

        const rangeAttr = parseBoolFlag(host.getAttribute('range'));
        if (rangeAttr !== null) this.range.set(rangeAttr);

        const orientAttr = host.getAttribute('orientation')?.trim().toLowerCase() as SliderOrientation | undefined;
        if (orientAttr && VALID_ORIENTATIONS.has(orientAttr)) this.orientation.set(orientAttr);

        const dirAttr = host.getAttribute('direction')?.trim().toLowerCase() as SliderDirection | undefined;
        if (dirAttr && VALID_DIRECTIONS.has(dirAttr)) this.direction.set(dirAttr);

        const toneAttr = host.getAttribute('tone')?.trim().toLowerCase() as SliderTone | undefined;
        if (toneAttr && VALID_TONES.has(toneAttr)) this.tone.set(toneAttr);

        const shapeAttr = host.getAttribute('handle-shape')?.trim().toLowerCase() as SliderHandleShape | undefined;
        if (shapeAttr && VALID_SHAPES.has(shapeAttr)) this.handleShape.set(shapeAttr);

        const minAttr = parseFloat(host.getAttribute('min') ?? '');
        if (Number.isFinite(minAttr)) this.min.set(minAttr);

        const maxAttr = parseFloat(host.getAttribute('max') ?? '');
        if (Number.isFinite(maxAttr)) this.max.set(maxAttr);

        const stepAttr = parseFloat(host.getAttribute('steps') ?? host.getAttribute('step') ?? '');
        if (Number.isFinite(stepAttr) && stepAttr >= 0) this.step.set(stepAttr);

        const marginAttr = parseFloat(host.getAttribute('margin') ?? '');
        if (Number.isFinite(marginAttr) && marginAttr >= 0) this.margin.set(marginAttr);

        const limitAttr = parseFloat(host.getAttribute('limit') ?? '');
        if (Number.isFinite(limitAttr) && limitAttr > 0) this.limit.set(limitAttr);

        const paddingAttr = parseNumberList(host.getAttribute('padding'));
        if (paddingAttr) {
            this.padding.set(paddingAttr.length >= 2 ? [paddingAttr[0], paddingAttr[1]] : paddingAttr[0]);
        }

        const softAttr = parseNumberList(host.getAttribute('soft-limits'));
        if (softAttr && softAttr.length >= 2) {
            this.softLimits.set([softAttr[0], softAttr[1]]);
        }

        const disAttr = parseBoolFlag(host.getAttribute('disabled'));
        if (disAttr !== null) this.disabled.set(disAttr);

        const roAttr = parseBoolFlag(host.getAttribute('readonly'));
        if (roAttr !== null) this.readonly.set(roAttr);

        const showValAttr = parseBoolFlag(host.getAttribute('show-value'));
        if (showValAttr !== null) this.showValue.set(showValAttr);

        const animAttr = parseBoolFlag(host.getAttribute('animate'));
        if (animAttr !== null) this.animate.set(animAttr);

        const indetAttr = parseBoolFlag(host.getAttribute('indeterminate'));
        if (indetAttr !== null) this.indeterminate.set(indetAttr);

        const snapAttr = parseBoolFlag(host.getAttribute('snap'));
        if (snapAttr !== null) this.snap.set(snapAttr);

        const cfcAttr = parseBoolFlag(host.getAttribute('connect-from-center'));
        if (cfcAttr !== null) this.connectFromCenter.set(cfcAttr);

        const clickPipsAttr = parseBoolFlag(host.getAttribute('clickable-pips'));
        if (clickPipsAttr !== null) this.clickablePips.set(clickPipsAttr);

        const vertPipsAttr = parseBoolFlag(host.getAttribute('vertical-pips'));
        if (vertPipsAttr !== null) this.verticalPips.set(vertPipsAttr);

        const mergeAttr = parseBoolFlag(host.getAttribute('merge-tooltips'));
        if (mergeAttr !== null) this.mergeTooltips.set(mergeAttr);

        const mergeThreshAttr = parseFloat(host.getAttribute('merge-threshold') ?? '');
        if (Number.isFinite(mergeThreshAttr) && mergeThreshAttr >= 0) this.mergeThreshold.set(mergeThreshAttr);

        const mergeSepAttr = host.getAttribute('merge-separator');
        if (mergeSepAttr !== null) this.mergeSeparator.set(mergeSepAttr);

        const tooltipsAttr = host.getAttribute('tooltips');
        if (tooltipsAttr !== null) this.tooltips.set(parseTooltipInput(tooltipsAttr));

        const connectAttr = host.getAttribute('connect');
        if (connectAttr !== null) {
            this.hasExplicitConnect = true;
            this.connect.set(parseConnectInput(connectAttr));
        }

        const connectColorsAttr = host.getAttribute('connect-colors');
        if (connectColorsAttr) {
            try {
                const parsed = JSON.parse(connectColorsAttr);
                if (Array.isArray(parsed)) this.connectColors.set(parsed.map(String));
            } catch {
                this.connectColors.set(connectColorsAttr.split(',').map((s) => s.trim()));
            }
        }

        const behavioursAttr = host.getAttribute('behaviours');
        if (behavioursAttr !== null) {
            this.behaviours.set(parseBehavioursInput(behavioursAttr));
        }

        const optionsAttr = host.getAttribute('options');
        if (optionsAttr) {
            try {
                const parsed = JSON.parse(optionsAttr);
                if (Array.isArray(parsed)) this.options.set(parsed);
            } catch {
                this.options.set(optionsAttr.split(',').map((s) => s.trim()));
            }
        }

        // Initial values resolution priority: `values` > `start-value`/`end-value` > `value` > defaults
        const valuesAttr = parseNumberList(host.getAttribute('values'));
        const startAttr = parseFloat(host.getAttribute('start-value') ?? '');
        const endAttr = parseFloat(host.getAttribute('end-value') ?? '');
        const valAttr = parseFloat(host.getAttribute('value') ?? '');

        if (valuesAttr) {
            this.values.set(valuesAttr);
        } else if (this.isRangeMode() || Number.isFinite(startAttr) || Number.isFinite(endAttr)) {
            const { domainMin, domainMax } = resolveDomainBounds(
                this.min(),
                this.max(),
                this.rangeConfig(),
                this.options(),
            );
            const sVal = Number.isFinite(startAttr) ? startAttr : domainMin;
            const eVal = Number.isFinite(endAttr) ? endAttr : domainMax;
            this.startValue.set(sVal);
            this.endValue.set(eVal);
            this.values.set([sVal, eVal]);
            if (!this.range() && this.variant() === 'slider') {
                this.range.set(true);
            }
        } else if (Number.isFinite(valAttr)) {
            this.value.set(valAttr);
            this.values.set([valAttr]);
        } else {
            const { domainMin } = resolveDomainBounds(
                this.min(),
                this.max(),
                this.rangeConfig(),
                this.options(),
            );
            this.value.set(domainMin);
            this.values.set([domainMin]);
        }
    }

    private finishPointerSession(event: PointerEvent, applySoftBounce: boolean): void {
        if (!this.activeDrag) return;
        if (event.pointerId !== undefined && this.activeDrag.pointerId !== event.pointerId) return;

        const dragState = this.activeDrag;
        this.activeDrag = null;

        if (applySoftBounce && this.softLimits()) {
            const bounced = applySoftLimits(
                this.normalizedValues(),
                this.softLimits(),
                this.step(),
                this.min(),
                this.max(),
                this.rangeConfig(),
                this.snap(),
                this.options(),
            );
            if (!this.arraysEqual(bounced, this.normalizedValues())) {
                this.applyValuesInternal(bounced);
                this.onUpdate?.(this.buildPayload(dragState.handleIndex, dragState.isTap));
            }
        }

        this.isDragging.set(false);
        if (this.focusedHandleIndex() === null) {
            this.activeHandleIndex.set(null);
        }

        if (dragState.didMove || dragState.isTap) {
            this.onChange?.(this.buildPayload(dragState.handleIndex, dragState.isTap));
        }
        this.onEnd?.(this.buildPayload(dragState.handleIndex, dragState.isTap));
    }

    private stepBy(handleIndex: number, multiplier: number): void {
        if (this.isInteractionBlocked() || this.isHandleDisabled(handleIndex)) return;
        const current = this.normalizedValues();
        if (handleIndex < 0 || handleIndex >= current.length) return;

        const stepsTuple = this.getSteps()[handleIndex] ?? [null, null];
        const baseStep = multiplier > 0 ? stepsTuple[1] : stepsTuple[0];
        const stepAmt = baseStep ?? (this.step() > 0 ? this.step() : 1);
        const targetVal = current[handleIndex] + stepAmt * multiplier;
        const next = this.moveSingleHandle(current, handleIndex, targetVal);

        if (!this.arraysEqual(next, current)) {
            this.applyValuesInternal(next);
            const payload = this.buildPayload(handleIndex, false);
            this.onUpdate?.(payload);
            this.onChange?.(payload);
        }
    }

    private moveSingleHandle(current: number[], handleIndex: number, targetValue: number): number[] {
        return solveHandleMove(current, handleIndex, targetValue, {
            min: this.min(),
            max: this.max(),
            step: this.step(),
            margin: this.margin(),
            limit: this.limit(),
            padding: this.padding(),
            unconstrained: this.isUnconstrained(),
            rangeConfig: this.rangeConfig(),
            snap: this.snap(),
            options: this.options(),
        });
    }

    private clampAndSnapAll(rawValues: number[]): number[] {
        const { domainMin, domainMax } = resolveDomainBounds(
            this.min(),
            this.max(),
            this.rangeConfig(),
            this.options(),
        );
        const [padLow, padHigh] = normalizePadding(this.padding());
        const effMin = Math.min(domainMax, domainMin + padLow);
        const effMax = Math.max(effMin, domainMax - padHigh);
        const unconstrained = this.isUnconstrained();
        const margin = Math.max(0, this.margin());

        const result = rawValues.map((v, i) => {
            const clamped = clamp(Number.isFinite(v) ? v : effMin, effMin, effMax);
            const snapped = snapValue(
                clamped,
                this.min(),
                this.max(),
                this.step(),
                this.rangeConfig(),
                this.snap(),
                this.options(),
            );
            if (!unconstrained && i > 0) {
                return snapped;
            }
            return snapped;
        });

        if (!unconstrained && result.length > 1) {
            for (let i = 1; i < result.length; i++) {
                if (result[i] < result[i - 1] + margin) {
                    result[i] = clamp(result[i - 1] + margin, effMin, effMax);
                }
            }
        }

        return result;
    }

    private applyValuesInternal(nextVals: number[]): void {
        const first = nextVals[0] ?? 0;
        const last = nextVals[nextVals.length - 1] ?? first;

        this.prevSyncValues = [...nextVals];
        this.prevSyncValue = first;
        if (nextVals.length >= 2 || this.isRangeMode()) {
            this.prevSyncStart = first;
            this.prevSyncEnd = last;
        }

        this.isInternalSync = true;
        try {
            this.values.set(nextVals);
            this.value.set(first);

            if (nextVals.length >= 2 || this.isRangeMode()) {
                this.startValue.set(first);
                this.endValue.set(last);
            }
        } finally {
            this.isInternalSync = false;
        }
    }

    private getEffectiveBounds(): { effMin: number; effMax: number } {
        const { domainMin, domainMax } = resolveDomainBounds(
            this.min(),
            this.max(),
            this.rangeConfig(),
            this.options(),
        );
        const [padLow, padHigh] = normalizePadding(this.padding());
        const effMin = Math.min(domainMax, domainMin + padLow);
        const effMax = Math.max(effMin, domainMax - padHigh);
        return { effMin, effMax };
    }

    private getActiveBehaviours(): SliderBehaviourFlag[] {
        return parseBehavioursInput(this.behaviours() as unknown as SliderBehaviourFlag[] | string);
    }

    private isUnconstrained(): boolean {
        return this.getActiveBehaviours().includes('unconstrained');
    }

    private isInteractionBlocked(): boolean {
        return Boolean(this.disabled() || this.readonly() || this.isProgressMode());
    }

    private isHandleDisabled(index: number): boolean {
        if (this.disabled()) return true;
        return Boolean(this.disabledHandles()[index]);
    }

    private findNearestEnabledHandle(targetPercent: number): number {
        const pcts = this.percentages();
        const hidden = this.hiddenHandles();
        let bestIdx = -1;
        let bestDist = Infinity;

        for (let i = 0; i < pcts.length; i++) {
            if (this.isHandleDisabled(i) || hidden[i]) continue;
            const dist = Math.abs(pcts[i] - targetPercent);
            if (dist < bestDist) {
                bestDist = dist;
                bestIdx = i;
            }
        }
        return bestIdx;
    }

    private getPointerPercent(event: PointerEvent, cachedRect?: DOMRect | null): number {
        const rect = cachedRect ?? this.getTrackEl()?.getBoundingClientRect();
        if (!rect) return 0;

        const orient = this.orientation();
        const isRtl = this.direction() === 'rtl';

        let ratio = 0;
        if (orient === 'vertical') {
            if (rect.height > 0) {
                ratio = isRtl
                    ? (event.clientY - rect.top) / rect.height
                    : (rect.bottom - event.clientY) / rect.height;
            }
        } else {
            if (rect.width > 0) {
                ratio = isRtl
                    ? (rect.right - event.clientX) / rect.width
                    : (event.clientX - rect.left) / rect.width;
            }
        }

        return roundPrecision(clamp(ratio * 100, 0, 100), 4);
    }

    private buildPayload(handleIndex: number, isTap: boolean): SliderChangePayload {
        const vals = this.normalizedValues();
        return {
            value: vals[0] ?? 0,
            values: [...vals],
            formatted: [...this.formattedValues()],
            percentages: [...this.percentages()],
            handleIndex,
            isTap,
        };
    }

    private arraysEqual(a: number[], b: number[]): boolean {
        if (a.length !== b.length) return false;
        for (let i = 0; i < a.length; i++) {
            if (!Object.is(a[i], b[i])) return false;
        }
        return true;
    }
}
