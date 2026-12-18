import {
    Component,
    ViewChild,
    computed,
    effect,
    inject,
    signal,
    untrack,
    type Signal,
} from '@purity/core';
import { drag } from '@behaviors/draggable/draggable';
import { droppable } from '@behaviors/droppable/droppable';
import { resizable, type ResizableInstance } from '@behaviors/resizable/resizable';
import './grid-layout.component.scss';
import {
    DEFAULT_GRID_DIMENSIONS,
    DEFAULT_GRID_LABELS,
    DEFAULT_GRID_SETTINGS,
    addChildNode,
    computeLayoutGeometry,
    countNodesByType,
    createGridNodeId,
    findNodeById,
    findParentOf,
    getComponentsByName,
    getItemsByFilter,
    getItemsById,
    getItemsByType,
    insertItemAtDropTarget,
    minifyLayoutConfig,
    moveItemToDropTarget,
    normalizeLayoutConfig,
    removeNodeById,
    replaceNodeById,
    resolveDropZone,
    setActiveTabById,
    solveSplitterResize,
    toLayoutConfig,
    unminifyLayoutConfig,
    updateNodeTitle,
} from './grid-layout.engine';
import { GridLayoutHubService } from './grid-layout.hub.service';
import type {
    GridComponentContainer,
    GridComponentFactory,
    GridDropTarget,
    GridFloatingPopout,
    GridHeaderPosition,
    GridItemConfig,
    GridItemType,
    GridLayoutConfig,
    GridLayoutDimensions,
    GridLayoutLabels,
    GridLayoutNode,
    GridLayoutSettings,
    GridPopoutMode,
    GridRect,
    GridSplitterRect,
} from './grid-layout.types';

interface GridPanelHost {
    id: string;
    element: HTMLElement;
    container: GridComponentContainer;
    titleSignal: Signal<string>;
    widthSignal: Signal<number>;
    heightSignal: Signal<number>;
    isHiddenSignal: Signal<boolean>;
    state: Record<string, unknown>;
    lastWidth: number;
    lastHeight: number;
    lastHidden: boolean;
}

interface StackDomRecord {
    id: string;
    element: HTMLElement;
    headerEl: HTMLElement;
    tabsEl: HTMLElement;
    controlsEl: HTMLElement;
    overflowBtn: HTMLButtonElement;
    overflowCountEl: HTMLElement;
    popoutBtn: HTMLButtonElement;
    maximiseBtn: HTMLButtonElement;
    closeBtn: HTMLButtonElement;
    itemsEl: HTMLElement;
    tabs: Map<string, TabDomRecord>;
    headerDropHandle: { destroy: () => void };
    stackDropHandle: { destroy: () => void };
    headerDragHandle: { destroy: () => void };
}

interface TabDomRecord {
    id: string;
    element: HTMLElement;
    titleEl: HTMLElement;
    closeBtn: HTMLButtonElement;
    dragHandle: { destroy: () => void };
}

interface SplitterDomRecord {
    id: string;
    element: HTMLElement;
    grabEl: HTMLElement;
    meta: GridSplitterRect;
    dragHandle: { destroy: () => void };
}

interface FloatingDomRecord {
    popoutId: string;
    element: HTMLElement;
    headerEl: HTMLElement;
    titleEl: HTMLElement;
    bodyEl: HTMLElement;
    dragHandle: { destroy: () => void };
    resizeHandle: ResizableInstance;
}

interface ActiveDragSession {
    kind: 'tab' | 'stack' | 'external';
    itemId?: string;
    stackId?: string;
    title: string;
    sourceEl: HTMLElement;
    externalConfig?: GridItemConfig;
}

function parseBoolAttr(raw: string | null): boolean | null {
    if (raw === null) return null;
    const trimmed = raw.trim().toLowerCase();
    if (trimmed === '' || trimmed === 'true' || trimmed === '1') return true;
    if (trimmed === 'false' || trimmed === '0' || trimmed === 'null') return false;
    return true;
}

function parseNumAttr(raw: string | null): number | undefined {
    if (raw === null) return undefined;
    const n = Number(raw);
    return Number.isFinite(n) ? n : undefined;
}

@Component({
    selector: 'grid-layout',
    templateUrl: './grid-layout.component.html',
})
export class GridLayoutComponent {
    private readonly hub = inject(GridLayoutHubService);

    // Core Reactive Signals
    public root = signal<GridLayoutNode | null>(null);
    public settings = signal<Required<GridLayoutSettings>>({ ...DEFAULT_GRID_SETTINGS });
    public dimensions = signal<Required<GridLayoutDimensions>>({ ...DEFAULT_GRID_DIMENSIONS });
    public labels = signal<Required<GridLayoutLabels>>({ ...DEFAULT_GRID_LABELS });
    public maximizedStackId = signal<string | null>(null);
    public selectedItemId = signal<string | null>(null);
    public isDragging = signal<boolean>(false);
    public isResizingSplitter = signal<boolean>(false);
    public resizableContainer = signal<boolean>(false);
    public stateChangedVersion = signal<number>(0);
    public stageSize = signal<{ width: number; height: number }>({ width: 800, height: 500 });
    public overflowStackId = signal<string | null>(null);
    public activePopouts = signal<GridFloatingPopout[]>([]);

    // Computed Signals
    public isMaximized = computed<boolean>(() => this.maximizedStackId() !== null);
    public panelCount = computed<number>(() => countNodesByType(this.root(), 'component'));
    public stackCount = computed<number>(() => countNodesByType(this.root(), 'stack'));
    public layoutConfig = computed<GridLayoutConfig>(() =>
        toLayoutConfig(this.root(), this.settings(), this.dimensions(), this.labels()),
    );

    // Lifecycle & Interaction Callbacks
    public onInitialised?: () => void;
    public onStateChanged?: (config: GridLayoutConfig) => void;
    public onItemCreated?: (node: GridLayoutNode) => void;
    public onItemDestroyed?: (node: GridLayoutNode) => void;
    public onActiveItemChanged?: (stackId: string, item: GridLayoutNode) => void;
    public onSelectionChanged?: (item: GridLayoutNode | null) => void;
    public onMaximiseChanged?: (stackId: string | null) => void;
    public onTitleChanged?: (itemId: string, title: string) => void;
    public onPopout?: (item: GridLayoutNode, mode: 'floating' | 'window') => void;
    public onPopin?: (item: GridLayoutNode) => void;

    // ViewChild DOM Layer References (Zero querySelector calls)
    @ViewChild('.gl-stage')
    private stageEl?: HTMLElement | null;

    @ViewChild('.gl-declarative-slot')
    private declarativeSlotEl?: HTMLElement | null;

    @ViewChild('.gl-tree-host')
    private treeHostEl?: HTMLElement | null;

    @ViewChild('.gl-drop-indicator')
    private dropIndicatorEl?: HTMLElement | null;

    @ViewChild('.gl-drag-proxy')
    private dragProxyEl?: HTMLElement | null;

    @ViewChild('.gl-drag-proxy-title')
    private dragProxyTitleEl?: HTMLElement | null;

    @ViewChild('.gl-floating-layer')
    private floatingLayerEl?: HTMLElement | null;

    @ViewChild('.gl-overflow-portal')
    private overflowPortalEl?: HTMLElement | null;

    @ViewChild('.gl-empty-state')
    private emptyStateEl?: HTMLElement | null;

    // Internal Registries & Behavior Handles
    private hostEl: HTMLElement | null = null;
    private readonly instanceId = createGridNodeId('grid');
    private readonly componentFactories = new Map<string, GridComponentFactory>();
    private readonly panelHosts = new Map<string, GridPanelHost>();
    private readonly declarativePanels = new Map<string, HTMLElement>();
    private readonly stackDomMap = new Map<string, StackDomRecord>();
    private readonly splitterDomMap = new Map<string, SplitterDomRecord>();
    private readonly floatingDomMap = new Map<string, FloatingDomRecord>();
    private readonly dragSources = new Set<{ destroy: () => void }>();
    private readonly openedPopoutWindows = new Map<string, Window>();

    private tabPlaceholderEl: HTMLElement | null = null;
    private stageDropHandle: { destroy: () => void } | null = null;
    private containerResizeHandle: ResizableInstance | null = null;
    private resizeObserver: ResizeObserver | null = null;
    private unsubscribePopinHub: (() => void) | null = null;

    private activeDragSession: ActiveDragSession | null = null;
    private activeDropTarget: GridDropTarget | null = null;
    private explicitSizeOverride: { width: number; height: number } | null = null;
    private lastGeometry = computeLayoutGeometry(null, 800, 500);
    private isInitialised = false;

    public static minifyConfig(config: GridLayoutConfig): Record<string, unknown> {
        return minifyLayoutConfig(config);
    }

    public static unminifyConfig(minified: Record<string, unknown>): GridLayoutConfig {
        return unminifyLayoutConfig(minified);
    }

    protected onInit(): void {
        this.hostEl = this as unknown as HTMLElement;

        untrack(() => {
            this.ingestHostAttributes();
            this.ingestDeclarativePanels();
            this.measureStageSize();
        });

        if (this.root() === null && typeof queueMicrotask === 'function') {
            queueMicrotask(() => {
                if (this.hostEl?.isConnected && this.root() === null) {
                    this.ingestDeclarativePanels();
                }
            });
        }

        this.setupStageDropTarget();
        this.setupResizeObserver();

        this.unsubscribePopinHub = this.hub.subscribe<{ popoutId: string }>(
            'grid:popin-request',
            (payload) => {
                if (payload?.popoutId) {
                    this.popinItem(payload.popoutId);
                }
            },
        );

        // 1. Host class & CSS variable synchronization
        effect(() => {
            const host = this.hostEl;
            if (!host || !host.classList) return;

            const dragging = this.isDragging();
            const resizing = this.isResizingSplitter();
            const hasMax = this.isMaximized();
            const cfgSettings = this.settings();
            const dims = this.dimensions();
            const allowResize = this.resizableContainer();

            untrack(() => {
                host.classList.toggle('gl-dragging', dragging);
                host.classList.toggle('gl-resizing', resizing);
                host.classList.toggle('gl-has-maximized', hasMax);
                host.classList.toggle('gl-no-headers', cfgSettings.hasHeaders === false);
                host.classList.toggle('gl-resizable-container', allowResize);

                host.style.setProperty('--gl-border-width', `${dims.borderWidth}px`);
                host.style.setProperty('--gl-grab-width', `${dims.borderGrabWidth}px`);
                host.style.setProperty('--gl-header-height', `${dims.headerHeight}px`);
            });
        }, 'GridLayout Host State');

        // 2. Toggle Purity resizable() on outer container
        effect(() => {
            const allow = this.resizableContainer();
            untrack(() => {
                this.syncResizableContainer(allow);
            });
        }, 'GridLayout Resizable Container');

        // 3. Core Tree & Geometry DOM Reconciler (preserves live panelHosts across mutations)
        effect(() => {
            const rootNode = this.root();
            const dims = this.dimensions();
            const cfgSettings = this.settings();
            const maxId = this.maximizedStackId();
            const selectedId = this.selectedItemId();
            const size = this.stageSize();

            untrack(() => {
                this.reconcileTreeDom(rootNode, size.width, size.height, dims, cfgSettings, maxId, selectedId);
            });
        }, 'GridLayout Tree Reconciler');

        // 4. Overflow Portal Reconciler
        effect(() => {
            const stackId = this.overflowStackId();
            const rootNode = this.root();
            untrack(() => {
                this.renderOverflowPortal(stackId, rootNode);
            });
        }, 'GridLayout Overflow Portal');

        // 5. Floating Popout Windows Reconciler
        effect(() => {
            const popouts = this.activePopouts();
            untrack(() => {
                this.reconcileFloatingPopouts(popouts);
            });
        }, 'GridLayout Floating Popouts');

        this.isInitialised = true;
        this.onInitialised?.();
    }

    protected onDestroy(): void {
        this.cleanupAllResources();
    }

    public disconnectedCallback(): void {
        this.cleanupAllResources();
    }

    private cleanupAllResources(): void {
        this.resizeObserver?.disconnect();
        this.resizeObserver = null;

        this.stageDropHandle?.destroy();
        this.stageDropHandle = null;

        this.containerResizeHandle?.destroy();
        this.containerResizeHandle = null;

        this.unsubscribePopinHub?.();
        this.unsubscribePopinHub = null;

        for (const ds of this.dragSources) {
            ds.destroy();
        }
        this.dragSources.clear();

        for (const stackRec of this.stackDomMap.values()) {
            this.destroyStackDomRecord(stackRec);
        }
        this.stackDomMap.clear();

        for (const splitRec of this.splitterDomMap.values()) {
            splitRec.dragHandle.destroy();
            splitRec.element.remove();
        }
        this.splitterDomMap.clear();

        for (const floatRec of this.floatingDomMap.values()) {
            floatRec.dragHandle.destroy();
            floatRec.resizeHandle.destroy();
            floatRec.element.remove();
        }
        this.floatingDomMap.clear();

        for (const host of this.panelHosts.values()) {
            host.container.onDestroy?.();
            host.element.remove();
        }
        this.panelHosts.clear();

        if (this.settings().closePopoutsOnUnload) {
            for (const [popoutId, win] of this.openedPopoutWindows.entries()) {
                try {
                    if (win && !win.closed) {
                        win.close();
                    }
                } catch {}
                this.hub.unregisterPopout(popoutId);
            }
        }
        this.openedPopoutWindows.clear();
        this.hideDragVisuals();
    }

    // =========================================================================
    // Public API
    // =========================================================================

    public registerComponent(name: string, factory: GridComponentFactory): void {
        this.componentFactories.set(name, factory);
        // Upgrade any already-mounted matching hosts that had fallback content
        if (this.root()) {
            untrack(() => {
                const matching = getComponentsByName(this.root(), name);
                for (const node of matching) {
                    const existing = this.panelHosts.get(node.id);
                    if (existing && existing.element.dataset.glFallback === 'true') {
                        existing.element.innerHTML = '';
                        delete existing.element.dataset.glFallback;
                        this.populateHostFromFactory(existing, node, factory);
                    }
                }
            });
        }
    }

    public unregisterComponent(name: string): void {
        this.componentFactories.delete(name);
    }

    public loadLayout(config: GridLayoutConfig): void {
        const currentPopouts = this.activePopouts();
        for (const pop of currentPopouts) {
            this.hub.unregisterPopout(pop.popoutId);
        }
        if (currentPopouts.length > 0) {
            this.activePopouts.set([]);
        }

        if (config.settings) {
            this.settings.set({ ...DEFAULT_GRID_SETTINGS, ...config.settings });
        }
        if (config.dimensions) {
            this.dimensions.set({ ...DEFAULT_GRID_DIMENSIONS, ...config.dimensions });
        }
        if (config.labels) {
            this.labels.set({ ...DEFAULT_GRID_LABELS, ...config.labels });
        }

        const nextRoot = normalizeLayoutConfig(config);
        const nextIds = new Set(getItemsByType(nextRoot, 'component').map((n) => n.id));
        for (const [id, host] of Array.from(this.panelHosts.entries())) {
            if (!nextIds.has(id)) {
                host.container.onClose?.();
                host.container.onDestroy?.();
                host.element.remove();
                this.panelHosts.delete(id);
            }
        }

        this.maximizedStackId.set(null);
        this.selectedItemId.set(null);
        this.overflowStackId.set(null);
        this.root.set(nextRoot);
        this.notifyStateChanged();
    }

    public toConfig(): GridLayoutConfig {
        return toLayoutConfig(this.root(), this.settings(), this.dimensions(), this.labels());
    }

    public addItem(
        itemConfig: GridItemConfig,
        targetParentId?: string,
        index?: number,
    ): GridLayoutNode | null {
        const { root: nextRoot, inserted } = addChildNode(
            this.root(),
            itemConfig,
            targetParentId,
            index,
        );
        if (!inserted) return null;
        this.root.set(nextRoot);
        this.notifyStateChanged();
        return inserted;
    }

    public removeItem(itemId: string): boolean {
        const currentRoot = this.root();
        if (!currentRoot) return false;

        const targetNode = findNodeById(currentRoot, itemId);
        if (!targetNode) return false;

        const removedComponents =
            targetNode.type === 'component'
                ? [targetNode]
                : getItemsByType(targetNode, 'component');

        const { root: nextRoot, removed } = removeNodeById(currentRoot, itemId);
        if (!removed) return false;

        if (this.maximizedStackId() === itemId || (targetNode.type === 'component' && !findNodeById(nextRoot, this.maximizedStackId() ?? ''))) {
            if (this.maximizedStackId() && !findNodeById(nextRoot, this.maximizedStackId()!)) {
                this.maximizedStackId.set(null);
                this.onMaximiseChanged?.(null);
            }
        }
        if (this.selectedItemId() === itemId) {
            this.selectedItemId.set(null);
            this.onSelectionChanged?.(null);
        }
        this.overflowStackId.set(null);

        for (const comp of removedComponents) {
            this.destroyPanelHost(comp);
        }

        this.root.set(nextRoot);
        this.notifyStateChanged();
        return true;
    }

    public replaceItem(oldItemId: string, newConfig: GridItemConfig): GridLayoutNode | null {
        const currentRoot = this.root();
        if (!currentRoot) return null;

        const oldNode = findNodeById(currentRoot, oldItemId);
        const oldComponents = oldNode
            ? oldNode.type === 'component'
                ? [oldNode]
                : getItemsByType(oldNode, 'component')
            : [];

        const { root: nextRoot, inserted } = replaceNodeById(currentRoot, oldItemId, newConfig);
        if (!inserted) return null;

        for (const comp of oldComponents) {
            this.destroyPanelHost(comp);
        }

        this.root.set(nextRoot);
        this.notifyStateChanged();
        return inserted;
    }

    public moveItem(itemId: string, target: GridDropTarget): boolean {
        const currentRoot = this.root();
        if (!currentRoot) return false;

        const nextRoot = moveItemToDropTarget(currentRoot, itemId, target);
        if (!nextRoot) return false;

        if (this.maximizedStackId() && !findNodeById(nextRoot, this.maximizedStackId()!)) {
            this.maximizedStackId.set(null);
            this.onMaximiseChanged?.(null);
        }
        this.overflowStackId.set(null);
        this.root.set(nextRoot);
        this.notifyStateChanged();
        return true;
    }

    public setActiveItem(itemId: string): boolean {
        const currentRoot = this.root();
        if (!currentRoot) return false;

        const result = setActiveTabById(currentRoot, itemId);
        if (!result) return false;

        this.overflowStackId.set(null);
        this.root.set(result.root);
        this.onActiveItemChanged?.(result.stackId, result.item);
        if (this.settings().selectionEnabled) {
            this.selectItem(itemId);
        }
        this.notifyStateChanged();
        return true;
    }

    public toggleMaximize(stackId?: string): void {
        const currentMax = this.maximizedStackId();
        if (currentMax && (!stackId || currentMax === stackId)) {
            this.maximizedStackId.set(null);
            this.onMaximiseChanged?.(null);
            return;
        }

        const currentRoot = this.root();
        if (!currentRoot) return;
        const targetId = stackId ?? getItemsByType(currentRoot, 'stack')[0]?.id ?? null;
        if (!targetId || !findNodeById(currentRoot, targetId)) return;

        this.maximizedStackId.set(targetId);
        this.onMaximiseChanged?.(targetId);
    }

    public selectItem(itemId: string | null): void {
        if (itemId === null) {
            this.selectedItemId.set(null);
            this.onSelectionChanged?.(null);
            return;
        }
        const node = findNodeById(this.root(), itemId);
        if (!node) return;
        this.selectedItemId.set(itemId);
        this.onSelectionChanged?.(node);
    }

    public popoutItem(itemId: string, mode?: GridPopoutMode): boolean {
        const currentRoot = this.root();
        if (!currentRoot) return false;

        const targetNode = findNodeById(currentRoot, itemId);
        if (!targetNode) return false;

        const parentInfo = findParentOf(currentRoot, itemId);
        const effectiveMode = mode ?? this.settings().popoutMode;

        const itemConfig = toLayoutConfig(
            {
                id: 'tmp',
                type: 'root',
                title: 'Tmp',
                size: 100,
                isClosable: true,
                reorderEnabled: true,
                activeItemIndex: 0,
                content: [targetNode],
            },
        ).content[0];

        const popoutId = createGridNodeId('popout');
        const size = this.stageSize();
        const defaultRect: GridRect = {
            x: Math.max(24, Math.round((size.width - 400) / 2)),
            y: Math.max(24, Math.round((size.height - 290) / 2)),
            width: Math.min(420, Math.max(260, size.width - 48)),
            height: Math.min(300, Math.max(190, size.height - 48)),
        };

        if (effectiveMode === 'window' || effectiveMode === 'auto') {
            const win = this.tryOpenBrowserPopout(popoutId, targetNode, itemConfig);
            if (win) {
                this.openedPopoutWindows.set(popoutId, win);
                const { root: nextRoot } = removeNodeById(currentRoot, itemId);
                const comps =
                    targetNode.type === 'component'
                        ? [targetNode]
                        : getItemsByType(targetNode, 'component');
                for (const c of comps) {
                    this.destroyPanelHost(c);
                }
                this.hub.registerPopout({
                    popoutId,
                    sourceGridId: this.instanceId,
                    config: itemConfig,
                    nodeSnapshot: targetNode,
                    windowRef: win,
                });
                this.root.set(nextRoot);
                this.onPopout?.(targetNode, 'window');
                this.notifyStateChanged();
                return true;
            }

            if (this.settings().blockedPopoutsThrowError) {
                throw new Error('GridLayout popout window was blocked by the browser.');
            }
            if (effectiveMode === 'window') {
                return false;
            }
        }

        // In-app Adwaita floating window preserving live panel DOM!
        const { root: nextRoot, removed } = removeNodeById(currentRoot, itemId);
        if (!removed) return false;

        if (this.maximizedStackId() === itemId) {
            this.maximizedStackId.set(null);
        }

        const floatingRecord: GridFloatingPopout = {
            popoutId,
            node: targetNode,
            config: itemConfig,
            originalParentId: parentInfo?.parent.id,
            originalIndex: parentInfo?.index,
            rect: defaultRect,
            mode: 'floating',
        };

        this.hub.registerPopout({
            popoutId,
            sourceGridId: this.instanceId,
            config: itemConfig,
            nodeSnapshot: targetNode,
        });

        this.activePopouts.update((prev) => [...prev, floatingRecord]);
        this.root.set(nextRoot);
        this.onPopout?.(targetNode, 'floating');
        this.notifyStateChanged();
        return true;
    }

    public popinItem(popoutId: string): boolean {
        const floating = this.activePopouts().find((p) => p.popoutId === popoutId);
        const win = this.openedPopoutWindows.get(popoutId);
        const hubRecord = this.hub.activePopouts()[popoutId];

        if (!floating && !win && !hubRecord) return false;

        if (win) {
            try {
                if (!win.closed) win.close();
            } catch {}
            this.openedPopoutWindows.delete(popoutId);
        }

        const configToRestore = floating?.config ?? hubRecord?.config;
        const nodeToRestore = floating?.node ?? hubRecord?.nodeSnapshot;
        if (!configToRestore || !nodeToRestore) return false;

        // Clean up floating window DOM while detaching live panel hosts safely
        const floatRec = this.floatingDomMap.get(popoutId);
        if (floatRec) {
            const comps =
                floating?.node.type === 'component'
                    ? [floating.node]
                    : getItemsByType(floating?.node ?? null, 'component');
            for (const c of comps) {
                const host = this.panelHosts.get(c.id);
                if (host && host.element.parentElement === floatRec.bodyEl) {
                    host.element.remove();
                }
            }
            floatRec.dragHandle.destroy();
            floatRec.resizeHandle.destroy();
            floatRec.element.remove();
            this.floatingDomMap.delete(popoutId);
        }

        this.activePopouts.update((prev) => prev.filter((p) => p.popoutId !== popoutId));
        this.hub.unregisterPopout(popoutId);

        const currentRoot = this.root();
        const targetParentId =
            floating?.originalParentId && findNodeById(currentRoot, floating.originalParentId)
                ? floating.originalParentId
                : undefined;

        const { root: nextRoot } = addChildNode(
            currentRoot,
            configToRestore,
            targetParentId,
            floating?.originalIndex,
        );
        this.root.set(nextRoot);
        this.onPopin?.(nodeToRestore);
        this.notifyStateChanged();
        return true;
    }

    public updateSize(width?: number, height?: number): void {
        if (width !== undefined && height !== undefined) {
            const safeW = Math.max(0, width);
            const safeH = Math.max(0, height);
            this.explicitSizeOverride = { width: safeW, height: safeH };
            this.stageSize.set({ width: safeW, height: safeH });
            return;
        }
        this.explicitSizeOverride = null;
        this.measureStageSize();
    }

    public getItemsById(id: string): GridLayoutNode[] {
        return getItemsById(this.root(), id);
    }

    public getItemsByType(type: GridItemType): GridLayoutNode[] {
        return getItemsByType(this.root(), type);
    }

    public getItemsByFilter(predicate: (node: GridLayoutNode) => boolean): GridLayoutNode[] {
        return getItemsByFilter(this.root(), predicate);
    }

    public getComponentsByName(componentName: string): GridLayoutNode[] {
        return getComponentsByName(this.root(), componentName);
    }

    public createDragSource(
        element: HTMLElement,
        configOrFactory: GridItemConfig | (() => GridItemConfig),
    ): { destroy: () => void } {
        element.dataset.glDragSource = 'true';
        const handle = drag({
            target: element,
            applyTransform: false,
            threshold: 5,
            detectDropTargets: true,
            ignoreInteractive: false,
            preventScroll: true,
            onDragStart: (_el, event) => {
                const resolvedConfig =
                    typeof configOrFactory === 'function' ? configOrFactory() : { ...configOrFactory };
                const cfg: GridItemConfig = {
                    ...resolvedConfig,
                    id: resolvedConfig.id || createGridNodeId(resolvedConfig.type || 'component'),
                };
                const title = cfg.title ?? cfg.componentName ?? cfg.componentTag ?? 'Widget';
                element.classList.add('is-dragging');
                this.activeDragSession = {
                    kind: 'external',
                    title,
                    sourceEl: element,
                    externalConfig: cfg,
                };
                this.hub.activeExternalDrag.set({
                    sourceGridId: this.instanceId,
                    element,
                    config: cfg,
                });
                this.isDragging.set(true);
                this.showDragProxy(title, event?.clientX ?? 0, event?.clientY ?? 0);
            },
            onDragMove: (_el, _x, _y, event) => {
                if (event) {
                    this.updateDragProxyPosition(event.clientX, event.clientY);
                }
            },
            onDragEnd: () => {
                element.classList.remove('is-dragging');
                this.endDragSession();
            },
        });

        const wrapper = {
            destroy: () => {
                handle.destroy();
                this.dragSources.delete(wrapper);
                delete element.dataset.glDragSource;
            },
        };
        this.dragSources.add(wrapper);
        return wrapper;
    }

    // =========================================================================
    // Declarative Template Event Delegation (Zero addEventListener)
    // =========================================================================

    public onStageClick(event: MouseEvent): void {
        const target = event.target as HTMLElement | null;
        const actionEl = target?.closest('[data-gl-action]') as HTMLElement | null;

        if (!actionEl) {
            if (this.overflowStackId() !== null) {
                this.overflowStackId.set(null);
            }
            const stackEl = target?.closest('[data-gl-stack-id]') as HTMLElement | null;
            if (stackEl && this.settings().selectionEnabled) {
                const sid = stackEl.dataset.glStackId;
                if (sid) this.selectItem(sid);
            }
            return;
        }

        const action = actionEl.dataset.glAction;
        const tabId = actionEl.dataset.glTabId;
        const stackId = actionEl.dataset.glStackId;
        const popoutId = actionEl.dataset.glPopoutId;

        switch (action) {
            case 'select-tab':
                if (tabId) {
                    this.setActiveItem(tabId);
                }
                break;
            case 'close-tab':
                event.stopPropagation();
                if (tabId) {
                    const node = findNodeById(this.root(), tabId);
                    if (node?.isClosable !== false) {
                        this.removeItem(tabId);
                    }
                }
                break;
            case 'overflow-toggle':
                event.stopPropagation();
                if (stackId) {
                    this.overflowStackId.update((curr) => (curr === stackId ? null : stackId));
                }
                break;
            case 'overflow-select':
                event.stopPropagation();
                if (tabId) {
                    this.setActiveItem(tabId);
                }
                break;
            case 'popout-stack':
                event.stopPropagation();
                if (stackId) {
                    const stack = findNodeById(this.root(), stackId);
                    if (!stack) break;
                    if (this.settings().popoutWholeStack || stack.content.length <= 1) {
                        this.popoutItem(stackId);
                    } else {
                        const activeItem = stack.content[stack.activeItemIndex] ?? stack.content[0];
                        if (activeItem) this.popoutItem(activeItem.id);
                    }
                }
                break;
            case 'maximise-stack':
                event.stopPropagation();
                if (stackId) {
                    this.toggleMaximize(stackId);
                }
                break;
            case 'close-stack':
                event.stopPropagation();
                if (stackId) {
                    const stack = findNodeById(this.root(), stackId);
                    if (stack && stack.isClosable) {
                        this.removeItem(stackId);
                    }
                }
                break;
            case 'popin-floating':
                event.stopPropagation();
                if (popoutId) {
                    this.popinItem(popoutId);
                }
                break;
            case 'close-floating':
                event.stopPropagation();
                if (popoutId) {
                    this.closeFloatingPopout(popoutId);
                }
                break;
        }
    }

    public onStageAuxClick(event: MouseEvent): void {
        if (event.button !== 1 || !this.settings().middleClickClose) return;
        const target = event.target as HTMLElement | null;
        const tabEl = target?.closest('[data-gl-tab-id]') as HTMLElement | null;
        const tabId = tabEl?.dataset.glTabId;
        if (!tabId) return;

        const node = findNodeById(this.root(), tabId);
        if (node && node.isClosable) {
            event.preventDefault();
            event.stopPropagation();
            this.removeItem(tabId);
        }
    }

    public onStageKeydown(event: KeyboardEvent): void {
        if (event.key === 'Escape') {
            if (this.overflowStackId() !== null) {
                this.overflowStackId.set(null);
                return;
            }
            if (this.maximizedStackId() !== null) {
                this.toggleMaximize();
            }
            return;
        }

        const target = event.target as HTMLElement | null;
        const tabEl = target?.closest('[data-gl-tab-id]') as HTMLElement | null;
        if (!tabEl) return;

        const stackId = tabEl.dataset.glStackId;
        const tabId = tabEl.dataset.glTabId;
        if (!stackId || !tabId) return;

        const stack = findNodeById(this.root(), stackId);
        if (!stack || stack.content.length <= 1) return;

        const idx = stack.content.findIndex((c) => c.id === tabId);
        if (idx < 0) return;

        if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
            event.preventDefault();
            const next = stack.content[(idx + 1) % stack.content.length];
            this.setActiveItem(next.id);
            this.stackDomMap.get(stackId)?.tabs.get(next.id)?.element.focus();
        } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
            event.preventDefault();
            const prev = stack.content[(idx - 1 + stack.content.length) % stack.content.length];
            this.setActiveItem(prev.id);
            this.stackDomMap.get(stackId)?.tabs.get(prev.id)?.element.focus();
        } else if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            this.setActiveItem(tabId);
        }
    }

    // =========================================================================
    // Initialization Helpers
    // =========================================================================

    private ingestHostAttributes(): void {
        const host = this.hostEl;
        if (!host) return;

        const nextSettings: GridLayoutSettings = {};
        const hasHeaders = parseBoolAttr(host.getAttribute('has-headers'));
        if (hasHeaders !== null) nextSettings.hasHeaders = hasHeaders;

        const headerPos = host.getAttribute('header-position') as GridHeaderPosition | null;
        if (headerPos === 'top' || headerPos === 'bottom' || headerPos === 'left' || headerPos === 'right') {
            nextSettings.headerPosition = headerPos;
        }

        const reorder = parseBoolAttr(host.getAttribute('reorder-enabled'));
        if (reorder !== null) nextSettings.reorderEnabled = reorder;

        const selection = parseBoolAttr(host.getAttribute('selection-enabled'));
        if (selection !== null) nextSettings.selectionEnabled = selection;

        const showPopout = parseBoolAttr(host.getAttribute('show-popout-icon'));
        if (showPopout !== null) nextSettings.showPopoutIcon = showPopout;

        const showMax = parseBoolAttr(host.getAttribute('show-maximise-icon'));
        if (showMax !== null) nextSettings.showMaximiseIcon = showMax;

        const showClose = parseBoolAttr(host.getAttribute('show-close-icon'));
        if (showClose !== null) nextSettings.showCloseIcon = showClose;

        const popoutMode = host.getAttribute('popout-mode') as GridPopoutMode | null;
        if (popoutMode === 'auto' || popoutMode === 'floating' || popoutMode === 'window') {
            nextSettings.popoutMode = popoutMode;
        }

        const respMode = host.getAttribute('responsive-mode');
        if (respMode === 'none' || respMode === 'always' || respMode === 'onload') {
            nextSettings.responsiveMode = respMode;
        }

        const respBreakpoint = parseNumAttr(host.getAttribute('responsive-breakpoint'));
        if (respBreakpoint !== undefined) nextSettings.responsiveBreakpoint = respBreakpoint;

        if (Object.keys(nextSettings).length > 0) {
            this.settings.update((prev) => ({ ...prev, ...nextSettings }));
        }

        const nextDims: GridLayoutDimensions = {};
        const borderW = parseNumAttr(host.getAttribute('border-width'));
        if (borderW !== undefined) nextDims.borderWidth = borderW;
        const headerH = parseNumAttr(host.getAttribute('header-height'));
        if (headerH !== undefined) nextDims.headerHeight = headerH;
        const minW = parseNumAttr(host.getAttribute('min-item-width'));
        if (minW !== undefined) nextDims.minItemWidth = minW;
        const minH = parseNumAttr(host.getAttribute('min-item-height'));
        if (minH !== undefined) nextDims.minItemHeight = minH;

        if (Object.keys(nextDims).length > 0) {
            this.dimensions.update((prev) => ({ ...prev, ...nextDims }));
        }

        const resizableAttr = parseBoolAttr(host.getAttribute('resizable-container'));
        if (resizableAttr !== null) {
            this.resizableContainer.set(resizableAttr);
        }
    }

    private ingestDeclarativePanels(): void {
        if (this.root() !== null) return;

        const slotContainer = this.declarativeSlotEl;
        const slotChildren = slotContainer ? (Array.from(slotContainer.children) as HTMLElement[]) : [];
        const hostChildren = this.hostEl ? (Array.from(this.hostEl.children) as HTMLElement[]) : [];
        const panelEls = [...slotChildren, ...hostChildren].filter((el) =>
            el.hasAttribute('data-grid-panel'),
        );
        if (panelEls.length === 0) return;

        const items: GridItemConfig[] = [];
        for (const panelEl of panelEls) {
            const id = panelEl.getAttribute('data-id') || createGridNodeId('panel');
            const title = panelEl.getAttribute('data-title') || 'Panel';
            const width = parseNumAttr(panelEl.getAttribute('data-width'));
            const height = parseNumAttr(panelEl.getAttribute('data-height'));
            const minWidth = parseNumAttr(panelEl.getAttribute('data-min-width'));
            const minHeight = parseNumAttr(panelEl.getAttribute('data-min-height'));
            const closable = parseBoolAttr(panelEl.getAttribute('data-closable'));
            const componentName = panelEl.getAttribute('data-component-name') || undefined;

            panelEl.removeAttribute('data-grid-panel');
            this.declarativePanels.set(id, panelEl);

            items.push({
                id,
                type: 'component',
                title,
                width,
                height,
                minWidth,
                minHeight,
                isClosable: closable ?? true,
                componentName,
            });
        }

        if (slotContainer) {
            slotContainer.innerHTML = '';
        }
        this.loadLayout({
            content: [
                {
                    type: 'row',
                    content: items,
                },
            ],
        });
    }

    private measureStageSize(): void {
        if (this.explicitSizeOverride) return;
        const stage = this.stageEl;
        if (!stage) return;
        const rect = stage.getBoundingClientRect();
        const width = rect.width || stage.clientWidth;
        const height = rect.height || stage.clientHeight;
        if (width > 0 && height > 0) {
            const prev = this.stageSize();
            if (Math.abs(prev.width - width) > 0.5 || Math.abs(prev.height - height) > 0.5) {
                this.stageSize.set({ width, height });
            }
        }
    }

    private setupResizeObserver(): void {
        if (typeof ResizeObserver === 'undefined' || !this.stageEl) return;
        this.resizeObserver = new ResizeObserver((entries) => {
            if (this.explicitSizeOverride) return;
            for (const entry of entries) {
                const { width, height } = entry.contentRect;
                if (width > 0 && height > 0) {
                    const prev = this.stageSize();
                    if (Math.abs(prev.width - width) > 0.5 || Math.abs(prev.height - height) > 0.5) {
                        this.stageSize.set({ width, height });
                    }
                }
            }
        });
        this.resizeObserver.observe(this.stageEl);
    }

    private syncResizableContainer(allow: boolean): void {
        if (allow) {
            if (!this.containerResizeHandle && this.hostEl) {
                this.containerResizeHandle = resizable({
                    target: this.hostEl,
                    handles: ['se', 'e', 's'],
                    handleTheme: 'modern',
                    minWidth: 280,
                    minHeight: 240,
                    onResize: (_el, data) => {
                        this.stageSize.set({ width: data.width, height: data.height });
                    },
                    onResizeEnd: (_el, data) => {
                        this.stageSize.set({ width: data.width, height: data.height });
                    },
                });
            }
        } else if (this.containerResizeHandle) {
            this.containerResizeHandle.destroy();
            this.containerResizeHandle = null;
        }
    }

    // =========================================================================
    // Tree & DOM Reconciliation
    // =========================================================================

    private reconcileTreeDom(
        rootNode: GridLayoutNode | null,
        stageW: number,
        stageH: number,
        dims: Required<GridLayoutDimensions>,
        cfgSettings: Required<GridLayoutSettings>,
        maxId: string | null,
        selectedId: string | null,
    ): void {
        const treeHost = this.treeHostEl;
        if (!treeHost) return;

        const geometry = computeLayoutGeometry(rootNode, stageW, stageH, dims, cfgSettings, maxId);
        this.lastGeometry = geometry;

        this.hostEl?.classList.toggle('gl-responsive-stacked', geometry.responsiveStacked);

        const stacks = getItemsByType(rootNode, 'stack');
        const activeStackIds = new Set(stacks.map((s) => s.id));

        if (this.emptyStateEl) {
            this.emptyStateEl.classList.toggle('is-visible', stacks.length === 0);
        }

        // Remove stale stacks
        for (const [id, rec] of Array.from(this.stackDomMap.entries())) {
            if (!activeStackIds.has(id)) {
                this.destroyStackDomRecord(rec);
                this.stackDomMap.delete(id);
            }
        }

        // Reconcile stacks & their live panels
        for (const stack of stacks) {
            let rec = this.stackDomMap.get(stack.id);
            if (!rec) {
                rec = this.createStackDomRecord(stack);
                this.stackDomMap.set(stack.id, rec);
            }

            if (rec.element.parentElement !== treeHost) {
                treeHost.appendChild(rec.element);
            }

            const rect = geometry.nodeRects.get(stack.id) ?? {
                x: 0,
                y: 0,
                width: stageW,
                height: stageH,
            };
            rec.element.style.setProperty('--gl-x', `${rect.x}px`);
            rec.element.style.setProperty('--gl-y', `${rect.y}px`);
            rec.element.style.setProperty('--gl-w', `${rect.width}px`);
            rec.element.style.setProperty('--gl-h', `${rect.height}px`);

            const headerPos = stack.headerPosition ?? cfgSettings.headerPosition;
            rec.element.classList.toggle('gl-header-top', headerPos === 'top');
            rec.element.classList.toggle('gl-header-bottom', headerPos === 'bottom');
            rec.element.classList.toggle('gl-header-left', headerPos === 'left');
            rec.element.classList.toggle('gl-header-right', headerPos === 'right');
            rec.element.classList.toggle('gl-maximised', maxId === stack.id);
            rec.element.classList.toggle('gl-no-header', cfgSettings.hasHeaders === false);

            const isStackSelected =
                cfgSettings.selectionEnabled &&
                (selectedId === stack.id || stack.content.some((c) => c.id === selectedId));
            rec.element.classList.toggle('gl-selected', isStackSelected);

            this.reconcileStackTabs(rec, stack, cfgSettings);
            this.reconcileStackControls(rec, stack, cfgSettings, maxId);
            this.reconcileStackPanels(rec, stack, geometry.nodeRects);
        }

        // Reconcile splitters
        const activeSplitterIds = new Set(geometry.splitters.map((s) => s.id));
        for (const [id, rec] of Array.from(this.splitterDomMap.entries())) {
            if (!activeSplitterIds.has(id)) {
                rec.dragHandle.destroy();
                rec.element.remove();
                this.splitterDomMap.delete(id);
            }
        }

        for (const splitter of geometry.splitters) {
            let rec = this.splitterDomMap.get(splitter.id);
            if (!rec) {
                rec = this.createSplitterDomRecord(splitter);
                this.splitterDomMap.set(splitter.id, rec);
            } else {
                rec.meta = splitter;
            }

            if (rec.element.parentElement !== treeHost) {
                treeHost.appendChild(rec.element);
            }

            rec.element.classList.toggle('gl-splitter-horizontal', splitter.orientation === 'horizontal');
            rec.element.classList.toggle('gl-splitter-vertical', splitter.orientation === 'vertical');
            rec.element.style.setProperty('--gl-x', `${splitter.x}px`);
            rec.element.style.setProperty('--gl-y', `${splitter.y}px`);
            rec.element.style.setProperty('--gl-w', `${splitter.width}px`);
            rec.element.style.setProperty('--gl-h', `${splitter.height}px`);
        }
    }

    private createStackDomRecord(stack: GridLayoutNode): StackDomRecord {
        const element = document.createElement('div');
        element.className = 'gl-stack';
        element.dataset.glStackId = stack.id;
        if (stack.cssClass) {
            element.classList.add(stack.cssClass);
        }

        const headerEl = document.createElement('div');
        headerEl.className = 'gl-header';
        headerEl.dataset.glStackId = stack.id;

        const tabsEl = document.createElement('div');
        tabsEl.className = 'gl-tabs';
        tabsEl.setAttribute('role', 'tablist');

        const controlsEl = document.createElement('div');
        controlsEl.className = 'gl-controls';

        const overflowBtn = document.createElement('button');
        overflowBtn.type = 'button';
        overflowBtn.className = 'gl-ctrl-btn gl-ctrl-overflow';
        overflowBtn.dataset.glAction = 'overflow-toggle';
        overflowBtn.dataset.glStackId = stack.id;
        overflowBtn.title = this.labels().tabDropdown;
        overflowBtn.setAttribute('aria-label', this.labels().tabDropdown);
        const overflowCountEl = document.createElement('span');
        overflowCountEl.className = 'gl-overflow-count';
        overflowBtn.appendChild(document.createTextNode('▾'));
        overflowBtn.appendChild(overflowCountEl);

        const popoutBtn = document.createElement('button');
        popoutBtn.type = 'button';
        popoutBtn.className = 'gl-ctrl-btn gl-ctrl-popout';
        popoutBtn.dataset.glAction = 'popout-stack';
        popoutBtn.dataset.glStackId = stack.id;
        popoutBtn.textContent = '↗';
        popoutBtn.title = this.labels().popout;
        popoutBtn.setAttribute('aria-label', this.labels().popout);

        const maximiseBtn = document.createElement('button');
        maximiseBtn.type = 'button';
        maximiseBtn.className = 'gl-ctrl-btn gl-ctrl-maximise';
        maximiseBtn.dataset.glAction = 'maximise-stack';
        maximiseBtn.dataset.glStackId = stack.id;
        maximiseBtn.textContent = '⤢';
        maximiseBtn.title = this.labels().maximise;
        maximiseBtn.setAttribute('aria-label', this.labels().maximise);

        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'gl-ctrl-btn gl-ctrl-close';
        closeBtn.dataset.glAction = 'close-stack';
        closeBtn.dataset.glStackId = stack.id;
        closeBtn.textContent = '✕';
        closeBtn.title = this.labels().close;
        closeBtn.setAttribute('aria-label', this.labels().close);

        controlsEl.append(overflowBtn, popoutBtn, maximiseBtn, closeBtn);
        headerEl.append(tabsEl, controlsEl);

        const itemsEl = document.createElement('div');
        itemsEl.className = 'gl-items';

        element.append(headerEl, itemsEl);

        const headerDropHandle = droppable({
            target: headerEl,
            priority: 30,
            accepts: (el) => this.isGridDragElement(el),
            onEnter: (_el, x, y) => this.handleZoneHover('header', stack.id, headerEl, x ?? 0, y ?? 0),
            onOver: (_el, x, y) => this.handleZoneHover('header', stack.id, headerEl, x, y),
            onLeave: () => this.clearZoneHover(stack.id, 'header'),
            onDrop: (_el, x, y) => this.handleZoneDrop('header', stack.id, headerEl, x ?? 0, y ?? 0),
        });

        const stackDropHandle = droppable({
            target: element,
            priority: 20,
            accepts: (el) => this.isGridDragElement(el),
            onEnter: (_el, x, y) => this.handleZoneHover('stack', stack.id, element, x ?? 0, y ?? 0),
            onOver: (_el, x, y) => this.handleZoneHover('stack', stack.id, element, x, y),
            onLeave: () => this.clearZoneHover(stack.id, 'stack'),
            onDrop: (_el, x, y) => this.handleZoneDrop('stack', stack.id, element, x ?? 0, y ?? 0),
        });

        const headerDragHandle = drag({
            target: headerEl,
            applyTransform: false,
            threshold: 6,
            detectDropTargets: true,
            ignoreInteractive: true,
            preventScroll: true,
            shouldStart: (evt) => {
                if (!this.settings().reorderEnabled) return false;
                if (this.maximizedStackId() === stack.id) return false;
                const t = evt.target as HTMLElement | null;
                return !t?.closest('.gl-tab');
            },
            onDragStart: (_el, event) => {
                const liveStack = findNodeById(this.root(), stack.id);
                if (!liveStack || !liveStack.reorderEnabled) return;
                const title = liveStack.title || 'Stack';
                element.classList.add('is-dragging-source');
                this.activeDragSession = {
                    kind: 'stack',
                    itemId: stack.id,
                    stackId: stack.id,
                    title,
                    sourceEl: headerEl,
                };
                this.isDragging.set(true);
                this.showDragProxy(title, event?.clientX ?? 0, event?.clientY ?? 0);
            },
            onDragMove: (_el, _x, _y, event) => {
                if (event) {
                    this.updateDragProxyPosition(event.clientX, event.clientY);
                }
            },
            onDragEnd: () => {
                element.classList.remove('is-dragging-source');
                this.endDragSession();
            },
        });

        return {
            id: stack.id,
            element,
            headerEl,
            tabsEl,
            controlsEl,
            overflowBtn,
            overflowCountEl,
            popoutBtn,
            maximiseBtn,
            closeBtn,
            itemsEl,
            tabs: new Map(),
            headerDropHandle,
            stackDropHandle,
            headerDragHandle,
        };
    }

    private destroyStackDomRecord(rec: StackDomRecord): void {
        rec.headerDropHandle.destroy();
        rec.stackDropHandle.destroy();
        rec.headerDragHandle.destroy();
        for (const tab of rec.tabs.values()) {
            tab.dragHandle.destroy();
        }
        rec.tabs.clear();
        rec.element.remove();
    }

    private reconcileStackTabs(
        rec: StackDomRecord,
        stack: GridLayoutNode,
        cfgSettings: Required<GridLayoutSettings>,
    ): void {
        const activeIds = new Set(stack.content.map((c) => c.id));

        for (const [id, tabRec] of Array.from(rec.tabs.entries())) {
            if (!activeIds.has(id)) {
                tabRec.dragHandle.destroy();
                tabRec.element.remove();
                rec.tabs.delete(id);
            }
        }

        stack.content.forEach((item, index) => {
            let tabRec = rec.tabs.get(item.id);
            if (!tabRec) {
                tabRec = this.createTabDomRecord(stack.id, item);
                rec.tabs.set(item.id, tabRec);
            }

            if (rec.tabsEl.children[index] !== tabRec.element) {
                rec.tabsEl.insertBefore(tabRec.element, rec.tabsEl.children[index] ?? null);
            }

            const isActive = index === stack.activeItemIndex;
            const closable = item.isClosable && cfgSettings.showCloseIcon;
            tabRec.element.classList.toggle('is-active', isActive);
            tabRec.element.classList.toggle('is-closable', closable);
            tabRec.element.dataset.glStackId = stack.id;
            tabRec.element.setAttribute('aria-selected', String(isActive));
            tabRec.element.tabIndex = isActive ? 0 : -1;
            tabRec.titleEl.textContent = item.title;
            tabRec.closeBtn.hidden = !closable;
        });
    }

    private createTabDomRecord(stackId: string, item: GridLayoutNode): TabDomRecord {
        const element = document.createElement('div');
        element.className = 'gl-tab';
        element.setAttribute('role', 'tab');
        element.dataset.glAction = 'select-tab';
        element.dataset.glTabId = item.id;
        element.dataset.glStackId = stackId;

        const titleEl = document.createElement('span');
        titleEl.className = 'gl-tab-title';
        titleEl.textContent = item.title;

        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'gl-tab-close';
        closeBtn.dataset.glAction = 'close-tab';
        closeBtn.dataset.glTabId = item.id;
        closeBtn.textContent = '×';
        closeBtn.title = this.labels().close;
        closeBtn.setAttribute('aria-label', `${this.labels().close} ${item.title}`);

        element.append(titleEl, closeBtn);

        const dragHandle = drag({
            target: element,
            applyTransform: false,
            threshold: 5,
            detectDropTargets: true,
            ignoreInteractive: true,
            stopPropagation: true,
            preventScroll: true,
            shouldStart: () => {
                const liveNode = findNodeById(this.root(), item.id);
                return Boolean(this.settings().reorderEnabled && liveNode?.reorderEnabled !== false);
            },
            onDragStart: (_el, event) => {
                const liveNode = findNodeById(this.root(), item.id);
                const parentInfo = findParentOf(this.root(), item.id);
                element.classList.add('is-dragging-source');
                this.activeDragSession = {
                    kind: 'tab',
                    itemId: item.id,
                    stackId: parentInfo?.parent.id ?? stackId,
                    title: liveNode?.title ?? item.title,
                    sourceEl: element,
                };
                this.isDragging.set(true);
                this.showDragProxy(liveNode?.title ?? item.title, event?.clientX ?? 0, event?.clientY ?? 0);
            },
            onDragMove: (_el, _x, _y, event) => {
                if (event) {
                    this.updateDragProxyPosition(event.clientX, event.clientY);
                }
            },
            onDragEnd: () => {
                element.classList.remove('is-dragging-source');
                this.endDragSession();
            },
        });

        return {
            id: item.id,
            element,
            titleEl,
            closeBtn,
            dragHandle,
        };
    }

    private reconcileStackControls(
        rec: StackDomRecord,
        stack: GridLayoutNode,
        cfgSettings: Required<GridLayoutSettings>,
        maxId: string | null,
    ): void {
        rec.popoutBtn.hidden = !cfgSettings.showPopoutIcon;
        rec.maximiseBtn.hidden = !cfgSettings.showMaximiseIcon;
        rec.closeBtn.hidden = !cfgSettings.showCloseIcon || !stack.isClosable;

        const isMax = maxId === stack.id;
        rec.maximiseBtn.classList.toggle('is-maximised', isMax);
        rec.maximiseBtn.title = isMax ? this.labels().minimise : this.labels().maximise;
        rec.maximiseBtn.textContent = isMax ? '🗗' : '⤢';

        // Compute horizontal tab overflow (or count > 4 in narrow headers)
        const tabsOverflowing =
            rec.tabsEl.scrollWidth > rec.tabsEl.clientWidth + 2 ||
            (rec.tabsEl.clientWidth === 0 && stack.content.length > 5);
        const hiddenEstimate =
            rec.tabsEl.clientWidth > 0 && tabsOverflowing
                ? Math.max(1, Array.from(rec.tabs.values()).filter((t) => t.element.offsetLeft + t.element.offsetWidth > rec.tabsEl.clientWidth).length)
                : stack.content.length > 5
                  ? stack.content.length - 4
                  : 0;

        rec.overflowBtn.classList.toggle('has-overflow', tabsOverflowing && hiddenEstimate > 0);
        rec.overflowCountEl.textContent = hiddenEstimate > 0 ? String(hiddenEstimate) : '';
    }

    private reconcileStackPanels(
        rec: StackDomRecord,
        stack: GridLayoutNode,
        nodeRects: Map<string, GridRect>,
    ): void {
        stack.content.forEach((item, index) => {
            const host = this.getOrCreatePanelHost(item);
            if (host.element.parentElement !== rec.itemsEl) {
                rec.itemsEl.appendChild(host.element);
            }

            const isActive = index === stack.activeItemIndex;
            const isHidden = !isActive;
            host.element.classList.toggle('is-active', isActive);
            host.element.classList.toggle('is-hidden', isHidden);

            const contentRect = nodeRects.get(item.id);
            const nextW = contentRect ? Math.round(contentRect.width) : 0;
            const nextH = contentRect ? Math.round(contentRect.height) : 0;

            this.syncPanelHostMetrics(host, nextW, nextH, isHidden);
        });
    }

    private getOrCreatePanelHost(node: GridLayoutNode): GridPanelHost {
        const existing = this.panelHosts.get(node.id);
        if (existing) {
            if (existing.titleSignal() !== node.title) {
                existing.titleSignal.set(node.title);
            }
            return existing;
        }

        const element = document.createElement('div');
        element.className = 'gl-item-container';
        element.dataset.glItemId = node.id;

        const titleSignal = signal<string>(node.title);
        const widthSignal = signal<number>(0);
        const heightSignal = signal<number>(0);
        const isHiddenSignal = signal<boolean>(false);
        const state: Record<string, unknown> = { ...(node.componentState ?? {}) };

        const host: GridPanelHost = {
            id: node.id,
            element,
            container: null as unknown as GridComponentContainer,
            titleSignal,
            widthSignal,
            heightSignal,
            isHiddenSignal,
            state,
            lastWidth: -1,
            lastHeight: -1,
            lastHidden: false,
        };

        const container: GridComponentContainer = {
            id: node.id,
            title: titleSignal,
            width: widthSignal,
            height: heightSignal,
            isHidden: isHiddenSignal,
            element,
            getState: <T extends Record<string, unknown> = Record<string, unknown>>() => ({ ...host.state }) as T,
            setState: (nextState: Record<string, unknown>) => {
                host.state = { ...nextState };
                this.syncNodeState(node.id, host.state);
            },
            extendState: (partial: Record<string, unknown>) => {
                host.state = { ...host.state, ...partial };
                this.syncNodeState(node.id, host.state);
            },
            setTitle: (title: string) => {
                titleSignal.set(title);
                container.onTitleChanged?.(title);
                const curr = this.root();
                if (curr) {
                    this.root.set(updateNodeTitle(curr, node.id, title));
                    this.onTitleChanged?.(node.id, title);
                    this.notifyStateChanged();
                }
            },
            setSize: (width: number, height: number) => {
                return this.applyContainerResize(node.id, width, height);
            },
            show: () => {
                this.setActiveItem(node.id);
            },
            hide: () => {
                isHiddenSignal.set(true);
            },
            close: () => {
                return this.removeItem(node.id);
            },
        };

        host.container = container;
        this.panelHosts.set(node.id, host);

        const declEl = this.declarativePanels.get(node.id);
        if (declEl) {
            this.declarativePanels.delete(node.id);
            element.appendChild(declEl);
        } else if (node.componentName && this.componentFactories.has(node.componentName)) {
            const factory = this.componentFactories.get(node.componentName)!;
            this.populateHostFromFactory(host, node, factory);
        } else if (node.componentTag) {
            const customEl = document.createElement(node.componentTag);
            this.applyComponentTagState(customEl, state);
            element.appendChild(customEl);
        } else {
            element.dataset.glFallback = 'true';
            const fallback = document.createElement('div');
            fallback.className = 'gl-panel-pad';
            const heading = document.createElement('h4');
            heading.textContent = node.title;
            const desc = document.createElement('p');
            desc.textContent = node.componentName
                ? `Waiting for component factory "${node.componentName}"`
                : 'Panel content';
            fallback.append(heading, desc);
            element.appendChild(fallback);
        }

        this.onItemCreated?.(node);
        return host;
    }

    private populateHostFromFactory(
        host: GridPanelHost,
        node: GridLayoutNode,
        factory: GridComponentFactory,
    ): void {
        const rendered = factory(host.container, { ...(node.componentState ?? {}) });
        if (rendered instanceof HTMLElement) {
            host.element.appendChild(rendered);
        } else if (typeof rendered === 'string') {
            host.element.innerHTML = rendered;
        }
    }

    private applyComponentTagState(el: HTMLElement, state: Record<string, unknown>): void {
        for (const [key, value] of Object.entries(state)) {
            const targetProp = (el as unknown as Record<string, unknown>)[key];
            if (typeof targetProp === 'function' && 'set' in targetProp && typeof (targetProp as Signal<unknown>).set === 'function') {
                (targetProp as Signal<unknown>).set(value);
            } else if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
                el.setAttribute(key, String(value));
            }
        }
    }

    private syncPanelHostMetrics(
        host: GridPanelHost,
        width: number,
        height: number,
        hidden: boolean,
    ): void {
        const sizeChanged = width !== host.lastWidth || height !== host.lastHeight;
        const hiddenChanged = hidden !== host.lastHidden;

        if (sizeChanged) {
            host.lastWidth = width;
            host.lastHeight = height;
            host.widthSignal.set(width);
            host.heightSignal.set(height);
            host.container.onResize?.(width, height);
        }

        if (hiddenChanged) {
            host.lastHidden = hidden;
            host.isHiddenSignal.set(hidden);
            if (hidden) {
                host.container.onHide?.();
            } else {
                host.container.onShow?.();
            }
        }
    }

    private destroyPanelHost(node: GridLayoutNode): void {
        const host = this.panelHosts.get(node.id);
        if (host) {
            host.container.onClose?.();
            host.container.onDestroy?.();
            host.element.remove();
            this.panelHosts.delete(node.id);
        }
        this.onItemDestroyed?.(node);
    }

    private syncNodeState(itemId: string, state: Record<string, unknown>): void {
        const curr = this.root();
        if (!curr) return;
        const node = findNodeById(curr, itemId);
        if (node) {
            node.componentState = { ...state };
            this.notifyStateChanged();
        }
    }

    private applyContainerResize(itemId: string, width: number, height: number): boolean {
        const curr = this.root();
        if (!curr) return false;
        const parentInfo = findParentOf(curr, itemId);
        if (!parentInfo) return false;

        const targetParent = parentInfo.parent.type === 'stack' ? findParentOf(curr, parentInfo.parent.id) : parentInfo;
        if (!targetParent || targetParent.parent.content.length < 2) return false;

        const isRow = targetParent.parent.type === 'row';
        const parentRect = this.lastGeometry.nodeRects.get(targetParent.parent.id) ?? {
            x: 0,
            y: 0,
            width: this.stageSize().width,
            height: this.stageSize().height,
        };
        const parentSpan = isRow ? parentRect.width : parentRect.height;
        const desiredPx = isRow ? width : height;
        const borderW = this.dimensions().borderWidth;
        const minPx = isRow ? this.dimensions().minItemWidth : this.dimensions().minItemHeight;
        const idx = targetParent.index < targetParent.parent.content.length - 1 ? targetParent.index : targetParent.index - 1;
        const currentRect = this.lastGeometry.nodeRects.get(targetParent.parent.content[targetParent.index].id);
        const currPx = currentRect ? (isRow ? currentRect.width : currentRect.height) : desiredPx;
        const delta = targetParent.index === idx ? desiredPx - currPx : currPx - desiredPx;

        const nextRoot = solveSplitterResize(
            curr,
            targetParent.parent.id,
            idx,
            delta,
            parentSpan,
            borderW,
            minPx,
            isRow,
        );
        this.root.set(nextRoot);
        this.notifyStateChanged();
        return true;
    }

    // =========================================================================
    // Splitters
    // =========================================================================

    private createSplitterDomRecord(splitter: GridSplitterRect): SplitterDomRecord {
        const element = document.createElement('div');
        element.className = 'gl-splitter';
        element.setAttribute('role', 'separator');
        element.setAttribute('aria-orientation', splitter.orientation === 'horizontal' ? 'vertical' : 'horizontal');

        const grabEl = document.createElement('div');
        grabEl.className = 'gl-splitter-grab';
        element.appendChild(grabEl);

        const rec: SplitterDomRecord = {
            id: splitter.id,
            element,
            grabEl,
            meta: splitter,
            dragHandle: { destroy: () => {} },
        };

        let startRoot: GridLayoutNode | null = null;
        let parentSpanPx = 0;

        rec.dragHandle = drag({
            target: element,
            applyTransform: false,
            threshold: 0,
            preventScroll: true,
            ignoreInteractive: false,
            onDragStart: () => {
                startRoot = this.root();
                const parentRect = this.lastGeometry.nodeRects.get(rec.meta.parentId);
                const stageSize = this.stageSize();
                const isRow = rec.meta.orientation === 'horizontal';
                parentSpanPx = parentRect
                    ? isRow
                        ? parentRect.width
                        : parentRect.height
                    : isRow
                      ? stageSize.width
                      : stageSize.height;
                element.classList.add('is-dragging');
                this.isResizingSplitter.set(true);
            },
            onDragMove: (_el, dx, dy) => {
                if (!startRoot) return;
                const isRow = rec.meta.orientation === 'horizontal';
                const dims = this.dimensions();
                const nextRoot = solveSplitterResize(
                    startRoot,
                    rec.meta.parentId,
                    rec.meta.beforeIndex,
                    isRow ? dx : dy,
                    parentSpanPx,
                    dims.borderWidth,
                    isRow ? dims.minItemWidth : dims.minItemHeight,
                    isRow,
                );
                this.root.set(nextRoot);
            },
            onDragEnd: () => {
                startRoot = null;
                element.classList.remove('is-dragging');
                this.isResizingSplitter.set(false);
                this.notifyStateChanged();
            },
        });

        return rec;
    }

    // =========================================================================
    // Docking Drop Targets & Drag Proxy
    // =========================================================================

    private setupStageDropTarget(): void {
        const stage = this.stageEl;
        if (!stage) return;

        this.stageDropHandle = droppable({
            target: stage,
            priority: 10,
            accepts: (el) => this.isGridDragElement(el),
            onEnter: (_el, x, y) => this.handleZoneHover('root', 'root', stage, x ?? 0, y ?? 0),
            onOver: (_el, x, y) => this.handleZoneHover('root', 'root', stage, x, y),
            onLeave: () => this.clearZoneHover('root', 'root'),
            onDrop: (_el, x, y) => this.handleZoneDrop('root', 'root', stage, x ?? 0, y ?? 0),
        });
    }

    private isGridDragElement(el: HTMLElement): boolean {
        if (this.activeDragSession && this.activeDragSession.sourceEl === el) {
            return true;
        }
        const ext = this.hub.activeExternalDrag();
        return Boolean(ext && ext.element === el);
    }

    private resolveTargetForZone(
        kind: 'header' | 'stack' | 'root',
        targetId: string,
        zoneEl: HTMLElement,
        x: number,
        y: number,
    ): GridDropTarget | null {
        const stage = this.stageEl;
        if (!stage) return null;

        const stageRectRaw = stage.getBoundingClientRect();
        const stageSize = this.stageSize();
        const stageRect: GridRect = {
            x: stageRectRaw.left,
            y: stageRectRaw.top,
            width: stageRectRaw.width || stageSize.width,
            height: stageRectRaw.height || stageSize.height,
        };

        const currentRoot = this.root();
        if (kind === 'root' && (!currentRoot || currentRoot.content.length === 0)) {
            return {
                targetId: 'root',
                zone: 'center',
                previewRect: { x: 0, y: 0, width: stageRect.width, height: stageRect.height },
            };
        }

        const targetRectRaw = zoneEl.getBoundingClientRect();
        const fallbackRect = this.lastGeometry.nodeRects.get(targetId);
        const targetRect: GridRect = {
            x: targetRectRaw.width > 0 ? targetRectRaw.left : stageRect.x + (fallbackRect?.x ?? 0),
            y: targetRectRaw.height > 0 ? targetRectRaw.top : stageRect.y + (fallbackRect?.y ?? 0),
            width: targetRectRaw.width || fallbackRect?.width || stageRect.width,
            height: targetRectRaw.height || fallbackRect?.height || stageRect.height,
        };

        let tabRects: GridRect[] = [];
        let headerPos: GridHeaderPosition = this.settings().headerPosition;
        if (kind === 'header') {
            const stackRec = this.stackDomMap.get(targetId);
            const stackNode = findNodeById(currentRoot, targetId);
            headerPos = stackNode?.headerPosition ?? this.settings().headerPosition;
            if (stackRec && stackNode) {
                tabRects = stackNode.content.map((item) => {
                    const tabEl = stackRec.tabs.get(item.id)?.element;
                    if (!tabEl) return { x: targetRect.x, y: targetRect.y, width: 0, height: 0 };
                    const tr = tabEl.getBoundingClientRect();
                    return { x: tr.left, y: tr.top, width: tr.width, height: tr.height };
                });
            }
        }

        return resolveDropZone({
            kind,
            targetId,
            pointerX: x,
            pointerY: y,
            targetRect,
            stageRect,
            headerPosition: headerPos,
            tabRects,
        });
    }

    private handleZoneHover(
        kind: 'header' | 'stack' | 'root',
        targetId: string,
        zoneEl: HTMLElement,
        x: number,
        y: number,
    ): void {
        const dropTarget = this.resolveTargetForZone(kind, targetId, zoneEl, x, y);
        if (!dropTarget || this.isNoOpSelfDrop(dropTarget)) {
            this.activeDropTarget = null;
            this.hideDropIndicator();
            this.removeTabPlaceholder();
            return;
        }

        this.activeDropTarget = dropTarget;
        this.showDropIndicator(dropTarget.previewRect);

        if (dropTarget.zone === 'header' && dropTarget.tabIndex !== undefined) {
            this.positionTabPlaceholder(dropTarget.targetId, dropTarget.tabIndex);
        } else {
            this.removeTabPlaceholder();
        }
    }

    private clearZoneHover(_targetId: string, _kind: string): void {
        this.activeDropTarget = null;
        this.hideDropIndicator();
        this.removeTabPlaceholder();
    }

    private handleZoneDrop(
        kind: 'header' | 'stack' | 'root',
        targetId: string,
        zoneEl: HTMLElement,
        x: number,
        y: number,
    ): void {
        const dropTarget = this.resolveTargetForZone(kind, targetId, zoneEl, x, y) ?? this.activeDropTarget;
        this.hideDropIndicator();
        this.removeTabPlaceholder();
        this.activeDropTarget = null;

        if (!dropTarget) return;

        const session = this.activeDragSession;
        const ext = this.hub.activeExternalDrag();

        if (session && (session.kind === 'tab' || session.kind === 'stack') && session.itemId) {
            this.moveItem(session.itemId, dropTarget);
        } else if (session?.kind === 'external' && session.externalConfig) {
            const nextRoot = insertItemAtDropTarget(this.root(), session.externalConfig, dropTarget);
            this.root.set(nextRoot);
            this.notifyStateChanged();
        } else if (ext) {
            const nextRoot = insertItemAtDropTarget(this.root(), ext.config, dropTarget);
            this.root.set(nextRoot);
            this.notifyStateChanged();
        }
    }

    private isNoOpSelfDrop(target: GridDropTarget): boolean {
        const session = this.activeDragSession;
        if (!session || !session.itemId) return false;
        if (session.kind === 'stack' && session.itemId === target.targetId) {
            return true;
        }
        if (session.kind === 'tab' && session.stackId === target.targetId) {
            const stack = findNodeById(this.root(), target.targetId);
            if (stack && stack.content.length <= 1) return true;
        }
        return false;
    }

    private positionTabPlaceholder(stackId: string, tabIndex: number): void {
        const stackRec = this.stackDomMap.get(stackId);
        if (!stackRec) return;

        if (!this.tabPlaceholderEl) {
            this.tabPlaceholderEl = document.createElement('div');
            this.tabPlaceholderEl.className = 'gl-tab-placeholder';
        }

        const tabs = Array.from(stackRec.tabsEl.children).filter(
            (el) => el !== this.tabPlaceholderEl,
        );
        const ref = tabs[tabIndex] ?? null;
        stackRec.tabsEl.insertBefore(this.tabPlaceholderEl, ref);
    }

    private removeTabPlaceholder(): void {
        if (this.tabPlaceholderEl?.parentElement) {
            this.tabPlaceholderEl.remove();
        }
    }

    private showDropIndicator(rect: GridRect): void {
        const el = this.dropIndicatorEl;
        if (!el) return;
        el.style.setProperty('--gl-drop-x', `${rect.x}px`);
        el.style.setProperty('--gl-drop-y', `${rect.y}px`);
        el.style.setProperty('--gl-drop-w', `${rect.width}px`);
        el.style.setProperty('--gl-drop-h', `${rect.height}px`);
        el.classList.add('is-visible');
    }

    private hideDropIndicator(): void {
        this.dropIndicatorEl?.classList.remove('is-visible');
    }

    private showDragProxy(title: string, clientX: number, clientY: number): void {
        const proxy = this.dragProxyEl;
        if (!proxy) return;
        if (this.dragProxyTitleEl) {
            this.dragProxyTitleEl.textContent = title;
        }
        this.updateDragProxyPosition(clientX, clientY);
        proxy.classList.add('is-visible');
    }

    private updateDragProxyPosition(clientX: number, clientY: number): void {
        const proxy = this.dragProxyEl;
        const stage = this.stageEl;
        if (!proxy || !stage) return;

        const dims = this.dimensions();
        const stageRect = stage.getBoundingClientRect();
        const pw = dims.dragProxyWidth;
        const ph = dims.dragProxyHeight;
        const x = clientX - stageRect.left - Math.round(pw * 0.35);
        const y = clientY - stageRect.top - 15;

        proxy.style.setProperty('--gl-proxy-x', `${x}px`);
        proxy.style.setProperty('--gl-proxy-y', `${y}px`);
        proxy.style.setProperty('--gl-proxy-w', `${pw}px`);
        proxy.style.setProperty('--gl-proxy-h', `${ph}px`);
    }

    private hideDragVisuals(): void {
        this.dragProxyEl?.classList.remove('is-visible');
        this.dropIndicatorEl?.classList.remove('is-visible');
        this.removeTabPlaceholder();
    }

    private endDragSession(): void {
        this.hideDragVisuals();
        this.activeDragSession = null;
        this.activeDropTarget = null;
        this.hub.activeExternalDrag.set(null);
        this.isDragging.set(false);
    }

    // =========================================================================
    // Overflow Dropdown Portal
    // =========================================================================

    private renderOverflowPortal(stackId: string | null, rootNode: GridLayoutNode | null): void {
        const portal = this.overflowPortalEl;
        if (!portal) return;

        if (!stackId || !rootNode) {
            portal.classList.remove('is-open');
            portal.innerHTML = '';
            return;
        }

        const stack = findNodeById(rootNode, stackId);
        const stackRec = this.stackDomMap.get(stackId);
        const stage = this.stageEl;
        if (!stack || stack.type !== 'stack' || !stackRec || !stage) {
            portal.classList.remove('is-open');
            portal.innerHTML = '';
            return;
        }

        portal.innerHTML = '';
        stack.content.forEach((item, index) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'gl-overflow-item';
            if (index === stack.activeItemIndex) {
                btn.classList.add('is-active');
            }
            btn.setAttribute('role', 'menuitem');
            btn.dataset.glAction = 'overflow-select';
            btn.dataset.glTabId = item.id;
            btn.textContent = item.title;
            portal.appendChild(btn);
        });

        const stageRect = stage.getBoundingClientRect();
        const btnRect = stackRec.overflowBtn.getBoundingClientRect();
        const stackRect = this.lastGeometry.nodeRects.get(stackId);
        const x =
            btnRect.width > 0
                ? Math.max(8, btnRect.right - stageRect.left - 190)
                : Math.max(8, (stackRect?.x ?? 0) + (stackRect?.width ?? 220) - 200);
        const y =
            btnRect.height > 0
                ? btnRect.bottom - stageRect.top + 6
                : (stackRect?.y ?? 0) + this.dimensions().headerHeight + 4;

        portal.style.setProperty('--gl-overflow-x', `${x}px`);
        portal.style.setProperty('--gl-overflow-y', `${y}px`);
        portal.classList.add('is-open');
    }

    // =========================================================================
    // Dual Popout Architecture ('floating' & 'window')
    // =========================================================================

    private tryOpenBrowserPopout(
        popoutId: string,
        node: GridLayoutNode,
        config: GridItemConfig,
    ): Window | null {
        if (typeof window === 'undefined' || typeof window.open !== 'function') {
            return null;
        }
        try {
            const win = window.open(
                '',
                `purity-gl-${popoutId}`,
                'width=560,height=420,menubar=no,toolbar=no,location=no,status=no',
            );
            if (!win) return null;

            try {
                globalThis.localStorage?.setItem(
                    `purity-gl-popout:${popoutId}`,
                    JSON.stringify({ popoutId, config }),
                );
            } catch {}

            const doc = win.document;
            if (doc) {
                doc.open();
                doc.write(`<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${this.escapeHtml(node.title)}</title>
<style>
  body { margin: 0; font-family: system-ui, sans-serif; background: #1c1e26; color: #f3f4f6; display: flex; flex-direction: column; height: 100vh; }
  header { display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; background: rgba(255,255,255,0.06); border-bottom: 1px solid rgba(255,255,255,0.12); }
  .gl-popin { cursor: pointer; border-radius: 8px; border: 1px solid rgba(255,255,255,0.18); background: #3584e4; color: #fff; padding: 6px 12px; font-weight: 600; }
  main { padding: 16px; flex: 1; overflow: auto; }
</style>
</head>
<body></body>
</html>`);
                doc.close();
                const header = doc.createElement('header');
                const titleEl = doc.createElement('strong');
                titleEl.textContent = node.title;
                const popinBtn = doc.createElement('button');
                popinBtn.type = 'button';
                popinBtn.className = 'gl-popin';
                popinBtn.textContent = this.labels().popin;
                popinBtn.onclick = () => {
                    this.hub.requestPopin(popoutId);
                };
                header.append(titleEl, popinBtn);

                const main = doc.createElement('main');
                const info = doc.createElement('p');
                info.textContent = `Detached panel: ${node.componentName || node.componentTag || node.id}`;
                main.appendChild(info);

                doc.body.append(header, main);
            }
            return win;
        } catch {
            return null;
        }
    }

    private reconcileFloatingPopouts(popouts: GridFloatingPopout[]): void {
        const layer = this.floatingLayerEl;
        if (!layer) return;

        const activeIds = new Set(popouts.map((p) => p.popoutId));

        for (const [popoutId, rec] of Array.from(this.floatingDomMap.entries())) {
            if (!activeIds.has(popoutId)) {
                rec.dragHandle.destroy();
                rec.resizeHandle.destroy();
                rec.element.remove();
                this.floatingDomMap.delete(popoutId);
            }
        }

        for (const popout of popouts) {
            let rec = this.floatingDomMap.get(popout.popoutId);
            if (!rec) {
                rec = this.createFloatingDomRecord(popout);
                this.floatingDomMap.set(popout.popoutId, rec);
            }

            if (rec.element.parentElement !== layer) {
                layer.appendChild(rec.element);
            }

            // Re-parent live component panelHosts into floating body without remounting
            const comps =
                popout.node.type === 'component'
                    ? [popout.node]
                    : getItemsByType(popout.node, 'component');
            for (const comp of comps) {
                const host = this.panelHosts.get(comp.id);
                if (host) {
                    if (host.element.parentElement !== rec.bodyEl) {
                        rec.bodyEl.appendChild(host.element);
                    }
                    const isFirst = comp.id === (popout.node.type === 'component' ? popout.node.id : comps[0]?.id);
                    host.element.classList.toggle('is-active', isFirst);
                    host.element.classList.toggle('is-hidden', !isFirst);
                    this.syncPanelHostMetrics(host, Math.round(popout.rect.width), Math.round(popout.rect.height - 36), !isFirst);
                }
            }
        }
    }

    private createFloatingDomRecord(popout: GridFloatingPopout): FloatingDomRecord {
        const element = document.createElement('div');
        element.className = 'gl-floating-window';
        element.dataset.glPopoutId = popout.popoutId;
        element.style.setProperty('left', `${popout.rect.x}px`);
        element.style.setProperty('top', `${popout.rect.y}px`);
        element.style.setProperty('width', `${popout.rect.width}px`);
        element.style.setProperty('height', `${popout.rect.height}px`);

        const headerEl = document.createElement('div');
        headerEl.className = 'gl-floating-header';

        const titleEl = document.createElement('span');
        titleEl.className = 'gl-floating-title';
        titleEl.textContent = popout.node.title;

        const controlsEl = document.createElement('div');
        controlsEl.className = 'gl-floating-controls';

        const popinBtn = document.createElement('button');
        popinBtn.type = 'button';
        popinBtn.className = 'gl-ctrl-btn gl-ctrl-popin';
        popinBtn.dataset.glAction = 'popin-floating';
        popinBtn.dataset.glPopoutId = popout.popoutId;
        popinBtn.textContent = '↙';
        popinBtn.title = this.labels().popin;
        popinBtn.setAttribute('aria-label', this.labels().popin);

        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'gl-ctrl-btn gl-ctrl-close';
        closeBtn.dataset.glAction = 'close-floating';
        closeBtn.dataset.glPopoutId = popout.popoutId;
        closeBtn.textContent = '✕';
        closeBtn.title = this.labels().close;
        closeBtn.setAttribute('aria-label', this.labels().close);

        controlsEl.append(popinBtn, closeBtn);
        headerEl.append(titleEl, controlsEl);

        const bodyEl = document.createElement('div');
        bodyEl.className = 'gl-floating-body';

        element.append(headerEl, bodyEl);

        const dragHandle = drag({
            target: element,
            handle: '.gl-floating-header',
            applyTransform: true,
            detectDropTargets: false,
            ignoreInteractive: true,
            threshold: 3,
        });

        const resizeHandle = resizable({
            target: element,
            handles: ['se', 'sw', 'ne', 'nw'],
            handleTheme: 'modern',
            minWidth: 260,
            minHeight: 180,
            onResize: (_el, data) => {
                const comps =
                    popout.node.type === 'component'
                        ? [popout.node]
                        : getItemsByType(popout.node, 'component');
                for (const c of comps) {
                    const host = this.panelHosts.get(c.id);
                    if (host) {
                        this.syncPanelHostMetrics(host, Math.round(data.width), Math.round(data.height - 36), false);
                    }
                }
            },
        });

        return {
            popoutId: popout.popoutId,
            element,
            headerEl,
            titleEl,
            bodyEl,
            dragHandle,
            resizeHandle,
        };
    }

    private closeFloatingPopout(popoutId: string): void {
        const popout = this.activePopouts().find((p) => p.popoutId === popoutId);
        if (!popout) return;

        const comps =
            popout.node.type === 'component'
                ? [popout.node]
                : getItemsByType(popout.node, 'component');
        for (const c of comps) {
            this.destroyPanelHost(c);
        }

        this.activePopouts.update((prev) => prev.filter((p) => p.popoutId !== popoutId));
        this.hub.unregisterPopout(popoutId);
        this.notifyStateChanged();
    }

    private notifyStateChanged(): void {
        if (!this.isInitialised) return;
        this.stateChangedVersion.update((v) => v + 1);
        const cfg = this.toConfig();
        this.hub.publishLayout(this.instanceId, cfg);
        this.onStateChanged?.(cfg);
    }

    private escapeHtml(raw: string): string {
        return raw
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }
}

export { GridLayoutHubService } from './grid-layout.hub.service';
export * from './grid-layout.types';
