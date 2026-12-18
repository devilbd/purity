import { Component, ViewChild, effect, signal } from '@purity/core';
import './slider-sample.component.scss';
import '@components/slider/slider.component';
import type { SliderComponent } from '@components/slider/slider.component';
import type { SliderDirection, SliderTone } from '@components/slider/slider.types';

@Component({
    selector: 'slider-sample',
    templateUrl: './slider-sample.component.html',
})
export class SliderSampleComponent {
    @ViewChild('#demo-single-slider')
    public singleSlider?: SliderComponent | null;

    @ViewChild('#demo-progress-bar')
    public progressBar?: SliderComponent | null;

    @ViewChild('#demo-range-slider')
    public rangeSlider?: SliderComponent | null;

    @ViewChild('#demo-nonlinear-slider')
    public nonlinearSlider?: SliderComponent | null;

    @ViewChild('#demo-options-slider')
    public optionsSlider?: SliderComponent | null;

    @ViewChild('#demo-multi-slider')
    public multiSlider?: SliderComponent | null;

    @ViewChild('#demo-rgb-r')
    public rgbRSlider?: SliderComponent | null;

    @ViewChild('#demo-rgb-g')
    public rgbGSlider?: SliderComponent | null;

    @ViewChild('#demo-rgb-b')
    public rgbBSlider?: SliderComponent | null;

    @ViewChild('.rgb-swatch')
    private rgbSwatchEl?: HTMLElement | null;

    @ViewChild('#demo-rtl-slider')
    public rtlSlider?: SliderComponent | null;

    public lastAction = signal<string>('Ready. Drag handles, tap tracks, or use @ViewChild controls.');
    public progressTone = signal<SliderTone>('success');
    public isIndeterminate = signal<boolean>(false);
    public isSimulating = signal<boolean>(false);
    public rtlDirection = signal<SliderDirection>('rtl');
    public firstHandleLocked = signal<boolean>(false);

    public get singleValueText(): string {
        return `${this.singleSlider?.value() ?? 45}%`;
    }

    public get progressPercentText(): string {
        if (this.isIndeterminate()) return 'Indeterminate';
        return `${Math.round(this.progressBar?.value() ?? 64)}%`;
    }

    public get rangeStart(): number {
        return this.rangeSlider?.startValue() ?? 250;
    }

    public get rangeEnd(): number {
        return this.rangeSlider?.endValue() ?? 650;
    }

    public get nonlinearText(): string {
        return this.nonlinearSlider?.formattedValue() || '$500';
    }

    public get optionTierText(): string {
        return this.optionsSlider?.formattedValue() || '1GB';
    }

    public get rgbCss(): string {
        const r = Math.round(this.rgbRSlider?.value() ?? 53);
        const g = Math.round(this.rgbGSlider?.value() ?? 132);
        const b = Math.round(this.rgbBSlider?.value() ?? 228);
        return `rgb(${r}, ${g}, ${b})`;
    }

    public get rgbHex(): string {
        const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
        const r = toHex(this.rgbRSlider?.value() ?? 53);
        const g = toHex(this.rgbGSlider?.value() ?? 132);
        const b = toHex(this.rgbBSlider?.value() ?? 228);
        return `#${r}${g}${b}`.toUpperCase();
    }

    private simTimer?: ReturnType<typeof setInterval>;

    protected onInit(): void {
        if (this.singleSlider) {
            this.singleSlider.onChange = (payload) => {
                this.lastAction.set(`Single slider changed to ${payload.value}`);
            };
        }

        if (this.nonlinearSlider) {
            this.nonlinearSlider.rangeConfig.set({
                min: [0],
                '20%': [500, 100],
                '60%': [4000, 500],
                max: [10000],
            });
            this.nonlinearSlider.format.set({
                to: (v) => `$${Math.round(v).toLocaleString('en-US')}`,
                from: (txt) => parseFloat(txt.replace(/[$,]/g, '')),
            });
            this.nonlinearSlider.pips.set({ mode: 'range' });
            this.nonlinearSlider.set(1500);
        }

        if (this.optionsSlider) {
            this.optionsSlider.options.set(['128MB', '256MB', '1GB', '8GB', '16GB', '32GB']);
            this.optionsSlider.pips.set({ mode: 'steps' });
            this.optionsSlider.set('1GB');
        }

        if (this.multiSlider) {
            this.multiSlider.connect.set([false, true, true, true, false]);
            this.multiSlider.connectColors.set(['', '#3584e4', '#2ec27e', '#e5a50a', '']);
            this.multiSlider.behaviours.set(['tap', 'drag']);
        }

        effect(() => {
            const color = this.rgbCss;
            if (this.rgbSwatchEl) {
                this.rgbSwatchEl.style.setProperty('background-color', color);
            }
        }, 'RGB Swatch Synchronization');
    }

    protected onDestroy(): void {
        if (this.simTimer !== undefined) {
            clearInterval(this.simTimer);
            this.simTimer = undefined;
        }
    }

    public singleStepUp(): void {
        this.singleSlider?.stepUp();
        this.lastAction.set(`stepUp() → ${this.singleSlider?.value()}`);
    }

    public singleStepDown(): void {
        this.singleSlider?.stepDown();
        this.lastAction.set(`stepDown() → ${this.singleSlider?.value()}`);
    }

    public singleSetPreset(val: number): void {
        this.singleSlider?.set(val, true);
        this.lastAction.set(`set(${val}) invoked via @ViewChild`);
    }

    public singleReset(): void {
        this.singleSlider?.reset(true);
        this.lastAction.set('reset() invoked via @ViewChild');
    }

    public setProgressTone(tone: SliderTone): void {
        this.progressTone.set(tone);
        this.progressBar?.tone.set(tone);
        this.lastAction.set(`Progress tone → ${tone}`);
    }

    public advanceProgress(delta: number): void {
        if (!this.progressBar) return;
        const next = ((this.progressBar.value() + delta) % 105);
        this.progressBar.set(next > 100 ? 100 : next);
        this.lastAction.set(`Progress → ${this.progressBar.value()}%`);
    }

    public toggleIndeterminate(): void {
        const next = !this.isIndeterminate();
        this.isIndeterminate.set(next);
        this.progressBar?.indeterminate.set(next);
        this.lastAction.set(`Progress indeterminate → ${next}`);
    }

    public toggleProgressSimulation(): void {
        if (this.isSimulating()) {
            if (this.simTimer !== undefined) {
                clearInterval(this.simTimer);
                this.simTimer = undefined;
            }
            this.isSimulating.set(false);
            this.lastAction.set('Progress simulation paused');
            return;
        }

        this.isSimulating.set(true);
        if (this.isIndeterminate()) {
            this.toggleIndeterminate();
        }
        this.simTimer = setInterval(() => {
            if (!this.progressBar) return;
            const current = this.progressBar.value();
            const next = current >= 100 ? 0 : Math.min(100, current + 4);
            this.progressBar.set(next);
        }, 180);
        this.lastAction.set('Progress simulation started');
    }

    public onRangeStartInput(event: Event): void {
        const val = parseFloat((event.target as HTMLInputElement).value);
        if (Number.isFinite(val)) {
            this.rangeSlider?.setHandle(0, val, true);
        }
    }

    public onRangeEndInput(event: Event): void {
        const val = parseFloat((event.target as HTMLInputElement).value);
        if (Number.isFinite(val)) {
            this.rangeSlider?.setHandle(1, val, true);
        }
    }

    public snapRangeClose(): void {
        this.rangeSlider?.set([450, 500], true);
        this.lastAction.set('Range handles moved within merge threshold (450 - 500)');
    }

    public toggleRtlDirection(): void {
        const next: SliderDirection = this.rtlDirection() === 'rtl' ? 'ltr' : 'rtl';
        this.rtlDirection.set(next);
        this.rtlSlider?.direction.set(next);
        this.lastAction.set(`RTL slider direction → ${next}`);
    }

    public toggleLockFirstHandle(): void {
        const next = !this.firstHandleLocked();
        this.firstHandleLocked.set(next);
        if (next) {
            this.rtlSlider?.disable(0);
            this.lastAction.set('Handle 0 locked via disable(0)');
        } else {
            this.rtlSlider?.enable(0);
            this.lastAction.set('Handle 0 unlocked via enable(0)');
        }
    }
}
