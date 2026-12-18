import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Component, signal } from '@purity/core';
import { SliderComponent } from './slider.component';

@Component({
    selector: 'slider-repeater-host',
    template: `
        <div class="list">
            <slider-component
                for="let item of items"
                label="{{item.name}}"
                value="{{item.val}}"
                show-value
            ></slider-component>
        </div>
    `,
})
class SliderRepeaterHost {
    public items = signal([
        { name: 'Bass', val: 30 },
        { name: 'Treble', val: 70 },
    ]);
}

function dispatchPointer(
    target: Element,
    type: string,
    coords: { clientX?: number; clientY?: number; pointerId?: number } = {},
): void {
    const EventCtor = typeof PointerEvent !== 'undefined' ? PointerEvent : MouseEvent;
    const evt = new EventCtor(type, {
        bubbles: true,
        cancelable: true,
        clientX: coords.clientX ?? 0,
        clientY: coords.clientY ?? 0,
    });
    Object.defineProperty(evt, 'pointerId', { value: coords.pointerId ?? 1, configurable: true });
    target.dispatchEvent(evt);
}

describe('SliderComponent', () => {
    let element: HTMLElement;
    let slider: SliderComponent;

    beforeEach(() => {
        element = document.createElement('slider-component');
        document.body.appendChild(element);
        slider = element as unknown as SliderComponent;
    });

    afterEach(() => {
        if (element.parentNode) {
            element.parentNode.removeChild(element);
        }
    });

    it('should initialize with default single-slider state and ARIA attributes', () => {
        expect(slider.value()).toBe(0);
        expect(slider.values()).toEqual([0]);
        expect(slider.min()).toBe(0);
        expect(slider.max()).toBe(100);
        expect(slider.step()).toBe(1);
        expect(slider.steps()).toBe(1);
        expect(element.classList.contains('variant-slider')).toBe(true);
        expect(element.classList.contains('orientation-horizontal')).toBe(true);
        expect(element.classList.contains('direction-ltr')).toBe(true);

        const handles = element.querySelectorAll('.slider-handle');
        expect(handles).toHaveLength(1);
        expect(handles[0].getAttribute('role')).toBe('slider');
        expect(handles[0].getAttribute('aria-valuemin')).toBe('0');
        expect(handles[0].getAttribute('aria-valuemax')).toBe('100');
        expect(handles[0].getAttribute('aria-valuenow')).toBe('0');
    });

    it('should ingest steps alias, label attribute, slot projection, and show-value', () => {
        const el = document.createElement('slider-component');
        el.setAttribute('label', 'Master Volume');
        el.setAttribute('steps', '5');
        el.setAttribute('value', '45');
        el.setAttribute('show-value', '');
        document.body.appendChild(el);

        const comp = el as unknown as SliderComponent;
        expect(comp.step()).toBe(5);
        expect(comp.steps()).toBe(5);
        expect(comp.value()).toBe(45);
        expect(el.classList.contains('has-label')).toBe(true);
        expect(el.querySelector('.slider-label-text')?.textContent).toBe('Master Volume');
        expect(el.querySelector('.slider-readout')?.textContent).toBe('45');
        el.remove();

        const slotted = document.createElement('slider-component');
        slotted.innerHTML = 'Slotted Gain';
        document.body.appendChild(slotted);
        expect(slotted.classList.contains('has-label')).toBe(true);
        expect(slotted.querySelector('.slider-label-slot')?.textContent?.trim()).toBe('Slotted Gain');
        slotted.remove();
    });

    it('should support two-sided range variant with startValue/endValue sync and margin/limit constraints', () => {
        const el = document.createElement('slider-component');
        el.setAttribute('range', '');
        el.setAttribute('min', '0');
        el.setAttribute('max', '1000');
        el.setAttribute('steps', '25');
        el.setAttribute('start-value', '200');
        el.setAttribute('end-value', '750');
        el.setAttribute('margin', '50');
        document.body.appendChild(el);

        const comp = el as unknown as SliderComponent;
        expect(el.classList.contains('variant-range')).toBe(true);
        expect(comp.values()).toEqual([200, 750]);
        expect(comp.startValue()).toBe(200);
        expect(comp.endValue()).toBe(750);

        const handles = el.querySelectorAll('.slider-handle');
        expect(handles).toHaveLength(2);

        const connects = el.querySelectorAll('.slider-connect');
        expect(connects).toHaveLength(3);
        expect(connects[1].classList.contains('is-connected')).toBe(true);
        expect((connects[1] as HTMLElement).style.getPropertyValue('--connect-start')).toBe('20%');
        expect((connects[1] as HTMLElement).style.getPropertyValue('--connect-size')).toBe('55%');

        // Margin enforcement via setHandle
        comp.setHandle(0, 740, true);
        expect(comp.values()[0]).toBe(700);
        expect(comp.startValue()).toBe(700);

        el.remove();
    });

    it('should support progressbar variant with role=progressbar, tones, and indeterminate state', () => {
        const el = document.createElement('slider-component');
        el.setAttribute('variant', 'progress');
        el.setAttribute('value', '72');
        el.setAttribute('tone', 'success');
        el.setAttribute('show-value', '');
        document.body.appendChild(el);

        const comp = el as unknown as SliderComponent;
        expect(el.classList.contains('variant-progress')).toBe(true);
        expect(el.classList.contains('tone-success')).toBe(true);
        expect(el.getAttribute('role')).toBe('progressbar');
        expect(el.getAttribute('aria-valuenow')).toBe('72');
        expect(el.querySelector('.slider-readout')?.textContent).toBe('72%');

        comp.indeterminate.set(true);
        expect(el.classList.contains('is-indeterminate')).toBe(true);
        expect(el.hasAttribute('aria-valuenow')).toBe(false);

        comp.tone.set('warn');
        expect(el.classList.contains('tone-warn')).toBe(true);
        expect(el.classList.contains('tone-success')).toBe(false);

        el.remove();
    });

    it('should update live values, readout, and tooltips on every pointermove without signal revert loops', () => {
        slider.min.set(0);
        slider.max.set(100);
        slider.step.set(1);
        slider.showValue.set(true);
        slider.tooltips.set(true);
        slider.value.set(10);

        const trackEl = element.querySelector('.slider-track') as HTMLElement;
        vi.spyOn(trackEl, 'getBoundingClientRect').mockReturnValue({
            left: 0,
            right: 200,
            top: 0,
            bottom: 10,
            width: 200,
            height: 10,
            x: 0,
            y: 0,
            toJSON: () => ({}),
        });

        const handleBefore = element.querySelector('.slider-handle') as HTMLElement;
        const readout = element.querySelector('.slider-readout') as HTMLElement;
        const tooltip = element.querySelector('.slider-tooltip') as HTMLElement;
        const captureSpy = vi.fn();
        handleBefore.setPointerCapture = captureSpy;

        const onStart = vi.fn();
        const onSlide = vi.fn();
        const onUpdate = vi.fn();
        const onChange = vi.fn();
        const onEnd = vi.fn();
        slider.onStart = onStart;
        slider.onSlide = onSlide;
        slider.onUpdate = onUpdate;
        slider.onChange = onChange;
        slider.onEnd = onEnd;

        dispatchPointer(handleBefore, 'pointerdown', { clientX: 20, pointerId: 7 });
        expect(captureSpy).toHaveBeenCalledWith(7);
        expect(slider.isDragging()).toBe(true);
        expect(element.classList.contains('is-dragging')).toBe(true);
        expect(onStart).toHaveBeenCalledTimes(1);

        // Move across 3 steps (even firing pointermove directly on window outside handle)
        dispatchPointer(window as unknown as Element, 'pointermove', { clientX: 60, pointerId: 7 });
        expect(slider.value()).toBe(30);
        expect(slider.values()).toEqual([30]);
        expect(readout.textContent).toBe('30');
        expect(tooltip.textContent).toBe('30');
        expect(onSlide).toHaveBeenCalledTimes(1);

        dispatchPointer(window as unknown as Element, 'pointermove', { clientX: 120, pointerId: 7 });
        expect(slider.value()).toBe(60);
        expect(readout.textContent).toBe('60');
        expect(tooltip.textContent).toBe('60');
        expect(onSlide).toHaveBeenCalledTimes(2);

        dispatchPointer(window as unknown as Element, 'pointermove', { clientX: 150, pointerId: 7 });
        expect(slider.value()).toBe(75);
        expect(readout.textContent).toBe('75');
        expect(tooltip.textContent).toBe('75');
        expect(onSlide).toHaveBeenCalledTimes(3);
        expect(onUpdate).toHaveBeenCalledTimes(3);

        // Confirm handle DOM element was NOT recreated during drag
        expect(element.querySelector('.slider-handle')).toBe(handleBefore);

        dispatchPointer(window as unknown as Element, 'pointerup', { clientX: 150, pointerId: 7 });
        expect(slider.isDragging()).toBe(false);
        expect(onChange).toHaveBeenCalledTimes(1);
        expect(onEnd).toHaveBeenCalledTimes(1);

        // Track tap to 25% (50px of 200px)
        dispatchPointer(trackEl, 'pointerdown', { clientX: 50, pointerId: 8 });
        expect(slider.value()).toBe(25);
        expect(readout.textContent).toBe('25');
        dispatchPointer(window as unknown as Element, 'pointerup', { clientX: 50, pointerId: 8 });
    });

    it('should support draggable connect bars in range mode', () => {
        slider.range.set(true);
        slider.values.set([20, 50]);
        slider.behaviours.set(['tap', 'drag']);

        const trackEl = element.querySelector('.slider-track') as HTMLElement;
        vi.spyOn(trackEl, 'getBoundingClientRect').mockReturnValue({
            left: 0,
            right: 200,
            top: 0,
            bottom: 10,
            width: 200,
            height: 10,
            x: 0,
            y: 0,
            toJSON: () => ({}),
        });

        const connectEl = element.querySelectorAll('.slider-connect')[1] as HTMLElement;
        expect(connectEl.classList.contains('is-draggable')).toBe(true);

        dispatchPointer(connectEl, 'pointerdown', { clientX: 70, pointerId: 3 });
        // Move +40px on 200px track = +20% -> [40, 70]
        dispatchPointer(connectEl, 'pointermove', { clientX: 110, pointerId: 3 });
        expect(slider.values()).toEqual([40, 70]);
        dispatchPointer(connectEl, 'pointerup', { clientX: 110, pointerId: 3 });
    });

    it('should navigate via keyboard with RTL direction awareness', () => {
        slider.min.set(0);
        slider.max.set(100);
        slider.step.set(5);
        slider.value.set(50);

        const handleEl = element.querySelector('.slider-handle') as HTMLElement;
        handleEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
        expect(slider.value()).toBe(55);

        handleEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageUp', bubbles: true }));
        expect(slider.value()).toBe(80);

        handleEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
        expect(slider.value()).toBe(0);

        handleEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
        expect(slider.value()).toBe(100);

        // RTL reverses ArrowLeft / ArrowRight
        slider.direction.set('rtl');
        slider.value.set(50);
        handleEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
        expect(slider.value()).toBe(55);
        handleEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
        expect(slider.value()).toBe(50);
    });

    it('should render tooltips, merge adjacent tooltips, and support clickable pips', () => {
        slider.range.set(true);
        slider.values.set([45, 55]);
        slider.tooltips.set(true);
        slider.mergeTooltips.set(true);
        slider.mergeThreshold.set(15);
        slider.pips.set({ mode: 'values', values: [0, 25, 50, 75, 100] });
        slider.clickablePips.set(true);

        const tooltips = element.querySelectorAll('.slider-tooltip');
        expect(tooltips[0].classList.contains('is-merged')).toBe(true);
        expect(tooltips[0].textContent).toBe('45 - 55');
        expect(tooltips[1].classList.contains('is-hidden')).toBe(true);

        const pips = element.querySelectorAll('.slider-pip');
        expect(pips).toHaveLength(5);
        // Click pip 75 (nearest handle is handle 1 at 55)
        (pips[3] as HTMLElement).click();
        expect(slider.values()).toEqual([45, 75]);
        expect(tooltips[0].classList.contains('is-merged')).toBe(false);
        expect(tooltips[0].textContent).toBe('45');
        expect(tooltips[1].textContent).toBe('75');
    });

    it('should support full disable/enable and per-handle disable/enable', () => {
        slider.range.set(true);
        slider.values.set([20, 80]);

        slider.disable(0);
        const handles = element.querySelectorAll('.slider-handle');
        expect(handles[0].classList.contains('is-handle-disabled')).toBe(true);
        expect(handles[1].classList.contains('is-handle-disabled')).toBe(false);

        slider.stepUp(0);
        expect(slider.values()[0]).toBe(20);

        slider.stepUp(1);
        expect(slider.values()[1]).toBe(81);

        slider.enable(0);
        slider.stepUp(0);
        expect(slider.values()[0]).toBe(21);

        slider.disable();
        expect(element.classList.contains('is-disabled')).toBe(true);
        slider.stepUp(1);
        expect(slider.values()[1]).toBe(81);
    });

    it('should support discrete options, non-linear rangeConfig, softLimits, and connectFromCenter', () => {
        slider.options.set(['128MB', '256MB', '1GB', '8GB', '16GB', '32GB']);
        slider.set('8GB', true);
        expect(slider.getRaw()).toBe(3);
        expect(slider.get()).toBe('8GB');

        const nl = document.createElement('slider-component');
        document.body.appendChild(nl);
        const nlComp = nl as unknown as SliderComponent;
        nlComp.rangeConfig.set({
            min: [0],
            '10%': [500, 500],
            '50%': [4000, 1000],
            max: [10000],
        });
        nlComp.set(4000);
        expect(nlComp.percentages()[0]).toBe(50);
        nl.remove();

        const soft = document.createElement('slider-component');
        document.body.appendChild(soft);
        const softComp = soft as unknown as SliderComponent;
        softComp.softLimits.set([20, 80]);
        const trackEl = soft.querySelector('.slider-track') as HTMLElement;
        vi.spyOn(trackEl, 'getBoundingClientRect').mockReturnValue({
            left: 0,
            right: 200,
            top: 0,
            bottom: 10,
            width: 200,
            height: 10,
            x: 0,
            y: 0,
            toJSON: () => ({}),
        });
        const handle = soft.querySelector('.slider-handle') as HTMLElement;
        dispatchPointer(handle, 'pointerdown', { clientX: 40, pointerId: 11 });
        dispatchPointer(handle, 'pointermove', { clientX: 190, pointerId: 11 });
        expect(softComp.value()).toBe(95);
        dispatchPointer(handle, 'pointerup', { clientX: 190, pointerId: 11 });
        expect(softComp.value()).toBe(80);
        soft.remove();

        const cfc = document.createElement('slider-component');
        cfc.setAttribute('min', '-50');
        cfc.setAttribute('max', '50');
        cfc.setAttribute('value', '-25');
        cfc.setAttribute('connect-from-center', '');
        document.body.appendChild(cfc);
        const seg0 = cfc.querySelector('.slider-connect') as HTMLElement;
        expect(seg0.style.getPropertyValue('--connect-start')).toBe('25%');
        expect(seg0.style.getPropertyValue('--connect-size')).toBe('25%');
        cfc.remove();
    });

    it('should support vertical and RTL pointer dragging', () => {
        slider.orientation.set('vertical');
        slider.min.set(0);
        slider.max.set(100);
        const trackEl = element.querySelector('.slider-track') as HTMLElement;
        vi.spyOn(trackEl, 'getBoundingClientRect').mockReturnValue({
            left: 0,
            right: 10,
            top: 0,
            bottom: 200,
            width: 10,
            height: 200,
            x: 0,
            y: 0,
            toJSON: () => ({}),
        });
        const handle = element.querySelector('.slider-handle') as HTMLElement;
        dispatchPointer(handle, 'pointerdown', { clientY: 200, pointerId: 21 });
        dispatchPointer(handle, 'pointermove', { clientY: 50, pointerId: 21 });
        expect(slider.value()).toBe(75);
        dispatchPointer(handle, 'pointerup', { clientY: 50, pointerId: 21 });
    });

    it('should continuously drag the sliding range gap across multiple pointermove steps on both connect and track', () => {
        slider.range.set(true);
        slider.min.set(0);
        slider.max.set(100);
        slider.step.set(1);
        slider.values.set([20, 40]);
        slider.behaviours.set(['tap', 'drag']);
        slider.showValue.set(true);
        slider.tooltips.set(true);

        const trackEl = element.querySelector('.slider-track') as HTMLElement;
        vi.spyOn(trackEl, 'getBoundingClientRect').mockReturnValue({
            left: 0,
            right: 200,
            top: 0,
            bottom: 10,
            width: 200,
            height: 10,
            x: 0,
            y: 0,
            toJSON: () => ({}),
        });

        const connectEl = element.querySelectorAll('.slider-connect')[1] as HTMLElement;
        const readout = element.querySelector('.slider-readout') as HTMLElement;
        const tooltips = element.querySelectorAll('.slider-tooltip');

        const downConnect = new PointerEvent('pointerdown', {
            bubbles: true,
            cancelable: true,
            clientX: 60,
        });
        Object.defineProperty(downConnect, 'pointerId', { value: 31, configurable: true });
        connectEl.dispatchEvent(downConnect);
        expect(downConnect.defaultPrevented).toBe(true);

        // Multi-step drag on connect element: +10px (+5%), +20px (+15%), +20px (+25%)
        const move1 = new PointerEvent('pointermove', { bubbles: true, cancelable: true, clientX: 70 });
        Object.defineProperty(move1, 'pointerId', { value: 31, configurable: true });
        window.dispatchEvent(move1);
        expect(move1.defaultPrevented).toBe(true);
        expect(slider.values()).toEqual([25, 45]);
        expect(slider.startValue()).toBe(25);
        expect(slider.endValue()).toBe(45);
        expect(readout.textContent).toBe('25 - 45');
        expect(tooltips[0].textContent).toBe('25');
        expect(tooltips[1].textContent).toBe('45');

        dispatchPointer(window as unknown as Element, 'pointermove', { clientX: 90, pointerId: 31 });
        expect(slider.values()).toEqual([35, 55]);
        expect(readout.textContent).toBe('35 - 55');

        dispatchPointer(window as unknown as Element, 'pointermove', { clientX: 110, pointerId: 31 });
        expect(slider.values()).toEqual([45, 65]);
        expect(readout.textContent).toBe('45 - 65');
        dispatchPointer(window as unknown as Element, 'pointerup', { clientX: 110, pointerId: 31 });

        // Dragging via .slider-track inside the draggable gap [45%..65%] (90px..130px)
        // must initiate a continuous connect drag rather than jumping a single handle.
        const downTrackGap = new PointerEvent('pointerdown', {
            bubbles: true,
            cancelable: true,
            clientX: 110,
        });
        Object.defineProperty(downTrackGap, 'pointerId', { value: 32, configurable: true });
        trackEl.dispatchEvent(downTrackGap);
        expect(downTrackGap.defaultPrevented).toBe(true);
        expect(slider.values()).toEqual([45, 65]);

        dispatchPointer(window as unknown as Element, 'pointermove', { clientX: 130, pointerId: 32 });
        expect(slider.values()).toEqual([55, 75]);
        expect(readout.textContent).toBe('55 - 75');

        dispatchPointer(window as unknown as Element, 'pointermove', { clientX: 150, pointerId: 32 });
        expect(slider.values()).toEqual([65, 85]);
        expect(readout.textContent).toBe('65 - 85');
        dispatchPointer(window as unknown as Element, 'pointerup', { clientX: 150, pointerId: 32 });
    });

    it('should continuously drag vertical sliders and cancel touchmove only during active drag (not idle or progress)', () => {
        slider.orientation.set('vertical');
        slider.min.set(0);
        slider.max.set(100);
        slider.step.set(1);

        const trackEl = element.querySelector('.slider-track') as HTMLElement;
        vi.spyOn(trackEl, 'getBoundingClientRect').mockReturnValue({
            left: 0,
            right: 10,
            top: 0,
            bottom: 200,
            width: 10,
            height: 200,
            x: 0,
            y: 0,
            toJSON: () => ({}),
        });

        const handle = element.querySelector('.slider-handle') as HTMLElement;

        // Idle touchmove must NOT prevent outer scroll
        const idleTouch = new Event('touchmove', { bubbles: true, cancelable: true });
        handle.dispatchEvent(idleTouch);
        expect(idleTouch.defaultPrevented).toBe(false);

        // Start vertical drag and move across 3 continuous steps
        dispatchPointer(handle, 'pointerdown', { clientY: 200, pointerId: 41 });

        const activeTouch = new Event('touchmove', { bubbles: true, cancelable: true });
        handle.dispatchEvent(activeTouch);
        expect(activeTouch.defaultPrevented).toBe(true);

        dispatchPointer(handle, 'pointermove', { clientY: 160, pointerId: 41 });
        expect(slider.value()).toBe(20);
        dispatchPointer(handle, 'pointermove', { clientY: 100, pointerId: 41 });
        expect(slider.value()).toBe(50);
        dispatchPointer(handle, 'pointermove', { clientY: 40, pointerId: 41 });
        expect(slider.value()).toBe(80);
        dispatchPointer(handle, 'pointerup', { clientY: 40, pointerId: 41 });

        // Progress variant must NOT block touchmove
        slider.variant.set('progress');
        const progressTouch = new Event('touchmove', { bubbles: true, cancelable: true });
        trackEl.dispatchEvent(progressTouch);
        expect(progressTouch.defaultPrevented).toBe(false);

        // Clean teardown on remove() must leave zero dangling window touchmove blockers
        element.remove();
        const postRemoveTouch = new Event('touchmove', { bubbles: true, cancelable: true });
        window.dispatchEvent(postRemoveTouch);
        expect(postRemoveTouch.defaultPrevented).toBe(false);
    });

    it('should interoperate inside Purity structural for repeater', () => {
        expect(SliderRepeaterHost).toBeDefined();
        const hostEl = document.createElement('slider-repeater-host');
        document.body.appendChild(hostEl);

        const sliders = hostEl.querySelectorAll('slider-component');
        expect(sliders).toHaveLength(2);
        expect((sliders[0] as unknown as SliderComponent).label()).toBe('Bass');
        expect((sliders[0] as unknown as SliderComponent).value()).toBe(30);
        expect((sliders[1] as unknown as SliderComponent).label()).toBe('Treble');
        expect((sliders[1] as unknown as SliderComponent).value()).toBe(70);

        hostEl.remove();
    });
});
