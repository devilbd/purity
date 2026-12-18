import { Component, ViewChild, effect, inject, signal } from '@purity/core';
import './grid-layout-sample.component.scss';
import '@components/grid-layout/grid-layout.component';
import '@components/slider/slider.component';
import '@components/switch-button/switch-button.component';
import '@widgets/analogue-clock/analogue-clock.component';
import {
    GridLayoutComponent,
    GridLayoutHubService,
    type GridHeaderPosition,
    type GridLayoutConfig,
} from '@components/grid-layout/grid-layout.component';

const STORAGE_KEY = 'purity-grid-layout-sample-v1';

type PresetKey = 'ide' | 'analytics' | 'splitters';

const HEADER_POSITIONS: GridHeaderPosition[] = ['top', 'bottom', 'left', 'right'];

@Component({
    selector: 'grid-layout-sample',
    templateUrl: './grid-layout-sample.component.html',
})
export class GridLayoutSampleComponent {
    private readonly hub = inject(GridLayoutHubService);

    @ViewChild('#sample-grid-layout')
    public gridLayout?: GridLayoutComponent | null;

    @ViewChild('#palette-scratchpad')
    private paletteScratchpadEl?: HTMLElement | null;

    @ViewChild('#palette-clock')
    private paletteClockEl?: HTMLElement | null;

    @ViewChild('#palette-slider')
    private paletteSliderEl?: HTMLElement | null;

    @ViewChild('#palette-switch')
    private paletteSwitchEl?: HTMLElement | null;

    public activePreset = signal<PresetKey>('ide');
    public headersEnabled = signal<boolean>(true);
    public headerPosition = signal<GridHeaderPosition>('top');
    public isResizableContainer = signal<boolean>(false);
    public showJsonDrawer = signal<boolean>(false);
    public statusMessage = signal<string>('Ready. Drag tabs, splitters, or palette widgets.');
    public jsonPreviewText = signal<string>('');
    public telemetryLog = signal<string[]>([
        '[hub] GridLayoutHubService connected',
    ]);

    public stackCount = signal<number>(0);
    public panelCount = signal<number>(0);
    public popoutCount = signal<number>(0);
    public selectedLabel = signal<string>('none');

    private dragSourceHandles: Array<{ destroy: () => void }> = [];
    private unsubscribeHub: (() => void) | null = null;
    private unsubscribeTelemetryRefresh: (() => void) | null = null;
    private spawnCounter = 0;

    protected onInit(): void {
        const grid = this.gridLayout;
        if (!grid) return;

        effect(() => {
            this.stackCount.set(grid.stackCount());
            this.panelCount.set(grid.panelCount());
            this.popoutCount.set(grid.activePopouts().length);
            this.selectedLabel.set(grid.selectedItemId() ?? 'none');
        }, 'GridLayoutSample Telemetry Sync');

        this.registerSampleFactories(grid);

        grid.onStateChanged = (cfg) => {
            this.refreshJsonPreview(cfg);
            this.hub.emit('sample:layout', {
                stacks: grid.stackCount(),
                panels: grid.panelCount(),
            });
        };
        grid.onSelectionChanged = (node) => {
            this.statusMessage.set(node ? `Selected "${node.title}" (${node.id})` : 'Selection cleared');
        };
        grid.onMaximiseChanged = (stackId) => {
            this.statusMessage.set(stackId ? `Maximized stack ${stackId}` : 'Restored workspace');
        };
        grid.onPopout = (node, mode) => {
            this.appendTelemetry(`[popout:${mode}] ${node.title}`);
        };
        grid.onPopin = (node) => {
            this.appendTelemetry(`[popin] Restored ${node.title}`);
        };

        this.unsubscribeHub = this.hub.subscribe<Record<string, unknown>>('sample:scratchpad', (payload) => {
            this.appendTelemetry(`[scratchpad] ${String(payload.chars ?? 0)} chars updated`);
        });

        this.applyPreset('ide');
        this.bindPaletteDragSources(grid);
    }

    protected onDestroy(): void {
        for (const h of this.dragSourceHandles) {
            h.destroy();
        }
        this.dragSourceHandles = [];
        this.unsubscribeHub?.();
        this.unsubscribeHub = null;
        this.unsubscribeTelemetryRefresh?.();
        this.unsubscribeTelemetryRefresh = null;
    }

    public applyPreset(preset: PresetKey): void {
        const grid = this.gridLayout;
        if (!grid) return;
        this.activePreset.set(preset);

        const config = this.buildPresetConfig(preset);
        grid.loadLayout(config);
        this.headersEnabled.set(grid.settings().hasHeaders);
        this.headerPosition.set(grid.settings().headerPosition);
        this.refreshJsonPreview(grid.toConfig());
        this.statusMessage.set(`Loaded "${preset}" workspace preset.`);
    }

    public toggleHeaders(): void {
        const grid = this.gridLayout;
        if (!grid) return;
        const next = !this.headersEnabled();
        this.headersEnabled.set(next);
        grid.settings.update((s) => ({ ...s, hasHeaders: next }));
        this.statusMessage.set(next ? 'Stack headers enabled.' : 'Stack headers hidden (splitter-only mode).');
    }

    public cycleHeaderPosition(): void {
        const grid = this.gridLayout;
        if (!grid) return;
        const currIdx = HEADER_POSITIONS.indexOf(this.headerPosition());
        const nextPos = HEADER_POSITIONS[(currIdx + 1) % HEADER_POSITIONS.length];
        this.headerPosition.set(nextPos);
        grid.settings.update((s) => ({ ...s, headerPosition: nextPos }));
        this.statusMessage.set(`Header position set to "${nextPos}".`);
    }

    public toggleResizableContainer(): void {
        const grid = this.gridLayout;
        if (!grid) return;
        const next = !this.isResizableContainer();
        this.isResizableContainer.set(next);
        grid.resizableContainer.set(next);
        this.statusMessage.set(next ? 'Outer container resize handles enabled.' : 'Outer container resize disabled.');
    }

    public saveLayout(): void {
        const grid = this.gridLayout;
        if (!grid) return;
        const cfg = grid.toConfig();
        const minified = GridLayoutComponent.minifyConfig(cfg);
        try {
            globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(minified));
            this.statusMessage.set('Saved minified layout JSON to localStorage.');
            this.appendTelemetry('[storage] Saved minified layout');
        } catch {
            this.statusMessage.set('Unable to access localStorage.');
        }
        this.refreshJsonPreview(cfg);
    }

    public restoreLayout(): void {
        const grid = this.gridLayout;
        if (!grid) return;
        try {
            const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
            if (!raw) {
                this.statusMessage.set('No saved layout found in localStorage yet.');
                return;
            }
            const parsed = JSON.parse(raw) as Record<string, unknown>;
            const restored = GridLayoutComponent.unminifyConfig(parsed);
            grid.loadLayout(restored);
            this.headersEnabled.set(grid.settings().hasHeaders);
            this.headerPosition.set(grid.settings().headerPosition);
            this.refreshJsonPreview(grid.toConfig());
            this.statusMessage.set('Restored saved layout from localStorage.');
            this.appendTelemetry('[storage] Restored minified layout');
        } catch {
            this.statusMessage.set('Failed to parse saved layout.');
        }
    }

    public toggleJsonDrawer(): void {
        const next = !this.showJsonDrawer();
        this.showJsonDrawer.set(next);
        if (next && this.gridLayout) {
            this.refreshJsonPreview(this.gridLayout.toConfig());
        }
    }

    private registerSampleFactories(grid: GridLayoutComponent): void {
        grid.registerComponent('scratchpad', (container, state) => {
            const wrap = document.createElement('div');
            wrap.className = 'gl-panel-pad';

            const label = document.createElement('p');
            label.textContent = 'Stateful scratchpad — persists across splits, merges, and floating popouts.';

            const area = document.createElement('textarea');
            area.className = 'gl-scratchpad';
            area.value = String(state.text ?? 'Purity <grid-layout> preserves live DOM state!');
            area.oninput = () => {
                container.extendState({ text: area.value });
                this.hub.emit('sample:scratchpad', { chars: area.value.length });
            };

            wrap.append(label, area);
            return wrap;
        });

        grid.registerComponent('telemetry', () => {
            const wrap = document.createElement('div');
            wrap.className = 'gl-panel-pad';

            const heading = document.createElement('h4');
            heading.textContent = 'GridLayoutHubService Telemetry';

            const logList = document.createElement('div');
            logList.className = 'gl-telemetry-log';

            const renderLogs = () => {
                logList.innerHTML = '';
                for (const line of this.telemetryLog()) {
                    const row = document.createElement('div');
                    row.className = 'log-entry';
                    row.textContent = line;
                    logList.appendChild(row);
                }
            };
            renderLogs();

            this.unsubscribeTelemetryRefresh?.();
            this.unsubscribeTelemetryRefresh = this.hub.subscribe('sample:telemetry-refresh', renderLogs);
            wrap.append(heading, logList);
            return wrap;
        });

        grid.registerComponent('clock-widget', () => {
            const wrap = document.createElement('div');
            wrap.className = 'gl-widget-center';
            const clock = document.createElement('analogue-clock');
            clock.setAttribute('size', '155');
            wrap.appendChild(clock);
            return wrap;
        });

        grid.registerComponent('slider-widget', () => {
            const wrap = document.createElement('div');
            wrap.className = 'gl-panel-pad';
            const slider = document.createElement('slider-component');
            slider.setAttribute('label', 'Master Gain');
            slider.setAttribute('min', '0');
            slider.setAttribute('max', '100');
            slider.setAttribute('value', '68');
            slider.setAttribute('show-value', '');
            slider.setAttribute('tooltips', 'active');

            const sw = document.createElement('switch-button');
            sw.setAttribute('checked', 'true');
            sw.textContent = 'Enable DSP Limiter';

            wrap.append(slider, sw);
            return wrap;
        });
    }

    private bindPaletteDragSources(grid: GridLayoutComponent): void {
        const pairs: Array<[HTMLElement | null | undefined, () => GridLayoutConfig['content'][number]]> = [
            [
                this.paletteScratchpadEl,
                () => ({
                    type: 'component',
                    componentName: 'scratchpad',
                    title: `Notes #${++this.spawnCounter}`,
                    componentState: { text: `Spawned note #${this.spawnCounter}` },
                }),
            ],
            [
                this.paletteClockEl,
                () => ({
                    type: 'component',
                    componentName: 'clock-widget',
                    title: `Clock #${++this.spawnCounter}`,
                }),
            ],
            [
                this.paletteSliderEl,
                () => ({
                    type: 'component',
                    componentName: 'slider-widget',
                    title: `Controls #${++this.spawnCounter}`,
                }),
            ],
            [
                this.paletteSwitchEl,
                () => ({
                    type: 'component',
                    componentTag: 'switch-button',
                    title: `Switch #${++this.spawnCounter}`,
                    componentState: { checked: true },
                }),
            ],
        ];

        for (const [el, factory] of pairs) {
            if (el) {
                this.dragSourceHandles.push(grid.createDragSource(el, factory));
            }
        }
    }

    private buildPresetConfig(preset: PresetKey): GridLayoutConfig {
        if (preset === 'analytics') {
            return {
                settings: {
                    hasHeaders: true,
                    selectionEnabled: true,
                    reorderEnabled: true,
                    showPopoutIcon: true,
                    showMaximiseIcon: true,
                },
                content: [
                    {
                        type: 'row',
                        content: [
                            {
                                type: 'column',
                                width: 50,
                                content: [
                                    { type: 'component', componentName: 'clock-widget', title: 'World Clock', height: 50 },
                                    { type: 'component', componentName: 'slider-widget', title: 'Signal Controls', height: 50 },
                                ],
                            },
                            {
                                type: 'column',
                                width: 50,
                                content: [
                                    { type: 'component', componentName: 'scratchpad', title: 'Analysis Notes', height: 55 },
                                    { type: 'component', componentName: 'telemetry', title: 'Hub Telemetry', height: 45 },
                                ],
                            },
                        ],
                    },
                ],
            };
        }

        if (preset === 'splitters') {
            return {
                settings: {
                    hasHeaders: false,
                    reorderEnabled: false,
                    selectionEnabled: false,
                },
                content: [
                    {
                        type: 'row',
                        content: [
                            { type: 'component', componentName: 'clock-widget', title: 'Clock', width: 34 },
                            { type: 'component', componentName: 'scratchpad', title: 'Editor', width: 33 },
                            { type: 'component', componentName: 'slider-widget', title: 'Controls', width: 33 },
                        ],
                    },
                ],
            };
        }

        // Default 'ide' preset
        return {
            settings: {
                hasHeaders: true,
                headerPosition: 'top',
                reorderEnabled: true,
                selectionEnabled: true,
                showPopoutIcon: true,
                showMaximiseIcon: true,
                showCloseIcon: true,
                popoutMode: 'auto',
                middleClickClose: true,
            },
            content: [
                {
                    type: 'row',
                    content: [
                        {
                            type: 'stack',
                            width: 34,
                            activeItemIndex: 0,
                            content: [
                                {
                                    type: 'component',
                                    componentName: 'scratchpad',
                                    title: 'Scratchpad.md',
                                    isClosable: false,
                                    componentState: {
                                        text: 'Welcome to Purity <grid-layout>!\n\nTry dragging tabs, splitting panes, or popping out a floating window.',
                                    },
                                },
                                {
                                    type: 'component',
                                    componentName: 'telemetry',
                                    title: 'Hub Telemetry',
                                },
                            ],
                        },
                        {
                            type: 'column',
                            width: 66,
                            content: [
                                {
                                    type: 'component',
                                    componentName: 'clock-widget',
                                    title: 'World Clock',
                                    height: 55,
                                },
                                {
                                    type: 'component',
                                    componentName: 'slider-widget',
                                    title: 'DSP Controls',
                                    height: 45,
                                },
                            ],
                        },
                    ],
                },
            ],
        };
    }

    private appendTelemetry(entry: string): void {
        this.telemetryLog.update((prev) => [entry, ...prev].slice(0, 14));
        this.hub.emit('sample:telemetry-refresh', Date.now());
    }

    private refreshJsonPreview(config: GridLayoutConfig): void {
        const minified = GridLayoutComponent.minifyConfig(config);
        const fullStr = JSON.stringify(config, null, 2);
        const minStr = JSON.stringify(minified);
        this.jsonPreviewText.set(
            `// Full Config (${fullStr.length} bytes) | Minified (${minStr.length} bytes)\n` +
                `// Minified: ${minStr}\n\n${fullStr}`,
        );
    }
}
