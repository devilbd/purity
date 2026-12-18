import { describe, it, expect } from 'vitest';
import { handleLookupComponent, handleListComponents } from '../src/tools/components.tool.js';
import { ComponentMetadata } from '../src/types.js';

describe('purity component lookup and list tools', () => {
  it('should lookup switch-button with inputs, signals, and methods', async () => {
    const result = await handleLookupComponent({ query: 'switch-button' });
    expect('selector' in result).toBe(true);
    const meta = result as ComponentMetadata;
    expect(meta.selector).toBe('switch-button');
    expect(meta.signals.some(s => s.name === 'checked')).toBe(true);
    expect(meta.methods.some(m => m.name === 'toggle')).toBe(true);
    expect(meta.htmlExample).toContain('<switch-button');
  });

  it('should lookup modal-view with slot information', async () => {
    const result = await handleLookupComponent({ query: 'modal-view' });
    expect('selector' in result).toBe(true);
    const meta = result as ComponentMetadata;
    expect(meta.selector).toBe('modal-view');
    expect(meta.slots.some(s => s.name === 'footer')).toBe(true);
    expect(meta.methods.some(m => m.name === 'maximize')).toBe(true);
  });

  it('should list all components categorized', async () => {
    const all = await handleListComponents({});
    expect(all.total).toBeGreaterThanOrEqual(8);
    expect(all.components.some(c => c.selector === 'popover')).toBe(true);
    expect(all.components.some(c => c.selector === 'expander')).toBe(true);

    const forms = await handleListComponents({ category: 'form' });
    expect(forms.components.some(c => c.selector === 'switch-button')).toBe(true);
    expect(forms.components.some(c => c.selector === 'slider-component')).toBe(true);
  });

  it('should lookup slider-component by exact selector and partial keyword', async () => {
    const exact = await handleLookupComponent({ query: 'slider-component' });
    expect('selector' in exact).toBe(true);
    const meta = exact as ComponentMetadata;
    expect(meta.name).toBe('SliderComponent');
    expect(meta.selector).toBe('slider-component');
    expect(meta.signals.some(s => s.name === 'value')).toBe(true);
    expect(meta.signals.some(s => s.name === 'steps')).toBe(true);
    expect(meta.signals.some(s => s.name === 'label')).toBe(true);
    expect(meta.signals.some(s => s.name === 'range')).toBe(true);
    expect(meta.methods.some(m => m.name === 'set')).toBe(true);
    expect(meta.methods.some(m => m.name === 'stepUp')).toBe(true);
    expect(meta.methods.some(m => m.name === 'getSteps')).toBe(true);
    expect(meta.htmlExample).toContain('<slider-component');

    const partial = await handleLookupComponent({ query: 'slider' });
    expect('selector' in partial).toBe(true);
    expect((partial as ComponentMetadata).selector).toBe('slider-component');
  });

  it('should lookup grid-layout by selector and list it under layout category', async () => {
    const exact = await handleLookupComponent({ query: 'grid-layout' });
    expect('selector' in exact).toBe(true);
    const meta = exact as ComponentMetadata;
    expect(meta.name).toBe('GridLayoutComponent');
    expect(meta.selector).toBe('grid-layout');
    expect(meta.signals.some(s => s.name === 'root')).toBe(true);
    expect(meta.signals.some(s => s.name === 'panelCount')).toBe(true);
    expect(meta.methods.some(m => m.name === 'loadLayout')).toBe(true);
    expect(meta.methods.some(m => m.name === 'createDragSource')).toBe(true);
    expect(meta.methods.some(m => m.name === 'minifyConfig')).toBe(true);
    expect(meta.htmlExample).toContain('<grid-layout');

    const layouts = await handleListComponents({ category: 'layout' });
    expect(layouts.components.some(c => c.selector === 'grid-layout')).toBe(true);
  });
});
