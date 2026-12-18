import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { SliderSampleComponent } from './slider-sample.component';

describe('SliderSampleComponent', () => {
    let element: HTMLElement;
    let sample: SliderSampleComponent;

    beforeEach(() => {
        element = document.createElement('slider-sample');
        document.body.appendChild(element);
        sample = element as unknown as SliderSampleComponent;
    });

    afterEach(() => {
        if (element.parentNode) {
            element.parentNode.removeChild(element);
        }
    });

    it('should resolve @ViewChild slider instances and initialize non-linear & options sliders', () => {
        expect(sample.singleSlider).toBeDefined();
        expect(sample.progressBar).toBeDefined();
        expect(sample.rangeSlider).toBeDefined();
        expect(sample.nonlinearSlider).toBeDefined();
        expect(sample.optionsSlider).toBeDefined();

        expect(sample.singleSlider?.value()).toBe(45);
        expect(sample.nonlinearText).toBe('$1,500');
        expect(sample.optionTierText).toBe('1GB');
    });

    it('should control single slider via @ViewChild methods', () => {
        sample.singleStepUp();
        expect(sample.singleSlider?.value()).toBe(50);

        sample.singleStepDown();
        expect(sample.singleSlider?.value()).toBe(45);

        sample.singleSetPreset(75);
        expect(sample.singleSlider?.value()).toBe(75);

        sample.singleReset();
        expect(sample.singleSlider?.value()).toBe(45);
    });

    it('should switch progressbar tones and indeterminate state', () => {
        sample.setProgressTone('warn');
        expect(sample.progressTone()).toBe('warn');
        expect(sample.progressBar?.tone()).toBe('warn');

        sample.toggleIndeterminate();
        expect(sample.isIndeterminate()).toBe(true);
        expect(sample.progressBar?.indeterminate()).toBe(true);
    });

    it('should update range slider, RGB swatch, RTL toggle, and per-handle lock', () => {
        sample.snapRangeClose();
        expect(sample.rangeStart).toBe(450);
        expect(sample.rangeEnd).toBe(500);

        sample.rgbRSlider?.set(255);
        expect(sample.rgbCss).toBe('rgb(255, 132, 228)');
        const swatch = element.querySelector('.rgb-swatch') as HTMLElement;
        expect(swatch.style.getPropertyValue('background-color')).toBe('rgb(255, 132, 228)');

        sample.toggleRtlDirection();
        expect(sample.rtlDirection()).toBe('ltr');
        expect(sample.rtlSlider?.direction()).toBe('ltr');

        sample.toggleLockFirstHandle();
        expect(sample.firstHandleLocked()).toBe(true);
        expect(sample.rtlSlider?.disabledHandles()[0]).toBe(true);
    });
});
