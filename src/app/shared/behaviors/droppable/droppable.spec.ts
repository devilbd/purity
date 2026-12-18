import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { droppable, findDropTarget } from './droppable';

function mockRect(el: HTMLElement, rect: { left: number; top: number; width: number; height: number }) {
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

describe('droppable behavior', () => {
    let container: HTMLElement;
    let draggedEl: HTMLElement;

    beforeEach(() => {
        container = document.createElement('div');
        draggedEl = document.createElement('div');
        draggedEl.className = 'drag-source';
        document.body.appendChild(container);
        document.body.appendChild(draggedEl);
    });

    afterEach(() => {
        container.remove();
        draggedEl.remove();
    });

    it('supports direct target element without selector and cleans up on destroy()', () => {
        const dropZone = document.createElement('div');
        container.appendChild(dropZone);
        mockRect(dropZone, { left: 10, top: 10, width: 100, height: 100 });

        const handle = droppable({ target: dropZone });
        expect(findDropTarget(50, 50, draggedEl)?.element).toBe(dropZone);
        expect(findDropTarget(200, 200, draggedEl)).toBeNull();

        handle.destroy();
        expect(findDropTarget(50, 50, draggedEl)).toBeNull();
    });

    it('supports selector lookup and predicate accepts filter', () => {
        const dropZone = document.createElement('div');
        dropZone.id = 'predicate-drop-zone';
        container.appendChild(dropZone);
        mockRect(dropZone, { left: 0, top: 0, width: 120, height: 120 });

        draggedEl.dataset.kind = 'panel';
        const handle = droppable({
            selector: '#predicate-drop-zone',
            accepts: (el) => el.dataset.kind === 'widget',
        });

        expect(findDropTarget(40, 40, draggedEl)).toBeNull();
        draggedEl.dataset.kind = 'widget';
        expect(findDropTarget(40, 40, draggedEl)?.element).toBe(dropZone);

        handle.destroy();
    });

    it('resolves overlapping targets by highest priority, tie-breaking by deepest DOM nesting', () => {
        const outer = document.createElement('div');
        const inner = document.createElement('div');
        const highPrioritySibling = document.createElement('div');
        outer.appendChild(inner);
        container.appendChild(outer);
        container.appendChild(highPrioritySibling);

        mockRect(outer, { left: 0, top: 0, width: 300, height: 300 });
        mockRect(inner, { left: 20, top: 20, width: 200, height: 200 });
        mockRect(highPrioritySibling, { left: 20, top: 20, width: 200, height: 200 });

        const outerHandle = droppable({ target: outer, priority: 10 });
        const innerHandle = droppable({ target: inner, priority: 10 });
        // Same priority (10): inner is deeper in DOM than outer
        expect(findDropTarget(50, 50, draggedEl)?.element).toBe(inner);

        const highHandle = droppable({ target: highPrioritySibling, priority: 30 });
        // Higher priority (30) wins over deeper nesting
        expect(findDropTarget(50, 50, draggedEl)?.element).toBe(highPrioritySibling);

        outerHandle.destroy();
        innerHandle.destroy();
        highHandle.destroy();
    });

    it('passes coordinates and event to onEnter, onOver, onLeave, and onDrop', () => {
        const zone = document.createElement('div');
        container.appendChild(zone);
        mockRect(zone, { left: 0, top: 0, width: 100, height: 100 });

        const onEnter = vi.fn();
        const onOver = vi.fn();
        const onLeave = vi.fn();
        const onDrop = vi.fn();

        const handle = droppable({
            target: zone,
            onEnter,
            onOver,
            onLeave,
            onDrop,
        });

        const found = findDropTarget(25, 35, draggedEl);
        expect(found).not.toBeNull();
        found?.options.onEnter?.(draggedEl, 25, 35);
        found?.options.onOver?.(draggedEl, 30, 40);
        found?.options.onDrop?.(draggedEl, 30, 40);
        found?.options.onLeave?.(draggedEl, 120, 120);

        expect(onEnter).toHaveBeenCalledWith(draggedEl, 25, 35);
        expect(onOver).toHaveBeenCalledWith(draggedEl, 30, 40);
        expect(onDrop).toHaveBeenCalledWith(draggedEl, 30, 40);
        expect(onLeave).toHaveBeenCalledWith(draggedEl, 120, 120);

        handle.destroy();
    });
});
