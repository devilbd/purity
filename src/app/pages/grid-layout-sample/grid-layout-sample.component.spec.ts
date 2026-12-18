import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import './grid-layout-sample.component';
import type { GridLayoutSampleComponent } from './grid-layout-sample.component';

describe('GridLayoutSampleComponent (<grid-layout-sample>)', () => {
    let el: HTMLElement & GridLayoutSampleComponent;
    let store: Record<string, string>;

    beforeEach(() => {
        store = {};
        vi.stubGlobal('localStorage', {
            getItem: (k: string) => (k in store ? store[k] : null),
            setItem: (k: string, v: string) => {
                store[k] = String(v);
            },
            removeItem: (k: string) => {
                delete store[k];
            },
            clear: () => {
                store = {};
            },
        });
        el = document.createElement('grid-layout-sample') as unknown as HTMLElement & GridLayoutSampleComponent;
        document.body.appendChild(el);
    });

    afterEach(() => {
        el.remove();
        vi.unstubAllGlobals();
    });

    it('renders IDE preset with live Purity widgets and palette drag sources', () => {
        expect(el.activePreset()).toBe('ide');
        expect(el.stackCount()).toBe(3);
        expect(el.panelCount()).toBe(4);
        expect(el.querySelectorAll('.gl-palette-item')).toHaveLength(4);
        expect(el.querySelector('analogue-clock')).not.toBeNull();
        expect(el.querySelector('slider-component')).not.toBeNull();
    });

    it('switches presets, toggles headers, cycles header positions, and saves/restores minified layout', () => {
        el.applyPreset('analytics');
        expect(el.activePreset()).toBe('analytics');
        expect(el.stackCount()).toBe(4);

        el.toggleHeaders();
        expect(el.headersEnabled()).toBe(false);
        el.toggleHeaders();
        expect(el.headersEnabled()).toBe(true);

        el.cycleHeaderPosition();
        expect(el.headerPosition()).toBe('bottom');

        el.saveLayout();
        el.applyPreset('splitters');
        expect(el.stackCount()).toBe(3);

        el.restoreLayout();
        expect(el.stackCount()).toBe(4);

        el.toggleJsonDrawer();
        expect(el.showJsonDrawer()).toBe(true);
        expect(el.querySelector('.gl-sample-json-drawer')?.textContent).toContain('Minified');
    });
});
