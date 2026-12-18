import type {
    GridDropTarget,
    GridDropZone,
    GridItemConfig,
    GridItemType,
    GridLayoutConfig,
    GridLayoutDimensions,
    GridLayoutGeometry,
    GridLayoutLabels,
    GridLayoutNode,
    GridLayoutSettings,
    GridRect,
    GridSplitterRect,
} from './grid-layout.types';

export const DEFAULT_GRID_SETTINGS: Required<GridLayoutSettings> = {
    hasHeaders: true,
    headerPosition: 'top',
    constrainDragToContainer: true,
    reorderEnabled: true,
    selectionEnabled: false,
    popoutWholeStack: false,
    popoutMode: 'auto',
    blockedPopoutsThrowError: false,
    closePopoutsOnUnload: true,
    showPopoutIcon: true,
    showMaximiseIcon: true,
    showCloseIcon: true,
    responsiveMode: 'onload',
    responsiveBreakpoint: 640,
    middleClickClose: true,
};

export const DEFAULT_GRID_DIMENSIONS: Required<GridLayoutDimensions> = {
    borderWidth: 6,
    borderGrabWidth: 14,
    minItemHeight: 90,
    minItemWidth: 120,
    headerHeight: 34,
    dragProxyWidth: 260,
    dragProxyHeight: 160,
};

export const DEFAULT_GRID_LABELS: Required<GridLayoutLabels> = {
    close: 'Close',
    maximise: 'Maximise',
    minimise: 'Restore',
    popout: 'Pop out',
    popin: 'Dock back',
    tabDropdown: 'Additional tabs',
};

let nodeIdCounter = 0;

export function createGridNodeId(prefix = 'gl'): string {
    nodeIdCounter += 1;
    return `${prefix}-${nodeIdCounter}`;
}

export function resetGridNodeIdCounter(): void {
    nodeIdCounter = 0;
}

function cloneNode(node: GridLayoutNode): GridLayoutNode {
    return {
        ...node,
        componentState: node.componentState ? { ...node.componentState } : undefined,
        content: node.content.map(cloneNode),
    };
}

function resolveDefaultTitle(cfg: GridItemConfig): string {
    if (cfg.title !== undefined && cfg.title !== '') return cfg.title;
    if (cfg.componentName) return cfg.componentName;
    if (cfg.componentTag) return cfg.componentTag;
    if (cfg.type === 'stack') return 'Stack';
    if (cfg.type === 'row') return 'Row';
    if (cfg.type === 'column') return 'Column';
    return 'Panel';
}

function configToNode(cfg: GridItemConfig, parentType: GridItemType): GridLayoutNode {
    const rawSize =
        parentType === 'row'
            ? cfg.width ?? cfg.height ?? 0
            : parentType === 'column'
              ? cfg.height ?? cfg.width ?? 0
              : cfg.width ?? cfg.height ?? 100;

    const id = cfg.id || createGridNodeId(cfg.type);
    const children = (cfg.content ?? []).map((child) => configToNode(child, cfg.type));

    const node: GridLayoutNode = {
        id,
        type: cfg.type,
        title: resolveDefaultTitle(cfg),
        size: Number.isFinite(rawSize) && rawSize > 0 ? rawSize : 0,
        minWidth: cfg.minWidth,
        minHeight: cfg.minHeight,
        isClosable: cfg.isClosable ?? true,
        reorderEnabled: cfg.reorderEnabled ?? true,
        cssClass: cfg.cssClass,
        activeItemIndex: cfg.activeItemIndex ?? 0,
        headerPosition: cfg.headerPosition,
        componentName: cfg.componentName,
        componentTag: cfg.componentTag,
        componentState: cfg.componentState ? { ...cfg.componentState } : undefined,
        content: children,
    };

    return node;
}

/**
 * Wraps any direct `component` node under `root`, `row`, or `column` inside an implicit `stack`.
 */
export function ensureStackWrapping(node: GridLayoutNode): GridLayoutNode {
    if (node.type === 'component' || node.type === 'stack') {
        if (node.type === 'stack') {
            node.content = node.content.map((child) => {
                if (child.type === 'component') return child;
                const flattened = collectComponents(child);
                return flattened[0] ?? child;
            });
            if (node.content.length > 0 && (!node.title || node.title === 'Stack')) {
                node.title = node.content[0].title;
            }
        }
        return node;
    }

    const nextChildren: GridLayoutNode[] = [];
    for (const child of node.content) {
        if (child.type === 'component') {
            nextChildren.push({
                id: createGridNodeId('stack'),
                type: 'stack',
                title: child.title,
                size: child.size,
                minWidth: child.minWidth,
                minHeight: child.minHeight,
                isClosable: child.isClosable,
                reorderEnabled: child.reorderEnabled,
                cssClass: child.cssClass,
                activeItemIndex: 0,
                content: [{ ...child, size: 100 }],
            });
        } else {
            nextChildren.push(ensureStackWrapping(child));
        }
    }
    node.content = nextChildren;
    return node;
}

function collectComponents(node: GridLayoutNode): GridLayoutNode[] {
    if (node.type === 'component') return [node];
    const acc: GridLayoutNode[] = [];
    for (const child of node.content) {
        acc.push(...collectComponents(child));
    }
    return acc;
}

/**
 * Normalizes sibling sizes to sum exactly to 100.
 */
export function normalizeSiblingSizes(siblings: GridLayoutNode[]): void {
    if (siblings.length === 0) return;
    if (siblings.length === 1) {
        siblings[0].size = 100;
        return;
    }

    const unspecified: GridLayoutNode[] = [];
    let specifiedSum = 0;

    for (const child of siblings) {
        if (Number.isFinite(child.size) && child.size > 0) {
            specifiedSum += child.size;
        } else {
            unspecified.push(child);
        }
    }

    if (unspecified.length > 0) {
        const remaining = specifiedSum < 100 ? 100 - specifiedSum : 0;
        const share =
            remaining > 0
                ? remaining / unspecified.length
                : 100 / siblings.length;
        for (const child of unspecified) {
            child.size = share;
        }
    }

    const total = siblings.reduce((sum, item) => sum + (item.size > 0 ? item.size : 0), 0);
    if (total <= 0) {
        const equal = 100 / siblings.length;
        siblings.forEach((item) => {
            item.size = equal;
        });
        return;
    }

    let running = 0;
    for (let i = 0; i < siblings.length; i++) {
        if (i === siblings.length - 1) {
            siblings[i].size = Math.max(0.01, Math.round((100 - running) * 10000) / 10000);
        } else {
            const scaled = Math.round(((siblings[i].size / total) * 100) * 10000) / 10000;
            siblings[i].size = scaled;
            running += scaled;
        }
    }
}

/**
 * Prunes empty stacks/containers, collapses redundant single-child row/column wrappers,
 * clamps activeItemIndex, and normalizes sibling sizes.
 */
export function pruneEmptyContainers(node: GridLayoutNode): GridLayoutNode | null {
    if (node.type === 'component') {
        return node;
    }

    const processed: GridLayoutNode[] = [];
    for (const child of node.content) {
        const pruned = pruneEmptyContainers(child);
        if (pruned) {
            processed.push(pruned);
        }
    }
    node.content = processed;

    if (node.type === 'stack') {
        if (node.content.length === 0) return null;
        if (node.activeItemIndex < 0 || node.activeItemIndex >= node.content.length) {
            node.activeItemIndex = Math.max(0, Math.min(node.activeItemIndex, node.content.length - 1));
        }
        const active = node.content[node.activeItemIndex];
        if (active) {
            node.title = active.title;
        }
        return node;
    }

    if (node.type === 'row' || node.type === 'column') {
        if (node.content.length === 0) return null;

        // Flatten nested same-type containers (e.g. row inside row)
        const flattened: GridLayoutNode[] = [];
        for (const child of node.content) {
            if (child.type === node.type) {
                for (const grandChild of child.content) {
                    flattened.push({
                        ...grandChild,
                        size: (child.size * grandChild.size) / 100,
                    });
                }
            } else {
                flattened.push(child);
            }
        }
        node.content = flattened;

        if (node.content.length === 1) {
            const single = node.content[0];
            return {
                ...single,
                size: node.size || single.size,
            };
        }

        normalizeSiblingSizes(node.content);
        return node;
    }

    // Root node
    if (node.content.length > 1) {
        normalizeSiblingSizes(node.content);
    } else if (node.content.length === 1) {
        node.content[0].size = 100;
    }
    return node;
}

/**
 * Converts a user-supplied `GridLayoutConfig` into a normalized `GridLayoutNode` tree.
 */
export function normalizeLayoutConfig(config: GridLayoutConfig): GridLayoutNode {
    const root: GridLayoutNode = {
        id: 'root',
        type: 'root',
        title: 'Root',
        size: 100,
        isClosable: false,
        reorderEnabled: true,
        activeItemIndex: 0,
        content: (config.content ?? []).map((item) => configToNode(item, config.content.length > 1 ? 'row' : 'root')),
    };

    ensureStackWrapping(root);
    pruneEmptyContainers(root);
    return root;
}

export function normalizeTree(root: GridLayoutNode): GridLayoutNode {
    const copy = cloneNode(root);
    ensureStackWrapping(copy);
    pruneEmptyContainers(copy);
    return copy;
}

export function findNodeById(root: GridLayoutNode | null, id: string): GridLayoutNode | null {
    if (!root) return null;
    if (root.id === id) return root;
    for (const child of root.content) {
        const found = findNodeById(child, id);
        if (found) return found;
    }
    return null;
}

export function findParentOf(
    root: GridLayoutNode | null,
    targetId: string,
): { parent: GridLayoutNode; index: number } | null {
    if (!root) return null;
    for (let i = 0; i < root.content.length; i++) {
        const child = root.content[i];
        if (child.id === targetId) {
            return { parent: root, index: i };
        }
        const nested = findParentOf(child, targetId);
        if (nested) return nested;
    }
    return null;
}

export function isDescendant(ancestor: GridLayoutNode, targetId: string): boolean {
    if (ancestor.id === targetId) return true;
    return ancestor.content.some((child) => isDescendant(child, targetId));
}

export function getItemsByFilter(
    root: GridLayoutNode | null,
    predicate: (node: GridLayoutNode) => boolean,
): GridLayoutNode[] {
    if (!root) return [];
    const results: GridLayoutNode[] = [];
    const walk = (node: GridLayoutNode) => {
        if (predicate(node)) {
            results.push(node);
        }
        for (const child of node.content) {
            walk(child);
        }
    };
    walk(root);
    return results;
}

export function getItemsById(root: GridLayoutNode | null, id: string): GridLayoutNode[] {
    return getItemsByFilter(root, (node) => node.id === id);
}

export function getItemsByType(root: GridLayoutNode | null, type: GridItemType): GridLayoutNode[] {
    return getItemsByFilter(root, (node) => node.type === type);
}

export function getComponentsByName(root: GridLayoutNode | null, componentName: string): GridLayoutNode[] {
    return getItemsByFilter(
        root,
        (node) => node.type === 'component' && node.componentName === componentName,
    );
}

export function countNodesByType(root: GridLayoutNode | null, type: GridItemType): number {
    return getItemsByType(root, type).length;
}

function getHeaderInset(
    node: GridLayoutNode,
    settings: GridLayoutSettings,
    dimensions: GridLayoutDimensions,
): { top: number; bottom: number; left: number; right: number } {
    if (settings.hasHeaders === false) {
        return { top: 0, bottom: 0, left: 0, right: 0 };
    }
    const headerHeight = dimensions.headerHeight ?? DEFAULT_GRID_DIMENSIONS.headerHeight;
    const pos = node.headerPosition ?? settings.headerPosition ?? 'top';
    return {
        top: pos === 'top' ? headerHeight : 0,
        bottom: pos === 'bottom' ? headerHeight : 0,
        left: pos === 'left' ? headerHeight : 0,
        right: pos === 'right' ? headerHeight : 0,
    };
}

/**
 * Computes exact stage pixel geometry for every node and splitter in the tree.
 */
export function computeLayoutGeometry(
    root: GridLayoutNode | null,
    stageWidth: number,
    stageHeight: number,
    dimensions: GridLayoutDimensions = DEFAULT_GRID_DIMENSIONS,
    settings: GridLayoutSettings = DEFAULT_GRID_SETTINGS,
    maximizedStackId: string | null = null,
): GridLayoutGeometry {
    const nodeRects = new Map<string, GridRect>();
    const splitters: GridSplitterRect[] = [];

    const safeW = Math.max(0, stageWidth);
    const safeH = Math.max(0, stageHeight);

    if (!root || root.content.length === 0) {
        return { nodeRects, splitters, responsiveStacked: false };
    }

    const borderWidth = dimensions.borderWidth ?? DEFAULT_GRID_DIMENSIONS.borderWidth;
    const minItemHeight = dimensions.minItemHeight ?? DEFAULT_GRID_DIMENSIONS.minItemHeight;
    const responsiveMode = settings.responsiveMode ?? DEFAULT_GRID_SETTINGS.responsiveMode;
    const breakpoint = settings.responsiveBreakpoint ?? DEFAULT_GRID_SETTINGS.responsiveBreakpoint;
    const responsiveStacked =
        responsiveMode !== 'none' &&
        safeW > 0 &&
        safeW < breakpoint &&
        !maximizedStackId;

    if (responsiveStacked) {
        const stacks = getItemsByType(root, 'stack');
        if (stacks.length > 0) {
            const totalSplitters = Math.max(0, stacks.length - 1) * borderWidth;
            const eachHeight = Math.max(
                minItemHeight,
                (safeH - totalSplitters) / stacks.length,
            );
            let cursorY = 0;
            for (let i = 0; i < stacks.length; i++) {
                const stack = stacks[i];
                const rect: GridRect = {
                    x: 0,
                    y: cursorY,
                    width: safeW,
                    height: eachHeight,
                };
                nodeRects.set(stack.id, rect);
                const inset = getHeaderInset(stack, settings, dimensions);
                const contentRect: GridRect = {
                    x: rect.x + inset.left,
                    y: rect.y + inset.top,
                    width: Math.max(0, rect.width - inset.left - inset.right),
                    height: Math.max(0, rect.height - inset.top - inset.bottom),
                };
                for (const child of stack.content) {
                    nodeRects.set(child.id, contentRect);
                }
                cursorY += eachHeight + borderWidth;
            }
            return { nodeRects, splitters, responsiveStacked: true };
        }
    }

    const layoutNode = (node: GridLayoutNode, rect: GridRect) => {
        nodeRects.set(node.id, rect);

        if (node.type === 'stack') {
            const inset = getHeaderInset(node, settings, dimensions);
            const contentRect: GridRect = {
                x: rect.x + inset.left,
                y: rect.y + inset.top,
                width: Math.max(0, rect.width - inset.left - inset.right),
                height: Math.max(0, rect.height - inset.top - inset.bottom),
            };
            for (const child of node.content) {
                nodeRects.set(child.id, contentRect);
            }
            return;
        }

        if (node.type === 'component') {
            return;
        }

        if (node.type === 'root') {
            if (node.content.length === 1) {
                layoutNode(node.content[0], rect);
                return;
            }
            // Fall through and lay out multiple root children horizontally like a row
        }

        const isRow = node.type === 'row' || node.type === 'root';
        const children = node.content;
        const count = children.length;
        if (count === 0) return;

        const totalSplitterSpan = Math.max(0, count - 1) * borderWidth;
        const totalSize = children.reduce((acc, c) => acc + (c.size > 0 ? c.size : 0), 0) || 100;

        if (isRow) {
            const availWidth = Math.max(0, rect.width - totalSplitterSpan);
            let cursorX = rect.x;
            for (let i = 0; i < count; i++) {
                const child = children[i];
                const isLast = i === count - 1;
                const childW = isLast
                    ? Math.max(0, rect.x + rect.width - cursorX)
                    : Math.round(((child.size / totalSize) * availWidth) * 100) / 100;

                layoutNode(child, {
                    x: cursorX,
                    y: rect.y,
                    width: childW,
                    height: rect.height,
                });

                cursorX += childW;
                if (!isLast) {
                    splitters.push({
                        id: `splitter:${node.id}:${i}`,
                        parentId: node.id,
                        orientation: 'horizontal',
                        beforeIndex: i,
                        afterIndex: i + 1,
                        x: cursorX,
                        y: rect.y,
                        width: borderWidth,
                        height: rect.height,
                    });
                    cursorX += borderWidth;
                }
            }
        } else {
            const availHeight = Math.max(0, rect.height - totalSplitterSpan);
            let cursorY = rect.y;
            for (let i = 0; i < count; i++) {
                const child = children[i];
                const isLast = i === count - 1;
                const childH = isLast
                    ? Math.max(0, rect.y + rect.height - cursorY)
                    : Math.round(((child.size / totalSize) * availHeight) * 100) / 100;

                layoutNode(child, {
                    x: rect.x,
                    y: cursorY,
                    width: rect.width,
                    height: childH,
                });

                cursorY += childH;
                if (!isLast) {
                    splitters.push({
                        id: `splitter:${node.id}:${i}`,
                        parentId: node.id,
                        orientation: 'vertical',
                        beforeIndex: i,
                        afterIndex: i + 1,
                        x: rect.x,
                        y: cursorY,
                        width: rect.width,
                        height: borderWidth,
                    });
                    cursorY += borderWidth;
                }
            }
        }
    };

    layoutNode(root, { x: 0, y: 0, width: safeW, height: safeH });

    if (maximizedStackId) {
        const maxStack = findNodeById(root, maximizedStackId);
        if (maxStack && maxStack.type === 'stack') {
            const fullRect: GridRect = { x: 0, y: 0, width: safeW, height: safeH };
            nodeRects.set(maxStack.id, fullRect);
            const inset = getHeaderInset(maxStack, settings, dimensions);
            const contentRect: GridRect = {
                x: inset.left,
                y: inset.top,
                width: Math.max(0, safeW - inset.left - inset.right),
                height: Math.max(0, safeH - inset.top - inset.bottom),
            };
            for (const child of maxStack.content) {
                nodeRects.set(child.id, contentRect);
            }
        }
    }

    return { nodeRects, splitters, responsiveStacked: false };
}

export function computeNodeMinSpan(
    node: GridLayoutNode,
    isHorizontalAxis: boolean,
    globalMinPx: number,
    borderWidth: number,
): number {
    const ownMin = isHorizontalAxis ? node.minWidth : node.minHeight;
    const baseMin = ownMin !== undefined && Number.isFinite(ownMin) ? Math.max(0, ownMin) : globalMinPx;

    if (node.type === 'stack') {
        let childMaxMin = baseMin;
        for (const child of node.content) {
            const cMin = isHorizontalAxis ? child.minWidth : child.minHeight;
            if (cMin !== undefined && Number.isFinite(cMin)) {
                childMaxMin = Math.max(childMaxMin, cMin);
            }
        }
        return childMaxMin;
    }

    if (node.type === 'component') {
        return baseMin;
    }

    if (node.content.length === 0) return baseMin;

    const sameAxis =
        (isHorizontalAxis && (node.type === 'row' || node.type === 'root')) ||
        (!isHorizontalAxis && node.type === 'column');

    if (sameAxis) {
        const sumChildren = node.content.reduce(
            (sum, child) => sum + computeNodeMinSpan(child, isHorizontalAxis, globalMinPx, borderWidth),
            0,
        );
        const splitterSum = Math.max(0, node.content.length - 1) * borderWidth;
        return Math.max(baseMin, sumChildren + splitterSum);
    }

    let maxChild = baseMin;
    for (const child of node.content) {
        maxChild = Math.max(maxChild, computeNodeMinSpan(child, isHorizontalAxis, globalMinPx, borderWidth));
    }
    return maxChild;
}

/**
 * Computes updated sibling sizes after dragging a splitter by `deltaPx` from its initial position.
 */
export function solveSplitterResize(
    root: GridLayoutNode,
    parentId: string,
    beforeIndex: number,
    deltaPx: number,
    parentSpanPx: number,
    borderWidth: number,
    globalMinPx: number,
    isRow: boolean,
): GridLayoutNode {
    const parent = findNodeById(root, parentId);
    if (!parent || beforeIndex < 0 || beforeIndex >= parent.content.length - 1) {
        return root;
    }

    const totalSplitterSpan = Math.max(0, parent.content.length - 1) * borderWidth;
    const availSpan = Math.max(1, parentSpanPx - totalSplitterSpan);

    const beforeNode = parent.content[beforeIndex];
    const afterNode = parent.content[beforeIndex + 1];
    const combinedPct = beforeNode.size + afterNode.size;
    if (combinedPct <= 0) return root;

    const combinedPx = (combinedPct / 100) * availSpan;
    const startBeforePx = (beforeNode.size / 100) * availSpan;

    let minBeforePx = computeNodeMinSpan(beforeNode, isRow, globalMinPx, borderWidth);
    let minAfterPx = computeNodeMinSpan(afterNode, isRow, globalMinPx, borderWidth);

    if (minBeforePx + minAfterPx > combinedPx) {
        const ratio = minBeforePx / (minBeforePx + minAfterPx);
        minBeforePx = combinedPx * ratio;
        minAfterPx = combinedPx - minBeforePx;
    }

    const clampedBeforePx = Math.max(
        minBeforePx,
        Math.min(combinedPx - minAfterPx, startBeforePx + deltaPx),
    );
    const clampedAfterPx = Math.max(0, combinedPx - clampedBeforePx);

    const nextBeforeSize = Math.round(((clampedBeforePx / availSpan) * 100) * 10000) / 10000;
    const nextAfterSize = Math.round((combinedPct - nextBeforeSize) * 10000) / 10000;

    if (clampedAfterPx < 0) return root;

    const nextRoot = cloneNode(root);
    const nextParent = findNodeById(nextRoot, parentId);
    if (!nextParent) return root;

    nextParent.content[beforeIndex].size = nextBeforeSize;
    nextParent.content[beforeIndex + 1].size = nextAfterSize;
    return nextRoot;
}

export interface ResolveDropZoneInput {
    kind: 'header' | 'stack' | 'root';
    targetId: string;
    pointerX: number;
    pointerY: number;
    targetRect: GridRect;
    stageRect: GridRect;
    headerPosition?: 'top' | 'bottom' | 'left' | 'right';
    tabRects?: GridRect[];
    edgeFraction?: number;
    rootEdgeThresholdPx?: number;
}

/**
 * Classifies pointer coordinates over a stack header, stack body, or outer root frame
 * into a concrete `GridDropTarget` with `.gl-drop-indicator` preview coordinates.
 */
export function resolveDropZone(input: ResolveDropZoneInput): GridDropTarget | null {
    const {
        kind,
        targetId,
        pointerX,
        pointerY,
        targetRect,
        stageRect,
        headerPosition = 'top',
        tabRects = [],
        edgeFraction = 0.25,
        rootEdgeThresholdPx = 24,
    } = input;

    if (kind === 'header') {
        const verticalTabs = headerPosition === 'left' || headerPosition === 'right';
        let tabIndex = tabRects.length;
        for (let i = 0; i < tabRects.length; i++) {
            const tr = tabRects[i];
            const mid = verticalTabs ? tr.y + tr.height / 2 : tr.x + tr.width / 2;
            const ptr = verticalTabs ? pointerY : pointerX;
            if (ptr < mid) {
                tabIndex = i;
                break;
            }
        }

        return {
            targetId,
            zone: 'header',
            tabIndex,
            previewRect: {
                x: targetRect.x - stageRect.x,
                y: targetRect.y - stageRect.y,
                width: targetRect.width,
                height: targetRect.height,
            },
        };
    }

    if (kind === 'root') {
        const relX = pointerX - stageRect.x;
        const relY = pointerY - stageRect.y;
        const distLeft = relX;
        const distRight = stageRect.width - relX;
        const distTop = relY;
        const distBottom = stageRect.height - relY;

        const minDist = Math.min(distLeft, distRight, distTop, distBottom);
        if (minDist > rootEdgeThresholdPx) {
            return null;
        }

        let zone: GridDropZone = 'root-left';
        let previewRect: GridRect;

        if (minDist === distLeft) {
            zone = 'root-left';
            previewRect = { x: 0, y: 0, width: stageRect.width * 0.25, height: stageRect.height };
        } else if (minDist === distRight) {
            zone = 'root-right';
            previewRect = {
                x: stageRect.width * 0.75,
                y: 0,
                width: stageRect.width * 0.25,
                height: stageRect.height,
            };
        } else if (minDist === distTop) {
            zone = 'root-top';
            previewRect = { x: 0, y: 0, width: stageRect.width, height: stageRect.height * 0.25 };
        } else {
            zone = 'root-bottom';
            previewRect = {
                x: 0,
                y: stageRect.height * 0.75,
                width: stageRect.width,
                height: stageRect.height * 0.25,
            };
        }

        return {
            targetId: 'root',
            zone,
            previewRect,
        };
    }

    // Stack body 5-zone partitioning
    const w = Math.max(1, targetRect.width);
    const h = Math.max(1, targetRect.height);
    const nx = (pointerX - targetRect.x) / w;
    const ny = (pointerY - targetRect.y) / h;

    const localX = targetRect.x - stageRect.x;
    const localY = targetRect.y - stageRect.y;

    const edgeScores: Array<{ zone: GridDropZone; dist: number; preview: GridRect }> = [];
    if (nx < edgeFraction) {
        edgeScores.push({
            zone: 'left',
            dist: nx,
            preview: { x: localX, y: localY, width: w * 0.5, height: h },
        });
    }
    if (nx > 1 - edgeFraction) {
        edgeScores.push({
            zone: 'right',
            dist: 1 - nx,
            preview: { x: localX + w * 0.5, y: localY, width: w * 0.5, height: h },
        });
    }
    if (ny < edgeFraction) {
        edgeScores.push({
            zone: 'top',
            dist: ny,
            preview: { x: localX, y: localY, width: w, height: h * 0.5 },
        });
    }
    if (ny > 1 - edgeFraction) {
        edgeScores.push({
            zone: 'bottom',
            dist: 1 - ny,
            preview: { x: localX, y: localY + h * 0.5, width: w, height: h * 0.5 },
        });
    }

    if (edgeScores.length > 0) {
        edgeScores.sort((a, b) => a.dist - b.dist);
        const best = edgeScores[0];
        return {
            targetId,
            zone: best.zone,
            previewRect: best.preview,
        };
    }

    return {
        targetId,
        zone: 'center',
        previewRect: { x: localX, y: localY, width: w, height: h },
    };
}

function wrapInStackIfComponent(node: GridLayoutNode): GridLayoutNode {
    if (node.type === 'stack') return node;
    if (node.type === 'component') {
        return {
            id: createGridNodeId('stack'),
            type: 'stack',
            title: node.title,
            size: node.size || 50,
            minWidth: node.minWidth,
            minHeight: node.minHeight,
            isClosable: node.isClosable,
            reorderEnabled: node.reorderEnabled,
            cssClass: node.cssClass,
            activeItemIndex: 0,
            content: [{ ...node, size: 100 }],
        };
    }
    return node;
}

function extractNodeById(
    node: GridLayoutNode,
    itemId: string,
): { extracted: GridLayoutNode | null; fromParentId: string | null; fromIndex: number } {
    for (let i = 0; i < node.content.length; i++) {
        const child = node.content[i];
        if (child.id === itemId) {
            const [extracted] = node.content.splice(i, 1);
            return { extracted, fromParentId: node.id, fromIndex: i };
        }
        const nested = extractNodeById(child, itemId);
        if (nested.extracted) return nested;
    }
    return { extracted: null, fromParentId: null, fromIndex: -1 };
}

function applyDropInsertion(
    root: GridLayoutNode,
    incoming: GridLayoutNode,
    dropTarget: GridDropTarget,
): boolean {
    const { targetId, zone, tabIndex } = dropTarget;

    if (root.content.length === 0) {
        const stack = wrapInStackIfComponent(incoming);
        stack.size = 100;
        root.content.push(stack);
        return true;
    }

    if (zone === 'root-left' || zone === 'root-right' || zone === 'root-top' || zone === 'root-bottom') {
        const orientation = zone === 'root-left' || zone === 'root-right' ? 'row' : 'column';
        const before = zone === 'root-left' || zone === 'root-top';
        const newStack = wrapInStackIfComponent(incoming);
        newStack.size = 25;

        if (root.content.length === 1 && root.content[0].type === orientation) {
            const container = root.content[0];
            container.content.forEach((c) => {
                c.size = c.size * 0.75;
            });
            if (before) {
                container.content.unshift(newStack);
            } else {
                container.content.push(newStack);
            }
            normalizeSiblingSizes(container.content);
        } else {
            const existing = root.content.length === 1 ? root.content[0] : {
                id: createGridNodeId('row'),
                type: 'row' as const,
                title: 'Row',
                size: 75,
                isClosable: true,
                reorderEnabled: true,
                activeItemIndex: 0,
                content: root.content,
            };
            existing.size = 75;
            const wrapper: GridLayoutNode = {
                id: createGridNodeId(orientation),
                type: orientation,
                title: orientation === 'row' ? 'Row' : 'Column',
                size: 100,
                isClosable: true,
                reorderEnabled: true,
                activeItemIndex: 0,
                content: before ? [newStack, existing] : [existing, newStack],
            };
            normalizeSiblingSizes(wrapper.content);
            root.content = [wrapper];
        }
        return true;
    }

    const targetNode = findNodeById(root, targetId);
    if (!targetNode) return false;

    if (zone === 'header' || zone === 'center') {
        if (targetNode.type !== 'stack') return false;
        const itemsToInsert =
            incoming.type === 'stack' ? incoming.content : [incoming];
        if (itemsToInsert.length === 0) return false;

        const insertAt =
            tabIndex !== undefined
                ? Math.max(0, Math.min(tabIndex, targetNode.content.length))
                : targetNode.content.length;

        targetNode.content.splice(insertAt, 0, ...itemsToInsert);
        targetNode.activeItemIndex = insertAt;
        targetNode.title = targetNode.content[insertAt].title;
        return true;
    }

    // Directional split ('left' | 'right' | 'top' | 'bottom')
    const orientation = zone === 'left' || zone === 'right' ? 'row' : 'column';
    const before = zone === 'left' || zone === 'top';
    const newStack = wrapInStackIfComponent(incoming);

    const parentInfo = findParentOf(root, targetId);
    if (!parentInfo) return false;
    const { parent, index } = parentInfo;

    if (parent.type === orientation) {
        const half = targetNode.size / 2;
        targetNode.size = half;
        newStack.size = half;
        const insertIdx = before ? index : index + 1;
        parent.content.splice(insertIdx, 0, newStack);
        normalizeSiblingSizes(parent.content);
        return true;
    }

    const originalSize = targetNode.size || 100;
    targetNode.size = 50;
    newStack.size = 50;
    const splitContainer: GridLayoutNode = {
        id: createGridNodeId(orientation),
        type: orientation,
        title: orientation === 'row' ? 'Row' : 'Column',
        size: originalSize,
        isClosable: true,
        reorderEnabled: true,
        activeItemIndex: 0,
        content: before ? [newStack, targetNode] : [targetNode, newStack],
    };
    parent.content.splice(index, 1, splitContainer);
    return true;
}

/**
 * Moves an existing node (tab component or whole stack) to a resolved `GridDropTarget`.
 * Returns null if the move is a no-op or violates self-drop / cycle guards.
 */
export function moveItemToDropTarget(
    root: GridLayoutNode,
    itemId: string,
    dropTarget: GridDropTarget,
): GridLayoutNode | null {
    const existing = findNodeById(root, itemId);
    if (!existing) return null;
    if (isDescendant(existing, dropTarget.targetId)) {
        // Dropping a whole stack onto itself or its own header is a no-op
        return null;
    }

    const currentParentInfo = findParentOf(root, itemId);
    if (
        currentParentInfo &&
        currentParentInfo.parent.id === dropTarget.targetId &&
        (dropTarget.zone === 'center' || dropTarget.zone === 'header')
    ) {
        if (currentParentInfo.parent.content.length <= 1) {
            return null;
        }
        const rawTargetIndex = dropTarget.tabIndex ?? currentParentInfo.parent.content.length - 1;
        const adjusted =
            rawTargetIndex > currentParentInfo.index ? rawTargetIndex - 1 : rawTargetIndex;
        if (adjusted === currentParentInfo.index) {
            return null;
        }
        return reorderTabInStack(root, currentParentInfo.parent.id, currentParentInfo.index, adjusted);
    }

    // Also guard splitting a single-tab stack onto itself
    if (
        currentParentInfo &&
        currentParentInfo.parent.id === dropTarget.targetId &&
        currentParentInfo.parent.content.length === 1
    ) {
        return null;
    }

    const nextRoot = cloneNode(root);
    const { extracted } = extractNodeById(nextRoot, itemId);
    if (!extracted) return null;

    if (!applyDropInsertion(nextRoot, extracted, dropTarget)) {
        return null;
    }

    ensureStackWrapping(nextRoot);
    pruneEmptyContainers(nextRoot);
    return nextRoot;
}

/**
 * Inserts a new `GridItemConfig` (e.g. from an external drag source) at a resolved `GridDropTarget`.
 */
export function insertItemAtDropTarget(
    root: GridLayoutNode | null,
    itemConfig: GridItemConfig,
    dropTarget: GridDropTarget,
): GridLayoutNode {
    const baseRoot: GridLayoutNode = root
        ? cloneNode(root)
        : {
              id: 'root',
              type: 'root',
              title: 'Root',
              size: 100,
              isClosable: false,
              reorderEnabled: true,
              activeItemIndex: 0,
              content: [],
          };

    const incoming = configToNode(itemConfig, 'root');
    if (incoming.size <= 0) {
        incoming.size = 50;
    }
    ensureStackWrapping(incoming);
    applyDropInsertion(baseRoot, incoming, dropTarget);
    ensureStackWrapping(baseRoot);
    pruneEmptyContainers(baseRoot);
    return baseRoot;
}

export function addChildNode(
    root: GridLayoutNode | null,
    itemConfig: GridItemConfig,
    targetParentId?: string,
    index?: number,
): { root: GridLayoutNode; inserted: GridLayoutNode | null } {
    const baseRoot: GridLayoutNode = root
        ? cloneNode(root)
        : {
              id: 'root',
              type: 'root',
              title: 'Root',
              size: 100,
              isClosable: false,
              reorderEnabled: true,
              activeItemIndex: 0,
              content: [],
          };

    const targetParent = targetParentId ? findNodeById(baseRoot, targetParentId) : baseRoot;
    if (!targetParent) return { root: baseRoot, inserted: null };

    const newNode = configToNode(itemConfig, targetParent.type);
    const insertAt =
        index !== undefined
            ? Math.max(0, Math.min(index, targetParent.content.length))
            : targetParent.content.length;

    if (targetParent.type === 'stack') {
        if (newNode.type === 'component') {
            targetParent.content.splice(insertAt, 0, newNode);
            targetParent.activeItemIndex = insertAt;
            targetParent.title = newNode.title;
        } else {
            const comps = collectComponents(newNode);
            targetParent.content.splice(insertAt, 0, ...comps);
            if (comps.length > 0) {
                targetParent.activeItemIndex = insertAt;
                targetParent.title = comps[0].title;
            }
        }
    } else if (targetParent.type === 'root' && targetParent.content.length === 1 && targetParent.content[0].type !== 'stack') {
        const container = targetParent.content[0];
        const wrapped = wrapInStackIfComponent(newNode);
        if (wrapped.size <= 0) wrapped.size = 100 / (container.content.length + 1);
        container.content.splice(insertAt, 0, wrapped);
        normalizeSiblingSizes(container.content);
    } else if (targetParent.type === 'root' && targetParent.content.length === 1 && targetParent.content[0].type === 'stack') {
        // Wrap root's single stack in a row to place side-by-side
        const existingStack = targetParent.content[0];
        const wrapped = wrapInStackIfComponent(newNode);
        existingStack.size = 50;
        wrapped.size = 50;
        const row: GridLayoutNode = {
            id: createGridNodeId('row'),
            type: 'row',
            title: 'Row',
            size: 100,
            isClosable: true,
            reorderEnabled: true,
            activeItemIndex: 0,
            content: insertAt === 0 ? [wrapped, existingStack] : [existingStack, wrapped],
        };
        targetParent.content = [row];
    } else {
        const wrapped = wrapInStackIfComponent(newNode);
        if (wrapped.size <= 0) wrapped.size = 100 / (targetParent.content.length + 1);
        targetParent.content.splice(insertAt, 0, wrapped);
        normalizeSiblingSizes(targetParent.content);
    }

    ensureStackWrapping(baseRoot);
    pruneEmptyContainers(baseRoot);
    const inserted = findNodeById(baseRoot, newNode.id);
    return { root: baseRoot, inserted };
}

export function removeNodeById(
    root: GridLayoutNode,
    itemId: string,
): { root: GridLayoutNode; removed: GridLayoutNode | null } {
    const nextRoot = cloneNode(root);
    const { extracted } = extractNodeById(nextRoot, itemId);
    if (!extracted) {
        return { root, removed: null };
    }
    pruneEmptyContainers(nextRoot);
    return { root: nextRoot, removed: extracted };
}

export function replaceNodeById(
    root: GridLayoutNode,
    oldItemId: string,
    newConfig: GridItemConfig,
): { root: GridLayoutNode; inserted: GridLayoutNode | null } {
    const nextRoot = cloneNode(root);
    const parentInfo = findParentOf(nextRoot, oldItemId);
    if (!parentInfo) return { root, inserted: null };

    const { parent, index } = parentInfo;
    const oldNode = parent.content[index];
    const replacement = configToNode(newConfig, parent.type);
    if (replacement.size <= 0) {
        replacement.size = oldNode.size;
    }

    parent.content.splice(index, 1, replacement);
    ensureStackWrapping(nextRoot);
    pruneEmptyContainers(nextRoot);
    const inserted = findNodeById(nextRoot, replacement.id);
    return { root: nextRoot, inserted };
}

export function reorderTabInStack(
    root: GridLayoutNode,
    stackId: string,
    fromIndex: number,
    toIndex: number,
): GridLayoutNode | null {
    const targetStack = findNodeById(root, stackId);
    if (!targetStack || targetStack.type !== 'stack') return null;
    if (
        fromIndex < 0 ||
        fromIndex >= targetStack.content.length ||
        toIndex < 0 ||
        toIndex >= targetStack.content.length ||
        fromIndex === toIndex
    ) {
        return null;
    }

    const nextRoot = cloneNode(root);
    const nextStack = findNodeById(nextRoot, stackId);
    if (!nextStack) return null;

    const activeId = nextStack.content[nextStack.activeItemIndex]?.id;
    const [moved] = nextStack.content.splice(fromIndex, 1);
    nextStack.content.splice(toIndex, 0, moved);

    if (activeId) {
        const idx = nextStack.content.findIndex((c) => c.id === activeId);
        nextStack.activeItemIndex = idx >= 0 ? idx : toIndex;
    }
    const active = nextStack.content[nextStack.activeItemIndex];
    if (active) {
        nextStack.title = active.title;
    }

    return nextRoot;
}

export function setActiveTabById(
    root: GridLayoutNode,
    itemId: string,
): { root: GridLayoutNode; stackId: string; item: GridLayoutNode } | null {
    const parentInfo = findParentOf(root, itemId);
    if (!parentInfo || parentInfo.parent.type !== 'stack') return null;

    const nextRoot = cloneNode(root);
    const nextParent = findNodeById(nextRoot, parentInfo.parent.id);
    if (!nextParent) return null;

    nextParent.activeItemIndex = parentInfo.index;
    const item = nextParent.content[parentInfo.index];
    nextParent.title = item.title;
    return { root: nextRoot, stackId: nextParent.id, item };
}

export function updateNodeTitle(root: GridLayoutNode, itemId: string, title: string): GridLayoutNode {
    const nextRoot = cloneNode(root);
    const target = findNodeById(nextRoot, itemId);
    if (!target) return root;
    target.title = title;
    const parentInfo = findParentOf(nextRoot, itemId);
    if (parentInfo && parentInfo.parent.type === 'stack') {
        const stack = parentInfo.parent;
        if (stack.content[stack.activeItemIndex]?.id === itemId) {
            stack.title = title;
        }
    }
    return nextRoot;
}

function nodeToConfig(node: GridLayoutNode, parentType: GridItemType): GridItemConfig {
    const cfg: GridItemConfig = {
        id: node.id,
        type: node.type === 'root' ? 'row' : node.type,
    };

    if (node.title) cfg.title = node.title;
    if (parentType === 'row') cfg.width = Math.round(node.size * 10000) / 10000;
    if (parentType === 'column') cfg.height = Math.round(node.size * 10000) / 10000;
    if (node.minWidth !== undefined) cfg.minWidth = node.minWidth;
    if (node.minHeight !== undefined) cfg.minHeight = node.minHeight;
    if (!node.isClosable) cfg.isClosable = false;
    if (!node.reorderEnabled) cfg.reorderEnabled = false;
    if (node.cssClass) cfg.cssClass = node.cssClass;
    if (node.headerPosition) cfg.headerPosition = node.headerPosition;

    if (node.type === 'stack') {
        cfg.activeItemIndex = node.activeItemIndex;
    }

    if (node.type === 'component') {
        if (node.componentName) cfg.componentName = node.componentName;
        if (node.componentTag) cfg.componentTag = node.componentTag;
        if (node.componentState) cfg.componentState = { ...node.componentState };
    } else if (node.content.length > 0) {
        cfg.content = node.content.map((child) => nodeToConfig(child, node.type));
    }

    return cfg;
}

export function toLayoutConfig(
    root: GridLayoutNode | null,
    settings?: GridLayoutSettings,
    dimensions?: GridLayoutDimensions,
    labels?: GridLayoutLabels,
): GridLayoutConfig {
    const content = root ? root.content.map((child) => nodeToConfig(child, root.type)) : [];
    const config: GridLayoutConfig = { content };
    if (settings) config.settings = { ...settings };
    if (dimensions) config.dimensions = { ...dimensions };
    if (labels) config.labels = { ...labels };
    return config;
}

const MINIFY_KEY_MAP: Record<string, string> = {
    settings: '0',
    hasHeaders: '1',
    headerPosition: '2',
    constrainDragToContainer: '3',
    reorderEnabled: '4',
    selectionEnabled: '5',
    popoutWholeStack: '6',
    popoutMode: '7',
    blockedPopoutsThrowError: '8',
    closePopoutsOnUnload: '9',
    showPopoutIcon: 'a',
    showMaximiseIcon: 'b',
    showCloseIcon: 'c',
    responsiveMode: 'd',
    responsiveBreakpoint: 'e',
    middleClickClose: 'f',
    dimensions: 'g',
    borderWidth: 'h',
    borderGrabWidth: 'i',
    minItemHeight: 'j',
    minItemWidth: 'k',
    headerHeight: 'l',
    dragProxyWidth: 'm',
    dragProxyHeight: 'n',
    labels: 'o',
    close: 'p',
    maximise: 'q',
    minimise: 'r',
    popout: 's',
    popin: 't',
    tabDropdown: 'u',
    content: 'v',
    id: 'w',
    type: 'x',
    title: 'y',
    width: 'z',
    height: 'A',
    minWidth: 'B',
    minHeight: 'C',
    isClosable: 'D',
    cssClass: 'E',
    activeItemIndex: 'F',
    componentName: 'G',
    componentTag: 'H',
    componentState: 'I',
};

const UNMINIFY_KEY_MAP: Record<string, string> = Object.fromEntries(
    Object.entries(MINIFY_KEY_MAP).map(([full, short]) => [short, full]),
);

const TYPE_TO_CODE: Record<string, number> = {
    row: 0,
    column: 1,
    stack: 2,
    component: 3,
};

const CODE_TO_TYPE: Record<number, Exclude<GridItemType, 'root'>> = {
    0: 'row',
    1: 'column',
    2: 'stack',
    3: 'component',
};

function transformKeys(
    value: unknown,
    keyMap: Record<string, string>,
    isMinify: boolean,
    preserveUserState = false,
): unknown {
    if (Array.isArray(value)) {
        return value.map((item) => transformKeys(item, keyMap, isMinify, preserveUserState));
    }
    if (value && typeof value === 'object') {
        const result: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
            if (v === undefined) continue;
            if (preserveUserState) {
                result[k] = transformKeys(v, keyMap, isMinify, true);
                continue;
            }
            const nextKey = keyMap[k] ?? k;
            const isStateObject =
                (isMinify && k === 'componentState') ||
                (!isMinify && nextKey === 'componentState');
            let nextVal = transformKeys(v, keyMap, isMinify, isStateObject);
            if (isMinify && k === 'type' && typeof nextVal === 'string' && nextVal in TYPE_TO_CODE) {
                nextVal = TYPE_TO_CODE[nextVal];
            } else if (!isMinify && nextKey === 'type' && typeof nextVal === 'number' && nextVal in CODE_TO_TYPE) {
                nextVal = CODE_TO_TYPE[nextVal];
            }
            result[nextKey] = nextVal;
        }
        return result;
    }
    return value;
}

export function minifyLayoutConfig(config: GridLayoutConfig): Record<string, unknown> {
    return transformKeys(config, MINIFY_KEY_MAP, true) as Record<string, unknown>;
}

export function unminifyLayoutConfig(minified: Record<string, unknown>): GridLayoutConfig {
    return transformKeys(minified, UNMINIFY_KEY_MAP, false) as GridLayoutConfig;
}
