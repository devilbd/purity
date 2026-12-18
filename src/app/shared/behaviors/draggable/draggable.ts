import { getElement } from '@purity/core';
import './draggable.scss';
import { findDropTarget, type DroppableRecord } from '@behaviors/droppable/droppable';

export interface DraggableOptions {
    selector?: string;
    target?: HTMLElement;
    constrainTo?: string;
    handle?: string;
    snapTo?: string;
    threshold?: number;
    applyTransform?: boolean;
    detectDropTargets?: boolean;
    ignoreInteractive?: boolean;
    preventScroll?: boolean;
    stopPropagation?: boolean;
    shouldStart?: (event: PointerEvent) => boolean;
    onDragStart?: (el: HTMLElement, event?: PointerEvent) => void;
    onDragMove?: (el: HTMLElement, x: number, y: number, event?: PointerEvent) => void;
    onDragEnd?: (el: HTMLElement, event?: PointerEvent, cancelled?: boolean) => void;
}

export function drag(options: DraggableOptions) {
    const element =
        options.target instanceof HTMLElement
            ? options.target
            : options.selector
              ? getElement(options.selector)
              : null;

    if (!element) {
        console.warn(`Drag behavior: Element with selector "${options.selector ?? 'unknown'}" not found.`);
        return { destroy: () => {} };
    }

    const threshold = options.threshold ?? 3;
    const applyTransform = options.applyTransform !== false;
    const detectDropTargets = options.detectDropTargets ?? applyTransform;
    const ignoreInteractive = options.ignoreInteractive !== false;
    const preventScroll = options.preventScroll !== false;
    const stopPropagation = options.stopPropagation === true;

    let isDragging = false;
    let startX = 0;
    let startY = 0;
    let currentX = 0;
    let currentY = 0;
    let initialPointerX = 0;
    let initialPointerY = 0;

    // Invariant base geometry captured at drag start (immune to transform feedback loops)
    let baseLeft = 0;
    let baseTop = 0;
    let baseWidth = 0;
    let baseHeight = 0;
    let initialScrollX = 0;
    let initialScrollY = 0;

    let currentDropTarget: DroppableRecord | null = null;
    let activeHandle: HTMLElement | null = null;
    let activePointerId: number | null = null;
    let windowListenersAttached = false;
    let rafId: number | null = null;

    const getTransform = () => {
        if (!applyTransform) return { x: 0, y: 0 };
        const style = window.getComputedStyle(element);
        if (!style.transform || style.transform === 'none') return { x: 0, y: 0 };
        try {
            const matrix = new DOMMatrix(style.transform);
            return { x: matrix.m41, y: matrix.m42 };
        } catch {
            return { x: 0, y: 0 };
        }
    };

    const detachWindowListeners = () => {
        if (!windowListenersAttached || typeof window === 'undefined') return;
        window.removeEventListener('pointermove', onPointerMove, true);
        window.removeEventListener('pointerup', onPointerUp, true);
        window.removeEventListener('pointercancel', onPointerCancel, true);
        window.removeEventListener('touchmove', onWindowTouchMove, true);
        windowListenersAttached = false;
    };

    const attachWindowListeners = () => {
        if (windowListenersAttached || typeof window === 'undefined') return;
        window.addEventListener('pointermove', onPointerMove, true);
        window.addEventListener('pointerup', onPointerUp, true);
        window.addEventListener('pointercancel', onPointerCancel, true);
        if (preventScroll) {
            window.addEventListener('touchmove', onWindowTouchMove, { passive: false, capture: true });
        }
        windowListenersAttached = true;
    };

    const beginDragSession = (pointerEvent: PointerEvent) => {
        isDragging = true;
        startX = initialPointerX;
        startY = initialPointerY;

        try {
            if (typeof element.setPointerCapture === 'function' && pointerEvent.pointerId !== undefined) {
                element.setPointerCapture(pointerEvent.pointerId);
            }
        } catch {}

        if (applyTransform) {
            element.classList.add('is-dragging');
            const elRect = element.getBoundingClientRect();
            baseLeft = elRect.left - currentX;
            baseTop = elRect.top - currentY;
            baseWidth = elRect.width;
            baseHeight = elRect.height;
            initialScrollX = window.scrollX;
            initialScrollY = window.scrollY;
        }

        options.onDragStart?.(element, pointerEvent);
    };

    const onWindowTouchMove = (e: TouchEvent) => {
        if (!activeHandle && !isDragging) return;
        if (preventScroll && e.cancelable) {
            e.preventDefault();
        }
    };

    const onPointerDown = (e: PointerEvent) => {
        if (activePointerId !== null) return;
        if (e.button !== undefined && e.button !== 0 && (!e.pointerType || e.pointerType === 'mouse')) {
            return;
        }

        const target = e.target as HTMLElement | null;
        if (ignoreInteractive && target?.closest('button, input, textarea, a, select')) {
            return;
        }

        if (options.shouldStart && !options.shouldStart(e)) {
            return;
        }

        if (options.handle) {
            activeHandle = (target?.closest(options.handle) as HTMLElement | null) ?? null;
            if (!activeHandle || (!element.contains(activeHandle) && activeHandle !== element)) {
                activeHandle = null;
                return;
            }
        } else {
            activeHandle = element;
        }

        if (stopPropagation) {
            e.stopPropagation();
        }

        activePointerId = e.pointerId ?? 0;
        initialPointerX = e.clientX;
        initialPointerY = e.clientY;

        const { x, y } = getTransform();
        currentX = x;
        currentY = y;

        attachWindowListeners();

        if (threshold <= 0) {
            if (preventScroll && e.cancelable) {
                e.preventDefault();
            }
            beginDragSession(e);
        }
    };

    const onPointerMove = (e: PointerEvent) => {
        if (!activeHandle && !isDragging) return;
        if (activePointerId !== null && e.pointerId !== undefined && e.pointerId !== activePointerId) {
            return;
        }

        if (!isDragging) {
            const dx = Math.abs(e.clientX - initialPointerX);
            const dy = Math.abs(e.clientY - initialPointerY);

            if (dx > threshold || dy > threshold) {
                beginDragSession(e);
            } else {
                return;
            }
        }

        if (preventScroll && e.cancelable) {
            e.preventDefault();
        }

        let nextX = currentX + (e.clientX - startX);
        let nextY = currentY + (e.clientY - startY);

        if (detectDropTargets) {
            const dropTarget = findDropTarget(e.clientX, e.clientY, element);
            if (dropTarget !== currentDropTarget) {
                if (currentDropTarget) {
                    const prevHover = currentDropTarget.options.hoverClass || 'droppable-hover';
                    currentDropTarget.element.classList.remove(prevHover);
                    currentDropTarget.options.onLeave?.(element, e.clientX, e.clientY, e);
                }
                if (dropTarget) {
                    const newHover = dropTarget.options.hoverClass || 'droppable-hover';
                    dropTarget.element.classList.add(newHover);
                    dropTarget.options.onEnter?.(element, e.clientX, e.clientY, e);
                }
                currentDropTarget = dropTarget;
            }
            if (currentDropTarget) {
                currentDropTarget.options.onOver?.(element, e.clientX, e.clientY, e);
            }
        }

        if (!applyTransform) {
            options.onDragMove?.(element, nextX, nextY, e);
            return;
        }

        const scrollDeltaX = window.scrollX - initialScrollX;
        const scrollDeltaY = window.scrollY - initialScrollY;
        const currentBaseLeft = baseLeft - scrollDeltaX;
        const currentBaseTop = baseTop - scrollDeltaY;

        // Snap to drop target center (if current drop target matches snapTo selector)
        if (options.snapTo && currentDropTarget?.element.matches(options.snapTo)) {
            const targetRect = currentDropTarget.element.getBoundingClientRect();
            const targetCenterX = targetRect.left + targetRect.width / 2;
            const targetCenterY = targetRect.top + targetRect.height / 2;

            const elementBaseCenterX = currentBaseLeft + baseWidth / 2;
            const elementBaseCenterY = currentBaseTop + baseHeight / 2;

            nextX = targetCenterX - elementBaseCenterX;
            nextY = targetCenterY - elementBaseCenterY;

            element.classList.add('snap-hit');
        } else {
            element.classList.remove('snap-hit');
        }

        // Container boundary constraints
        const container = options.constrainTo
            ? options.constrainTo === 'parent'
                ? element.parentElement
                : getElement(options.constrainTo) || (element.closest(options.constrainTo) as HTMLElement | null)
            : null;

        if (container && container !== document.body) {
            const cRect = container.getBoundingClientRect();
            const minX = cRect.left - currentBaseLeft;
            const maxX = cRect.right - (currentBaseLeft + baseWidth);
            const minY = cRect.top - currentBaseTop;
            const maxY = cRect.bottom - (currentBaseTop + baseHeight);

            if (minX <= maxX) {
                nextX = Math.max(minX, Math.min(maxX, nextX));
            }
            if (minY <= maxY) {
                nextY = Math.max(minY, Math.min(maxY, nextY));
            }
        }

        options.onDragMove?.(element, nextX, nextY, e);

        if (rafId) cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(() => {
            element.style.transform = `translate3d(${nextX}px, ${nextY}px, 0px)`;
            rafId = null;
        });
    };

    const finishDrag = (e: PointerEvent, cancelled: boolean) => {
        if (activePointerId !== null && e.pointerId !== undefined && e.pointerId !== activePointerId) {
            return;
        }

        detachWindowListeners();

        if (!isDragging) {
            activeHandle = null;
            activePointerId = null;
            return;
        }

        if (rafId) {
            cancelAnimationFrame(rafId);
            rafId = null;
        }

        const capturedId = activePointerId;
        isDragging = false;
        activeHandle = null;
        activePointerId = null;

        if (capturedId !== null && typeof element.hasPointerCapture === 'function') {
            try {
                if (element.hasPointerCapture(capturedId)) {
                    element.releasePointerCapture(capturedId);
                }
            } catch {}
        }

        if (currentDropTarget) {
            const hoverClass = currentDropTarget.options.hoverClass || 'droppable-hover';
            currentDropTarget.element.classList.remove(hoverClass);
            if (!cancelled) {
                currentDropTarget.options.onDrop?.(element, e.clientX, e.clientY, e);
            } else {
                currentDropTarget.options.onLeave?.(element, e.clientX, e.clientY, e);
            }
            currentDropTarget = null;
        }

        if (applyTransform) {
            element.classList.remove('is-dragging', 'snap-hit');
        }

        options.onDragEnd?.(element, e, cancelled);
    };

    const onPointerUp = (e: PointerEvent) => finishDrag(e, false);
    const onPointerCancel = (e: PointerEvent) => finishDrag(e, true);

    element.addEventListener('pointerdown', onPointerDown);

    if (applyTransform) {
        element.classList.add('draggable-target');
    }

    return {
        destroy: () => {
            isDragging = false;
            activeHandle = null;
            activePointerId = null;
            if (currentDropTarget) {
                const hoverClass = currentDropTarget.options.hoverClass || 'droppable-hover';
                currentDropTarget.element.classList.remove(hoverClass);
                currentDropTarget.options.onLeave?.(element);
                currentDropTarget = null;
            }
            if (rafId) {
                cancelAnimationFrame(rafId);
                rafId = null;
            }
            detachWindowListeners();
            element.removeEventListener('pointerdown', onPointerDown);
            if (applyTransform) {
                element.classList.remove('draggable-target', 'is-dragging', 'snap-hit');
            }
        },
    };
}
