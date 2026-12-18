# Purity Framework - Agent Guidelines & Architecture Rules

This document defines the architectural guidelines, conventions, testing standards, and design system requirements for AI agents operating within the **Purity** repository.

For complete deep-dive documentation, also see [GEMINI.md](file:///run/media/devilbd/d/Development/purity/GEMINI.md).

---

## 1. Architectural Principles

- **Framework**: Purity is a native TypeScript framework built on Custom Elements v1, fine-grained synchronous signals (`signal`, `computed`, `effect`, `untrack`), and Dependency Injection (`@Injectable`, `inject`).
- **Component Model & Structural Repeaters**: Plain classes decorated with `@Component({ selector, templateUrl })` with compile-time template inlining (`?raw`), `<slot>` content projection, structural iteration (`for="let item of items"` and `virtual-for`), and structural conditionals (`if`, `else-if`, `else`). Structural repeaters fully interoperate with custom Web Components (both direct `<expander for="...">` / `<slider-component for="...">` and nested within repeated templates) via context proxy chaining (`createComponentContext`), safe signal attribute synchronization (`syncComponentProperty`), untracked attribute side-effects (`untrack`), and internal DOM mount guards (`data-purity-mounted`).
- **HTTP Client**: `HttpClient` service consuming centralized class-based interceptors (`HttpInterceptor`) under `@interceptors/*` and driving the KDE Plasma Breeze progress cursor engine.
- **Transform Pipes**: Reusable data transformers implementing `BasePipe` and decorated with `@Pipe('name')` integrated into Handlebars expressions (`{{ val | pipe: arg1 }}`).
- **Custom Directives**: Attribute and tag-level reactivity and DOM augmentation with `@Directive` and `BaseDirective` (e.g. `highlight`, `<dropdown>`).
- **Form Validators**: Decoupled validation classes implementing `BaseValidator` and decorated with `@Validator({ form, fields })`.
- **Composable Behaviors**: Modular interaction helpers (`drag`, `droppable`, `resizable`) under `@behaviors/*`, supporting element-based `target` registration, `priority` drop-zone ranking, `onOver` coordinate callbacks, predicate `accepts`, and `detectDropTargets` with `applyTransform: false`.
- **Multi-Panel Docking Workspace**: `<grid-layout>` (`GridLayoutComponent`) and `@Injectable('GridLayoutHubService')` providing hierarchical split-pane docking (`root`, `row`, `column`, `stack`, `component`), tab reordering, external drag sources (`createDragSource`), floating/window popouts, and lossless config serialization/minification built directly on Purity signals and behaviors.
- **Routing & SEO**: Signal Router with `<router-layout>`, `routerLink` directive, and automated route SEO metadata synchronization via `SeoService` / `MetaService` (`setTitle`, `setDescription`, `setCanonicalUrl`, `setRobots`, `setOpenGraph`, `setTwitterCard`, `setJsonLd`).

---

## 2. Component Communication, DOM Querying & Event Mandates

- **Prohibition of Native DOM Event Listeners & Dispatching**:
  - Nowhere should native `addEventListener`, `removeEventListener`, `dispatchEvent`, or `new CustomEvent(...)` be used in component or application code.
  - Declarative template event bindings (`onclick="handler()"`, `oninput="handler($event)"`) evaluate in the component instance context.
- **Component Communication Protocol**:
  - **Nested Components (Parent-Child / Child-Parent)**: Must communicate exclusively via **signals and effects** (`signal()`, `computed()`, `effect()`). Parent components synchronize or mutate signals directly on child instances queried via `@ViewChild()`, or pass signals through template bindings.
  - **Distant / Non-Nested Components**: Must communicate via a shared **`@Injectable` service variant** (`@Injectable('ServiceName')` holding reactive signals and actions, injected via `inject()`).
- **Prohibition of Query Selectors (`@ViewChild` Mandatory)**:
  - Nowhere should direct DOM query selectors (`querySelector`, `querySelectorAll`, `getElementById`, `getElementsByClassName`, `getElementsByTagName`) be used.
  - Instead of query selectors, **`@ViewChild` decorators** (`@ViewChild(selector?: string)`) MUST be used to query child components or DOM elements.

---

## 3. Design System & Theming Mandate (GNOME 50 Adwaita & KDE Breeze Cursors)

- **Aesthetics**: Glassmorphic surfaces (`var(--gnome-surface)`, `var(--gnome-card)`), frosted blur (`var(--blur-effect)`), subtle specular borders (`var(--gnome-border)`).
- **Corner Radii Hierarchy**:
  - Windows & top containers: `var(--radius-window, 16px)`
  - Inner cards, dialog panels: `var(--radius-card, 12px)`
  - Controls (buttons, inputs): `var(--radius-control, 8px)`
  - Pills, badges, chips: `var(--radius-pill, 999px)`
- **KDE Plasma Breeze Cursor System**:
  - `var(--cursor-default)`, `var(--cursor-pointer)`, `var(--cursor-text)`, `var(--cursor-grab)`, `var(--cursor-grabbing)`, `var(--cursor-not-allowed)`, `var(--cursor-progress)`.
- **SCSS Architecture**: All styling must use `@use '@styles' as *;` and never use inline `style="..."` attributes.
- **Internal Design Reference Only**: "GNOME 50" is strictly an internal design system reference known only between the developer and AI agents to guide styling. NEVER output or display the string "GNOME 50" in user-facing UI copy, templates, sample descriptions, or public-facing documentation. Publicly, describe the aesthetics as "Adwaita" or glassmorphic design tokens.

---

## 4. TypeScript & Path Aliases Rules

- **Strict Mode**: `"verbatimModuleSyntax": true`, `"erasableSyntaxOnly": true`, `"noUnusedLocals": true`, `"strict": true`.
- **Path Aliases Mandatory (NO Relative `../` Traversal)**:
  - `@purity/core`, `@purity/*`, `@environments`, `@data/*`, `@app/*`, `@pages/*`, `@components/*`, `@shared/*`, `@directives/*`, `@pipes/*`, `@validators/*`, `@behaviors/*`, `@interceptors/*`, `@widgets/*`, `@styles`.

---

## 5. Testing Framework & Conventions

- **Framework**: **Vitest** paired with **happy-dom** (native Custom Elements v1 and DOM API simulation).
- **Configuration & Runner**:
  - `vitest.config.ts`: Integrates Vite decorator transpilation and template inlining (`?raw`).
  - `scripts/run-tests.sh`: High-resolution test discovery, telemetry, and execution script.
- **Commands**:
  - `npm test`: Executes the test suite once (`vitest run`).
  - `npm run test:watch`: Runs tests interactively in watch mode (`vitest`).
  - `npm run test:detailed`: Runs `scripts/run-tests.sh` with discovery and detailed reporting.
- **Test Colocation**: `*.spec.ts` or `*.test.ts` placed directly adjacent to source files.
- **Coverage Focus**: Synchronous signal reactivity (`untrack`, `effect`, `computed`), custom element lifecycle (`connectedCallback`, `onInit`, `onDestroy`), structural repeater component interoperability (`component-repeater.spec.ts`), slot content projection, pipe transformations, validator logic, and HTTP interceptor pipelines.

---

## 6. Naming Conventions

- **Files**: `kebab-case.role.ts` (e.g., `auth.interceptor.ts`, `date-time-picker.component.ts`, `highlight.directive.ts`, `_variables.scss`).
- **Classes**: `PascalCase` with role suffix (`AppComponent`, `AuthInterceptor`, `DatePipe`, `UserValidator`).
- **Custom Elements**: `kebab-case` tag name (`app-component`, `slider-component`, `grid-layout`, `date-time-picker`, `router-layout`).
- **Signals / Methods**: `camelCase` (`currentUser`, `onInit()`, `validateAll()`).
- **CSS Classes**: `kebab-case` (`.button-primary`, `.input-primary`, `.window`, `.is-valid`).

---

## 7. New Component Integration Workflow

When adding any new UI component, widget, directive, or behavior, follow `.agents/skills/new-purity-component/SKILL.md` so all required surfaces stay in sync:
- **Component & Library**: `src/app/shared/components/<name>/` (`.ts`, `.html`, `.scss`, `.spec.ts`), `_theme-dark.scss`, `_theme-light.scss`, `_ui.scss`, and `src/ui.ts`.
- **Live Demo & Navigation Menu**: `src/app/pages/<name>-sample/`, `demo.component.ts/.html/.scss`, and `navigation-menu.component.ts` (+ `.spec.ts`).
- **Intro & Playground**: `intro.component.html` + `intro-sample-snippets.ts`, and `playground.component.ts` (`getSandboxScope()`) + `playground-presets.ts` (+ `.spec.ts`).
- **Official MCP (`AI/`) & Docs**: `AI/src/data/component-catalog.ts` (+ `AI/tests/`, `AI/README.md`, `npm run build:mcp`), `README.md`, and `GEMINI.md`.
