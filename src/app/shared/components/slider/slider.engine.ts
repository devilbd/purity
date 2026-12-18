import type {
    SliderBehaviourFlag,
    SliderConnectSegment,
    SliderFormat,
    SliderPipItem,
    SliderPipsConfig,
    SliderRangeConfig,
    SliderRangeStop,
    SliderTooltipCluster,
    SliderTooltipOption,
} from './slider.types';

export interface ScaleStop {
    percent: number;
    value: number;
    step?: number;
}

export interface HandleMoveOptions {
    min: number;
    max: number;
    step: number;
    margin: number;
    limit: number;
    padding: number | [number, number];
    unconstrained: boolean;
    rangeConfig?: SliderRangeConfig | null;
    snap?: boolean;
    options?: Array<string | number> | null;
}

export interface DragRangeOptions {
    min: number;
    max: number;
    step: number;
    margin: number;
    padding: number | [number, number];
    rangeConfig?: SliderRangeConfig | null;
    snap?: boolean;
    options?: Array<string | number> | null;
}

export interface PipsOptions {
    min: number;
    max: number;
    step: number;
    rangeConfig?: SliderRangeConfig | null;
    options?: Array<string | number> | null;
    format?: SliderFormat | null;
}

export interface TooltipClusterOptions {
    values: number[];
    percentages: number[];
    formatted: string[];
    tooltips: SliderTooltipOption;
    mergeTooltips: boolean;
    mergeThreshold: number;
    mergeSeparator: string;
    activeHandleIndex: number | null;
    hoveredHandleIndex: number | null;
    isDragging: boolean;
}

export interface HandleTooltipRenderState {
    visible: boolean;
    text: string;
    isMerged: boolean;
    isHidden: boolean;
    deltaPercent: number;
}

/**
 * Counts decimal places of a finite number, including scientific notation.
 */
export function countDecimals(value: number): number {
    if (!Number.isFinite(value)) return 0;
    const str = String(value).toLowerCase();
    if (str.includes('e-')) {
        const [mantissa, expPart] = str.split('e-');
        const exp = parseInt(expPart, 10) || 0;
        const fracLen = mantissa.includes('.') ? mantissa.split('.')[1].length : 0;
        return exp + fracLen;
    }
    const dotIndex = str.indexOf('.');
    return dotIndex === -1 ? 0 : str.length - dotIndex - 1;
}

/**
 * Rounds a number to a specific decimal precision to eliminate IEEE-754 drift.
 */
export function roundPrecision(value: number, decimals: number): number {
    if (!Number.isFinite(value)) return value;
    const clampedDecimals = Math.max(0, Math.min(10, Math.floor(decimals)));
    const rounded = Number(value.toFixed(clampedDecimals));
    return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Clamps a numeric value between low and high bounds (handling inverted bounds safely).
 */
export function clamp(value: number, low: number, high: number): number {
    if (low > high) return low;
    return Math.min(Math.max(value, low), high);
}

/**
 * Normalizes track padding into a `[lowPadding, highPadding]` tuple.
 */
export function normalizePadding(padding: number | [number, number] | null | undefined): [number, number] {
    if (Array.isArray(padding)) {
        const low = Number.isFinite(padding[0]) ? Math.max(0, padding[0]) : 0;
        const high = Number.isFinite(padding[1]) ? Math.max(0, padding[1]) : 0;
        return [low, high];
    }
    const val = typeof padding === 'number' && Number.isFinite(padding) ? Math.max(0, padding) : 0;
    return [val, val];
}

/**
 * Parses a `SliderRangeStop` entry (`number | [number] | [number, number]`) into `{ value, step }`.
 */
function parseRangeStopEntry(stop: SliderRangeStop): { value: number; step?: number } {
    if (Array.isArray(stop)) {
        const value = Number(stop[0]);
        const step = stop.length > 1 && stop[1] !== undefined ? Number(stop[1]) : undefined;
        return {
            value: Number.isFinite(value) ? value : 0,
            step: step !== undefined && Number.isFinite(step) && step > 0 ? step : undefined,
        };
    }
    const value = Number(stop);
    return { value: Number.isFinite(value) ? value : 0 };
}

/**
 * Parses a `SliderRangeConfig` object into sorted percentage-to-value stops.
 */
export function parseRangeStops(rangeConfig: SliderRangeConfig): ScaleStop[] {
    const stops: ScaleStop[] = [];

    for (const [key, rawStop] of Object.entries(rangeConfig)) {
        if (rawStop === undefined || rawStop === null) continue;
        let percent: number;
        if (key === 'min') {
            percent = 0;
        } else if (key === 'max') {
            percent = 100;
        } else if (key.endsWith('%')) {
            percent = parseFloat(key.slice(0, -1));
        } else {
            percent = parseFloat(key);
        }

        if (!Number.isFinite(percent)) continue;
        const parsed = parseRangeStopEntry(rawStop);
        stops.push({
            percent: clamp(percent, 0, 100),
            value: parsed.value,
            step: parsed.step,
        });
    }

    stops.sort((a, b) => a.percent - b.percent);
    return stops;
}

/**
 * Resolves effective domain bounds `[domainMin, domainMax]` considering `options` and `rangeConfig`.
 */
export function resolveDomainBounds(
    min: number,
    max: number,
    rangeConfig?: SliderRangeConfig | null,
    options?: Array<string | number> | null,
): { domainMin: number; domainMax: number; stops: ScaleStop[] | null } {
    if (options && options.length > 0) {
        return {
            domainMin: 0,
            domainMax: Math.max(0, options.length - 1),
            stops: null,
        };
    }

    if (rangeConfig) {
        const stops = parseRangeStops(rangeConfig);
        if (stops.length >= 2) {
            return {
                domainMin: stops[0].value,
                domainMax: stops[stops.length - 1].value,
                stops,
            };
        }
    }

    const safeMin = Number.isFinite(min) ? min : 0;
    const safeMax = Number.isFinite(max) && max >= safeMin ? max : safeMin + 100;
    return { domainMin: safeMin, domainMax: safeMax, stops: null };
}

/**
 * Converts a domain value into a track percentage `[0, 100]`.
 */
export function valueToPercent(
    value: number,
    min: number,
    max: number,
    rangeConfig?: SliderRangeConfig | null,
    options?: Array<string | number> | null,
): number {
    const { domainMin, domainMax, stops } = resolveDomainBounds(min, max, rangeConfig, options);

    if (stops && stops.length >= 2) {
        if (value <= stops[0].value) return stops[0].percent;
        const last = stops[stops.length - 1];
        if (value >= last.value) return last.percent;

        for (let i = 0; i < stops.length - 1; i++) {
            const a = stops[i];
            const b = stops[i + 1];
            if (value >= a.value && value <= b.value) {
                const span = b.value - a.value;
                if (span === 0) return a.percent;
                const ratio = (value - a.value) / span;
                return clamp(a.percent + ratio * (b.percent - a.percent), 0, 100);
            }
        }
        return last.percent;
    }

    const span = domainMax - domainMin;
    if (span <= 0) return 0;
    return clamp(((value - domainMin) / span) * 100, 0, 100);
}

/**
 * Converts a track percentage `[0, 100]` into a raw domain value (prior to step snapping).
 */
export function percentToValue(
    percent: number,
    min: number,
    max: number,
    rangeConfig?: SliderRangeConfig | null,
    options?: Array<string | number> | null,
): number {
    const pct = clamp(percent, 0, 100);
    const { domainMin, domainMax, stops } = resolveDomainBounds(min, max, rangeConfig, options);

    if (stops && stops.length >= 2) {
        if (pct <= stops[0].percent) return stops[0].value;
        const last = stops[stops.length - 1];
        if (pct >= last.percent) return last.value;

        for (let i = 0; i < stops.length - 1; i++) {
            const a = stops[i];
            const b = stops[i + 1];
            if (pct >= a.percent && pct <= b.percent) {
                const pctSpan = b.percent - a.percent;
                if (pctSpan === 0) return a.value;
                const ratio = (pct - a.percent) / pctSpan;
                return a.value + ratio * (b.value - a.value);
            }
        }
        return last.value;
    }

    return domainMin + (pct / 100) * (domainMax - domainMin);
}

/**
 * Snaps a raw domain value to the active step grid, sub-range step, discrete `options`, or `snap` stops.
 */
export function snapValue(
    value: number,
    min: number,
    max: number,
    step: number,
    rangeConfig?: SliderRangeConfig | null,
    snap = false,
    options?: Array<string | number> | null,
): number {
    const { domainMin, domainMax, stops } = resolveDomainBounds(min, max, rangeConfig, options);
    const clamped = clamp(value, domainMin, domainMax);

    if (options && options.length > 0) {
        return Math.round(clamped);
    }

    if (stops && stops.length >= 2) {
        if (snap) {
            let closest = stops[0].value;
            let bestDist = Math.abs(clamped - closest);
            for (let i = 1; i < stops.length; i++) {
                const dist = Math.abs(clamped - stops[i].value);
                if (dist < bestDist) {
                    bestDist = dist;
                    closest = stops[i].value;
                }
            }
            return roundPrecision(closest, Math.max(countDecimals(closest), 6));
        }

        // Find active sub-range segment
        for (let i = 0; i < stops.length - 1; i++) {
            const a = stops[i];
            const b = stops[i + 1];
            if (clamped >= a.value && clamped <= b.value) {
                const segStep = a.step !== undefined ? a.step : step;
                if (segStep > 0) {
                    const decimals = Math.max(countDecimals(a.value), countDecimals(segStep));
                    const snapped = a.value + Math.round((clamped - a.value) / segStep) * segStep;
                    return roundPrecision(clamp(snapped, a.value, b.value), decimals);
                }
                return roundPrecision(clamped, 6);
            }
        }
        return roundPrecision(clamped, 6);
    }

    if (step > 0) {
        const decimals = Math.max(countDecimals(domainMin), countDecimals(step));
        const snapped = domainMin + Math.round((clamped - domainMin) / step) * step;
        return roundPrecision(clamp(snapped, domainMin, domainMax), decimals);
    }

    return roundPrecision(clamped, 6);
}

/**
 * Computes `[downStep, upStep]` deltas for every handle (matching `slider.getSteps()`).
 */
export function getStepsForHandles(
    values: number[],
    min: number,
    max: number,
    step: number,
    rangeConfig?: SliderRangeConfig | null,
    snap = false,
    options?: Array<string | number> | null,
): Array<[number | null, number | null]> {
    const { domainMin, domainMax, stops } = resolveDomainBounds(min, max, rangeConfig, options);

    return values.map((val) => {
        if (options && options.length > 0) {
            const idx = Math.round(clamp(val, domainMin, domainMax));
            const down = idx > domainMin ? 1 : null;
            const up = idx < domainMax ? 1 : null;
            return [down, up];
        }

        if (stops && stops.length >= 2) {
            if (snap) {
                let stopIdx = 0;
                let minDist = Infinity;
                for (let i = 0; i < stops.length; i++) {
                    const d = Math.abs(val - stops[i].value);
                    if (d < minDist) {
                        minDist = d;
                        stopIdx = i;
                    }
                }
                const down = stopIdx > 0 ? roundPrecision(val - stops[stopIdx - 1].value, 6) : null;
                const up = stopIdx < stops.length - 1 ? roundPrecision(stops[stopIdx + 1].value - val, 6) : null;
                return [down, up];
            }

            let downStep: number | null = null;
            let upStep: number | null = null;

            if (val > domainMin) {
                for (let i = stops.length - 2; i >= 0; i--) {
                    const a = stops[i];
                    const b = stops[i + 1];
                    if (val > a.value && val <= b.value) {
                        const segStep = a.step !== undefined ? a.step : step;
                        downStep = segStep > 0 ? roundPrecision(Math.min(segStep, val - a.value), 6) : null;
                        break;
                    }
                }
            }

            if (val < domainMax) {
                for (let i = 0; i < stops.length - 1; i++) {
                    const a = stops[i];
                    const b = stops[i + 1];
                    if (val >= a.value && val < b.value) {
                        const segStep = a.step !== undefined ? a.step : step;
                        upStep = segStep > 0 ? roundPrecision(Math.min(segStep, b.value - val), 6) : null;
                        break;
                    }
                }
            }

            return [downStep, upStep];
        }

        if (step <= 0) {
            return [null, null];
        }

        const decimals = Math.max(countDecimals(domainMin), countDecimals(step));
        const down = val > domainMin ? roundPrecision(Math.min(step, val - domainMin), decimals) : null;
        const up = val < domainMax ? roundPrecision(Math.min(step, domainMax - val), decimals) : null;
        return [down, up];
    });
}

/**
 * Solves a single handle movement respecting `padding`, `margin`, `limit`, `unconstrained`, and `step`.
 */
export function solveHandleMove(
    currentValues: number[],
    handleIndex: number,
    targetValue: number,
    opts: HandleMoveOptions,
): number[] {
    if (handleIndex < 0 || handleIndex >= currentValues.length) {
        return [...currentValues];
    }

    const { domainMin, domainMax } = resolveDomainBounds(opts.min, opts.max, opts.rangeConfig, opts.options);
    const [padLow, padHigh] = normalizePadding(opts.padding);
    const effMin = Math.min(domainMax, domainMin + padLow);
    const effMax = Math.max(effMin, domainMax - padHigh);
    const margin = opts.options && opts.options.length > 0 ? Math.max(0, Math.round(opts.margin)) : Math.max(0, opts.margin);
    const limit = Number.isFinite(opts.limit) && opts.limit > 0 ? opts.limit : Infinity;

    const next = [...currentValues];
    let lowBound = effMin;
    let highBound = effMax;

    if (!opts.unconstrained && currentValues.length > 1) {
        if (handleIndex > 0) {
            lowBound = Math.max(lowBound, currentValues[handleIndex - 1] + margin);
            if (Number.isFinite(limit)) {
                highBound = Math.min(highBound, currentValues[handleIndex - 1] + limit);
            }
        }
        if (handleIndex < currentValues.length - 1) {
            highBound = Math.min(highBound, currentValues[handleIndex + 1] - margin);
            if (Number.isFinite(limit)) {
                lowBound = Math.max(lowBound, currentValues[handleIndex + 1] - limit);
            }
        }
    }

    const safeHigh = Math.max(lowBound, highBound);
    const bounded = clamp(targetValue, lowBound, safeHigh);
    let snapped = snapValue(
        bounded,
        opts.min,
        opts.max,
        opts.step,
        opts.rangeConfig,
        Boolean(opts.snap),
        opts.options,
    );

    // Ensure snapping did not push the value outside constraint bounds
    if (snapped < lowBound) {
        snapped = clamp(
            snapValue(
                lowBound + (opts.step > 0 ? opts.step * 0.5 : 0),
                opts.min,
                opts.max,
                opts.step,
                opts.rangeConfig,
                Boolean(opts.snap),
                opts.options,
            ),
            lowBound,
            safeHigh,
        );
    } else if (snapped > safeHigh) {
        snapped = clamp(
            snapValue(
                safeHigh - (opts.step > 0 ? opts.step * 0.5 : 0),
                opts.min,
                opts.max,
                opts.step,
                opts.rangeConfig,
                Boolean(opts.snap),
                opts.options,
            ),
            lowBound,
            safeHigh,
        );
    }

    next[handleIndex] = snapped;
    return next;
}

/**
 * Solves dragging a connected segment between `leftIndex` and `rightIndex` by `deltaPercent`,
 * preserving handle separation while clamping against neighbor handles and padding bounds.
 */
export function solveDragRange(
    initialValues: number[],
    leftIndex: number,
    rightIndex: number,
    deltaPercent: number,
    opts: DragRangeOptions,
): number[] {
    if (
        leftIndex < 0 ||
        rightIndex >= initialValues.length ||
        leftIndex >= rightIndex
    ) {
        return [...initialValues];
    }

    const { domainMin, domainMax } = resolveDomainBounds(opts.min, opts.max, opts.rangeConfig, opts.options);
    const [padLow, padHigh] = normalizePadding(opts.padding);
    const effMin = Math.min(domainMax, domainMin + padLow);
    const effMax = Math.max(effMin, domainMax - padHigh);
    const margin = Math.max(0, opts.margin);

    const origLeft = initialValues[leftIndex];
    const origRight = initialValues[rightIndex];
    const span = origRight - origLeft;

    const minLeft = leftIndex > 0 ? initialValues[leftIndex - 1] + margin : effMin;
    const maxRight = rightIndex < initialValues.length - 1 ? initialValues[rightIndex + 1] - margin : effMax;
    const maxLeft = Math.max(minLeft, maxRight - span);

    const origLeftPct = valueToPercent(origLeft, opts.min, opts.max, opts.rangeConfig, opts.options);
    const rawTargetLeft = percentToValue(
        origLeftPct + deltaPercent,
        opts.min,
        opts.max,
        opts.rangeConfig,
        opts.options,
    );

    const clampedLeft = clamp(rawTargetLeft, minLeft, maxLeft);
    let snappedLeft = snapValue(
        clampedLeft,
        opts.min,
        opts.max,
        opts.step,
        opts.rangeConfig,
        Boolean(opts.snap),
        opts.options,
    );
    snappedLeft = clamp(snappedLeft, minLeft, maxLeft);

    const decimals = Math.max(countDecimals(opts.step), countDecimals(origLeft), countDecimals(origRight));
    let snappedRight = roundPrecision(snappedLeft + span, decimals);

    if (snappedRight > maxRight) {
        snappedRight = maxRight;
        snappedLeft = roundPrecision(Math.max(minLeft, snappedRight - span), decimals);
    }

    const next = [...initialValues];
    next[leftIndex] = snappedLeft;
    next[rightIndex] = snappedRight;
    return next;
}

/**
 * Applies soft-limit bounce-back clamping on pointer release.
 */
export function applySoftLimits(
    values: number[],
    softLimits: [number, number] | null,
    step: number,
    min: number,
    max: number,
    rangeConfig?: SliderRangeConfig | null,
    snap = false,
    options?: Array<string | number> | null,
): number[] {
    if (!softLimits || softLimits.length < 2) return [...values];
    const softMin = Math.min(softLimits[0], softLimits[1]);
    const softMax = Math.max(softLimits[0], softLimits[1]);

    return values.map((val) => {
        if (val < softMin) {
            return snapValue(softMin, min, max, step, rangeConfig, snap, options);
        }
        if (val > softMax) {
            return snapValue(softMax, min, max, step, rangeConfig, snap, options);
        }
        return val;
    });
}

/**
 * Resolves connect flags for `N` handles (`N + 1` track segments).
 */
export function resolveConnectFlags(
    handleCount: number,
    connect: boolean | 'lower' | 'upper' | boolean[],
): boolean[] {
    const segCount = handleCount + 1;
    if (Array.isArray(connect)) {
        const result: boolean[] = [];
        for (let i = 0; i < segCount; i++) {
            result.push(Boolean(connect[i]));
        }
        return result;
    }

    const result = new Array<boolean>(segCount).fill(false);
    if (connect === false) return result;
    if (connect === 'lower') {
        result[0] = true;
        return result;
    }
    if (connect === 'upper') {
        result[segCount - 1] = true;
        return result;
    }
    // connect === true
    if (handleCount === 1) {
        result[0] = true;
    } else {
        for (let i = 1; i < segCount - 1; i++) {
            result[i] = true;
        }
    }
    return result;
}

/**
 * Computes connect bar segment geometry `[startPercent, sizePercent]` for each track segment.
 */
export function computeConnectSegments(
    percentages: number[],
    connect: boolean | 'lower' | 'upper' | boolean[],
    connectColors: string[],
    behaviours: SliderBehaviourFlag[],
    connectFromCenter = false,
    originPercent = 50,
): SliderConnectSegment[] {
    const count = percentages.length;
    const flags = resolveConnectFlags(count, connect);
    const hasDrag = behaviours.includes('drag') || behaviours.includes('drag-fixed');
    const segments: SliderConnectSegment[] = [];

    for (let i = 0; i <= count; i++) {
        let startPct = 0;
        let endPct = 0;

        if (connectFromCenter && count === 1 && i === 0) {
            startPct = Math.min(originPercent, percentages[0]);
            endPct = Math.max(originPercent, percentages[0]);
        } else if (i === 0) {
            startPct = 0;
            endPct = count > 0 ? percentages[0] : 0;
        } else if (i === count) {
            startPct = count > 0 ? percentages[count - 1] : 0;
            endPct = 100;
        } else {
            const a = percentages[i - 1];
            const b = percentages[i];
            startPct = Math.min(a, b);
            endPct = Math.max(a, b);
        }

        const connected = connectFromCenter && count === 1 ? i === 0 : flags[i];
        const isBetweenHandles = i > 0 && i < count;
        const draggable = Boolean(connected && hasDrag && isBetweenHandles);

        segments.push({
            index: i,
            startPercent: roundPrecision(clamp(startPct, 0, 100), 4),
            sizePercent: roundPrecision(clamp(endPct - startPct, 0, 100), 4),
            connected,
            draggable,
            color: connectColors[i] || undefined,
        });
    }

    return segments;
}

/**
 * Formats a numeric slider value via custom `format`, discrete `options`, or precision-safe stringification.
 */
export function formatSliderValue(
    value: number,
    format?: SliderFormat | null,
    options?: Array<string | number> | null,
    step = 1,
): string {
    if (options && options.length > 0) {
        const idx = Math.round(clamp(value, 0, options.length - 1));
        const opt = options[idx];
        if (format && typeof opt === 'number') {
            return format.to(opt);
        }
        return opt !== undefined ? String(opt) : '';
    }

    if (format) {
        return format.to(value);
    }

    const decimals = step > 0 ? countDecimals(step) : 2;
    return String(roundPrecision(value, Math.max(decimals, countDecimals(value))));
}

/**
 * Parses a numeric or formatted string input back into a domain number.
 */
export function parseSliderValueInput(
    input: number | string,
    format?: SliderFormat | null,
    options?: Array<string | number> | null,
): number | null {
    if (options && options.length > 0) {
        if (typeof input === 'string') {
            const strIdx = options.findIndex((o) => String(o) === input.trim());
            if (strIdx !== -1) return strIdx;
        }
        if (typeof input === 'number' && Number.isFinite(input)) {
            if (input >= 0 && input < options.length && Number.isInteger(input)) {
                return input;
            }
            const numIdx = options.findIndex((o) => o === input);
            if (numIdx !== -1) return numIdx;
            return clamp(Math.round(input), 0, options.length - 1);
        }
        const parsedNum = Number(input);
        if (Number.isFinite(parsedNum)) {
            const numIdx = options.findIndex((o) => o === parsedNum);
            if (numIdx !== -1) return numIdx;
            return clamp(Math.round(parsedNum), 0, options.length - 1);
        }
        return null;
    }

    if (typeof input === 'number') {
        return Number.isFinite(input) ? input : null;
    }

    if (format?.from) {
        const parsed = format.from(input);
        if (Number.isFinite(parsed)) return parsed;
    }

    const numeric = parseFloat(String(input).trim());
    return Number.isFinite(numeric) ? numeric : null;
}

/**
 * Generates scale pip items according to the configured `SliderPipsConfig`.
 */
export function generatePips(config: SliderPipsConfig | null, opts: PipsOptions): SliderPipItem[] {
    if (!config || config.mode === 'none') return [];

    const { domainMin, domainMax, stops } = resolveDomainBounds(opts.min, opts.max, opts.rangeConfig, opts.options);
    const pipFormat = config.format ?? opts.format ?? null;
    const density = config.density !== undefined && config.density > 0 ? config.density : 4;

    // Candidate entries: { value, percent, type: 0 | 1 | 2 }
    const candidates: Array<{ value: number; percent: number; type: 0 | 1 | 2 }> = [];

    const addCandidate = (value: number, percent: number, type: 0 | 1 | 2) => {
        candidates.push({
            value,
            percent: roundPrecision(clamp(percent, 0, 100), 4),
            type,
        });
    };

    if (opts.options && opts.options.length > 0 && (config.mode === 'steps' || config.mode === 'range')) {
        for (let i = 0; i < opts.options.length; i++) {
            const pct = valueToPercent(i, opts.min, opts.max, opts.rangeConfig, opts.options);
            addCandidate(i, pct, 1);
        }
    } else if (config.mode === 'range') {
        if (stops && stops.length >= 2) {
            for (let i = 0; i < stops.length; i++) {
                const a = stops[i];
                addCandidate(a.value, a.percent, 1);
                if (i < stops.length - 1 && config.density !== undefined && config.density > 0) {
                    const b = stops[i + 1];
                    for (let p = a.percent + density; p < b.percent - 0.001; p += density) {
                        const rawVal = percentToValue(p, opts.min, opts.max, opts.rangeConfig, opts.options);
                        const val = config.stepped
                            ? snapValue(rawVal, opts.min, opts.max, opts.step, opts.rangeConfig, false, opts.options)
                            : roundPrecision(rawVal, 4);
                        addCandidate(val, p, 0);
                    }
                }
            }
        } else {
            addCandidate(domainMin, 0, 1);
            if (config.density !== undefined && config.density > 0) {
                for (let p = density; p < 100 - 0.001; p += density) {
                    const rawVal = percentToValue(p, opts.min, opts.max, null, opts.options);
                    const val = config.stepped
                        ? snapValue(rawVal, opts.min, opts.max, opts.step, null, false, opts.options)
                        : roundPrecision(rawVal, 4);
                    addCandidate(val, p, 0);
                }
            }
            addCandidate(domainMax, 100, 1);
        }
    } else if (config.mode === 'steps') {
        if (stops && stops.length >= 2) {
            for (let i = 0; i < stops.length; i++) {
                const a = stops[i];
                addCandidate(a.value, a.percent, 1);
                if (i < stops.length - 1) {
                    const b = stops[i + 1];
                    const segStep = a.step !== undefined ? a.step : opts.step;
                    if (segStep > 0) {
                        let lastPct = a.percent;
                        const maxTicks = 500;
                        let count = 0;
                        for (let v = a.value + segStep; v < b.value - 1e-9 && count < maxTicks; v += segStep) {
                            count++;
                            const pct = valueToPercent(v, opts.min, opts.max, opts.rangeConfig, opts.options);
                            if (pct - lastPct >= density && b.percent - pct >= density * 0.5) {
                                addCandidate(roundPrecision(v, 6), pct, 2);
                                lastPct = pct;
                            }
                        }
                    }
                }
            }
        } else if (opts.step > 0) {
            const totalSteps = Math.round((domainMax - domainMin) / opts.step);
            if (totalSteps <= 12) {
                for (let i = 0; i <= totalSteps; i++) {
                    const val = roundPrecision(clamp(domainMin + i * opts.step, domainMin, domainMax), countDecimals(opts.step));
                    const pct = valueToPercent(val, opts.min, opts.max, null, opts.options);
                    addCandidate(val, pct, i === 0 || i === totalSteps ? 1 : 2);
                }
            } else {
                addCandidate(domainMin, 0, 1);
                let lastPct = 0;
                for (let i = 1; i < totalSteps && i < 1000; i++) {
                    const val = roundPrecision(domainMin + i * opts.step, countDecimals(opts.step));
                    const pct = valueToPercent(val, opts.min, opts.max, null, opts.options);
                    if (pct - lastPct >= density && 100 - pct >= density * 0.5) {
                        addCandidate(val, pct, 2);
                        lastPct = pct;
                    }
                }
                addCandidate(domainMax, 100, 1);
            }
        } else {
            addCandidate(domainMin, 0, 1);
            addCandidate(domainMax, 100, 1);
        }
    } else if (config.mode === 'positions') {
        const positions = config.values ?? [0, 25, 50, 75, 100];
        for (const rawPct of positions) {
            const pct = clamp(rawPct, 0, 100);
            const rawVal = percentToValue(pct, opts.min, opts.max, opts.rangeConfig, opts.options);
            const val = config.stepped
                ? snapValue(rawVal, opts.min, opts.max, opts.step, opts.rangeConfig, false, opts.options)
                : roundPrecision(rawVal, 4);
            const finalPct = config.stepped
                ? valueToPercent(val, opts.min, opts.max, opts.rangeConfig, opts.options)
                : pct;
            addCandidate(val, finalPct, 1);
        }
    } else if (config.mode === 'count') {
        const count = Math.max(2, Math.floor(config.values?.[0] ?? 5));
        for (let i = 0; i < count; i++) {
            const pct = (i / (count - 1)) * 100;
            const rawVal = percentToValue(pct, opts.min, opts.max, opts.rangeConfig, opts.options);
            const val = config.stepped
                ? snapValue(rawVal, opts.min, opts.max, opts.step, opts.rangeConfig, false, opts.options)
                : roundPrecision(rawVal, 4);
            const finalPct = config.stepped
                ? valueToPercent(val, opts.min, opts.max, opts.rangeConfig, opts.options)
                : pct;
            addCandidate(val, finalPct, 1);
        }
    } else if (config.mode === 'values') {
        const vals = config.values ?? [];
        for (const rawVal of vals) {
            const val = config.stepped
                ? snapValue(rawVal, opts.min, opts.max, opts.step, opts.rangeConfig, false, opts.options)
                : rawVal;
            const pct = valueToPercent(val, opts.min, opts.max, opts.rangeConfig, opts.options);
            addCandidate(val, pct, 1);
        }
    }

    // Deduplicate by percent while keeping higher-priority pip type (1 > 2 > 0)
    const deduped = new Map<number, { value: number; percent: number; type: 0 | 1 | 2 }>();
    for (const c of candidates) {
        const key = Math.round(c.percent * 1000);
        const existing = deduped.get(key);
        if (!existing || (c.type === 1 && existing.type !== 1) || (c.type === 2 && existing.type === 0)) {
            deduped.set(key, c);
        }
    }

    const sorted = Array.from(deduped.values()).sort((a, b) => a.percent - b.percent);
    const result: SliderPipItem[] = [];

    for (const item of sorted) {
        const filteredType = config.filter ? config.filter(item.value, item.type) : item.type;
        if (filteredType === -1) continue;

        let size: 'none' | 'small' | 'large';
        if (filteredType === 1) {
            size = 'large';
        } else if (filteredType === 2) {
            size = 'small';
        } else {
            size = 'small';
        }

        const label =
            filteredType === 0
                ? ''
                : formatSliderValue(item.value, pipFormat, opts.options, opts.step);

        result.push({
            value: item.value,
            percent: item.percent,
            label,
            size: filteredType === 0 ? 'small' : size,
        });
    }

    return result;
}

/**
 * Resolves whether a tooltip for a given handle is configured, visible, and what text it displays.
 */
function resolveSingleTooltip(
    index: number,
    value: number,
    defaultFormatted: string,
    tooltips: SliderTooltipOption,
    isActive: boolean,
    isHovered: boolean,
): { visible: boolean; text: string; mode: 'off' | 'always' | 'active' } {
    const opt = Array.isArray(tooltips) ? (tooltips[index] ?? false) : tooltips;

    if (opt === false || opt === undefined || opt === null) {
        return { visible: false, text: '', mode: 'off' };
    }
    if (opt === true) {
        return { visible: true, text: defaultFormatted, mode: 'always' };
    }
    if (opt === 'active') {
        return { visible: isActive || isHovered, text: defaultFormatted, mode: 'active' };
    }
    if (typeof opt === 'object' && typeof opt.to === 'function') {
        return { visible: true, text: opt.to(value), mode: 'always' };
    }
    return { visible: false, text: '', mode: 'off' };
}

/**
 * Computes tooltip clusters and per-handle render instructions, merging adjacent tooltips within `mergeThreshold`%.
 */
export function computeTooltipClusters(opts: TooltipClusterOptions): {
    clusters: SliderTooltipCluster[];
    perHandle: HandleTooltipRenderState[];
} {
    const count = opts.percentages.length;
    const perHandle: HandleTooltipRenderState[] = Array.from({ length: count }, () => ({
        visible: false,
        text: '',
        isMerged: false,
        isHidden: true,
        deltaPercent: 0,
    }));

    if (count === 0) {
        return { clusters: [], perHandle };
    }

    const singleStates = opts.percentages.map((pct, i) => {
        const isActive = opts.activeHandleIndex === i && (opts.isDragging || opts.activeHandleIndex === i);
        const isHovered = opts.hoveredHandleIndex === i;
        const resolved = resolveSingleTooltip(
            i,
            opts.values[i] ?? 0,
            opts.formatted[i] ?? '',
            opts.tooltips,
            isActive,
            isHovered,
        );
        return {
            index: i,
            percent: pct,
            ...resolved,
        };
    });

    if (!opts.mergeTooltips || count < 2) {
        const clusters: SliderTooltipCluster[] = singleStates.map((s) => {
            const isHidden = s.mode === 'off';
            perHandle[s.index] = {
                visible: s.visible,
                text: s.text,
                isMerged: false,
                isHidden,
                deltaPercent: 0,
            };
            return {
                indices: [s.index],
                centerPercent: s.percent,
                text: s.text,
                visible: s.visible,
            };
        });
        return { clusters, perHandle };
    }

    // Group adjacent handles sorted by percent within `mergeThreshold`
    const sorted = [...singleStates].sort((a, b) => a.percent - b.percent);
    const groups: Array<typeof singleStates> = [];

    for (const item of sorted) {
        if (item.mode === 'off') {
            groups.push([item]);
            continue;
        }
        const lastGroup = groups[groups.length - 1];
        if (
            lastGroup &&
            lastGroup[0].mode !== 'off' &&
            Math.abs(item.percent - lastGroup[lastGroup.length - 1].percent) <= opts.mergeThreshold
        ) {
            lastGroup.push(item);
        } else {
            groups.push([item]);
        }
    }

    const clusters: SliderTooltipCluster[] = [];

    for (const group of groups) {
        if (group.length === 1) {
            const s = group[0];
            const isHidden = s.mode === 'off';
            perHandle[s.index] = {
                visible: s.visible,
                text: s.text,
                isMerged: false,
                isHidden,
                deltaPercent: 0,
            };
            clusters.push({
                indices: [s.index],
                centerPercent: s.percent,
                text: s.text,
                visible: s.visible,
            });
            continue;
        }

        const minPct = group[0].percent;
        const maxPct = group[group.length - 1].percent;
        const centerPercent = roundPrecision((minPct + maxPct) / 2, 4);
        const text = group.map((g) => g.text).join(opts.mergeSeparator);
        const visible = group.some((g) => g.visible);

        const primary = group[0];
        perHandle[primary.index] = {
            visible,
            text,
            isMerged: true,
            isHidden: false,
            deltaPercent: roundPrecision(centerPercent - primary.percent, 4),
        };

        for (let k = 1; k < group.length; k++) {
            const follower = group[k];
            perHandle[follower.index] = {
                visible: false,
                text: '',
                isMerged: false,
                isHidden: true,
                deltaPercent: 0,
            };
        }

        clusters.push({
            indices: group.map((g) => g.index),
            centerPercent,
            text,
            visible,
        });
    }

    return { clusters, perHandle };
}
