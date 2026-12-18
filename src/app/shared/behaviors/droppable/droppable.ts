import { getElement } from '@purity/core';
import './droppable.scss';

export interface DroppableOptions {
    selector?: string;
    target?: HTMLElement;
    accepts?: string | ((draggedEl: HTMLElement) => boolean);
    priority?: number;
    hoverClass?: string;
    onDrop?: (draggedEl: HTMLElement, x?: number, y?: number, event?: PointerEvent) => void;
    onEnter?: (draggedEl: HTMLElement, x?: number, y?: number, event?: PointerEvent) => void;
    onOver?: (draggedEl: HTMLElement, x: number, y: number, event?: PointerEvent) => void;
    onLeave?: (draggedEl: HTMLElement, x?: number, y?: number, event?: PointerEvent) => void;
}

export interface DroppableRecord {
    element: HTMLElement;
    options: DroppableOptions;
}

const droppables = new Set<DroppableRecord>();

/**
 * Registers an element as a drop target.
 */
export function droppable(options: DroppableOptions) {
    const element =
        options.target instanceof HTMLElement
            ? options.target
            : options.selector
              ? getElement(options.selector)
              : null;

    if (!element) {
        console.warn(`Droppable behavior: Element "${options.selector ?? 'target'}" not found.`);
        return { destroy: () => {} };
    }

    const item: DroppableRecord = { element, options };
    droppables.add(item);

    return {
        destroy: () => {
            droppables.delete(item);
        },
    };
}

function getDomDepth(el: HTMLElement): number {
    let depth = 0;
    let current: HTMLElement | null = el;
    while (current.parentElement) {
        depth++;
        current = current.parentElement;
    }
    return depth;
}

/**
 * Internal helper for Draggable to find the highest-priority (deepest-nested tie-broken)
 * valid drop target at viewport coordinates.
 */
export function findDropTarget(x: number, y: number, draggedEl: HTMLElement): DroppableRecord | null {
    let best: DroppableRecord | null = null;
    let bestPriority = -Infinity;
    let bestDepth = -1;

    for (const item of droppables) {
        if (!item.element || !item.element.isConnected || item.element === draggedEl) continue;
        if (draggedEl.contains(item.element)) continue;

        const rect = item.element.getBoundingClientRect();
        if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) {
            continue;
        }

        if (!optionsMatch(item.options, draggedEl)) {
            continue;
        }

        const priority = item.options.priority ?? 0;
        const depth = getDomDepth(item.element);

        if (
            !best ||
            priority > bestPriority ||
            (priority === bestPriority && depth >= bestDepth)
        ) {
            best = item;
            bestPriority = priority;
            bestDepth = depth;
        }
    }

    return best;
}

function optionsMatch(options: DroppableOptions, draggedEl: HTMLElement): boolean {
    if (!options.accepts) return true;
    if (typeof options.accepts === 'function') {
        return Boolean(options.accepts(draggedEl));
    }
    return draggedEl.matches(options.accepts);
}
