import { Injectable, signal, type Signal } from '@purity/core';
import type {
    GridHubEvent,
    GridItemConfig,
    GridLayoutConfig,
    GridLayoutNode,
} from './grid-layout.types';

export interface ActiveExternalDragPayload {
    sourceGridId?: string;
    element: HTMLElement;
    config: GridItemConfig;
}

export interface GridPopoutChannelRecord {
    popoutId: string;
    sourceGridId: string;
    config: GridItemConfig;
    nodeSnapshot: GridLayoutNode;
    windowRef?: Window | null;
}

/**
 * Shared reactive event & coordination hub for `<grid-layout>` instances,
 * nested panel components, external drag sources, and popout windows.
 */
@Injectable('GridLayoutHubService')
export class GridLayoutHubService {
    public readonly lastEvent = signal<GridHubEvent | null>(null);
    public readonly activeExternalDrag = signal<ActiveExternalDragPayload | null>(null);
    public readonly sharedLayouts = signal<Record<string, GridLayoutConfig>>({});
    public readonly activePopouts = signal<Record<string, GridPopoutChannelRecord>>({});

    private readonly channelSignals = new Map<string, Signal<unknown>>();
    private readonly channelSubscribers = new Map<string, Set<(payload: unknown, meta: GridHubEvent) => void>>();

    /**
     * Returns or creates a reactive signal bound to a named hub channel.
     */
    public channel<T = unknown>(name: string, initialValue?: T): Signal<T | undefined> {
        let sig = this.channelSignals.get(name);
        if (!sig) {
            sig = signal<unknown>(initialValue);
            this.channelSignals.set(name, sig);
        }
        return sig as Signal<T | undefined>;
    }

    /**
     * Publishes a payload on a named hub channel, updating its signal and notifying subscribers.
     */
    public emit(
        channel: string,
        payload: unknown,
        meta: { sourceGridId?: string; sourceItemId?: string } = {},
    ): void {
        const evt: GridHubEvent = {
            channel,
            payload,
            sourceGridId: meta.sourceGridId,
            sourceItemId: meta.sourceItemId,
            timestamp: Date.now(),
        };

        const sig = this.channel(channel);
        sig.set(payload);
        this.lastEvent.set(evt);

        const subs = this.channelSubscribers.get(channel);
        if (subs) {
            for (const handler of subs) {
                handler(payload, evt);
            }
        }
    }

    /**
     * Subscribes a callback to a named hub channel. Returns an unsubscribe function.
     */
    public subscribe<T = unknown>(
        channel: string,
        handler: (payload: T, meta: GridHubEvent) => void,
    ): () => void {
        let subs = this.channelSubscribers.get(channel);
        if (!subs) {
            subs = new Set();
            this.channelSubscribers.set(channel, subs);
        }
        const wrapped = handler as (payload: unknown, meta: GridHubEvent) => void;
        subs.add(wrapped);
        return () => {
            subs?.delete(wrapped);
            if (subs && subs.size === 0) {
                this.channelSubscribers.delete(channel);
            }
        };
    }

    /**
     * Stores a serialized layout snapshot under a grid key for cross-component / popout coordination.
     */
    public publishLayout(gridId: string, config: GridLayoutConfig): void {
        this.sharedLayouts.update((prev) => ({
            ...prev,
            [gridId]: config,
        }));
    }

    /**
     * Registers an active popout record for cross-window or floating dock-back coordination.
     */
    public registerPopout(record: GridPopoutChannelRecord): void {
        this.activePopouts.update((prev) => ({
            ...prev,
            [record.popoutId]: record,
        }));
    }

    /**
     * Removes a popout record and notifies dock-back listeners.
     */
    public unregisterPopout(popoutId: string): void {
        this.activePopouts.update((prev) => {
            if (!(popoutId in prev)) return prev;
            const next = { ...prev };
            delete next[popoutId];
            return next;
        });
    }

    /**
     * Requests a pop-in (dock back) for a registered popout ID.
     */
    public requestPopin(popoutId: string): void {
        this.emit('grid:popin-request', { popoutId });
    }
}
