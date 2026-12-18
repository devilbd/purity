export const COMPONENT_CATALOG = [
    {
        name: 'SwitchButtonComponent',
        selector: 'switch-button',
        description: 'Adwaita toggle switch component with fine-grained signals and programmatic control.',
        category: 'form',
        inputs: [
            { name: 'checked', type: 'boolean | string', description: 'Initial checked state (supports boolean or "true")', default: 'false' },
            { name: 'disabled', type: 'boolean | string', description: 'Whether the switch is interactive', default: 'false' }
        ],
        signals: [
            { name: 'checked', type: 'Signal<boolean>', description: 'Current toggle state signal' },
            { name: 'disabled', type: 'Signal<boolean>', description: 'Disabled state signal' }
        ],
        methods: [
            { name: 'toggle', signature: 'toggle(): void', description: 'Toggles between checked and unchecked' },
            { name: 'check', signature: 'check(): void', description: 'Sets state to checked' },
            { name: 'uncheck', signature: 'uncheck(): void', description: 'Sets state to unchecked' }
        ],
        events: [
            { name: 'change', description: 'Dispatched when state changes with detail: { checked: boolean }' }
        ],
        slots: [],
        htmlExample: `<!-- Declarative attribute sync with parent signal -->
<switch-button checked="{{ isDarkMode() }}" onchange="handleThemeToggle($event)"></switch-button>`,
        typescriptExample: `import { Component, signal, ViewChild } from '@purity/core';
import { SwitchButtonComponent } from '@components/switch-button/switch-button.component';

@Component({ selector: 'settings-view' })
export class SettingsView {
  @ViewChild('switch-button')
  toggleSwitch?: SwitchButtonComponent;

  isDarkMode = signal(true);

  handleThemeToggle(e: CustomEvent) {
    this.isDarkMode.set(e.detail.checked);
  }
}`
    },
    {
        name: 'ModalViewComponent',
        selector: 'modal-view',
        description: 'Floating Adwaita dialog with open, close, maximize, backdrop blur, and slotted regions.',
        category: 'overlay',
        inputs: [
            { name: 'is-open', type: 'boolean | string', description: 'Visibility state of the modal', default: 'false' },
            { name: 'title', type: 'string', description: 'Modal header title text', default: '""' }
        ],
        signals: [
            { name: 'isOpen', type: 'Signal<boolean>', description: 'Modal open/closed reactive state' },
            { name: 'isMaximized', type: 'Signal<boolean>', description: 'Maximized full-screen state' }
        ],
        methods: [
            { name: 'open', signature: 'open(): void', description: 'Opens the modal dialog' },
            { name: 'close', signature: 'close(): void', description: 'Closes the modal dialog' },
            { name: 'toggle', signature: 'toggle(): void', description: 'Toggles open/close state' },
            { name: 'maximize', signature: 'maximize(): void', description: 'Toggles maximized state' }
        ],
        events: [
            { name: 'modal-opened', description: 'Fired when modal opens' },
            { name: 'modal-closed', description: 'Fired when modal closes' }
        ],
        slots: [
            { name: 'header', description: 'Custom header content' },
            { name: 'default', description: 'Body content' },
            { name: 'footer', description: 'Action buttons / footer' }
        ],
        htmlExample: `<modal-view is-open="{{ showDialog() }}" title="Confirm Action">
  <p>Are you sure you want to proceed?</p>
  <div slot="footer">
    <button class="button-default" onclick="showDialog.set(false)">Cancel</button>
    <button class="button-primary" onclick="confirmAction()">Confirm</button>
  </div>
</modal-view>`,
        typescriptExample: `import { Component, signal } from '@purity/core';

@Component({ selector: 'user-manager' })
export class UserManager {
  showDialog = signal(false);

  confirmAction() {
    this.showDialog.set(false);
  }
}`
    },
    {
        name: 'ExpanderComponent',
        selector: 'expander',
        description: 'Collapsible accordion card with animated header, toggle methods, and slot support.',
        category: 'layout',
        inputs: [
            { name: 'title', type: 'string', description: 'Title displayed on the expander header', default: '""' },
            { name: 'is-expanded', type: 'boolean | string', description: 'Whether the expander is currently open', default: 'false' }
        ],
        signals: [
            { name: 'isExpanded', type: 'Signal<boolean>', description: 'Expanded reactive state signal' }
        ],
        methods: [
            { name: 'toggle', signature: 'toggle(): void', description: 'Toggles expanded/collapsed state' },
            { name: 'expand', signature: 'expand(): void', description: 'Expands the content' },
            { name: 'collapse', signature: 'collapse(): void', description: 'Collapses the content' }
        ],
        events: [
            { name: 'expander-toggled', description: 'Dispatched with detail: { expanded: boolean }' }
        ],
        slots: [
            { name: 'header', description: 'Optional custom header content' },
            { name: 'default', description: 'Collapsible body content' }
        ],
        htmlExample: `<!-- Direct structural repeater interoperability -->
<expander for="let section of sections" title="{{ section.name }}" is-expanded="{{ section.isOpen }}">
  <p>{{ section.details }}</p>
</expander>`,
        typescriptExample: `import { Component, signal } from '@purity/core';

@Component({ selector: 'faq-section' })
export class FaqSection {
  sections = signal([
    { name: 'Reactivity', isOpen: true, details: 'Synchronous signals with automatic tracking' },
    { name: 'Components', isOpen: false, details: 'Native Custom Elements v1' }
  ]);
}`
    },
    {
        name: 'PopoverComponent',
        selector: 'popover',
        description: 'Anchored floating container with viewport collision auto-flipping and directional placement.',
        category: 'overlay',
        inputs: [
            { name: 'is-open', type: 'boolean | string', description: 'Popover visibility state', default: 'false' },
            { name: 'target', type: 'string', description: 'CSS selector or ID of anchor trigger element', default: '""' },
            { name: 'placement', type: '"top" | "bottom" | "left" | "right"', description: 'Preferred anchor placement', default: '"bottom"' }
        ],
        signals: [
            { name: 'isOpen', type: 'Signal<boolean>', description: 'Current open signal' }
        ],
        methods: [
            { name: 'open', signature: 'open(): void', description: 'Shows the popover' },
            { name: 'close', signature: 'close(): void', description: 'Hides the popover' },
            { name: 'toggle', signature: 'toggle(): void', description: 'Toggles popover visibility' }
        ],
        events: [
            { name: 'popover-opened', description: 'Dispatched when popover displays' },
            { name: 'popover-closed', description: 'Dispatched when popover closes' }
        ],
        slots: [
            { name: 'default', description: 'Popover card contents' }
        ],
        htmlExample: `<button id="btnOptions" class="button-default" onclick="showOptions.set(!showOptions())">Options</button>
<popover target="#btnOptions" is-open="{{ showOptions() }}" placement="bottom">
  <div class="popover-menu">
    <button onclick="edit()">Edit</button>
    <button onclick="deleteItem()">Delete</button>
  </div>
</popover>`,
        typescriptExample: `import { Component, signal } from '@purity/core';

@Component({ selector: 'action-bar' })
export class ActionBar {
  showOptions = signal(false);
}`
    },
    {
        name: 'DateTimePickerComponent',
        selector: 'date-time-picker',
        description: 'Reactive calendar and time selector with body teleportation and Adwaita styling.',
        category: 'form',
        inputs: [
            { name: 'value', type: 'string', description: 'ISO date string or current value', default: '""' },
            { name: 'format', type: 'string', description: 'Date format string (e.g. "YYYY-MM-DD")', default: '"YYYY-MM-DD"' },
            { name: 'mode', type: '"date" | "time" | "datetime"', description: 'Picker selection mode', default: '"date"' }
        ],
        signals: [
            { name: 'selectedDate', type: 'Signal<Date | null>', description: 'Currently selected date signal' }
        ],
        methods: [
            { name: 'open', signature: 'open(): void', description: 'Opens the calendar popup' },
            { name: 'close', signature: 'close(): void', description: 'Closes the calendar popup' },
            { name: 'setDate', signature: 'setDate(date: Date): void', description: 'Programmatically selects a date' }
        ],
        events: [
            { name: 'date-change', description: 'Dispatched with detail: { date: Date, formatted: string }' }
        ],
        slots: [],
        htmlExample: `<date-time-picker value="{{ eventDate() }}" ondate-change="handleDateSelect($event)"></date-time-picker>`,
        typescriptExample: `import { Component, signal } from '@purity/core';

@Component({ selector: 'event-form' })
export class EventForm {
  eventDate = signal('2026-10-28');
  handleDateSelect(e: CustomEvent) {
    this.eventDate.set(e.detail.formatted);
  }
}`
    },
    {
        name: 'LoaderComponent',
        selector: 'loader-component',
        description: 'Glassmorphic spinner and progress indicator with show/hide methods and message signal.',
        category: 'overlay',
        inputs: [
            { name: 'is-loading', type: 'boolean | string', description: 'Loading state', default: 'false' },
            { name: 'message', type: 'string', description: 'Optional status message text', default: '""' }
        ],
        signals: [
            { name: 'isLoading', type: 'Signal<boolean>', description: 'Loading state signal' },
            { name: 'message', type: 'Signal<string>', description: 'Current message signal' }
        ],
        methods: [
            { name: 'show', signature: 'show(message?: string): void', description: 'Activates loader with optional message' },
            { name: 'hide', signature: 'hide(): void', description: 'Hides loader' }
        ],
        events: [],
        slots: [],
        htmlExample: `<loader-component is-loading="{{ isFetching() }}" message="Syncing records..."></loader-component>`,
        typescriptExample: `import { Component, signal } from '@purity/core';

@Component({ selector: 'data-grid' })
export class DataGrid {
  isFetching = signal(false);
}`
    },
    {
        name: 'ProfileAvatarComponent',
        selector: 'profile-avatar',
        description: 'User avatar displaying image, fallback initials, presence status badge, and custom sizing.',
        category: 'widget',
        inputs: [
            { name: 'src', type: 'string', description: 'Avatar image URL', default: '""' },
            { name: 'name', type: 'string', description: 'User full name for initial computation', default: '""' },
            { name: 'status', type: '"online" | "offline" | "busy" | "away"', description: 'Presence indicator status', default: '"offline"' },
            { name: 'size', type: '"sm" | "md" | "lg" | "xl"', description: 'Avatar dimensions', default: '"md"' }
        ],
        signals: [
            { name: 'status', type: 'Signal<string>', description: 'Presence status signal' }
        ],
        methods: [],
        events: [],
        slots: [],
        htmlExample: `<profile-avatar src="{{ user().avatar }}" name="{{ user().fullName }}" status="online" size="md"></profile-avatar>`,
        typescriptExample: `import { Component, signal } from '@purity/core';

@Component({ selector: 'user-badge' })
export class UserBadge {
  user = signal({ fullName: 'Ada Lovelace', avatar: '' });
}`
    },
    {
        name: 'RadialContextMenuComponent',
        selector: 'radial-context-menu',
        description: 'Circular context menu with pie segments, icon badges, submenus, and mouse trigger.',
        category: 'navigation',
        inputs: [
            { name: 'radius', type: 'number', description: 'Outer circle radius in pixels', default: '120' }
        ],
        signals: [
            { name: 'isOpen', type: 'Signal<boolean>', description: 'Menu open signal' }
        ],
        methods: [
            { name: 'openAt', signature: 'openAt(x: number, y: number): void', description: 'Opens menu at specific viewport coordinates' },
            { name: 'close', signature: 'close(): void', description: 'Closes radial menu' }
        ],
        events: [
            { name: 'item-selected', description: 'Dispatched with detail: { action: string, data?: any }' }
        ],
        slots: [
            { name: 'default', description: 'Menu item icons and actions' }
        ],
        htmlExample: `<div oncontextmenu="handleContextMenu($event)">
  Right click here
  <radial-context-menu id="radialMenu"></radial-context-menu>
</div>`,
        typescriptExample: `import { Component, ViewChild } from '@purity/core';
import { RadialContextMenuComponent } from '@components/radial-context-menu/radial-context-menu.component';

@Component({ selector: 'canvas-view' })
export class CanvasView {
  @ViewChild('#radialMenu')
  radialMenu?: RadialContextMenuComponent;

  handleContextMenu(e: MouseEvent) {
    e.preventDefault();
    this.radialMenu?.openAt(e.clientX, e.clientY);
  }
}`
    },
    {
        name: 'NavigationMenuComponent',
        selector: 'navigation-menu',
        description: 'Draggable floating radial navigation bar with quick routes, glassmorphic backdrop, and Breeze cursors.',
        category: 'navigation',
        inputs: [],
        signals: [
            { name: 'isExpanded', type: 'Signal<boolean>', description: 'Menu expansion state signal' }
        ],
        methods: [
            { name: 'toggle', signature: 'toggle(): void', description: 'Toggles expanded floating items' }
        ],
        events: [],
        slots: [],
        htmlExample: `<navigation-menu></navigation-menu>`,
        typescriptExample: `import { Component } from '@purity/core';

@Component({ selector: 'app-root' })
export class AppRoot {}`
    },
    {
        name: 'AnalogueClockComponent',
        selector: 'analogue-clock',
        description: '2D Canvas analogue clock widget with smooth sweep hands, configurable theme, and timezone support.',
        category: 'widget',
        inputs: [
            { name: 'size', type: 'number', description: 'Canvas dimension in pixels', default: '200' },
            { name: 'timezone', type: 'string', description: 'IANA timezone string (e.g. "UTC", "America/New_York")', default: '"local"' }
        ],
        signals: [
            { name: 'currentTime', type: 'Signal<Date>', description: 'Current ticking clock time' }
        ],
        methods: [],
        events: [],
        slots: [],
        htmlExample: `<analogue-clock size="240" timezone="UTC"></analogue-clock>`,
        typescriptExample: `import { Component } from '@purity/core';

@Component({ selector: 'clock-dashboard' })
export class ClockDashboard {}`
    },
    {
        name: 'SliderComponent',
        selector: 'slider-component',
        description: 'Custom Adwaita slider, two-sided/multi-handle range, and animated progressbar built on fine-grained signals, pointer capture, non-linear scales, merged tooltips, and clickable pips.',
        category: 'form',
        inputs: [
            { name: 'label', type: 'string', description: 'Optional header label text (also supports <slot> projection)', default: '""' },
            { name: 'value', type: 'number', description: 'Primary handle value or progressbar fill value', default: '0' },
            { name: 'values', type: 'number[] | string', description: 'Multi-handle values array or comma/JSON string (e.g. "20,80")', default: '[0]' },
            { name: 'start-value', type: 'number', description: 'Lower handle value in range mode', default: '0' },
            { name: 'end-value', type: 'number', description: 'Upper handle value in range mode', default: '100' },
            { name: 'min', type: 'number', description: 'Minimum domain value', default: '0' },
            { name: 'max', type: 'number', description: 'Maximum domain value', default: '100' },
            { name: 'step', type: 'number', description: 'Step increment (aliased as steps)', default: '1' },
            { name: 'steps', type: 'number', description: 'Alias for step increment', default: '1' },
            { name: 'range', type: 'boolean | string', description: 'Enables two-sided range slider mode', default: 'false' },
            { name: 'variant', type: '"slider" | "range" | "progress"', description: 'Component mode: interactive slider, range, or read-only progressbar', default: '"slider"' },
            { name: 'orientation', type: '"horizontal" | "vertical"', description: 'Track orientation axis', default: '"horizontal"' },
            { name: 'direction', type: '"ltr" | "rtl"', description: 'Track direction', default: '"ltr"' },
            { name: 'tone', type: '"accent" | "success" | "warn" | "error" | "info"', description: 'Semantic Adwaita color tone', default: '"accent"' },
            { name: 'handle-shape', type: '"round" | "pill" | "square"', description: 'Thumb handle geometry shape', default: '"round"' },
            { name: 'tooltips', type: 'boolean | "active" | SliderFormat | Array<boolean | "active" | SliderFormat>', description: 'Tooltip visibility mode (false, true, "active", formatter, or per-handle array)', default: 'false' },
            { name: 'merge-tooltips', type: 'boolean | string', description: 'Merges adjacent handle tooltips within mergeThreshold%', default: 'false' },
            { name: 'show-value', type: 'boolean | string', description: 'Displays formatted header readout pill', default: 'false' },
            { name: 'clickable-pips', type: 'boolean | string', description: 'Enables snapping nearest handle when clicking scale pips', default: 'false' },
            { name: 'vertical-pips', type: 'boolean | string', description: 'Rotates pip labels vertically', default: 'false' },
            { name: 'indeterminate', type: 'boolean | string', description: 'Enables continuous indeterminate animation in progress variant', default: 'false' },
            { name: 'disabled', type: 'boolean | string', description: 'Disables all slider interactions', default: 'false' },
            { name: 'readonly', type: 'boolean | string', description: 'Prevents pointer/keyboard edits while keeping visual styling', default: 'false' },
            { name: 'connect', type: 'boolean | "lower" | "upper" | boolean[] | string', description: 'Controls which track segments are filled', default: '"lower"' },
            { name: 'animate', type: 'boolean | string', description: 'Enables smooth transitions when values change programmatically', default: 'true' }
        ],
        signals: [
            { name: 'label', type: 'Signal<string>', description: 'Header label text signal' },
            { name: 'value', type: 'Signal<number>', description: 'Primary handle numeric value signal' },
            { name: 'values', type: 'Signal<number[]>', description: 'Array of all handle values' },
            { name: 'startValue', type: 'Signal<number>', description: 'First handle value in range mode' },
            { name: 'endValue', type: 'Signal<number>', description: 'Last handle value in range mode' },
            { name: 'min', type: 'Signal<number>', description: 'Domain minimum signal' },
            { name: 'max', type: 'Signal<number>', description: 'Domain maximum signal' },
            { name: 'step', type: 'Signal<number>', description: 'Step increment signal' },
            { name: 'steps', type: 'Signal<number>', description: 'Alias pointing to the step signal' },
            { name: 'range', type: 'Signal<boolean>', description: 'Two-sided range mode toggle signal' },
            { name: 'variant', type: 'Signal<SliderVariant>', description: 'Active component variant ("slider" | "range" | "progress")' },
            { name: 'orientation', type: 'Signal<SliderOrientation>', description: 'Track orientation signal' },
            { name: 'direction', type: 'Signal<SliderDirection>', description: 'Track reading direction signal' },
            { name: 'disabled', type: 'Signal<boolean>', description: 'Full disabled state signal' },
            { name: 'readonly', type: 'Signal<boolean>', description: 'Readonly state signal' },
            { name: 'tone', type: 'Signal<SliderTone>', description: 'Semantic tone signal' },
            { name: 'handleShape', type: 'Signal<SliderHandleShape>', description: 'Handle shape signal' },
            { name: 'showValue', type: 'Signal<boolean>', description: 'Header readout visibility signal' },
            { name: 'tooltips', type: 'Signal<SliderTooltipOption>', description: 'Tooltip visibility/formatter option signal' },
            { name: 'mergeTooltips', type: 'Signal<boolean>', description: 'Tooltip cluster merging toggle signal' },
            { name: 'pips', type: 'Signal<SliderPipsConfig | null>', description: 'Scale pip configuration signal' },
            { name: 'indeterminate', type: 'Signal<boolean>', description: 'Progressbar indeterminate state signal' },
            { name: 'isDragging', type: 'Signal<boolean>', description: 'True while pointer drag is active' },
            { name: 'activeHandleIndex', type: 'Signal<number | null>', description: 'Currently dragged or focused handle index' },
            { name: 'percentages', type: 'ReadonlySignal<number[]>', description: 'Computed track percentages [0..100] per handle' },
            { name: 'formattedValue', type: 'ReadonlySignal<string>', description: 'Computed formatted string for primary handle' },
            { name: 'formattedValues', type: 'ReadonlySignal<string[]>', description: 'Computed formatted strings for all handles' },
            { name: 'isProgressMode', type: 'ReadonlySignal<boolean>', description: 'Computed true when variant() === "progress"' },
            { name: 'isRangeMode', type: 'ReadonlySignal<boolean>', description: 'Computed true when variant() === "range" or range() === true' }
        ],
        methods: [
            { name: 'set', signature: 'set(valueOrValues: number | string | Array<number | string>, fireEvents?: boolean): void', description: 'Sets slider value(s) with clamping and snapping' },
            { name: 'setHandle', signature: 'setHandle(index: number, value: number | string, fireEvents?: boolean): void', description: 'Moves a specific handle respecting margin, limit, and padding' },
            { name: 'get', signature: 'get(): string | string[]', description: 'Returns formatted value or array of formatted values' },
            { name: 'getRaw', signature: 'getRaw(): number | number[]', description: 'Returns raw numeric value or array of values' },
            { name: 'getSteps', signature: 'getSteps(): Array<[number | null, number | null]>', description: 'Returns [downStep, upStep] deltas for each handle' },
            { name: 'reset', signature: 'reset(fireEvents?: boolean): void', description: 'Resets handles back to initial mounted values' },
            { name: 'disable', signature: 'disable(handleIndex?: number): void', description: 'Disables entire slider or a specific handle index' },
            { name: 'enable', signature: 'enable(handleIndex?: number): void', description: 'Enables entire slider or a specific handle index' },
            { name: 'stepUp', signature: 'stepUp(handleIndex?: number, multiplier?: number): void', description: 'Increments target handle by step * multiplier' },
            { name: 'stepDown', signature: 'stepDown(handleIndex?: number, multiplier?: number): void', description: 'Decrements target handle by step * multiplier' }
        ],
        events: [
            { name: 'onStart / onSlide / onUpdate / onChange / onEnd', description: 'Optional callback hooks receiving SliderChangePayload alongside reactive signals (zero native DOM CustomEvents)' }
        ],
        slots: [
            { name: 'default', description: 'Slotted header label fallback rendered inside .slider-label-slot' }
        ],
        htmlExample: `<!-- 1. Single Slider -->
<slider-component
  id="volume-slider"
  label="Master Volume"
  min="0"
  max="100"
  steps="5"
  value="65"
  tooltips="active"
  show-value
></slider-component>

<!-- 2. Two-Sided Range Slider with Merged Tooltips -->
<slider-component
  label="Price Range"
  range
  min="0"
  max="1000"
  steps="25"
  start-value="200"
  end-value="750"
  margin="50"
  tooltips="true"
  merge-tooltips
  show-value
></slider-component>

<!-- 3. Progressbar Variant -->
<slider-component
  variant="progress"
  label="Uploading Bundle"
  value="72"
  tone="success"
  show-value
></slider-component>`,
        typescriptExample: `import { Component, ViewChild, effect, signal } from '@purity/core';
import '@components/slider/slider.component';
import type { SliderComponent } from '@components/slider/slider.component';

@Component({ selector: 'audio-mixer', templateUrl: './audio-mixer.component.html' })
export class AudioMixerComponent {
  @ViewChild('#volume-slider')
  private volumeSlider?: SliderComponent | null;

  public currentVolume = signal<number>(65);

  protected onInit(): void {
    effect(() => {
      const val = this.volumeSlider?.value();
      if (val !== undefined) {
        this.currentVolume.set(val);
      }
    });
  }

  public boostVolume(): void {
    this.volumeSlider?.stepUp();
  }
}`
    },
    {
        name: 'GridLayoutComponent',
        selector: 'grid-layout',
        description: 'Native multi-panel docking workspace and split-pane tab manager powered by Purity signals, drag(), droppable(), resizable(), and GridLayoutHubService.',
        category: 'layout',
        inputs: [
            { name: 'has-headers', type: 'boolean | string', description: 'Show or hide stack tab headers', default: 'true' },
            { name: 'header-position', type: '"top" | "bottom" | "left" | "right"', description: 'Placement of stack tab bars', default: '"top"' },
            { name: 'reorder-enabled', type: 'boolean | string', description: 'Allow dragging tabs and stack headers to reorder or dock', default: 'true' },
            { name: 'selection-enabled', type: 'boolean | string', description: 'Enable stack/item active selection ring', default: 'false' },
            { name: 'popout-mode', type: '"auto" | "floating" | "window"', description: 'Popout behavior for detached panels', default: '"auto"' },
            { name: 'responsive-mode', type: '"none" | "always" | "onload"', description: 'Responsive vertical stacking behavior below breakpoint', default: '"onload"' },
            { name: 'responsive-breakpoint', type: 'number', description: 'Viewport width threshold in px for responsive stacking', default: '640' },
            { name: 'resizable-container', type: 'boolean | string', description: 'Enable Purity resizable() handles on the outer grid stage', default: 'false' }
        ],
        signals: [
            { name: 'root', type: 'Signal<GridLayoutNode | null>', description: 'Normalized layout tree root signal' },
            { name: 'settings', type: 'Signal<Required<GridLayoutSettings>>', description: 'Reactive workspace behavior settings' },
            { name: 'dimensions', type: 'Signal<Required<GridLayoutDimensions>>', description: 'Reactive header, splitter, and min-size metrics' },
            { name: 'maximizedStackId', type: 'Signal<string | null>', description: 'Currently maximized stack ID or null' },
            { name: 'selectedItemId', type: 'Signal<string | null>', description: 'Currently selected item or stack ID' },
            { name: 'isDragging', type: 'Signal<boolean>', description: 'True while a tab, stack, or external widget is being dragged' },
            { name: 'isResizingSplitter', type: 'Signal<boolean>', description: 'True while a splitter divider is being dragged' },
            { name: 'isMaximized', type: 'ReadonlySignal<boolean>', description: 'Computed signal indicating whether any stack is maximized' },
            { name: 'panelCount', type: 'ReadonlySignal<number>', description: 'Computed total number of mounted component panels' },
            { name: 'stackCount', type: 'ReadonlySignal<number>', description: 'Computed total number of tab stacks' },
            { name: 'layoutConfig', type: 'ReadonlySignal<GridLayoutConfig>', description: 'Computed live serialized GridLayoutConfig' }
        ],
        methods: [
            { name: 'registerComponent', signature: 'registerComponent(name: string, factory: GridComponentFactory): void', description: 'Registers a factory for componentName panels' },
            { name: 'loadLayout', signature: 'loadLayout(config: GridLayoutConfig): void', description: 'Normalizes and mounts a full layout configuration tree' },
            { name: 'toConfig', signature: 'toConfig(): GridLayoutConfig', description: 'Serializes the current layout tree and settings' },
            { name: 'minifyConfig', signature: 'static minifyConfig(config: GridLayoutConfig): Record<string, unknown>', description: 'Compresses a GridLayoutConfig losslessly for compact persistence' },
            { name: 'unminifyConfig', signature: 'static unminifyConfig(minified: Record<string, unknown>): GridLayoutConfig', description: 'Restores a minified layout payload back to GridLayoutConfig' },
            { name: 'addItem', signature: 'addItem(itemConfig: GridItemConfig, targetParentId?: string, index?: number): GridLayoutNode | null', description: 'Adds a panel or container dynamically' },
            { name: 'removeItem', signature: 'removeItem(itemId: string): boolean', description: 'Removes an item and prunes empty wrappers' },
            { name: 'moveItem', signature: 'moveItem(itemId: string, target: GridDropTarget): boolean', description: 'Moves a tab or stack to a resolved drop target zone' },
            { name: 'toggleMaximize', signature: 'toggleMaximize(stackId?: string): void', description: 'Maximizes or restores a stack' },
            { name: 'popoutItem', signature: 'popoutItem(itemId: string, mode?: GridPopoutMode): boolean', description: 'Detaches a live panel into an in-app floating window or browser popout' },
            { name: 'popinItem', signature: 'popinItem(popoutId: string): boolean', description: 'Docks a popped-out panel back into the workspace preserving live DOM' },
            { name: 'createDragSource', signature: 'createDragSource(element: HTMLElement, configOrFactory: GridItemConfig | (() => GridItemConfig)): { destroy: () => void }', description: 'Turns any external element into a Purity drag() source targeting <grid-layout>' }
        ],
        events: [
            { name: 'onStateChanged / onItemCreated / onItemDestroyed / onActiveItemChanged / onSelectionChanged / onMaximiseChanged / onPopout / onPopin', description: 'Reactive signals, callback hooks, and GridLayoutHubService pub-sub channels (zero native CustomEvents)' }
        ],
        slots: [
            { name: 'default', description: 'Optional declarative [data-grid-panel] child elements ingested automatically on init' }
        ],
        htmlExample: `<!-- Declarative zero-JS panels -->
<grid-layout id="workspace" has-headers reorder-enabled selection-enabled>
  <div data-grid-panel data-title="Explorer" data-width="30">Files</div>
  <div data-grid-panel data-title="Editor" data-width="70">Workspace</div>
</grid-layout>`,
        typescriptExample: `import { Component, ViewChild } from '@purity/core';
import '@components/grid-layout/grid-layout.component';
import { GridLayoutComponent } from '@components/grid-layout/grid-layout.component';

@Component({ selector: 'ide-workspace', templateUrl: './ide-workspace.html' })
export class IdeWorkspaceComponent {
  @ViewChild('#workspace')
  private grid?: GridLayoutComponent | null;

  protected onInit(): void {
    this.grid?.registerComponent('notes', (container, state) => {
      const area = document.createElement('textarea');
      area.value = String(state.text ?? '');
      area.oninput = () => container.extendState({ text: area.value });
      return area;
    });

    this.grid?.loadLayout({
      settings: { reorderEnabled: true, selectionEnabled: true, showPopoutIcon: true },
      content: [
        {
          type: 'row',
          content: [
            { type: 'component', componentName: 'notes', title: 'Scratchpad', width: 40 },
            { type: 'component', componentTag: 'analogue-clock', title: 'Clock', width: 60 }
          ]
        }
      ]
    });
  }
}`
    }
];
//# sourceMappingURL=component-catalog.js.map