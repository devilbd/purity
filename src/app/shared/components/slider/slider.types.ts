export type SliderOrientation = 'horizontal' | 'vertical';
export type SliderDirection = 'ltr' | 'rtl';
export type SliderVariant = 'slider' | 'range' | 'progress';
export type SliderHandleShape = 'round' | 'pill' | 'square';
export type SliderTone = 'accent' | 'success' | 'warn' | 'error' | 'info';

export type SliderBehaviourFlag =
    | 'tap'
    | 'drag'
    | 'drag-fixed'
    | 'snap'
    | 'unconstrained'
    | 'none';

export interface SliderFormat {
    to: (value: number) => string;
    from?: (text: string) => number;
}

export type SliderRangeStop = number | [number] | [number, number];

export type SliderRangeConfig = Record<string, SliderRangeStop> & {
    min: SliderRangeStop;
    max: SliderRangeStop;
};

export type SliderPipsMode =
    | 'none'
    | 'range'
    | 'steps'
    | 'positions'
    | 'count'
    | 'values';

export interface SliderPipsConfig {
    mode: SliderPipsMode;
    values?: number[];
    density?: number;
    stepped?: boolean;
    filter?: (value: number, type: 0 | 1 | 2) => -1 | 0 | 1 | 2;
    format?: SliderFormat;
}

export interface SliderPipItem {
    value: number;
    percent: number;
    label: string;
    size: 'none' | 'small' | 'large';
}

export type SliderTooltipOption =
    | boolean
    | 'active'
    | SliderFormat
    | Array<boolean | 'active' | SliderFormat>;

export interface SliderTooltipCluster {
    indices: number[];
    centerPercent: number;
    text: string;
    visible: boolean;
}

export interface SliderChangePayload {
    value: number;
    values: number[];
    formatted: string[];
    percentages: number[];
    handleIndex: number;
    isTap: boolean;
}

export interface SliderConnectSegment {
    index: number;
    startPercent: number;
    sizePercent: number;
    connected: boolean;
    draggable: boolean;
    color?: string;
}
