---
name: new-purity-component
description: >-
  End-to-end checklist and workflow for creating and integrating a new Purity UI
  component, widget, directive, or composable behavior across the component
  library, Adwaita themes, Live Demo, Navigation Menu, Intro docs, Playground
  sandbox/presets, official Purity MCP server, and repository documentation.
  Activate whenever creating or adding a new UI component or feature sample in
  the Purity repository.
---

# New Purity Component Integration Workflow

Follow every step below in order whenever implementing a new reusable UI component, widget, directive, or behavior in Purity so nothing is missed across the showcase app, playground, MCP server, or documentation.

## 1. Feature Branch & Architectural Standards

- Create a feature branch matching existing naming (`git checkout -b FTR-<ComponentName>`). Never commit or push without explicit user approval.
- Follow Purity's strict architecture rules:
  - **Zero native events/listeners**: Never use `addEventListener`, `removeEventListener`, `dispatchEvent`, or `new CustomEvent(...)` in component or sample code. Use declarative template event bindings (`onclick`, `onpointerdown`, `onkeydown`, etc.), signals/effects (`signal()`, `computed()`, `effect()`, `untrack()`), and optional callback hooks.
  - **Zero DOM query selectors**: Never use `querySelector`, `querySelectorAll`, `getElementById`, `getElementsByClassName`, or `getElementsByTagName`. Use `@ViewChild(...)`.
  - **Zero inline `style="..."` attributes**: Put all static/layout styling in `*.scss` using `@use '@styles' as *;`, Adwaita glassmorphic tokens, and KDE Plasma Breeze cursors (`var(--cursor-*)`). Update dynamic coordinates via `el.style.setProperty('--css-var', ...)` inside `effect()`.
  - **Strict TypeScript & path aliases**: Respect `strict`, `verbatimModuleSyntax`, `erasableSyntaxOnly`, `noUnusedLocals`, `noUnusedParameters`, and path aliases (`@purity/core`, `@components/*`, `@pages/*`, `@behaviors/*`, `@widgets/*`, `@styles`).
  - **Public copy**: Describe aesthetics publicly as Adwaita / glassmorphic design tokens; never expose internal design codenames in UI copy, templates, docs, or tests.

## 2. Component Implementation, Theme Tokens & UI Package Exports

- Create the component directory under `src/app/shared/components/<kebab-name>/` (or `widgets/`, `directives/`, `behaviors/`):
  - `<kebab-name>.component.ts` (`@Component({ selector, templateUrl })`)
  - `<kebab-name>.component.html`
  - `<kebab-name>.component.scss` (`@use '@styles' as *;`)
  - `<kebab-name>.component.spec.ts` (Vitest + happy-dom unit tests)
- Add any new Dark/Light Adwaita CSS custom properties to both:
  - `src/styles/_theme-dark.scss`
  - `src/styles/_theme-light.scss`
- Import the component stylesheet in `src/styles/_ui.scss`.
- Export the component class and public types from `src/ui.ts` (`purity-world-ui`).

## 3. Live Demo Showcase Page

- Create `src/app/pages/<kebab-name>-sample/`:
  - `<kebab-name>-sample.component.ts`
  - `<kebab-name>-sample.component.html`
  - `<kebab-name>-sample.component.scss`
  - `<kebab-name>-sample.component.spec.ts`
- Register the showcase in Demo:
  - `src/app/pages/demo/demo.component.ts`: import `'@pages/<kebab-name>-sample/<kebab-name>-sample.component'`.
  - `src/app/pages/demo/demo.component.html`: mount `<<kebab-name>-sample id="<kebab-name>-sample"></<kebab-name>-sample>`.
  - `src/app/pages/demo/demo.component.scss`: add `<kebab-name>-sample` to the full-width sample selector list.

## 4. Floating Radial Navigation Menu

- `src/app/shared/components/navigation-menu/navigation-menu.component.ts`:
  - Add `{ name: '<Display Name>', image: '<emoji>', data: { hash: '#<kebab-name>-sample' } }` under the appropriate category (typically `'UI Components'` or `'Widgets'`) in `initMenu()`.
- `src/app/shared/components/navigation-menu/navigation-menu.component.spec.ts`:
  - Add a unit test verifying `handleNavigate({ name, data: { hash: '#<kebab-name>-sample' } })` auto-expands `#demo-window`.

## 5. Intro Documentation & "Edit in Playground" Snippet

- `src/app/pages/intro/intro.component.html`:
  - Add `<span class="pkg-tag">&lt;<selector>&gt;</span>` to the `purity-world-ui` card tags.
  - Add a new numbered sample section card (`<h4>N. <emoji> <Title> (<code>&lt;<selector>&gt;</code> / <code><ClassName></code>)</h4>`) with a `🎮 Edit in Playground` button (`onclick="onLoadSample('<sample-id>')"`) and a `<pre data-no-bind><code>` usage block.
- `src/app/pages/intro/intro-sample-snippets.ts`:
  - Register `'<sample-id>'` in `INTRO_SAMPLE_SNIPPETS` (`id`, `title`, `ts`, `html`, `scss`, `spec`).
- `src/app/pages/intro/intro.component.spec.ts`:
  - Add unit tests verifying `getIntroSampleSnippet('<sample-id>')`, `INTRO_SAMPLE_SNIPPETS['<sample-id>']`, `onLoadSample('<sample-id>')`, and template rendering.

## 6. Interactive Playground Sandbox & Built-In Preset

- `src/app/pages/playground/playground.component.ts`:
  - Import `'@components/<kebab-name>/<kebab-name>.component'` (registers the custom element) and `{ <ClassName> }`.
  - Expose `<ClassName>` inside `getSandboxScope()` so users can instantiate and script it in any Playground code.
- `src/app/pages/playground/playground-presets.ts`:
  - Add a built-in preset (`id: '<sample-id>'`, `name: '<emoji> <Display Name>'`) to `PLAYGROUND_PRESETS` with `ts`, `html`, `scss`, and runnable in-browser `spec` tests.
- `src/app/pages/playground/playground.component.spec.ts`:
  - Verify the preset is registered, protected as a built-in preset, and exposed in the sandbox.

## 7. Official Purity MCP Server (`AI/`)

- `AI/src/data/component-catalog.ts`: Add a complete `ComponentMetadata` entry (inputs, signals, methods, callback/event docs, slots, `htmlExample`, `typescriptExample`).
- `AI/src/server.ts` & `AI/src/tools/components.tool.ts`: Mention the new selector in `purity_lookup_component` descriptions.
- `AI/src/data/documentation.ts` & `AI/README.md`: Include the new component in component/repeater docs and lookup examples.
- `AI/tests/components.test.ts`: Add lookup and category-listing tests for the new component.
- Rebuild and test MCP: `npm run build:mcp && npm run test:mcp`.

## 8. Markdown Docs & Version Bump (When Releasing)

- Update `README.md` (Overview, Project Structure, repeater interoperability, and dedicated component section), `GEMINI.md`, and `AGENTS.md`.
- If bumping version (`X.Y.Z`): update `package.json`, `package-lock.json`, `AI/package.json`, `AI/package-lock.json`, `AI/src/server.ts`, `AI/src/index.ts`, `src/framework/devtools.ts`, and `src/framework/devtools.spec.ts`, then rebuild `AI/dist/` and `npm-publish*`.

## 9. Verification Checklist

Run and confirm all pass after the final edit:

1. `npm test` — all root Vitest suites pass.
2. `npm run test:mcp` — all Purity MCP suites pass.
3. `npm run build` — `tsc && vite build` succeeds cleanly.
4. `npm run build:lib` — `purity-world` and `purity-world-ui` bundles and `.d.ts` declarations build and validate cleanly.
5. Visual QA in Dark and Light themes across Live Demo (`#<kebab-name>-sample`), Navigation Menu jump, Intro section + `Edit in Playground`, and Playground live preview + `Run Tests`.
