import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { drag } from './draggable';
import { droppable } from '@behaviors/droppable/droppable';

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

describe('drag behavior', () => {
    let el: HTMLElement;

    beforeEach(() => {
        el = document.createElement('div');
        document.body.appendChild(el);
    });

    afterEach(() => {
        el.remove();
    });

    it('supports direct target element, threshold 0, applyTransform false, and window pointermove tracking', () => {
        const starts: number[] = [];
        const moves: Array<{ x: number; y: number }> = [];
        const ends: boolean[] = [];

        const instance = drag({
            target: el,
            threshold: 0,
            applyTransform: false,
            ignoreInteractive: false,
            preventScroll: true,
            onDragStart: () => starts.push(1),
            onDragMove: (_target, x, y) => moves.push({ x, y }),
            onDragEnd: (_target, _e, cancelled) => ends.push(Boolean(cancelled)),
        });

        expect(el.classList.contains('draggable-target')).toBe(false);

        const downEvt = dispatchPointer(el, 'pointerdown', { clientX: 10, clientY: 20, pointerId: 5 });
        expect(downEvt.defaultPrevented).toBe(true);
        expect(starts).toHaveLength(1);

        // touchmove on window must be prevented only during active drag
        const activeTouch = new Event('touchmove', { bubbles: true, cancelable: true });
        window.dispatchEvent(activeTouch);
        expect(activeTouch.defaultPrevented).toBe(true);

        // Move across window outside element
        const move1 = dispatchPointer(window, 'pointermove', { clientX: 35, clientY: 50, pointerId: 5 });
        expect(move1.defaultPrevented).toBe(true);
        expect(moves[0]).toEqual({ x: 25, y: 30 });
        expect(el.style.transform).toBe('');

        dispatchPointer(window, 'pointerup', { clientX: 35, clientY: 50, pointerId: 5 });
        expect(ends).toEqual([false]);

        // After pointerup, touchmove on window must NOT be prevented
        const idleTouch = new Event('touchmove', { bubbles: true, cancelable: true });
        window.dispatchEvent(idleTouch);
        expect(idleTouch.defaultPrevented).toBe(false);

        instance.destroy();
    });

    it('respects shouldStart guard and cleans up listeners on destroy()', () => {
        let allowed = false;
        const onStart = vi.fn();

        const instance = drag({
            target: el,
            threshold: 0,
            applyTransform: false,
            shouldStart: () => allowed,
            onDragStart: onStart,
        });

        dispatchPointer(el, 'pointerdown', { clientX: 0, clientY: 0, pointerId: 9 });
        expect(onStart).not.toHaveBeenCalled();

        allowed = true;
        dispatchPointer(el, 'pointerdown', { clientX: 0, clientY: 0, pointerId: 9 });
        expect(onStart).toHaveBeenCalledTimes(1);

        instance.destroy();
        // Post-destroy touchmove must not be blocked
        const touchEvt = new Event('touchmove', { bubbles: true, cancelable: true });
        window.dispatchEvent(touchEvt);
        expect(touchEvt.defaultPrevented).toBe(false);
    });

    it('runs drop target detection (onEnter, onOver, onLeave, onDrop) when applyTransform is false and detectDropTargets is true', () => {
        const dropEl = document.createElement('div');
        document.body.appendChild(dropEl);
        dropEl.getBoundingClientRect = () =>
            ({
                left: 100,
                top: 100,
                right: 250,
                bottom: 250,
                width: 150,
                height: 150,
                x: 100,
                y: 100,
                toJSON: () => ({}),
            }) as DOMRect;

        const onEnter = vi.fn();
        const onOver = vi.fn();
        const onLeave = vi.fn();
        const onDrop = vi.fn();

        const dropHandle = droppable({
            target: dropEl,
            hoverClass: 'gl-drop-hover',
            onEnter,
            onOver,
            onLeave,
            onDrop,
        });

        const dragHandle = drag({
            target: el,
            threshold: 0,
            applyTransform: false,
            detectDropTargets: true,
        });

        dispatchPointer(el, 'pointerdown', { clientX: 10, clientY: 10, pointerId: 7 });
        dispatchPointer(window, 'pointermove', { clientX: 120, clientY: 130, pointerId: 7 });
        expect(onEnter).toHaveBeenCalledTimes(1);
        expect(onEnter.mock.calls[0][1]).toBe(120);
        expect(onEnter.mock.calls[0][2]).toBe(130);
        expect(onOver).toHaveBeenCalledWith(el, 120, 130, expect.any(Event));
        expect(dropEl.classList.contains('gl-drop-hover')).toBe(true);
        expect(el.style.transform).toBe('');

        dispatchPointer(window, 'pointermove', { clientX: 150, clientY: 160, pointerId: 7 });
        expect(onOver).toHaveBeenCalledTimes(2);

        dispatchPointer(window, 'pointerup', { clientX: 150, clientY: 160, pointerId: 7 });
        expect(onDrop).toHaveBeenCalledTimes(1);
        expect(onDrop.mock.calls[0][1]).toBe(150);
        expect(onDrop.mock.calls[0][2]).toBe(160);
        expect(dropEl.classList.contains('gl-drop-hover')).toBe(false);

        // Cancel cleanup calls onLeave and clears hoverClass
        dispatchPointer(el, 'pointerdown', { clientX: 10, clientY: 10, pointerId: 8 });
        dispatchPointer(window, 'pointermove', { clientX: 120, clientY: 130, pointerId: 8 });
        expect(dropEl.classList.contains('gl-drop-hover')).toBe(true);
        dispatchPointer(window, 'pointercancel', { clientX: 120, clientY: 130, pointerId: 8 });
        expect(onLeave).toHaveBeenCalledTimes(1);
        expect(dropEl.classList.contains('gl-drop-hover')).toBe(false);

        dragHandle.destroy();
        dropHandle.destroy();
        dropEl.remove();
    });
});
