# Unfigma Project — LLM Authoring Guide

> This document contains everything an LLM needs to generate a complete Unfigma-compatible project from scratch. Paste it into your system prompt or conversation context.

## What is Unfigma?

A read-only design inspector for HTML/CSS prototypes. You create the files, Unfigma lets developers browse and inspect them. It is **not** an editor.

## Project structure

Each project lives in its own subfolder under `projects/`:

```
unfigma/
  projects/
    my-app/                   ← your project folder
      project.json            ← manifest (required)
      designsystem.json       ← all design tokens (required)
      components.css          ← shared component classes (recommended)
      screens/
        screen-a.html         ← one file per screen
        screen-b.html
```

Open in Unfigma: `index.html?project=my-app`

All paths inside JSON files are **relative to `project.json`**.

---

## 1. project.json

```json
{
  "name": "My App",
  "designSystem": "designsystem.json",
  "components": "components.css",
  "screens": [
    { "name": "Login", "file": "screens/login.html" },
    { "name": "Home",  "file": "screens/home.html" }
  ]
}
```

| Field          | Required | Description |
|----------------|----------|-------------|
| `name`         | yes      | Project display name |
| `designSystem` | yes      | Path to designsystem.json |
| `components`   | no       | Path to shared CSS with component classes |
| `screens`      | yes      | Ordered array of `{ name, file }` objects (min 1) |

---

## 2. designsystem.json

This file is the **single source of truth** for all tokens. Unfigma reads it at startup, generates a `:root { }` CSS block, and injects it into every screen iframe automatically.

### Top-level shape

```json
{
  "version": "1.0",
  "name": "My Design System",
  "description": "Brief style description.",
  "colors":      [ /* color categories */ ],
  "typography":  { /* four sub-arrays */ },
  "spacing":     [ /* token objects */ ],
  "borderRadii": [ /* token objects */ ],
  "shadows":     [ /* token objects */ ],
  "components":  [ /* component docs (optional) */ ]
}
```

### Token object (used everywhere)

```json
{
  "name": "Primary",
  "cssVar": "--color-primary",
  "value": "#4fc3f7",
  "description": "Main brand color for CTAs"
}
```

| Field         | Required | Description |
|---------------|----------|-------------|
| `name`        | yes      | Display name |
| `cssVar`      | yes      | CSS custom property, must start with `--` |
| `value`       | yes      | Raw CSS value (`#hex`, `16px`, `600`, `rgba(...)`, etc.) |
| `description` | no       | Usage guidance |

### Colors — grouped by category

```json
"colors": [
  {
    "category": "Brand",
    "tokens": [
      { "name": "Primary", "cssVar": "--color-primary", "value": "#4fc3f7", "description": "..." }
    ]
  },
  {
    "category": "Semantic",
    "tokens": [ ... ]
  }
]
```

Recommended categories: **Brand**, **Semantic** (success/warning/error), **Background**, **Surface**, **Text**, **Border**.

### Typography — four sub-arrays

```json
"typography": {
  "fontFamilies": [ { "name": "System Default", "cssVar": "--font-family", "value": "-apple-system, ...", "description": "..." } ],
  "scale":        [ { "name": "3XL", "cssVar": "--font-size-3xl", "value": "32px", "description": "..." }, ... ],
  "weights":      [ { "name": "Normal", "cssVar": "--font-weight-normal", "value": "400", "description": "..." }, ... ],
  "lineHeights":  [ { "name": "Tight", "cssVar": "--line-height-tight", "value": "1.2", "description": "..." }, ... ]
}
```

### Spacing, borderRadii, shadows — flat token arrays

```json
"spacing": [
  { "name": "XS", "cssVar": "--space-xs", "value": "4px", "description": "..." },
  { "name": "SM", "cssVar": "--space-sm", "value": "8px", "description": "..." }
]
```

### Components (optional) — UI documentation

```json
"components": [
  {
    "name": "Button",
    "description": "Action trigger with multiple variants.",
    "variants": [
      { "name": "Primary", "class": "btn btn-primary", "description": "Main CTA" },
      { "name": "Outline", "class": "btn btn-outline",  "description": "Tertiary action" }
    ],
    "tokens": ["--color-primary", "--color-text-inverse", "--radius-md"],
    "previewFile": "screens/login.html"
  }
]
```

| Field         | Required | Description |
|---------------|----------|-------------|
| `name`        | yes      | Component name |
| `description` | no       | What it does |
| `variants`    | yes      | Array of `{ name, class, description? }` |
| `tokens`      | yes      | CSS var names this component uses |
| `previewFile` | no       | Screen path that showcases the component |

---

## 3. Screen HTML files

Each screen is a **standalone HTML file** rendered inside an iframe sized to the selected device (e.g. 390x844 for iPhone 15).

### Critical rules

1. **Link `components.css`** if the project has one: `<link rel="stylesheet" href="../components.css">`
2. **Do NOT link or import a `tokens.css`** — Unfigma injects all CSS variables at runtime via `<style id="uf-injected-tokens">`.
3. **Use `var(--token-name)` for every value** that comes from the design system — colors, font sizes, spacing, radii, shadows. This is how the inspector maps computed values back to token names.
4. Screen-specific styles that are NOT tokens can use literal values.
5. Keep the HTML self-contained — each screen must work in isolation inside the iframe.

### Minimal screen template

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <link rel="stylesheet" href="../components.css">
  <style>
    body {
      margin: 0;
      font-family: var(--font-family);
      background: var(--color-bg);
      color: var(--color-text);
    }
  </style>
</head>
<body>
  <!-- Screen content here -->
</body>
</html>
```

---

## 4. components.css

A shared stylesheet that defines reusable classes (`.btn`, `.input`, `.card`, etc.). All token-derived values must use `var(--...)` so the inspector can resolve them.

The file path is declared in `project.json` under `"components"`. Screens link it with a `<link>` tag.

---

## CSS variable naming conventions

| Section     | Prefix             | Examples |
|-------------|--------------------|----------|
| Colors      | `--color-`         | `--color-primary`, `--color-text`, `--color-bg` |
| Font sizes  | `--font-size-`     | `--font-size-base`, `--font-size-xl` |
| Font weights| `--font-weight-`   | `--font-weight-bold` |
| Font family | `--font-family`    | `--font-family` |
| Line heights| `--line-height-`   | `--line-height-normal` |
| Spacing     | `--space-`         | `--space-md`, `--space-lg` |
| Radii       | `--radius-`        | `--radius-md`, `--radius-full` |
| Shadows     | `--shadow-`        | `--shadow-sm`, `--shadow-lg` |

---

## Pre-flight checklist

Before delivering the project, verify:

- [ ] `project.json` exists at the project root and lists all screens
- [ ] `designsystem.json` exists and contains all six sections (`colors`, `typography`, `spacing`, `borderRadii`, `shadows`, `components`)
- [ ] Every `cssVar` in the design system starts with `--` and is lowercase-kebab-case
- [ ] Every token has `name`, `cssVar`, and `value`
- [ ] Screen HTML files do **not** import any `tokens.css`
- [ ] Screen HTML files link `components.css` (if the project has one)
- [ ] All design-system values in HTML/CSS use `var(--token-name)`, not hardcoded literals
- [ ] Each screen is a complete HTML document (`<!DOCTYPE html>`, `<head>`, `<body>`)
- [ ] No external dependencies — everything works offline via file:// or a simple local server

---

## JSON Schemas

Machine-readable JSON Schemas for validation are available in the `spec/` directory:

- `spec/project.schema.json`
- `spec/designsystem.schema.json`
