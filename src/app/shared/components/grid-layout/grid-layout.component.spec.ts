import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { inject } from '@purity/core';
import { GridLayoutComponent, GridLayoutHubService } from './grid-layout.component';
import { resetGridNodeIdCounter } from './grid-layout.engine';

function dispatchPointer(
    target: EventTarget,
    type: string,
    coords: { clientX?: number; clientY?: number; pointerId?: number; button?: number } = {},
): PointerEvent {
    const EventCtor = typeof PointerEvent !== 'undefined' ? PointerEvent : MouseEvent;
    const evt = new EventCtor(type, {
        bubbles: true,
        cancelable: true,
        clientX: coords.clientX ?? 0,
        clientY: coords.clientY ?? 0,
        button: coords.button ?? 0,
    }) as PointerEvent;
    Object.defineProperty(evt, 'pointerId', { value: coords.pointerId ?? 1, configurable: true });
    target.dispatchEvent(evt);
    return evt;
}

function mockElementRect(
    el: HTMLElement,
    rect: { left: number; top: number; width: number; height: number },
): void {
    el.getBoundingClientRect = () =>
        ({
            left: rect.left,
            top: rect.top,
            right: rect.left + rect.width,
            bottom: rect.top + rect.height,
            width: rect.width,
            height: rect.height,
            x: rect.left,
            y: rect.top,
            toJSON: () => ({}),
        }) as DOMRect;
}

describe('GridLayoutComponent (<grid-layout>)', () => {
    let container: HTMLElement;

    beforeEach(() => {
        resetGridNodeIdCounter();
        container = document.createElement('div');
        document.body.appendChild(container);
    });

    afterEach(() => {
        container.innerHTML = '';
        container.remove();
    });

    it('initializes programmatically, registers factories, and preserves live panel DOM across mutations', () => {
        const grid = document.createElement('grid-layout') as unknown as GridLayoutComponent & HTMLElement;
        container.appendChild(grid);
        grid.updateSize(1000, 600);

        const createdInputs = new Map<string, HTMLInputElement>();
        grid.registerComponent('editor', (panelContainer, state) => {
            const input = document.createElement('input');
            input.value = String(state.text ?? '');
            input.oninput = () => panelContainer.extendState({ text: input.value });
            createdInputs.set(panelContainer.id, input);
            return input;
        });

        grid.loadLayout({
            content: [
                {
                    type: 'row',
                    content: [
                        {
                            type: 'stack',
                            id: 'stack-left',
                            width: 50,
                            content: [
                                {
                                    type: 'component',
                                    id: 'ed-1',
                                    componentName: 'editor',
                                    title: 'Main.ts',
                                    componentState: { text: 'initial' },
                                },
                                {
                                    type: 'component',
                                    id: 'ed-2',
                                    componentName: 'editor',
                                    title: 'Styles.scss',
                                    componentState: { text: 'scss' },
                                },
                            ],
                        },
                        {
                            type: 'component',
                            id: 'ed-3',
                            componentName: 'editor',
                            title: 'Output',
                            width: 50,
                            isClosable: false,
                        },
                    ],
                },
            ],
        });

        expect(grid.panelCount()).toBe(3);
        expect(grid.stackCount()).toBe(2);

        const liveInput1 = createdInputs.get('ed-1')!;
        liveInput1.value = 'edited-live-state';
        expect(grid.querySelectorAll('.gl-stack')).toHaveLength(2);
        expect(grid.querySelectorAll('.gl-splitter-horizontal')).toHaveLength(1);

        // Move ed-1 to bottom of ed-3's stack -> live DOM input must stay identical instance!
        const stacks = grid.getItemsByType('stack');
        const rightStack = stacks.find((s) => s.id !== 'stack-left')!;
        expect(
            grid.moveItem('ed-1', {
                targetId: rightStack.id,
                zone: 'bottom',
                previewRect: { x: 0, y: 0, width: 100, height: 100 },
            }),
        ).toBe(true);

        expect(grid.stackCount()).toBe(3);
        expect(createdInputs.get('ed-1')).toBe(liveInput1);
        expect(liveInput1.value).toBe('edited-live-state');
        expect(liveInput1.isConnected).toBe(true);
    });

    it('ingests declarative [data-grid-panel] HTML children automatically', () => {
        const grid = document.createElement('grid-layout') as unknown as GridLayoutComponent & HTMLElement;
        grid.setAttribute('has-headers', '');
        grid.setAttribute('reorder-enabled', '');
        grid.setAttribute('selection-enabled', '');
        grid.innerHTML = `
            <div data-grid-panel data-id="decl-1" data-title="Explorer" data-width="35">
                <span class="decl-marker">Explorer Body</span>
            </div>
            <div data-grid-panel data-id="decl-2" data-title="Console" data-width="65" data-closable="false">
                <span class="decl-marker">Console Body</span>
            </div>
        `;
        container.appendChild(grid);

        expect(grid.panelCount()).toBe(2);
        expect(grid.stackCount()).toBe(2);
        expect(grid.settings().selectionEnabled).toBe(true);
        expect(grid.querySelectorAll('.decl-marker')).toHaveLength(2);
        expect(grid.getItemsById('decl-2')[0].isClosable).toBe(false);
    });

    it('resizes panels smoothly via splitter drag() behavior and enforces min sizes', () => {
        const grid = document.createElement('grid-layout') as unknown as GridLayoutComponent & HTMLElement;
        container.appendChild(grid);
        grid.updateSize(1006, 500);

        grid.loadLayout({
            content: [
                {
                    type: 'row',
                    content: [
                        { type: 'component', id: 'p1', title: 'Left', width: 50, minWidth: 150 },
                        { type: 'component', id: 'p2', title: 'Right', width: 50, minWidth: 150 },
                    ],
                },
            ],
        });

        const splitter = grid.querySelector('.gl-splitter') as HTMLElement;
        expect(splitter).not.toBeNull();

        dispatchPointer(splitter, 'pointerdown', { clientX: 500, clientY: 200, pointerId: 1 });
        expect(grid.classList.contains('gl-resizing')).toBe(true);

        dispatchPointer(window, 'pointermove', { clientX: 600, clientY: 200, pointerId: 1 });
        const stacks = grid.getItemsByType('stack');
        expect(stacks[0].size).toBeCloseTo(60, 1);
        expect(stacks[1].size).toBeCloseTo(40, 1);

        dispatchPointer(window, 'pointerup', { clientX: 600, clientY: 200, pointerId: 1 });
        expect(grid.classList.contains('gl-resizing')).toBe(false);
    });

    it('supports tab drag-and-drop docking via drag() + droppable() and external createDragSource()', () => {
        const grid = document.createElement('grid-layout') as unknown as GridLayoutComponent & HTMLElement;
        container.appendChild(grid);
        grid.updateSize(800, 400);

        const stage = grid.querySelector('.gl-stage') as HTMLElement;
        mockElementRect(stage, { left: 0, top: 0, width: 800, height: 400 });

        grid.loadLayout({
            content: [
                {
                    type: 'row',
                    content: [
                        {
                            type: 'stack',
                            id: 'left-stack',
                            width: 50,
                            content: [
                                { type: 'component', id: 't1', title: 'Tab 1' },
                                { type: 'component', id: 't2', title: 'Tab 2' },
                            ],
                        },
                        {
                            type: 'stack',
                            id: 'right-stack',
                            width: 50,
                            content: [{ type: 'component', id: 't3', title: 'Tab 3' }],
                        },
                    ],
                },
            ],
        });

        const stackEls = Array.from(grid.querySelectorAll('.gl-stack')) as HTMLElement[];
        mockElementRect(stackEls[0], { left: 0, top: 0, width: 397, height: 400 });
        mockElementRect(stackEls[1], { left: 403, top: 0, width: 397, height: 400 });

        const tab2El = grid.querySelector('[data-gl-tab-id="t2"]') as HTMLElement;
        expect(tab2El).not.toBeNull();

        // Drag Tab 2 into center of right-stack
        dispatchPointer(tab2El, 'pointerdown', { clientX: 120, clientY: 16, pointerId: 3 });
        dispatchPointer(window, 'pointermove', { clientX: 600, clientY: 200, pointerId: 3 });
        expect(grid.classList.contains('gl-dragging')).toBe(true);
        expect(grid.querySelector('.gl-drop-indicator')?.classList.contains('is-visible')).toBe(true);

        dispatchPointer(window, 'pointerup', { clientX: 600, clientY: 200, pointerId: 3 });
        expect(grid.classList.contains('gl-dragging')).toBe(false);
        expect(grid.getItemsById('right-stack')[0].content.map((c) => c.id)).toEqual(['t3', 't2']);

        // External createDragSource()
        const paletteCard = document.createElement('div');
        paletteCard.textContent = 'New Widget';
        container.appendChild(paletteCard);
        const srcHandle = grid.createDragSource(paletteCard, () => ({
            type: 'component',
            id: 'ext-widget',
            title: 'Palette Widget',
        }));

        dispatchPointer(paletteCard, 'pointerdown', { clientX: 20, clientY: 20, pointerId: 4 });
        // Drop onto bottom edge of right-stack (y = 385 within 0..400)
        dispatchPointer(window, 'pointermove', { clientX: 600, clientY: 385, pointerId: 4 });
        dispatchPointer(window, 'pointerup', { clientX: 600, clientY: 385, pointerId: 4 });

        expect(grid.panelCount()).toBe(4);
        expect(grid.stackCount()).toBe(3);
        expect(grid.getItemsById('ext-widget')).toHaveLength(1);

        srcHandle.destroy();
    });

    it('handles maximize/restore, selection, tab overflow, middle-click close, and isClosable: false', () => {
        const grid = document.createElement('grid-layout') as unknown as GridLayoutComponent & HTMLElement;
        container.appendChild(grid);
        grid.updateSize(900, 500);

        const maxSpy = vi.fn();
        const selSpy = vi.fn();
        grid.onMaximiseChanged = maxSpy;
        grid.onSelectionChanged = selSpy;

        grid.loadLayout({
            settings: { selectionEnabled: true, middleClickClose: true },
            content: [
                {
                    type: 'stack',
                    id: 'main-stack',
                    content: [
                        { type: 'component', id: 'locked', title: 'Locked', isClosable: false },
                        { type: 'component', id: 'a', title: 'Tab A' },
                        { type: 'component', id: 'b', title: 'Tab B' },
                        { type: 'component', id: 'c', title: 'Tab C' },
                        { type: 'component', id: 'd', title: 'Tab D' },
                        { type: 'component', id: 'e', title: 'Tab E' },
                    ],
                },
            ],
        });

        // Overflow button activates when > 5 tabs in narrow/0-measured header
        const overflowBtn = grid.querySelector('.gl-ctrl-overflow') as HTMLButtonElement;
        expect(overflowBtn.classList.contains('has-overflow')).toBe(true);
        overflowBtn.click();
        expect(grid.querySelector('.gl-overflow-portal')?.classList.contains('is-open')).toBe(true);

        // Selection
        const tabA = grid.querySelector('[data-gl-tab-id="a"]') as HTMLElement;
        tabA.click();
        expect(grid.selectedItemId()).toBe('a');
        expect(selSpy).toHaveBeenCalled();

        // Maximize / restore
        grid.toggleMaximize('main-stack');
        expect(grid.isMaximized()).toBe(true);
        expect(grid.classList.contains('gl-has-maximized')).toBe(true);
        expect(maxSpy).toHaveBeenCalledWith('main-stack');
        grid.toggleMaximize();
        expect(grid.isMaximized()).toBe(false);

        // Middle-click close on closable tab
        const tabB = grid.querySelector('[data-gl-tab-id="b"]') as HTMLElement;
        tabB.dispatchEvent(new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 }));
        expect(grid.getItemsById('b')).toHaveLength(0);

        // Middle-click on non-closable tab does nothing
        const lockedTab = grid.querySelector('[data-gl-tab-id="locked"]') as HTMLElement;
        lockedTab.dispatchEvent(new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 }));
        expect(grid.getItemsById('locked')).toHaveLength(1);
    });

    it('supports floating popout/pop-in preserving live DOM, window fallback, minification, and GridLayoutHubService', () => {
        const hub = inject(GridLayoutHubService);
        const received: unknown[] = [];
        const unsub = hub.subscribe('telemetry', (payload) => received.push(payload));

        const grid = document.createElement('grid-layout') as unknown as GridLayoutComponent & HTMLElement;
        container.appendChild(grid);
        grid.updateSize(900, 500);

        const widgetEl = document.createElement('div');
        widgetEl.className = 'live-widget';
        widgetEl.textContent = 'Live';
        grid.registerComponent('live', () => widgetEl);

        grid.loadLayout({
            settings: { popoutMode: 'auto' },
            content: [
                {
                    type: 'row',
                    content: [
                        { type: 'component', id: 'live-1', componentName: 'live', title: 'Live Panel', width: 50 },
                        { type: 'component', id: 'other-1', title: 'Other', width: 50 },
                    ],
                },
            ],
        });

        // Simulate popup blocker -> auto falls back to floating Adwaita window
        const openSpy = vi.spyOn(window, 'open').mockReturnValue(null);
        expect(grid.popoutItem('live-1')).toBe(true);
        openSpy.mockRestore();

        expect(grid.activePopouts()).toHaveLength(1);
        expect(grid.querySelectorAll('.gl-floating-window')).toHaveLength(1);
        expect(grid.querySelector('.gl-floating-body .live-widget')).toBe(widgetEl);
        expect(grid.panelCount()).toBe(1);

        const popoutId = grid.activePopouts()[0].popoutId;
        expect(grid.popinItem(popoutId)).toBe(true);
        expect(grid.activePopouts()).toHaveLength(0);
        expect(grid.panelCount()).toBe(2);
        expect(grid.querySelector('.gl-tree-host .live-widget')).toBe(widgetEl);

        // Minification round-trip
        const cfg = grid.toConfig();
        const min = GridLayoutComponent.minifyConfig(cfg);
        const restored = GridLayoutComponent.unminifyConfig(min);
        expect(restored.content).toEqual(cfg.content);

        // Hub pub-sub
        hub.emit('telemetry', { ok: true }, { sourceItemId: 'live-1' });
        expect(received).toEqual([{ ok: true }]);

        unsub();
        grid.remove();
    });
});
