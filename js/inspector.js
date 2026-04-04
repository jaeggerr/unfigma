/**
 * inspector.js — Element Inspection Engine
 *
 * Handles element click/hover in the iframe, extracts CSS properties,
 * resolves tokens, renders the inspector panel, and manages overlays
 * (hover highlight, selection highlight, spacing visualization, distance lines).
 */

import { rgbToHex, closestIOSTypeStyle, IOS_WEIGHT_MAP, getPlatform } from './platform.js';

/** SVG for the copy button */
const COPY_ICON = `<svg viewBox="0 0 16 16" fill="none"><rect x="5" y="5" width="8" height="8" rx="1.5" stroke="currentColor" stroke-width="1.3"/><path d="M3 10V3.5A1.5 1.5 0 0 1 4.5 2H10" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>`;

export class Inspector {
  /**
   * @param {Object} opts
   * @param {HTMLElement} opts.contentEl - The inspector content panel
   * @param {HTMLElement} opts.emptyEl  - The empty state element
   * @param {Function} opts.showToast   - Toast notification function
   */
  constructor({ contentEl, emptyEl, showToast, onTokenNavigate }) {
    this.contentEl = contentEl;
    this.emptyEl = emptyEl;
    this.showToast = showToast;
    this.onTokenNavigate = onTokenNavigate || null;
    this.tokenMap = null; // Set via setTokenMap()

    this.selectedEl = null;
    this.hoveredEl = null;
    this.iframe = null;
    this.overlayContainer = null;
    this.spacingEnabled = false;
    this.currentPlatform = 'web';

    // Overlay elements (created once, reused)
    this.hoverHighlight = null;
    this.selectHighlight = null;
    this.hoverTooltip = null;
    this.spacingOverlays = [];
    this.distanceOverlays = [];
  }

  /**
   * Attach the inspector to an iframe. Called when a new screen loads.
   * @param {HTMLIFrameElement} iframe
   * @param {HTMLElement} overlayContainer
   */
  attach(iframe, overlayContainer) {
    this.iframe = iframe;
    this.overlayContainer = overlayContainer;
    this.selectedEl = null;
    this.hoveredEl = null;

    // Clear overlays
    this.overlayContainer.innerHTML = '';
    this._createOverlayElements();

    const doc = iframe.contentDocument;
    if (doc) {
      this._attachIframeListeners(doc);
    }

    // Reset inspector panel
    this._showEmpty();
  }

  /**
   * Deselect the current element.
   */
  deselect() {
    this.selectedEl = null;
    this.selectHighlight.style.display = 'none';
    this._clearSpacingOverlays();
    this._clearDistanceOverlays();
    this._showEmpty();
  }

  /**
   * Set the target platform for inspector display.
   * @param {'web'|'ios'} platformId
   */
  setPlatform(platformId) {
    this.currentPlatform = platformId;
    if (this.selectedEl) {
      this._renderInspector(this.selectedEl);
    }
  }

  /**
   * Set the TokenMap instance for token resolution.
   * @param {import('./tokenmap.js').TokenMap} tokenMap
   */
  setTokenMap(tokenMap) {
    this.tokenMap = tokenMap;
  }

  /**
   * Set the current screen info displayed in the inspector empty state.
   * @param {Object} screen - Screen object with name and file properties
   */
  setScreen(screen) {
    this._screenName = screen?.name || '';
    this._screenFile = screen?.file || '';
    const infoEl = document.getElementById('uf-inspector-screen-info');
    const nameEl = document.getElementById('uf-inspector-screen-info-name');
    const fileEl = document.getElementById('uf-inspector-screen-info-file');
    if (infoEl && nameEl && fileEl) {
      nameEl.textContent = this._screenName;
      fileEl.textContent = this._screenFile;
      infoEl.hidden = false;
    }
  }

  /**
   * Load modern-screenshot inside the iframe via dynamic import (ES module).
   */
  _loadModernScreenshot(doc) {
    const win = doc.defaultView;
    if (win._modernScreenshot) return Promise.resolve(win._modernScreenshot);
    return win.Function('return import("https://unpkg.com/modern-screenshot")')()
      .then(mod => {
        win._modernScreenshot = mod;
        return mod;
      });
  }

  /**
   * Export the current iframe content as a PNG using modern-screenshot.
   */
  async _exportPNG() {
    if (!this.iframe) {
      this.showToast('No screen loaded');
      return;
    }

    let doc;
    try {
      doc = this.iframe.contentDocument;
    } catch (e) {
      this.showToast('Cannot access screen');
      return;
    }
    if (!doc || !doc.body) {
      this.showToast('No screen loaded');
      return;
    }

    this.showToast('Exporting...');

    try {
      const lib = await this._loadModernScreenshot(doc);
      const dataUrl = await lib.domToPng(doc.documentElement, {
        scale: 2,
        width: this.iframe.clientWidth,
        height: Math.max(doc.body.scrollHeight, doc.documentElement.scrollHeight),
      });

      // Trigger download
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `${(this._screenName || 'screen').replace(/\s+/g, '-').toLowerCase()}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      this.showToast('PNG exported!');
    } catch (e) {
      console.warn('PNG export failed:', e);
      this.showToast('Export failed: ' + e.message);
    }
  }

  /**
   * Toggle spacing overlay mode.
   * @param {boolean} enabled
   */
  setSpacingEnabled(enabled) {
    this.spacingEnabled = enabled;
    if (this.selectedEl) {
      if (enabled) {
        this._drawSpacingOverlay(this.selectedEl);
        this._drawDistanceLines(this.selectedEl);
      } else {
        this._clearSpacingOverlays();
        this._clearDistanceOverlays();
      }
    }
  }

  /**
   * Generate a text description of the current screen for Claude.
   * @returns {string}
   */
  generateScreenDescription() {
    if (!this.iframe?.contentDocument) return '';
    const doc = this.iframe.contentDocument;
    const body = doc.body;
    if (!body) return '';

    const title = doc.title || 'Untitled Screen';
    const lines = [`Screen: "${title}"`];
    lines.push('');

    // Walk visible elements and describe them
    const describe = (el, depth = 0) => {
      if (!el || el.nodeType !== 1) return;
      const tag = el.tagName.toLowerCase();
      const style = doc.defaultView.getComputedStyle(el);

      // Skip invisible elements
      if (style.display === 'none' || style.visibility === 'hidden') return;
      // Skip script/style/meta
      if (['script', 'style', 'meta', 'link', 'head'].includes(tag)) return;

      const indent = '  '.repeat(depth);
      const parts = [];

      // Element description
      if (tag === 'img') {
        const alt = el.getAttribute('alt') || 'image';
        parts.push(`Image: "${alt}"`);
      } else if (tag === 'input') {
        const type = el.getAttribute('type') || 'text';
        const placeholder = el.getAttribute('placeholder') || '';
        parts.push(`Input (${type})${placeholder ? `: "${placeholder}"` : ''}`);
      } else if (tag === 'button' || el.getAttribute('role') === 'button') {
        parts.push(`Button: "${el.textContent.trim()}"`);
      } else if (tag === 'a') {
        parts.push(`Link: "${el.textContent.trim()}"`);
      } else if (['h1','h2','h3','h4','h5','h6'].includes(tag)) {
        parts.push(`Heading (${tag}): "${el.textContent.trim()}"`);
      } else if (tag === 'p') {
        const text = el.textContent.trim();
        if (text) parts.push(`Text: "${text.slice(0, 80)}${text.length > 80 ? '...' : ''}"`);
      } else if (tag === 'nav') {
        parts.push('Navigation bar');
      } else if (el.textContent.trim() && el.children.length === 0) {
        const text = el.textContent.trim();
        if (text.length <= 80) parts.push(`"${text}"`);
      }

      // Layout info
      if (style.display === 'flex') {
        const dir = style.flexDirection !== 'row' ? `, direction: ${style.flexDirection}` : '';
        const gap = style.gap !== 'normal' && style.gap !== '0px' ? `, gap: ${style.gap}` : '';
        parts.push(`flex layout${dir}${gap}`);
      } else if (style.display === 'grid') {
        parts.push('grid layout');
      }

      if (parts.length > 0) {
        lines.push(`${indent}- ${parts.join(' | ')}`);
      }

      for (const child of el.children) {
        describe(child, depth + (parts.length > 0 ? 1 : 0));
      }
    };

    describe(body);

    return lines.join('\n');
  }

  // --- Private methods ---

  _createOverlayElements() {
    this.hoverHighlight = document.createElement('div');
    this.hoverHighlight.className = 'uf-hover-highlight';
    this.hoverHighlight.style.display = 'none';
    this.overlayContainer.appendChild(this.hoverHighlight);

    this.selectHighlight = document.createElement('div');
    this.selectHighlight.className = 'uf-select-highlight';
    this.selectHighlight.style.display = 'none';
    this.overlayContainer.appendChild(this.selectHighlight);

  }

  _attachIframeListeners(doc) {
    // Hover
    doc.addEventListener('mousemove', (e) => {
      const el = e.target;
      if (el === this.hoveredEl) return;
      if (el === doc.body || el === doc.documentElement) {
        this._hideHover();
        return;
      }
      this.hoveredEl = el;
      this._drawHoverHighlight(el);
    });

    doc.addEventListener('mouseleave', () => {
      this._hideHover();
    });

    // Click to select
    doc.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const el = e.target;
      if (el === doc.body || el === doc.documentElement) {
        this.deselect();
        return;
      }
      this._selectElement(el);
    }, true);
  }

  _drawHoverHighlight(el) {
    const rect = el.getBoundingClientRect();
    const h = this.hoverHighlight;
    h.style.display = 'block';
    h.style.left = `${rect.left}px`;
    h.style.top = `${rect.top}px`;
    h.style.width = `${rect.width}px`;
    h.style.height = `${rect.height}px`;

  }

  _hideHover() {
    this.hoveredEl = null;
    if (this.hoverHighlight) this.hoverHighlight.style.display = 'none';
  }

  _selectElement(el) {
    this.selectedEl = el;

    // Draw selection highlight
    const rect = el.getBoundingClientRect();
    const s = this.selectHighlight;
    s.style.display = 'block';
    s.style.left = `${rect.left}px`;
    s.style.top = `${rect.top}px`;
    s.style.width = `${rect.width}px`;
    s.style.height = `${rect.height}px`;

    // Draw spacing if enabled
    if (this.spacingEnabled) {
      this._drawSpacingOverlay(el);
      this._drawDistanceLines(el);
    }

    // Render inspector panel
    this._renderInspector(el);
  }

  _showEmpty() {
    this.emptyEl.hidden = false;
    this.contentEl.hidden = true;
  }

  _renderInspector(el) {
    this.emptyEl.hidden = true;
    this.contentEl.hidden = false;
    this.contentEl.innerHTML = '';

    if (this.currentPlatform === 'ios') {
      this._renderInspectorIOS(el);
    } else {
      this._renderInspectorWeb(el);
    }
  }

  // ---- Web (CSS) inspector ----

  _renderInspectorWeb(el) {
    const doc = this.iframe.contentDocument;
    const computed = doc.defaultView.getComputedStyle(el);

    // Element identity
    this._addSection('Element', () => {
      const tag = el.tagName.toLowerCase();
      const id = el.id ? `#${el.id}` : '';
      const cls = el.className && typeof el.className === 'string'
        ? el.className.trim().split(/\s+/).map(c => `.${c}`).join('')
        : '';
      return `
        <div class="uf-element-tag">&lt;${tag}${id}&gt;</div>
        ${cls ? `<div class="uf-element-classes">${cls}</div>` : ''}
      `;
    });

    // Dimensions
    this._addSection('Dimensions', () => {
      const rect = el.getBoundingClientRect();
      return this._propRows([
        ['Width', `${Math.round(rect.width)}px`],
        ['Height', `${Math.round(rect.height)}px`],
      ]);
    });

    // Box model (spacing)
    this._addSection('Spacing', () => {
      return this._renderBoxModel(el, computed);
    });

    // Typography
    if (el.textContent.trim() || ['input', 'textarea', 'button', 'select'].includes(el.tagName.toLowerCase())) {
      this._addSection('Typography', () => {
        return this._propRows([
          ['font-family', computed.fontFamily, 'font-family'],
          ['font-size', computed.fontSize, 'font-size'],
          ['font-weight', computed.fontWeight, 'font-weight'],
          ['line-height', computed.lineHeight, 'line-height'],
          ['letter-spacing', computed.letterSpacing, 'letter-spacing'],
          ['text-align', computed.textAlign, 'text-align'],
          ['color', computed.color, 'color'],
        ], doc);
      });
    }

    // Colors
    this._addSection('Colors', () => {
      const props = [
        ['color', computed.color],
        ['background', computed.backgroundColor],
        ['border-color', computed.borderColor],
      ].filter(([, v]) => v && v !== 'rgba(0, 0, 0, 0)' && v !== 'transparent');

      return props.map(([label, value]) => {
        const token = this._resolve(value);
        return this._colorRow(label, value, token);
      }).join('');
    });

    // Border
    const hasBorder = computed.borderWidth !== '0px' && computed.borderStyle !== 'none';
    if (hasBorder || computed.borderRadius !== '0px') {
      this._addSection('Border', () => {
        const rows = [];
        if (hasBorder) {
          rows.push(['border-width', computed.borderWidth]);
          rows.push(['border-style', computed.borderStyle]);
          rows.push(['border-color', computed.borderColor]);
        }
        if (computed.borderRadius !== '0px') {
          rows.push(['border-radius', computed.borderRadius, 'border-radius']);
        }
        return this._propRows(rows, doc);
      });
    }

    // Layout
    const display = computed.display;
    if (display === 'flex' || display === 'inline-flex' || display === 'grid' || display === 'inline-grid') {
      this._addSection('Layout', () => {
        const rows = [['display', display]];
        if (display.includes('flex')) {
          rows.push(['flex-direction', computed.flexDirection]);
          rows.push(['justify-content', computed.justifyContent]);
          rows.push(['align-items', computed.alignItems]);
          if (computed.gap !== 'normal' && computed.gap !== '0px') {
            rows.push(['gap', computed.gap, 'gap']);
          }
          if (computed.flexWrap !== 'nowrap') {
            rows.push(['flex-wrap', computed.flexWrap]);
          }
        } else if (display.includes('grid')) {
          rows.push(['grid-template-columns', computed.gridTemplateColumns]);
          rows.push(['grid-template-rows', computed.gridTemplateRows]);
          if (computed.gap !== 'normal' && computed.gap !== '0px') {
            rows.push(['gap', computed.gap, 'gap']);
          }
        }
        return this._propRows(rows, doc);
      });
    }

    // Effects
    const hasEffects = computed.opacity !== '1' ||
      computed.boxShadow !== 'none' ||
      computed.transform !== 'none';
    if (hasEffects) {
      this._addSection('Effects', () => {
        const rows = [];
        if (computed.opacity !== '1') rows.push(['opacity', computed.opacity]);
        if (computed.boxShadow !== 'none') rows.push(['box-shadow', computed.boxShadow]);
        if (computed.transform !== 'none') rows.push(['transform', computed.transform]);
        return this._propRows(rows, doc);
      });
    }
  }

  // ---- iOS (SwiftUI) inspector ----

  _renderInspectorIOS(el) {
    const doc = this.iframe.contentDocument;
    const computed = doc.defaultView.getComputedStyle(el);
    const rect = el.getBoundingClientRect();

    // Element identity — show text content in iOS mode (no HTML tags/classes)
    const textContent = el.textContent.trim();
    if (textContent) {
      this._addSection('Element', () => {
        const truncated = textContent.length > 40 ? textContent.slice(0, 40) + '…' : textContent;
        return `<div class="uf-element-tag">${truncated}<button class="uf-copy-btn" data-copy="${textContent.replace(/"/g, '&quot;')}" title="Copy">${COPY_ICON}</button></div>`;
      });
    }

    // Size
    this._addSection('Size', () => {
      const w = Math.round(rect.width);
      const h = Math.round(rect.height);
      return `
        <div class="uf-prop-row">
          <span class="uf-prop-label">Frame</span>
          <span class="uf-prop-value">
            ${w} × ${h} pt
            <button class="uf-copy-btn" data-copy=".frame(width: ${w}, height: ${h})" title="Copy">${COPY_ICON}</button>
          </span>
        </div>
      `;
    });

    // Typography (only if text content)
    const hasText = el.textContent.trim() || ['input', 'textarea', 'button', 'select'].includes(el.tagName.toLowerCase());
    if (hasText) {
      this._addSection('Typography', () => {
        const fontSize = computed.fontSize;
        const fontWeight = computed.fontWeight;
        const fontFamily = computed.fontFamily;
        const color = computed.color;

        // iOS type style mapping
        const typeStyle = closestIOSTypeStyle(fontSize);
        const weightSwiftUI = IOS_WEIGHT_MAP[fontWeight] || `.regular`;

        // Font size token
        const sizeToken = this._resolve(fontSize);
        const weightToken = this._resolve(fontWeight);
        const colorToken = this._resolve(color);
        const hex = rgbToHex(color);

        let rows = '';

        // iOS Style
        if (typeStyle) {
          rows += `
            <div class="uf-prop-row">
              <span class="uf-prop-label">Style</span>
              <span class="uf-prop-value uf-ios-value">
                ${typeStyle.style}
                <button class="uf-copy-btn" data-copy="${typeStyle.style}" title="Copy">${COPY_ICON}</button>
              </span>
            </div>
          `;
        }

        // Size (pt)
        const sizePt = parseInt(fontSize) || 0;
        const sizeTokenHtml = sizeToken ? this._tokenLink(sizeToken) : '';
        rows += `
          <div class="uf-prop-row">
            <span class="uf-prop-label">Size</span>
            <span class="uf-prop-value">
              ${sizeTokenHtml}
              ${sizePt} pt
              <button class="uf-copy-btn" data-copy="${sizePt}" title="Copy">${COPY_ICON}</button>
            </span>
          </div>
        `;

        // Weight — show token name if resolved, otherwise SwiftUI name
        const weightDisplay = weightToken ? this._tokenLink(weightToken) : weightSwiftUI;
        rows += `
          <div class="uf-prop-row">
            <span class="uf-prop-label">Weight</span>
            <span class="uf-prop-value">
              ${weightDisplay}
              <button class="uf-copy-btn" data-copy="${weightSwiftUI}" title="Copy">${COPY_ICON}</button>
            </span>
          </div>
        `;

        // Text color
        if (hex) {
          const colorTokenHtml = colorToken ? this._tokenLink(colorToken) : '';
          rows += `
            <div class="uf-prop-row">
              <span class="uf-prop-label">Color</span>
              <span class="uf-prop-value">
                ${colorTokenHtml}
                <span class="uf-swatch" style="background:${color}"></span>
                #${hex}
                <button class="uf-copy-btn" data-copy="#${hex}" title="Copy">${COPY_ICON}</button>
              </span>
            </div>
          `;
        }

        return rows;
      });
    }

    // Colors (background, border)
    const bgColor = computed.backgroundColor;
    const borderColor = computed.borderColor;
    const hasBg = bgColor && bgColor !== 'rgba(0, 0, 0, 0)' && bgColor !== 'transparent';
    const hasBorderColor = borderColor && borderColor !== 'rgba(0, 0, 0, 0)' && borderColor !== 'transparent'
      && computed.borderWidth !== '0px' && computed.borderStyle !== 'none';

    if (hasBg || hasBorderColor) {
      this._addSection('Colors', () => {
        let rows = '';
        if (hasBg) rows += this._iosColorRow('Background', bgColor);
        if (hasBorderColor) rows += this._iosColorRow('Border', borderColor);
        return rows;
      });
    }

    // Spacing (simplified — just padding and margin values)
    const padding = {
      top: parseInt(computed.paddingTop) || 0,
      right: parseInt(computed.paddingRight) || 0,
      bottom: parseInt(computed.paddingBottom) || 0,
      left: parseInt(computed.paddingLeft) || 0,
    };
    const margin = {
      top: parseInt(computed.marginTop) || 0,
      right: parseInt(computed.marginRight) || 0,
      bottom: parseInt(computed.marginBottom) || 0,
      left: parseInt(computed.marginLeft) || 0,
    };
    const hasPadding = padding.top || padding.right || padding.bottom || padding.left;
    const hasMargin = margin.top || margin.right || margin.bottom || margin.left;

    if (hasPadding || hasMargin) {
      this._addSection('Spacing', () => {
        let rows = '';
        if (hasPadding) {
          // Check if all sides equal
          const allEqual = padding.top === padding.right && padding.right === padding.bottom && padding.bottom === padding.left;
          if (allEqual) {
            const token = this._resolve(`${padding.top}px`);
            const tokenHtml = token ? this._tokenLink(token) : '';
            rows += `
              <div class="uf-prop-row">
                <span class="uf-prop-label">Padding</span>
                <span class="uf-prop-value">
                  ${tokenHtml}
                  ${padding.top} pt
                  <button class="uf-copy-btn" data-copy=".padding(${padding.top})" title="Copy">${COPY_ICON}</button>
                </span>
              </div>
            `;
          } else {
            rows += `
              <div class="uf-prop-row">
                <span class="uf-prop-label">Padding</span>
                <span class="uf-prop-value">
                  T:${padding.top} R:${padding.right} B:${padding.bottom} L:${padding.left} pt
                </span>
              </div>
            `;
          }
        }
        if (hasMargin) {
          rows += `
            <div class="uf-prop-row">
              <span class="uf-prop-label">Margin</span>
              <span class="uf-prop-value">
                T:${margin.top} R:${margin.right} B:${margin.bottom} L:${margin.left} pt
              </span>
            </div>
          `;
        }
        return rows;
      });
    }

    // Corner Radius (if non-zero)
    if (computed.borderRadius !== '0px') {
      this._addSection('Shape', () => {
        const r = parseInt(computed.borderRadius) || 0;
        const token = this._resolve(computed.borderRadius);
        const tokenHtml = token ? this._tokenLink(token) : '';
        return `
          <div class="uf-prop-row">
            <span class="uf-prop-label">Corner Radius</span>
            <span class="uf-prop-value">
              ${tokenHtml}
              ${r} pt
              <button class="uf-copy-btn" data-copy="${r}" title="Copy">${COPY_ICON}</button>
            </span>
          </div>
        `;
      });
    }
  }

  /** Render a color row in iOS format */
  _iosColorRow(label, value) {
    const token = this._resolve(value);
    const hex = rgbToHex(value);
    const tokenHtml = token ? this._tokenLink(token) : '';
    return `
      <div class="uf-prop-row">
        <span class="uf-prop-label">${label}</span>
        <span class="uf-prop-value">
          ${tokenHtml}
          <span class="uf-swatch" style="background:${value}"></span>
          ${hex ? '#' + hex : value}
          <button class="uf-copy-btn" data-copy="${hex ? '#' + hex : value}" title="Copy">${COPY_ICON}</button>
        </span>
      </div>
    `;
  }

  /**
   * Resolve a computed CSS value to a cssVar string.
   * @param {string} value
   * @returns {string|null} cssVar or null
   */
  _resolve(value) {
    if (!this.tokenMap) return null;
    const token = this.tokenMap.resolve(value);
    return token ? token.cssVar : null;
  }

  /** Generate a clickable token link HTML */
  _tokenLink(cssVar) {
    const isClickable = this.onTokenNavigate;
    const displayName = this.currentPlatform === 'ios'
      ? (this.tokenMap ? this.tokenMap.getName(cssVar) : cssVar)
      : cssVar;
    return `<span class="uf-prop-token${isClickable ? ' uf-token-link' : ''}" ${isClickable ? `data-token="${cssVar}"` : ''}>${displayName}</span>`;
  }

  _addSection(title, renderContent) {
    const section = document.createElement('div');
    section.className = 'uf-section';
    section.innerHTML = `
      <div class="uf-section-title">${title}</div>
      ${renderContent()}
    `;
    this.contentEl.appendChild(section);
  }

  _propRows(rows, doc) {
    return rows.map(([label, value, cssProp]) => {
      const token = cssProp ? this._resolve(value) : null;
      const isClickable = token && this.onTokenNavigate;
      const tokenHtml = token
        ? `<span class="uf-prop-token${isClickable ? ' uf-token-link' : ''}" ${isClickable ? `data-token="${token}"` : ''}>${token}</span>`
        : '';
      const copyValue = token || value;

      return `
        <div class="uf-prop-row">
          <span class="uf-prop-label">${label}</span>
          <span class="uf-prop-value">
            ${tokenHtml}
            ${this._truncateValue(value)}
            <button class="uf-copy-btn" data-copy="${this._escAttr(copyValue)}" title="Copy">${COPY_ICON}</button>
          </span>
        </div>
      `;
    }).join('');
  }

  _colorRow(label, value, token) {
    const isClickable = token && this.onTokenNavigate;
    const tokenHtml = token
      ? `<span class="uf-prop-token${isClickable ? ' uf-token-link' : ''}" ${isClickable ? `data-token="${token}"` : ''}>${token}</span>`
      : '';
    const copyValue = token || value;
    return `
      <div class="uf-prop-row">
        <span class="uf-prop-label">${label}</span>
        <span class="uf-prop-value">
          ${tokenHtml}
          <span class="uf-swatch" style="background:${value}"></span>
          ${value}
          <button class="uf-copy-btn" data-copy="${this._escAttr(copyValue)}" title="Copy">${COPY_ICON}</button>
        </span>
      </div>
    `;
  }

  _renderBoxModel(el, computed) {
    const m = {
      top: parseInt(computed.marginTop) || 0,
      right: parseInt(computed.marginRight) || 0,
      bottom: parseInt(computed.marginBottom) || 0,
      left: parseInt(computed.marginLeft) || 0,
    };
    const p = {
      top: parseInt(computed.paddingTop) || 0,
      right: parseInt(computed.paddingRight) || 0,
      bottom: parseInt(computed.paddingBottom) || 0,
      left: parseInt(computed.paddingLeft) || 0,
    };
    const rect = el.getBoundingClientRect();
    const w = Math.round(rect.width);
    const h = Math.round(rect.height);

    return `
      <div class="uf-box-model">
        <div class="uf-box-margin uf-box-model-layer" style="position:relative;">
          <span class="uf-box-label">margin</span>
          <span class="uf-box-value uf-box-value-top">${m.top}</span>
          <span class="uf-box-value uf-box-value-right">${m.right}</span>
          <span class="uf-box-value uf-box-value-bottom">${m.bottom}</span>
          <span class="uf-box-value uf-box-value-left">${m.left}</span>
          <div class="uf-box-padding uf-box-model-layer" style="position:relative;">
            <span class="uf-box-label">padding</span>
            <span class="uf-box-value uf-box-value-top">${p.top}</span>
            <span class="uf-box-value uf-box-value-right">${p.right}</span>
            <span class="uf-box-value uf-box-value-bottom">${p.bottom}</span>
            <span class="uf-box-value uf-box-value-left">${p.left}</span>
            <div class="uf-box-content">${w} × ${h}</div>
          </div>
        </div>
      </div>
    `;
  }

  _drawSpacingOverlay(el) {
    this._clearSpacingOverlays();
    const doc = this.iframe.contentDocument;
    const computed = doc.defaultView.getComputedStyle(el);
    const rect = el.getBoundingClientRect();

    const margin = {
      top: parseInt(computed.marginTop) || 0,
      right: parseInt(computed.marginRight) || 0,
      bottom: parseInt(computed.marginBottom) || 0,
      left: parseInt(computed.marginLeft) || 0,
    };
    const padding = {
      top: parseInt(computed.paddingTop) || 0,
      right: parseInt(computed.paddingRight) || 0,
      bottom: parseInt(computed.paddingBottom) || 0,
      left: parseInt(computed.paddingLeft) || 0,
    };

    // Margin overlays (orange)
    if (margin.top > 0) this._addSpacingRect(rect.left, rect.top - margin.top, rect.width, margin.top, 'margin', `${margin.top}`);
    if (margin.bottom > 0) this._addSpacingRect(rect.left, rect.bottom, rect.width, margin.bottom, 'margin', `${margin.bottom}`);
    if (margin.left > 0) this._addSpacingRect(rect.left - margin.left, rect.top, margin.left, rect.height, 'margin', `${margin.left}`);
    if (margin.right > 0) this._addSpacingRect(rect.right, rect.top, margin.right, rect.height, 'margin', `${margin.right}`);

    // Padding overlays (green)
    if (padding.top > 0) this._addSpacingRect(rect.left, rect.top, rect.width, padding.top, 'padding', `${padding.top}`);
    if (padding.bottom > 0) this._addSpacingRect(rect.left, rect.bottom - padding.bottom, rect.width, padding.bottom, 'padding', `${padding.bottom}`);
    if (padding.left > 0) this._addSpacingRect(rect.left, rect.top, padding.left, rect.height, 'padding', `${padding.left}`);
    if (padding.right > 0) this._addSpacingRect(rect.right - padding.right, rect.top, padding.right, rect.height, 'padding', `${padding.right}`);
  }

  _addSpacingRect(x, y, w, h, type, label) {
    const div = document.createElement('div');
    div.className = type === 'margin' ? 'uf-spacing-margin-overlay' : 'uf-spacing-padding-overlay';
    div.style.cssText = `
      position: absolute;
      left: ${x}px; top: ${y}px;
      width: ${w}px; height: ${h}px;
      background: ${type === 'margin' ? 'rgba(255, 165, 0, 0.35)' : 'rgba(76, 175, 80, 0.35)'};
      pointer-events: none; z-index: 9998;
    `;
    this.overlayContainer.appendChild(div);
    this.spacingOverlays.push(div);

    // Label if space is big enough
    if (w >= 16 && h >= 12) {
      const lbl = document.createElement('div');
      lbl.className = 'uf-spacing-label';
      lbl.textContent = label;
      lbl.style.cssText = `
        position: absolute;
        left: ${x + w / 2}px; top: ${y + h / 2}px;
        transform: translate(-50%, -50%);
        font-size: 9px; font-family: var(--uf-font-mono);
        color: #fff; background: rgba(0,0,0,0.6);
        padding: 1px 3px; border-radius: 2px;
        pointer-events: none; z-index: 9999; white-space: nowrap;
      `;
      this.overlayContainer.appendChild(lbl);
      this.spacingOverlays.push(lbl);
    }
  }

  _clearSpacingOverlays() {
    this.spacingOverlays.forEach(el => el.remove());
    this.spacingOverlays = [];
  }

  _drawDistanceLines(el) {
    this._clearDistanceOverlays();
    const parent = el.parentElement;
    if (!parent) return;

    const elRect = el.getBoundingClientRect();
    const parentRect = parent.getBoundingClientRect();

    // Distance to parent edges
    const top = Math.round(elRect.top - parentRect.top);
    const bottom = Math.round(parentRect.bottom - elRect.bottom);
    const left = Math.round(elRect.left - parentRect.left);
    const right = Math.round(parentRect.right - elRect.right);

    if (top > 0) this._addDistanceLine('v', elRect.left + elRect.width / 2, parentRect.top, top);
    if (bottom > 0) this._addDistanceLine('v', elRect.left + elRect.width / 2, elRect.bottom, bottom);
    if (left > 0) this._addDistanceLine('h', parentRect.left, elRect.top + elRect.height / 2, left);
    if (right > 0) this._addDistanceLine('h', elRect.right, elRect.top + elRect.height / 2, right);
  }

  _addDistanceLine(dir, x, y, size) {
    const line = document.createElement('div');
    line.className = `uf-distance-line uf-distance-line-${dir === 'h' ? 'h' : 'v'}`;
    if (dir === 'h') {
      line.style.cssText = `position:absolute; left:${x}px; top:${y}px; width:${size}px; height:0; border-top:1px dashed rgba(79,195,247,0.7); pointer-events:none; z-index:9997;`;
    } else {
      line.style.cssText = `position:absolute; left:${x}px; top:${y}px; width:0; height:${size}px; border-left:1px dashed rgba(79,195,247,0.7); pointer-events:none; z-index:9997;`;
    }
    this.overlayContainer.appendChild(line);
    this.distanceOverlays.push(line);

    // Label
    const lbl = document.createElement('div');
    lbl.className = 'uf-distance-label';
    lbl.textContent = `${size}`;
    if (dir === 'h') {
      lbl.style.cssText = `position:absolute; left:${x + size / 2}px; top:${y - 14}px; transform:translateX(-50%); font-size:9px; font-family:var(--uf-font-mono); color:rgba(79,195,247,0.9); background:rgba(0,0,0,0.7); padding:1px 4px; border-radius:2px; pointer-events:none; z-index:9999;`;
    } else {
      lbl.style.cssText = `position:absolute; left:${x + 6}px; top:${y + size / 2}px; transform:translateY(-50%); font-size:9px; font-family:var(--uf-font-mono); color:rgba(79,195,247,0.9); background:rgba(0,0,0,0.7); padding:1px 4px; border-radius:2px; pointer-events:none; z-index:9999;`;
    }
    this.overlayContainer.appendChild(lbl);
    this.distanceOverlays.push(lbl);
  }

  _clearDistanceOverlays() {
    this.distanceOverlays.forEach(el => el.remove());
    this.distanceOverlays = [];
  }

  _truncateValue(value) {
    if (value.length > 40) return value.slice(0, 37) + '...';
    return value;
  }

  _escAttr(str) {
    return str.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  /**
   * Set up delegated click handler for copy buttons.
   */
  initCopyHandlers() {
    // Export PNG button
    const exportBtn = document.getElementById('uf-export-png');
    if (exportBtn) {
      exportBtn.addEventListener('click', () => this._exportPNG());
    }

    this.contentEl.addEventListener('click', (e) => {
      // Token link → navigate to DS catalog
      const tokenLink = e.target.closest('.uf-token-link');
      if (tokenLink && this.onTokenNavigate) {
        e.stopPropagation();
        this.onTokenNavigate(tokenLink.dataset.token);
        return;
      }

      // Copy button
      const btn = e.target.closest('.uf-copy-btn');
      if (!btn) return;
      const value = btn.dataset.copy;
      if (value) {
        navigator.clipboard.writeText(value).then(() => {
          this.showToast('Copied!');
        });
      }
    });
  }
}
