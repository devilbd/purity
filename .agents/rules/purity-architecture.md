# Purity Framework - Architecture & Quality Rules

## 1. Core Architectural Constraints
- **Native Web Components**: Standard classes decorated with `@Component` transformed into Custom Elements. External templates (`templateUrl`) inlined at build time. Declarative `<slot>`, structural `for="let item of items"` / `virtual-for`, and structural `if="expr"` / `else-if` / `else`.
- **Prohibition of Native Events & Listeners**: Nowhere should native `addEventListener`, `removeEventListener`, `dispatchEvent`, or `CustomEvent` be used.
- **Component Communication Protocol**: For nested components (parent-child), communicate via signals and effects. If components are far away and not nested, a shared `@Injectable` service variant shall do the job.
- **Prohibition of Query Selectors (`@ViewChild` Mandatory)**: Nowhere should DOM query selectors (`querySelector`, `querySelectorAll`, `getElementById`, etc.) be used. Instead, `@ViewChild` decorators MUST be used to query child components or DOM elements.
- **Fine-Grained Reactivity**: Use `signal()`, `computed()`, `effect()` from `@purity/core`. Synchronous updates with sub-microsecond latency.
- **Dependency Injection**: Services decorated with `@Injectable('Name')` / `@Service('Name')`, resolved via `inject(Token)`.
- **HTTP Client & Interceptors**: `HttpClient` service consuming centralized class-based interceptors (`HttpInterceptor`) under `@interceptors/*`.
- **Transform Pipes**: Reusable formatting classes with `@Pipe('name')` extending `BasePipe`.
- **Custom Directives**: Attribute-level reactivity with `@Directive('name')` extending `BaseDirective`.
- **Decoupled Form Validation**: Form and field validation engine with `@Validator` extending `BaseValidator`.
- **Composable Behaviors**: Modular interaction helpers (`drag`, `droppable`) under `@behaviors/*`.
- **Signal Router**: Native routing with `<router-layout>` and `routerLink` directive.

## 2. Design System: GNOME 50 Adwaita & KDE Breeze Cursors
- Surfaces: `var(--gnome-surface)`, `var(--gnome-card)`, `var(--blur-effect)`, `var(--gnome-border)`.
- Corner Radii: Window (16px), Card (12px), Control (8px), Pill/Badge (999px).
- Breeze Cursors: `var(--cursor-default)`, `var(--cursor-pointer)`, `var(--cursor-text)`, `var(--cursor-grab)`, `var(--cursor-grabbing)`, `var(--cursor-not-allowed)`, `var(--cursor-progress)`.
- Styling: Modular SCSS (`@use '@styles' as *;`). Never use inline `style="..."` attributes.
- **Internal Reference Only**: "GNOME 50" is strictly an internal design reference between developer and agents. Never expose "GNOME 50" in user-facing UI copy or public docs; describe publicly as "Adwaita" or glassmorphic design tokens.

## 3. TypeScript & Path Aliases
- Strict mode: `"verbatimModuleSyntax": true`, `"noUnusedLocals": true`, `"strict": true`.
- Path aliases mandatory: `@purity/core`, `@purity/*`, `@environments`, `@data/*`, `@app/*`, `@pages/*`, `@components/*`, `@shared/*`, `@directives/*`, `@pipes/*`, `@validators/*`, `@behaviors/*`, `@interceptors/*`, `@widgets/*`, `@styles`. No relative `../` parent traversals.

## 4. Testing Framework: Vitest
- Use **Vitest** for unit and integration testing.
- Colocate tests (`*.spec.ts` or `*.test.ts`) with implementation files or in `__tests__/`.

## 5. Naming Conventions
- Files: `kebab-case.role.ts` (e.g. `auth.interceptor.ts`, `custom.component.ts`).
- Classes: `PascalCase` with role suffix (`AuthInterceptor`, `CustomComponent`).
- Custom Elements: `kebab-case` (`custom-component`, `date-time-picker`).
- Signals / Methods: `camelCase` (`currentUser`, `onInit()`).
- CSS Classes: `kebab-case` (`.button-primary`, `.is-valid`).

## 6. New Component Integration Checklist
When creating any new reusable UI component, widget, directive, or behavior, load and follow `.agents/skills/new-purity-component/SKILL.md`. Every new UI component must be wired into:
1. Component + tests + Dark/Light theme tokens (`_theme-dark.scss`, `_theme-light.scss`, `_ui.scss`, `src/ui.ts`).
2. Live Demo (`src/app/pages/<name>-sample/`, `demo.component.ts/.html/.scss`).
3. Floating Radial Navigation Menu (`navigation-menu.component.ts` + `navigation-menu.component.spec.ts`).
4. Intro documentation (`intro.component.html`, `intro-sample-snippets.ts`, `intro.component.spec.ts`).
5. Interactive Playground (`playground.component.ts` sandbox scope, `playground-presets.ts` preset + in-browser tests, `playground.component.spec.ts`).
6. Official Purity MCP Server (`AI/src/data/component-catalog.ts`, `AI/src/server.ts`, `AI/tests/components.test.ts`, `AI/README.md`, rebuilt `AI/dist/`).
7. Repository Markdown Docs (`README.md`, `GEMINI.md`, `AGENTS.md`).
