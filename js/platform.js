/**
 * platform.js — Platform-specific formatters
 *
 * Provides formatting functions for different target platforms (Web, iOS).
 * Used by the inspector and DS catalog to display values in the
 * developer's native language (CSS vs SwiftUI).
 */

/** SVG copy icon (shared) */
const COPY_ICON = `<svg viewBox="0 0 16 16" fill="none" width="12" height="12"><rect x="5" y="5" width="8" height="8" rx="1.5" stroke="currentColor" stroke-width="1.3"/><path d="M3 10V3.5A1.5 1.5 0 0 1 4.5 2H10" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>`;

// --- iOS Type Scale Mapping ---
// Maps CSS pixel sizes to iOS Dynamic Type styles
const IOS_TYPE_MAP = [
  { px: 34, style: 'Large Title', swiftUI: '.largeTitle' },
  { px: 28, style: 'Title',       swiftUI: '.title' },
  { px: 22, style: 'Title 2',     swiftUI: '.title2' },
  { px: 20, style: 'Title 3',     swiftUI: '.title3' },
  { px: 17, style: 'Body',        swiftUI: '.body' },
  { px: 16, style: 'Callout',     swiftUI: '.callout' },
  { px: 15, style: 'Subheadline', swiftUI: '.subheadline' },
  { px: 13, style: 'Footnote',    swiftUI: '.footnote' },
  { px: 12, style: 'Caption',     swiftUI: '.caption' },
  { px: 11, style: 'Caption 2',   swiftUI: '.caption2' },
];

// --- iOS Weight Mapping ---
const IOS_WEIGHT_MAP = {
  '100': '.ultraLight',
  '200': '.thin',
  '300': '.light',
  '400': '.regular',
  '500': '.medium',
  '600': '.semibold',
  '700': '.bold',
  '800': '.heavy',
  '900': '.black',
};

/**
 * Convert an rgb/rgba CSS color to hex.
 * @param {string} value - e.g. 'rgb(79, 195, 247)'
 * @returns {string|null} e.g. '4FC3F7'
 */
function rgbToHex(value) {
  const match = value.match(/rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)/);
  if (!match) {
    // Already hex?
    const hexMatch = value.match(/^#([0-9a-fA-F]{3,8})$/);
    if (hexMatch) {
      let hex = hexMatch[1].toUpperCase();
      if (hex.length === 3) hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
      return hex.substring(0, 6);
    }
    return null;
  }
  const r = parseInt(match[1]).toString(16).padStart(2, '0');
  const g = parseInt(match[2]).toString(16).padStart(2, '0');
  const b = parseInt(match[3]).toString(16).padStart(2, '0');
  return (r + g + b).toUpperCase();
}

/**
 * Find the closest iOS type style for a given CSS font size.
 * @param {string} fontSize - e.g. '17px'
 * @returns {{style: string, swiftUI: string}|null}
 */
function closestIOSTypeStyle(fontSize) {
  const px = parseFloat(fontSize);
  if (isNaN(px)) return null;

  let best = null;
  let bestDist = Infinity;
  for (const entry of IOS_TYPE_MAP) {
    const dist = Math.abs(entry.px - px);
    if (dist < bestDist) {
      bestDist = dist;
      best = entry;
    }
  }
  // Only match if within 3px
  return bestDist <= 3 ? best : null;
}

/**
 * Escape HTML attribute value.
 */
function esc(str) {
  return str.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// ============================================================
// Platform: Web (CSS)
// ============================================================
const web = {
  id: 'web',
  name: 'Web',

  /**
   * Format a color value for the inspector.
   */
  formatColorValue(value, token) {
    return value;
  },

  /**
   * Format a DS catalog color token extra line (below the hex value).
   * Returns empty string for web — no extra format needed.
   */
  formatDSColorExtra(token) {
    return '';
  },

  /**
   * Format a DS catalog typography token extra line.
   */
  formatDSTypoExtra(token) {
    return '';
  },

  /**
   * Format a DS catalog spacing token extra line.
   */
  formatDSSpacingExtra(token) {
    return '';
  },

  /**
   * Format a DS catalog radius token extra line.
   */
  formatDSRadiusExtra(token) {
    return '';
  },
};

// ============================================================
// Platform: iOS (SwiftUI)
// ============================================================
const ios = {
  id: 'ios',
  name: 'iOS',

  /**
   * Format a color value for the iOS inspector.
   */
  formatColorValue(value, token) {
    const hex = rgbToHex(value);
    if (hex) return `#${hex}`;
    return value;
  },

  /**
   * Format a color as SwiftUI code string.
   */
  swiftUIColor(value) {
    const hex = rgbToHex(value);
    if (hex) return `Color(hex: "${hex}")`;
    return value;
  },

  /**
   * Extra line for DS catalog color tokens.
   */
  formatDSColorExtra(token) {
    const hex = rgbToHex(token.value);
    if (!hex) return '';
    return `<code class="uf-ds-platform-extra">Color(hex: "${hex}")</code>`;
  },

  /**
   * Extra line for DS catalog typography tokens.
   */
  formatDSTypoExtra(token) {
    const match = closestIOSTypeStyle(token.value);
    if (match) {
      return `<code class="uf-ds-platform-extra">.font(${match.swiftUI})</code>`;
    }
    return '';
  },

  /**
   * Extra line for DS catalog spacing tokens.
   */
  formatDSSpacingExtra(token) {
    const px = parseFloat(token.value);
    if (!isNaN(px)) {
      return `<code class="uf-ds-platform-extra">CGFloat(${px})</code>`;
    }
    return '';
  },

  /**
   * Extra line for DS catalog radius tokens.
   */
  formatDSRadiusExtra(token) {
    const px = parseFloat(token.value);
    if (!isNaN(px) && px < 9000) {
      return `<code class="uf-ds-platform-extra">.cornerRadius(${px})</code>`;
    }
    if (token.cssVar?.includes('full')) {
      return `<code class="uf-ds-platform-extra">.clipShape(Circle())</code>`;
    }
    return '';
  },
};

// ============================================================
// Exported API
// ============================================================

export const PLATFORMS = { web, ios };

export function getPlatform(id) {
  return PLATFORMS[id] || PLATFORMS.web;
}

// Re-export utilities for use by inspector
export { rgbToHex, closestIOSTypeStyle, IOS_TYPE_MAP, IOS_WEIGHT_MAP, COPY_ICON, esc };
