/**
 * tokenmap.js — JSON-first Token Map
 *
 * Replaces TokenResolver. Builds bidirectional lookup maps from the
 * designsystem.json manifest. Generates CSS for iframe injection.
 * No stylesheet parsing, no getComputedStyle — the JSON is the source of truth.
 */

export class TokenMap {
  constructor() {
    /** @type {Map<string, Object>} normalized value → token object */
    this.byValue = new Map();
    /** @type {Map<string, Object>} cssVar → token object */
    this.byCssVar = new Map();
    /** @type {string} Generated CSS for injection */
    this._css = '';
  }

  /**
   * Load tokens from a DS manifest and build all lookup maps.
   * @param {Object} manifest - The parsed designsystem.json
   */
  loadFromManifest(manifest) {
    this.byValue.clear();
    this.byCssVar.clear();

    const allTokens = [];

    // Colors
    for (const group of (manifest.colors || [])) {
      for (const t of group.tokens) {
        allTokens.push({ ...t, section: 'colors', category: group.category });
      }
    }

    // Typography
    if (manifest.typography) {
      for (const key of ['fontFamilies', 'scale', 'weights', 'lineHeights']) {
        for (const t of (manifest.typography[key] || [])) {
          allTokens.push({ ...t, section: 'typography', category: key });
        }
      }
    }

    // Flat arrays
    for (const section of ['spacing', 'borderRadii', 'shadows']) {
      for (const t of (manifest[section] || [])) {
        allTokens.push({ ...t, section });
      }
    }

    // Build maps
    for (const token of allTokens) {
      this.byCssVar.set(token.cssVar, token);

      // Normalize the value for matching against computed styles
      const normalized = this._normalize(token.value);
      // Don't overwrite — more specific token should win.
      // Colors with same value (e.g. #ffffff) — first in manifest wins.
      if (!this.byValue.has(normalized)) {
        this.byValue.set(normalized, token);
      }
    }

    // Generate CSS
    this._css = this._buildCSS();
  }

  /**
   * Resolve a computed CSS value to a token object.
   * @param {string} value - A computed CSS value (e.g. 'rgb(79, 195, 247)')
   * @returns {Object|null} Token object {name, cssVar, value, description, section, category} or null
   */
  resolve(value) {
    if (!value) return null;
    const normalized = this._normalize(value);
    return this.byValue.get(normalized) || null;
  }

  /**
   * Get a token by its CSS variable name.
   * @param {string} cssVar - e.g. '--color-primary'
   * @returns {Object|null}
   */
  getToken(cssVar) {
    return this.byCssVar.get(cssVar) || null;
  }

  /**
   * Get the human-readable name for a CSS variable.
   * @param {string} cssVar
   * @returns {string} The display name, or the cssVar itself as fallback
   */
  getName(cssVar) {
    const token = this.byCssVar.get(cssVar);
    return token ? token.name : cssVar;
  }

  /**
   * Get the generated CSS string for iframe injection.
   * @returns {string}
   */
  getCSS() {
    return this._css;
  }

  /**
   * Get all tokens as an iterable.
   * @returns {IterableIterator<[string, Object]>}
   */
  entries() {
    return this.byCssVar.entries();
  }

  // --- Private ---

  /**
   * Generate :root CSS from all tokens.
   */
  _buildCSS() {
    const lines = [':root {'];
    for (const [cssVar, token] of this.byCssVar) {
      lines.push(`  ${cssVar}: ${token.value};`);
    }
    lines.push('}');
    return lines.join('\n');
  }

  /**
   * Normalize a CSS value for comparison.
   * Converts hex to rgb, normalizes whitespace.
   */
  _normalize(value) {
    let v = value.trim().toLowerCase();

    // Convert hex to rgb
    const hexMatch = v.match(/^#([0-9a-f]{3,8})$/);
    if (hexMatch) {
      v = this._hexToRgb(hexMatch[1]);
    }

    // Normalize rgb/rgba spacing
    v = v.replace(/\s*,\s*/g, ', ');
    v = v.replace(/\s+/g, ' ');

    return v;
  }

  /**
   * Convert hex (without #) to rgb() string.
   */
  _hexToRgb(hex) {
    if (hex.length === 3) {
      hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
    } else if (hex.length === 4) {
      hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2] + hex[3] + hex[3];
    }

    const r = parseInt(hex.substring(0, 2), 16);
    const g = parseInt(hex.substring(2, 4), 16);
    const b = parseInt(hex.substring(4, 6), 16);

    if (hex.length === 8) {
      const a = parseInt(hex.substring(6, 8), 16) / 255;
      return `rgba(${r}, ${g}, ${b}, ${a})`;
    }
    return `rgb(${r}, ${g}, ${b})`;
  }
}
