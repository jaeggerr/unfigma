# Unfigma

A browser-based design inspection tool for developers who use LLMs to generate UI prototypes.

Unfigma is **not** a design editor. It's a **viewer and inspector** — the Figma inspect panel experience, but for static HTML/CSS files. All modifications go back through your LLM, never through Unfigma.

## How it works

1. Create a design system + screen prototypes with an LLM (Claude, ChatGPT, etc.) as HTML/CSS files
2. Open them in Unfigma to browse, inspect, and copy values
3. Use **Copy for Claude** to generate a structured description and paste it back into your LLM for modifications

## Features

- **Three-column layout**: navigator | device preview | inspector
- **Element inspection**: click any element to see its properties (colors, typography, spacing, etc.)
- **Token resolution**: maps computed values back to design tokens automatically
- **Platform modes**: Web (CSS) and iOS (SwiftUI) display modes
- **Design system catalog**: browse all tokens organized by section — colors, typography, spacing, radii, shadows
- **Device frames**: iPhone 15, iPhone SE, Pixel 8
- **Light/dark theme**: toggle with `T` key
- **Copy for Claude**: generate a structured text description of any screen for LLM conversations

## Quick start

No build tools, no dependencies. Just open it:

```bash
git clone https://github.com/jaeggerr/unfigma.git
cd unfigma

# Option 1: open directly
open index.html

# Option 2: local server (recommended for iframe loading)
python3 -m http.server 8000
# then visit http://localhost:8000
```

A demo project is included to get you started.

## Creating your own project

Create a folder in `projects/` with a `project.json` manifest:

```json
{
  "name": "My App",
  "designSystem": "designsystem.json",
  "screens": [
    { "name": "Home", "file": "screens/home.html" },
    { "name": "Profile", "file": "screens/profile.html" }
  ]
}
```

Your project folder can be its own git repo — Unfigma ignores everything in `projects/` except the demo.

### Component previews

To show live previews in the Design System catalog, add a `components/` folder with one HTML file per component. Each file renders all variants and links your `components.css`:

```html
<!-- components/button.html -->
<link rel="stylesheet" href="../components.css">
<button class="btn btn-primary">Primary</button>
<button class="btn btn-secondary">Secondary</button>
```

Then reference it in `designsystem.json`:

```json
{
  "components": [
    {
      "name": "Button",
      "preview": "components/button.html",
      "variants": [...]
    }
  ]
}
```

## Keyboard shortcuts

| Key | Action |
|-----|--------|
| `I` | Toggle inspector panel |
| `G` | Toggle grid overlay |
| `S` | Toggle spacing overlay |
| `N` | Toggle navigator panel |
| `T` | Toggle light/dark theme |
| `D` | Toggle Design System catalog |
| `Esc` | Deselect element |

## Tech stack

Vanilla HTML/CSS/JS. No frameworks, no build tools, no npm. Works by opening `index.html` in a browser.

## License

MIT
