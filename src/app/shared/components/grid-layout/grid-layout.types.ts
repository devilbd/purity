import type { Signal } from '@purity/core';

export type GridItemType = 'root' | 'row' | 'column' | 'stack' | 'component';
export type GridHeaderPosition = 'top' | 'bottom' | 'left' | 'right';
export type GridPopoutMode = 'auto' | 'floating' | 'window';
export type GridResponsiveMode = 'none' | 'always' | 'onload';
export type GridDropZone =
    | 'header'
    | 'center'
    | 'top'
    | 'bottom'
    | 'left'
    | 'right'
    | 'root-top'
    | 'root-bottom'
    | 'root-left'
    | 'root-right';

export interface GridLayoutSettings {
    hasHeaders?: boolean;
    headerPosition?: GridHeaderPosition;
    constrainDragToContainer?: boolean;
    reorderEnabled?: boolean;
    selectionEnabled?: boolean;
    popoutWholeStack?: boolean;
    popoutMode?: GridPopoutMode;
    blockedPopoutsThrowError?: boolean;
    closePopoutsOnUnload?: boolean;
    showPopoutIcon?: boolean;
    showMaximiseIcon?: boolean;
    showCloseIcon?: boolean;
    responsiveMode?: GridResponsiveMode;
    responsiveBreakpoint?: number;
    middleClickClose?: boolean;
}

export interface GridLayoutDimensions {
    borderWidth?: number;
    borderGrabWidth?: number;
    minItemHeight?: number;
    minItemWidth?: number;
    headerHeight?: number;
    dragProxyWidth?: number;
    dragProxyHeight?: number;
}

export interface GridLayoutLabels {
    close?: string;
    maximise?: string;
    minimise?: string;
    popout?: string;
    popin?: string;
    tabDropdown?: string;
}

export interface GridItemConfig {
    id?: string;
    type: Exclude<GridItemType, 'root'>;
    title?: string;
    width?: number;
    height?: number;
    minWidth?: number;
    minHeight?: number;
    isClosable?: boolean;
    reorderEnabled?: boolean;
    cssClass?: string;
    activeItemIndex?: number;
    headerPosition?: GridHeaderPosition;
    componentName?: string;
    componentTag?: string;
    componentState?: Record<string, unknown>;
    content?: GridItemConfig[];
}

export interface GridLayoutConfig {
    settings?: GridLayoutSettings;
    dimensions?: GridLayoutDimensions;
    labels?: GridLayoutLabels;
    content: GridItemConfig[];
}

export interface GridLayoutNode {
    id: string;
    type: GridItemType;
    title: string;
    size: number;
    minWidth?: number;
    minHeight?: number;
    isClosable: boolean;
    reorderEnabled: boolean;
    cssClass?: string;
    activeItemIndex: number;
    headerPosition?: GridHeaderPosition;
    componentName?: string;
    componentTag?: string;
    componentState?: Record<string, unknown>;
    content: GridLayoutNode[];
}

export interface GridRect {
    x: number;
    y: number;
    width: number;
    height: number;
}

export interface GridSplitterRect extends GridRect {
    id: string;
    parentId: string;
    orientation: 'horizontal' | 'vertical';
    beforeIndex: number;
    afterIndex: number;
}

export interface GridLayoutGeometry {
    nodeRects: Map<string, GridRect>;
    splitters: GridSplitterRect[];
    responsiveStacked: boolean;
}

export interface GridDropTarget {
    targetId: string;
    zone: GridDropZone;
    tabIndex?: number;
    previewRect: GridRect;
}

export interface GridComponentContainer {
    readonly id: string;
    readonly title: Signal<string>;
    readonly width: Signal<number>;
    readonly height: Signal<number>;
    readonly isHidden: Signal<boolean>;
    readonly element: HTMLElement;
    getState: <T extends Record<string, unknown> = Record<string, unknown>>() => T;
    setState: (state: Record<string, unknown>) => void;
    extendState: (partial: Record<string, unknown>) => void;
    setTitle: (title: string) => void;
    setSize: (width: number, height: number) => boolean;
    show: () => void;
    hide: () => void;
    close: () => boolean;
    onResize?: (width: number, height: number) => void;
    onShow?: () => void;
    onHide?: () => void;
    onClose?: () => void;
    onDestroy?: () => void;
    onTitleChanged?: (title: string) => void;
}

export type GridComponentFactory = (
    container: GridComponentContainer,
    state: Record<string, unknown>,
) => HTMLElement | string | void;

export interface GridFloatingPopout {
    popoutId: string;
    node: GridLayoutNode;
    config: GridItemConfig;
    originalParentId?: string;
    originalIndex?: number;
    rect: GridRect;
    mode: 'floating' | 'window';
}

export interface GridHubEvent {
    channel: string;
    payload: unknown;
    sourceGridId?: string;
    sourceItemId?: string;
    timestamp: number;
}
