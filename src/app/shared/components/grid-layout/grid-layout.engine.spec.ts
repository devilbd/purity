import { describe, it, expect, beforeEach } from 'vitest';
import {
    DEFAULT_GRID_DIMENSIONS,
    DEFAULT_GRID_SETTINGS,
    addChildNode,
    computeLayoutGeometry,
    countNodesByType,
    findNodeById,
    getComponentsByName,
    getItemsById,
    getItemsByType,
    insertItemAtDropTarget,
    minifyLayoutConfig,
    moveItemToDropTarget,
    normalizeLayoutConfig,
    removeNodeById,
    reorderTabInStack,
    replaceNodeById,
    resetGridNodeIdCounter,
    resolveDropZone,
    setActiveTabById,
    solveSplitterResize,
    toLayoutConfig,
    unminifyLayoutConfig,
    updateNodeTitle,
} from './grid-layout.engine';
import type { GridLayoutConfig } from './grid-layout.types';

describe('grid-layout.engine', () => {
    beforeEach(() => {
        resetGridNodeIdCounter();
    });

    it('normalizes configs with implicit stack wrapping, equal sizing, and single-child wrapper collapse', () => {
        const config: GridLayoutConfig = {
            content: [
                {
                    type: 'row',
                    content: [
                        { type: 'component', id: 'p1', componentName: 'notes', title: 'Notes', width: 30 },
                        {
                            type: 'column',
                            content: [
                                { type: 'component', id: 'p2', componentTag: 'analogue-clock', title: 'Clock' },
                                { type: 'component', id: 'p3', componentTag: 'slider-component', title: 'Slider' },
                            ],
                        },
                    ],
                },
            ],
        };

        const root = normalizeLayoutConfig(config);
        expect(root.type).toBe('root');
        expect(countNodesByType(root, 'stack')).toBe(3);
        expect(countNodesByType(root, 'component')).toBe(3);

        const row = root.content[0];
        expect(row.type).toBe('row');
        expect(row.content[0].type).toBe('stack');
        expect(row.content[0].size).toBe(30);
        expect(row.content[1].type).toBe('column');
        expect(row.content[1].size).toBe(70);
        expect(row.content[1].content[0].size).toBe(50);
        expect(row.content[1].content[1].size).toBe(50);

        // Single-child row collapses directly to its stack
        const collapsed = normalizeLayoutConfig({
            content: [{ type: 'row', content: [{ type: 'component', id: 'only', title: 'Only' }] }],
        });
        expect(collapsed.content).toHaveLength(1);
        expect(collapsed.content[0].type).toBe('stack');
    });

    it('computes exact geometry rects, splitters, header insets, maximize, and responsive stacking', () => {
        const root = normalizeLayoutConfig({
            content: [
                {
                    type: 'row',
                    content: [
                        { type: 'component', id: 'left', title: 'Left', width: 40 },
                        {
                            type: 'column',
                            width: 60,
                            content: [
                                { type: 'component', id: 'top', title: 'Top', height: 50 },
                                { type: 'component', id: 'bot', title: 'Bot', height: 50 },
                            ],
                        },
                    ],
                },
            ],
        });

        const geom = computeLayoutGeometry(root, 1006, 606, DEFAULT_GRID_DIMENSIONS, DEFAULT_GRID_SETTINGS);
        expect(geom.responsiveStacked).toBe(false);
        expect(geom.splitters).toHaveLength(2);

        const rowSplitter = geom.splitters.find((s) => s.orientation === 'horizontal');
        const colSplitter = geom.splitters.find((s) => s.orientation === 'vertical');
        expect(rowSplitter).toBeDefined();
        expect(colSplitter).toBeDefined();
        expect(rowSplitter!.x).toBe(400);
        expect(rowSplitter!.width).toBe(6);
        expect(colSplitter!.x).toBe(406);
        expect(colSplitter!.y).toBe(300);
        expect(colSplitter!.height).toBe(6);

        // Maximize override gives maximized stack full stage dimensions
        const stacks = getItemsByType(root, 'stack');
        const maxGeom = computeLayoutGeometry(
            root,
            1006,
            606,
            DEFAULT_GRID_DIMENSIONS,
            DEFAULT_GRID_SETTINGS,
            stacks[0].id,
        );
        expect(maxGeom.nodeRects.get(stacks[0].id)).toEqual({ x: 0, y: 0, width: 1006, height: 606 });
        expect(maxGeom.nodeRects.get('left')).toEqual({
            x: 0,
            y: DEFAULT_GRID_DIMENSIONS.headerHeight,
            width: 1006,
            height: 606 - DEFAULT_GRID_DIMENSIONS.headerHeight,
        });

        // Responsive stacking below breakpoint
        const stackedGeom = computeLayoutGeometry(
            root,
            480,
            600,
            DEFAULT_GRID_DIMENSIONS,
            { ...DEFAULT_GRID_SETTINGS, responsiveMode: 'always', responsiveBreakpoint: 640 },
        );
        expect(stackedGeom.responsiveStacked).toBe(true);
        expect(stackedGeom.splitters).toHaveLength(0);
        expect(stackedGeom.nodeRects.get(stacks[1].id)!.y).toBeGreaterThan(0);
    });

    it('solves splitter resizing with minWidth clamping while preserving sibling percentage sum', () => {
        const root = normalizeLayoutConfig({
            content: [
                {
                    type: 'row',
                    content: [
                        { type: 'component', id: 'a', title: 'A', width: 50, minWidth: 150 },
                        { type: 'component', id: 'b', title: 'B', width: 50, minWidth: 200 },
                    ],
                },
            ],
        });
        const row = root.content[0];

        // Try dragging left by -450px on a 1006px container (1000px available): A must clamp at 150px (15%)
        const shrunk = solveSplitterResize(root, row.id, 0, -450, 1006, 6, 120, true);
        expect(shrunk.content[0].content[0].size).toBeCloseTo(15, 2);
        expect(shrunk.content[0].content[1].size).toBeCloseTo(85, 2);

        // Try dragging right by +450px: B must clamp at 200px (20%) -> A = 80%
        const expanded = solveSplitterResize(root, row.id, 0, 450, 1006, 6, 120, true);
        expect(expanded.content[0].content[0].size).toBeCloseTo(80, 2);
        expect(expanded.content[0].content[1].size).toBeCloseTo(20, 2);
    });

    it('classifies header tab index, 5-zone stack partitioning, and outer root edges', () => {
        const stageRect = { x: 0, y: 0, width: 1000, height: 600 };
        const stackRect = { x: 100, y: 100, width: 400, height: 300 };

        const headerDrop = resolveDropZone({
            kind: 'header',
            targetId: 'stack-1',
            pointerX: 215,
            pointerY: 112,
            targetRect: { x: 100, y: 100, width: 400, height: 34 },
            stageRect,
            tabRects: [
                { x: 100, y: 100, width: 80, height: 34 },
                { x: 180, y: 100, width: 80, height: 34 },
            ],
        });
        expect(headerDrop?.zone).toBe('header');
        expect(headerDrop?.tabIndex).toBe(1);

        expect(
            resolveDropZone({ kind: 'stack', targetId: 'stack-1', pointerX: 120, pointerY: 250, targetRect: stackRect, stageRect })?.zone,
        ).toBe('left');
        expect(
            resolveDropZone({ kind: 'stack', targetId: 'stack-1', pointerX: 480, pointerY: 250, targetRect: stackRect, stageRect })?.zone,
        ).toBe('right');
        expect(
            resolveDropZone({ kind: 'stack', targetId: 'stack-1', pointerX: 300, pointerY: 120, targetRect: stackRect, stageRect })?.zone,
        ).toBe('top');
        expect(
            resolveDropZone({ kind: 'stack', targetId: 'stack-1', pointerX: 300, pointerY: 380, targetRect: stackRect, stageRect })?.zone,
        ).toBe('bottom');
        expect(
            resolveDropZone({ kind: 'stack', targetId: 'stack-1', pointerX: 300, pointerY: 250, targetRect: stackRect, stageRect })?.zone,
        ).toBe('center');

        const rootRight = resolveDropZone({
            kind: 'root',
            targetId: 'root',
            pointerX: 992,
            pointerY: 300,
            targetRect: stageRect,
            stageRect,
        });
        expect(rootRight?.zone).toBe('root-right');
    });

    it('supports tree docking mutations, external insertion, guards against self-drop, and query helpers', () => {
        const root = normalizeLayoutConfig({
            content: [
                {
                    type: 'row',
                    content: [
                        {
                            type: 'stack',
                            id: 's1',
                            width: 50,
                            content: [
                                { type: 'component', id: 'c1', componentName: 'notes', title: 'C1' },
                                { type: 'component', id: 'c2', componentName: 'notes', title: 'C2' },
                            ],
                        },
                        {
                            type: 'stack',
                            id: 's2',
                            width: 50,
                            content: [{ type: 'component', id: 'c3', componentName: 'clock', title: 'C3' }],
                        },
                    ],
                },
            ],
        });

        expect(getItemsById(root, 'c2')).toHaveLength(1);
        expect(getComponentsByName(root, 'notes')).toHaveLength(2);

        // Self-drop of whole stack s1 onto s1 is rejected
        expect(
            moveItemToDropTarget(root, 's1', {
                targetId: 's1',
                zone: 'center',
                previewRect: { x: 0, y: 0, width: 100, height: 100 },
            }),
        ).toBeNull();

        // Move c2 to bottom of s2 -> splits s2 into a column
        const moved = moveItemToDropTarget(root, 'c2', {
            targetId: 's2',
            zone: 'bottom',
            previewRect: { x: 0, y: 0, width: 100, height: 100 },
        });
        expect(moved).not.toBeNull();
        expect(countNodesByType(moved!, 'stack')).toBe(3);

        // Insert external item into s1 header at index 0
        const inserted = insertItemAtDropTarget(
            moved,
            { type: 'component', id: 'ext-1', title: 'External' },
            {
                targetId: 's1',
                zone: 'header',
                tabIndex: 0,
                previewRect: { x: 0, y: 0, width: 100, height: 34 },
            },
        );
        const s1 = findNodeById(inserted, 's1')!;
        expect(s1.content.map((c) => c.id)).toEqual(['ext-1', 'c1']);
        expect(s1.activeItemIndex).toBe(0);

        // Reorder tabs, setActiveTabById, updateNodeTitle, add/replace/remove
        const reordered = reorderTabInStack(inserted, 's1', 0, 1)!;
        expect(findNodeById(reordered, 's1')!.content.map((c) => c.id)).toEqual(['c1', 'ext-1']);

        const activated = setActiveTabById(reordered, 'ext-1')!;
        expect(findNodeById(activated.root, 's1')!.activeItemIndex).toBe(1);

        const retitled = updateNodeTitle(activated.root, 'ext-1', 'Renamed');
        expect(findNodeById(retitled, 'ext-1')!.title).toBe('Renamed');

        const replaced = replaceNodeById(retitled, 'ext-1', { type: 'component', id: 'rep-1', title: 'Replaced' });
        expect(findNodeById(replaced.root, 'rep-1')).not.toBeNull();

        const added = addChildNode(replaced.root, { type: 'component', id: 'add-1', title: 'Added' }, 's1');
        expect(findNodeById(added.root, 'add-1')).not.toBeNull();

        const removed = removeNodeById(added.root, 'add-1');
        expect(findNodeById(removed.root, 'add-1')).toBeNull();
    });

    it('round-trips serialization and lossless config minification', () => {
        const root = normalizeLayoutConfig({
            content: [
                {
                    type: 'row',
                    content: [
                        {
                            type: 'component',
                            id: 'notes-1',
                            componentName: 'scratchpad',
                            title: 'Scratchpad',
                            width: 40,
                            componentState: { text: 'Purity', nestedKey: { type: 'keep-me' } },
                        },
                        {
                            type: 'component',
                            id: 'clock-1',
                            componentTag: 'analogue-clock',
                            title: 'Clock',
                            width: 60,
                            isClosable: false,
                        },
                    ],
                },
            ],
        });

        const cfg = toLayoutConfig(root, DEFAULT_GRID_SETTINGS, DEFAULT_GRID_DIMENSIONS);
        const minified = minifyLayoutConfig(cfg);
        const unminified = unminifyLayoutConfig(minified);

        expect(JSON.stringify(minified).length).toBeLessThan(JSON.stringify(cfg).length);
        expect(unminified.settings).toEqual(cfg.settings);
        expect(unminified.dimensions).toEqual(cfg.dimensions);
        expect(unminified.content).toEqual(cfg.content);
    });
});
