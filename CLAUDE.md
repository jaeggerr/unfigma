# CLAUDE.md — Unfigma Project Context

## What is Unfigma?

Unfigma is a browser-based, read-only design inspection tool for developers who use LLMs (like Claude) to generate UI prototypes and design systems as HTML/CSS files.

It is **NOT** a design editor. It is a **viewer and inspector** — the "Figma inspect panel" experience, but for static HTML/CSS. All modifications to designs go back through the LLM, never through Unfigma.

## Core Workflow

1. Developer creates design system + screen prototypes with Claude Code → HTML/CSS files
2. Developer opens those files in Unfigma → browses, inspects, copies values
3. Developer uses "Copy for Claude" to generate a description → pastes back into Claude for modifications

## Tech Stack & Constraints

- **Vanilla HTML/CSS/JS only** — no frameworks, no build tools, no npm
- Must work by opening index.html in a browser (file:// or simple local server)
- No editing capabilities — strictly read-only
- Lightweight and fast — it's a dev tool, not a product

## Architecture

```
unfigma/
  index.html              ← single-page app entry
  css/app.css             ← Unfigma's own UI styles
  js/
    app.js                ← main app orchestration
    inspector.js          ← element click → property extraction → panel rendering
    shell.js              ← device frame rendering (iPhone, Pixel, etc.)
    navigator.js          ← left sidebar: screen list + DS section nav
    designsystem.js       ← design system catalog panel (colors, typography, spacing…)
    tokenmap.js           ← JSON-first token lookup + CSS generation
    platform.js           ← platform formatters: Web (CSS) and iOS (SwiftUI)
  projects/               ← all user projects live here (auto-discovered)
    demo/                 ← demo project (the only one committed to the repo)
```

## Key Design Decisions

- **Three-column layout**: navigator (left) | device preview (center) | inspector (right)
- **Dark UI** similar to Figma/VS Code — the screen preview is the bright focal point
- **iframe-based rendering**: screens load inside an iframe sized to the selected device dimensions
- **JSON-first token system**: `designsystem.json` is the single source of truth for all tokens. Unfigma generates a CSS `:root { }` string at runtime and injects it into every iframe via a `<style id="uf-injected-tokens">` tag. Screens never need to link `tokens.css` manually.
- **Token resolution**: `TokenMap` builds two lookup maps from the manifest — `byValue` (normalized computed value → token object) and `byCssVar` (cssVar → token object). The inspector calls `tokenMap.resolve(computedValue)` to get the token name, cssVar, and metadata directly — no stylesheet parsing, no `getComputedStyle(:root)`.
- **Platform modes**: each device preset declares a `platform` field (`'ios'` or `'web'`). Switching devices automatically switches the inspector and DS catalog between Web (CSS properties) and iOS (SwiftUI syntax) display modes.
- **Design System catalog**: a second view (toggled via the DESIGN SYSTEM tab or `D` key) renders all tokens organized by section — colors, typography, spacing, radii, shadows, components. Each token shows its value and usage count (scanned across all screen iframes). Clicking a token in the inspector navigates to it in the catalog.
- **"Copy for Claude" button**: generates a structured text description of the current screen for pasting back into an LLM conversation
- **Light/dark theme**: toggled via the sun icon or `T` key, persisted in localStorage

## Token System

`designsystem.json` declares all tokens under a `tokens` array per section:

```json
{
  "sections": [
    {
      "id": "colors", "label": "Colors", "type": "color",
      "tokens": [
        { "name": "Primary", "cssVar": "--color-primary", "value": "#4fc3f7", "description": "…" }
      ]
    }
  ]
}
```

At startup, `TokenMap.loadFromManifest(manifest)` parses this, normalizes values (hex→rgb), and builds the lookup maps. `TokenMap.getCSS()` returns the generated `:root { }` string which is injected into every iframe.

## Component Previews

Components declared in `designsystem.json` can have a `preview` field pointing to a standalone HTML file that renders all variants of that component. These files live in a `components/` folder within the project.

```json
{
  "components": [
    {
      "name": "Button",
      "preview": "components/button.html",
      "variants": [
        { "name": "Primary", "class": "btn btn-primary", "description": "Main CTA" }
      ],
      "tokens": ["--color-primary", "--radius-md"]
    }
  ]
}
```

Each preview HTML file links the project's `components.css` and renders the component variants. Token CSS is injected at runtime (same as screen iframes). The preview appears as an inline iframe above the component metadata in the Design System catalog.

## Project Loading

### Project directory conventions

- All projects **must** live as direct subdirectories of `projects/` (e.g. `projects/my-app/`).
- **No nesting**: `projects/foo/bar/` will not be discovered — only `projects/foo/` is scanned.
- Use kebab-case for folder names. Group related variants with a shared prefix (e.g. `seqtrak-neon-grid`, `seqtrak-minimal-studio`).
- `app.js → discoverProjects()` fetches an HTTP directory listing of `projects/`, finds subdirectories, and loads each `project.json` it finds.
- Projects are sorted alphabetically by name in the picker.

### Project manifest (`project.json`)

```json
{
  "name": "Project Name",
  "designSystem": "designsystem.json",
  "screens": [
    { "name": "Screen Name", "file": "screens/filename.html" }
  ]
}
```

- All paths inside the manifest are **relative to the project folder**.
- There is no `"tokens"` field — token CSS is generated from `designsystem.json` at runtime.

## Device Presets

| Device     | Width | Height | Platform |
|------------|-------|--------|----------|
| iPhone 15  | 390   | 844    | ios      |
| iPhone SE  | 375   | 667    | ios      |
| Pixel 8    | 412   | 924    | web      |

## Coding Conventions

- Clean, readable, well-commented vanilla JS
- Use ES modules (`type="module"`) for JS organization
- CSS custom properties for Unfigma's own theming (prefix: `--uf-`)
- All Unfigma-specific classes prefixed with `uf-` to avoid conflicts with loaded projects
- No global state mutations — use a simple app state object passed between modules
- Elements that have `display: flex` in CSS must have an explicit `[hidden] { display: none }` override, otherwise the `hidden` HTML attribute has no effect

## Documentation

After any change that affects user-facing behavior (features, keyboard shortcuts, project setup, etc.), check if `README.md` needs to be updated. Keep it in sync.

## Git & Privacy

- The `projects/` folder may contain personal projects locally, but **only `demo/` is committed** to the repo. All other project folders are gitignored.
- When editing this file or any documentation, **never list project names other than `demo/`** in examples, architecture diagrams, or directory trees.

## What NOT to Build

- No drag-and-drop editing
- No layer panel / layer reordering
- No export to image/PDF
- No real-time collaboration
- No design-to-code generation (the code already IS the design)
- No undo/redo (nothing to undo — it's read-only)
