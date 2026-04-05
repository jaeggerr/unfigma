/**
 * designsystem.js — Design System Catalog
 *
 * Loads a structured DS manifest (designsystem.json) and renders a full
 * catalog view in the center panel: color palette, typography, spacing,
 * radii, shadows, and component cards. Supports bidirectional linking
 * with the inspector (highlight tokens, show usage across screens).
 */

import { getPlatform } from './platform.js';

/** Small arrow-right icon for "Used in" links */
const LINK_ICON = `<svg width="10" height="10" viewBox="0 0 10 10" fill="none"><path d="M7 1H9V3M9 1L5 5M4 1H1V9H9V6" stroke="currentColor" stroke-width="1.2"/></svg>`;

export class DesignSystemCatalog {
  /**
   * @param {HTMLElement} containerEl - The #uf-preview-area element
   * @param {Object} opts
   * @param {Function} opts.onScreenNavigate - (screenIndex) => void
   * @param {Function} opts.showToast
   */
  constructor(containerEl, { onScreenNavigate, showToast }) {
    this.containerEl = containerEl;
    this.onScreenNavigate = onScreenNavigate;
    this.showToast = showToast;

    this.manifest = null;
    this.tokenIndex = null; // Map<cssVar, {token, section, category}>
    this.usageMap = null;   // Map<cssVar, [{screenIndex, screenName}]>
    this.screens = [];
    this.basePath = '';
    this.rendered = false;
    this.platformId = 'web';
    this.tokenMap = null;

    // Create catalog root element (hidden initially)
    this.catalogEl = document.createElement('div');
    this.catalogEl.className = 'uf-ds-catalog';
    this.catalogEl.hidden = true;
    this.containerEl.appendChild(this.catalogEl);
  }

  /**
   * Load and parse the DS manifest.
   * @param {string} url - URL to designsystem.json
   */
  async load(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to load DS manifest: ${url}`);
    this.manifest = await res.json();
    this._buildTokenIndex();
  }

  /**
   * Store screen info for usage map building.
   * @param {Array} screens - Screen objects from project manifest
   * @param {string} basePath - Base URL path for resolving screen files
   */
  setScreens(screens, basePath) {
    this.screens = screens;
    this.basePath = basePath;
  }

  /**
   * Set the TokenMap for usage map resolution.
   * @param {import('./tokenmap.js').TokenMap} tokenMap
   */
  setTokenMap(tokenMap) {
    this.tokenMap = tokenMap;
  }

  /**
   * Set the target platform. Re-renders if already visible.
   * @param {'web'|'ios'} platformId
   */
  setPlatform(platformId) {
    if (this.platformId === platformId) return;
    this.platformId = platformId;
    if (this.rendered && !this.catalogEl.hidden) {
      this.rendered = false;
      this._render();
      this.rendered = true;
      this._updateUsageBadges();
    }
  }

  /** Show the catalog view. */
  show() {
    if (!this.rendered) {
      this._render();
      this.rendered = true;
      // Kick off lazy usage map scan
      if (this.screens.length > 0 && !this.usageMap) {
        this._buildUsageMap();
      }
    }
    this.catalogEl.hidden = false;
  }

  /** Hide the catalog view. */
  hide() {
    this.catalogEl.hidden = true;
  }

  /** @returns {boolean} */
  isVisible() {
    return !this.catalogEl.hidden;
  }

  /** @returns {Object|null} */
  getManifest() {
    return this.manifest;
  }

  /**
   * Scroll to and highlight a specific token in the catalog.
   * @param {string} cssVar - e.g. '--color-primary'
   */
  highlightToken(cssVar) {
    const card = this.catalogEl.querySelector(`[data-token="${cssVar}"]`);
    if (!card) return;
    card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    card.classList.remove('uf-ds-token-highlight');
    // Force reflow to restart animation
    void card.offsetWidth;
    card.classList.add('uf-ds-token-highlight');
  }

  /**
   * Get section IDs for the DS nav.
   * @returns {Array<{id: string, label: string}>}
   */
  getSections() {
    const sections = [];
    if (this.manifest.colors?.length) sections.push({ id: 'uf-ds-colors', label: 'Colors' });
    if (this.manifest.typography) sections.push({ id: 'uf-ds-typography', label: 'Typography' });
    if (this.manifest.spacing?.length) sections.push({ id: 'uf-ds-spacing', label: 'Spacing' });
    if (this.manifest.borderRadii?.length) sections.push({ id: 'uf-ds-radii', label: 'Radii' });
    if (this.manifest.shadows?.length) sections.push({ id: 'uf-ds-shadows', label: 'Shadows' });
    if (this.manifest.components?.length) sections.push({ id: 'uf-ds-components', label: 'Components' });
    return sections;
  }

  /**
   * Scroll catalog to a section by ID.
   * @param {string} sectionId
   */
  scrollToSection(sectionId) {
    const el = this.catalogEl.querySelector(`#${sectionId}`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // --- Private ---

  _buildTokenIndex() {
    this.tokenIndex = new Map();
    const m = this.manifest;

    // Colors
    for (const group of (m.colors || [])) {
      for (const t of group.tokens) {
        this.tokenIndex.set(t.cssVar, { token: t, section: 'colors', category: group.category });
      }
    }
    // Typography
    if (m.typography) {
      for (const key of ['fontFamilies', 'scale', 'weights', 'lineHeights']) {
        for (const t of (m.typography[key] || [])) {
          this.tokenIndex.set(t.cssVar, { token: t, section: 'typography', category: key });
        }
      }
    }
    // Flat token arrays
    for (const section of ['spacing', 'borderRadii', 'shadows']) {
      for (const t of (m[section] || [])) {
        this.tokenIndex.set(t.cssVar, { token: t, section });
      }
    }
  }

  _render() {
    const m = this.manifest;
    this.catalogEl.innerHTML = '';

    // Header
    this.catalogEl.innerHTML += `
      <div class="uf-ds-header">
        <h1>${m.name || 'Design System'}</h1>
        ${m.description ? `<p>${m.description}</p>` : ''}
      </div>
    `;

    // Sticky section nav
    const sections = this.getSections();
    const nav = document.createElement('nav');
    nav.className = 'uf-ds-nav';
    nav.innerHTML = sections.map(s =>
      `<button class="uf-ds-nav-btn" data-section="${s.id}">${s.label}</button>`
    ).join('');
    nav.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-section]');
      if (btn) this.scrollToSection(btn.dataset.section);
    });
    this.catalogEl.appendChild(nav);

    // Sections
    if (m.colors?.length) this._renderColors(m.colors);
    if (m.typography) this._renderTypography(m.typography);
    if (m.spacing?.length) this._renderSpacing(m.spacing);
    if (m.borderRadii?.length) this._renderRadii(m.borderRadii);
    if (m.shadows?.length) this._renderShadows(m.shadows);
    if (m.components?.length) this._renderComponents(m.components);

    // Delegated click handlers for copy + screen nav
    this.catalogEl.addEventListener('click', (e) => {
      const copyBtn = e.target.closest('.uf-ds-copy-btn');
      if (copyBtn) {
        navigator.clipboard.writeText(copyBtn.dataset.copy).then(() => this.showToast('Copied!'));
        return;
      }
      const usageLink = e.target.closest('.uf-ds-usage-link');
      if (usageLink && this.onScreenNavigate) {
        this.onScreenNavigate(parseInt(usageLink.dataset.screenIndex, 10));
      }
    });
  }

  // --- Section renderers ---

  _renderColors(colorGroups) {
    const section = this._createSection('uf-ds-colors', 'Colors');
    const plat = getPlatform(this.platformId);

    for (const group of colorGroups) {
      const groupEl = document.createElement('div');
      groupEl.className = 'uf-ds-color-group';
      groupEl.innerHTML = `<h3>${group.category}</h3>`;

      const grid = document.createElement('div');
      grid.className = 'uf-ds-color-grid';

      for (const t of group.tokens) {
        const platExtra = plat.formatDSColorExtra(t);
        grid.innerHTML += `
          <div class="uf-ds-color-card" data-token="${t.cssVar}">
            <div class="uf-ds-color-swatch" style="background:${t.value}"></div>
            <div class="uf-ds-color-info">
              <span class="uf-ds-token-name">${t.name}</span>
              <code class="uf-ds-token-var">${t.cssVar}</code>
              <span class="uf-ds-token-value">${t.value}
                <button class="uf-ds-copy-btn" data-copy="${t.cssVar}" title="Copy CSS variable">${LINK_ICON}</button>
              </span>
              ${platExtra}
              ${t.description ? `<span class="uf-ds-token-desc">${t.description}</span>` : ''}
              <div class="uf-ds-usage" data-usage-token="${t.cssVar}"></div>
            </div>
          </div>
        `;
      }

      groupEl.appendChild(grid);
      section.appendChild(groupEl);
    }

    this.catalogEl.appendChild(section);
  }

  _renderTypography(typo) {
    const section = this._createSection('uf-ds-typography', 'Typography');
    const plat = getPlatform(this.platformId);

    // Font families
    if (typo.fontFamilies?.length) {
      const sub = document.createElement('div');
      sub.className = 'uf-ds-subsection';
      sub.innerHTML = '<h3>Font Families</h3>';
      for (const t of typo.fontFamilies) {
        sub.innerHTML += `
          <div class="uf-ds-type-specimen" data-token="${t.cssVar}">
            <div class="uf-ds-type-preview" style="font-family:${t.value}; font-size:20px;">
              The quick brown fox jumps over the lazy dog
            </div>
            <div class="uf-ds-type-meta">
              <code>${t.cssVar}</code>
              ${t.description ? `<span>${t.description}</span>` : ''}
              <div class="uf-ds-usage" data-usage-token="${t.cssVar}"></div>
            </div>
          </div>
        `;
      }
      section.appendChild(sub);
    }

    // Type scale
    if (typo.scale?.length) {
      const sub = document.createElement('div');
      sub.className = 'uf-ds-subsection';
      sub.innerHTML = '<h3>Type Scale</h3>';
      for (const t of typo.scale) {
        const platExtra = plat.formatDSTypoExtra(t);
        sub.innerHTML += `
          <div class="uf-ds-type-specimen" data-token="${t.cssVar}">
            <div class="uf-ds-type-preview" style="font-size:${t.value};">
              ${t.name} — ${t.value}
            </div>
            <div class="uf-ds-type-meta">
              <code>${t.cssVar}</code>
              <button class="uf-ds-copy-btn" data-copy="${t.cssVar}" title="Copy">${LINK_ICON}</button>
              ${platExtra}
              ${t.description ? `<span>${t.description}</span>` : ''}
              <div class="uf-ds-usage" data-usage-token="${t.cssVar}"></div>
            </div>
          </div>
        `;
      }
      section.appendChild(sub);
    }

    // Weights
    if (typo.weights?.length) {
      const sub = document.createElement('div');
      sub.className = 'uf-ds-subsection';
      sub.innerHTML = '<h3>Font Weights</h3>';
      for (const t of typo.weights) {
        sub.innerHTML += `
          <div class="uf-ds-type-specimen" data-token="${t.cssVar}">
            <div class="uf-ds-type-preview" style="font-weight:${t.value}; font-size:18px;">
              ${t.name} (${t.value})
            </div>
            <div class="uf-ds-type-meta">
              <code>${t.cssVar}</code>
              <button class="uf-ds-copy-btn" data-copy="${t.cssVar}" title="Copy">${LINK_ICON}</button>
              ${t.description ? `<span>${t.description}</span>` : ''}
            </div>
          </div>
        `;
      }
      section.appendChild(sub);
    }

    // Line heights
    if (typo.lineHeights?.length) {
      const sub = document.createElement('div');
      sub.className = 'uf-ds-subsection';
      sub.innerHTML = '<h3>Line Heights</h3>';
      for (const t of typo.lineHeights) {
        sub.innerHTML += `
          <div class="uf-ds-type-specimen" data-token="${t.cssVar}">
            <div class="uf-ds-type-preview" style="line-height:${t.value}; font-size:15px;">
              Line height ${t.value} — Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor.
            </div>
            <div class="uf-ds-type-meta">
              <code>${t.cssVar}</code>
              <button class="uf-ds-copy-btn" data-copy="${t.cssVar}" title="Copy">${LINK_ICON}</button>
              ${t.description ? `<span>${t.description}</span>` : ''}
            </div>
          </div>
        `;
      }
      section.appendChild(sub);
    }

    this.catalogEl.appendChild(section);
  }

  _renderSpacing(tokens) {
    const section = this._createSection('uf-ds-spacing', 'Spacing');
    const plat = getPlatform(this.platformId);

    for (const t of tokens) {
      const px = parseInt(t.value, 10);
      const platExtra = plat.formatDSSpacingExtra(t);
      section.innerHTML += `
        <div class="uf-ds-spacing-row" data-token="${t.cssVar}">
          <div class="uf-ds-spacing-label">
            <span class="uf-ds-token-name">${t.name}</span>
            <code>${t.cssVar}</code>
          </div>
          <div class="uf-ds-spacing-visual">
            <div class="uf-ds-spacing-block" style="width:${px}px"></div>
            <span class="uf-ds-spacing-value">${t.value}</span>
          </div>
          ${platExtra}
          <button class="uf-ds-copy-btn" data-copy="${t.cssVar}" title="Copy">${LINK_ICON}</button>
          ${t.description ? `<span class="uf-ds-token-desc">${t.description}</span>` : ''}
          <div class="uf-ds-usage" data-usage-token="${t.cssVar}"></div>
        </div>
      `;
    }

    this.catalogEl.appendChild(section);
  }

  _renderRadii(tokens) {
    const section = this._createSection('uf-ds-radii', 'Border Radii');
    const grid = document.createElement('div');
    grid.className = 'uf-ds-radius-grid';
    const plat = getPlatform(this.platformId);

    for (const t of tokens) {
      const platExtra = plat.formatDSRadiusExtra(t);
      grid.innerHTML += `
        <div class="uf-ds-radius-item" data-token="${t.cssVar}">
          <div class="uf-ds-radius-box" style="border-radius:${t.value}"></div>
          <span class="uf-ds-token-name">${t.name}</span>
          <code>${t.cssVar}</code>
          <span class="uf-ds-token-value">${t.value}</span>
          ${platExtra}
          <button class="uf-ds-copy-btn" data-copy="${t.cssVar}" title="Copy">${LINK_ICON}</button>
        </div>
      `;
    }

    section.appendChild(grid);
    this.catalogEl.appendChild(section);
  }

  _renderShadows(tokens) {
    const section = this._createSection('uf-ds-shadows', 'Shadows');
    const grid = document.createElement('div');
    grid.className = 'uf-ds-shadow-grid';

    for (const t of tokens) {
      grid.innerHTML += `
        <div class="uf-ds-shadow-item" data-token="${t.cssVar}">
          <div class="uf-ds-shadow-card" style="box-shadow:${t.value}"></div>
          <span class="uf-ds-token-name">${t.name}</span>
          <code>${t.cssVar}</code>
          <button class="uf-ds-copy-btn" data-copy="${t.cssVar}" title="Copy">${LINK_ICON}</button>
          ${t.description ? `<span class="uf-ds-token-desc">${t.description}</span>` : ''}
        </div>
      `;
    }

    section.appendChild(grid);
    this.catalogEl.appendChild(section);
  }

  _renderComponents(components) {
    const section = this._createSection('uf-ds-components', 'Components');

    for (const comp of components) {
      const card = document.createElement('div');
      card.className = 'uf-ds-component-card';

      // --- Preview iframe ---
      if (comp.preview) {
        const wrapper = document.createElement('div');
        wrapper.className = 'uf-ds-component-preview';

        const iframe = document.createElement('iframe');
        iframe.src = this.basePath + comp.preview;
        iframe.addEventListener('load', () => {
          try {
            const doc = iframe.contentDocument;
            if (!doc) return;

            // Inject token CSS (same pattern as shell._injectTokenCSS)
            if (this.tokenMap) {
              const existing = doc.getElementById('uf-injected-tokens');
              if (existing) existing.remove();
              const style = doc.createElement('style');
              style.id = 'uf-injected-tokens';
              style.textContent = this.tokenMap.getCSS();
              doc.head.insertBefore(style, doc.head.firstChild);
            }

            // Auto-resize iframe to fit content
            const resize = () => {
              const h = doc.body.scrollHeight;
              if (h > 0) iframe.style.height = h + 'px';
            };
            resize();
            // Re-measure after fonts/images load
            setTimeout(resize, 100);
          } catch (e) { /* cross-origin — skip */ }
        });

        wrapper.appendChild(iframe);
        card.appendChild(wrapper);
      }

      // --- Metadata ---
      const tokensHtml = (comp.tokens || []).map(t =>
        `<code class="uf-ds-component-token" data-token="${t}">${t}</code>`
      ).join(' ');

      const variantsHtml = (comp.variants || []).map(v =>
        `<div class="uf-ds-variant">
          <span class="uf-ds-variant-name">${v.name}</span>
          <code class="uf-ds-variant-class">${v.class}</code>
          ${v.description ? `<span class="uf-ds-variant-desc">${v.description}</span>` : ''}
        </div>`
      ).join('');

      const meta = document.createElement('div');
      meta.className = 'uf-ds-component-meta';
      meta.innerHTML = `
        <div class="uf-ds-component-header">
          <h3>${comp.name}</h3>
          ${comp.description ? `<p>${comp.description}</p>` : ''}
        </div>
        <div class="uf-ds-component-variants">
          <h4>Variants</h4>
          ${variantsHtml}
        </div>
        <div class="uf-ds-component-tokens">
          <h4>Tokens Used</h4>
          <div class="uf-ds-component-token-list">${tokensHtml}</div>
        </div>
      `;
      card.appendChild(meta);

      section.appendChild(card);
    }

    this.catalogEl.appendChild(section);
  }

  _createSection(id, title) {
    const section = document.createElement('section');
    section.id = id;
    section.className = 'uf-ds-section';
    section.innerHTML = `<h2>${title}</h2>`;
    return section;
  }

  // --- Usage map (lazy async) ---

  async _buildUsageMap() {
    this.usageMap = new Map();
    if (!this.tokenMap) return;

    // Create a hidden iframe for scanning
    const iframe = document.createElement('iframe');
    iframe.style.cssText = 'position:absolute;left:-9999px;top:-9999px;width:390px;height:844px;visibility:hidden;';
    document.body.appendChild(iframe);

    // CSS properties to check for token usage
    const propsToCheck = [
      'color', 'background-color', 'border-color',
      'font-size', 'font-weight', 'font-family', 'line-height',
      'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
      'margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
      'gap', 'row-gap', 'column-gap',
      'border-radius', 'box-shadow'
    ];

    // Inject token CSS so screens render with tokens even without tokens.css
    const tokenCSS = this.tokenMap.getCSS();

    for (let i = 0; i < this.screens.length; i++) {
      const screen = this.screens[i];
      const url = this.basePath + screen.file;

      await new Promise((resolve) => {
        iframe.onload = () => {
          try {
            const doc = iframe.contentDocument;

            // Inject token CSS
            if (tokenCSS) {
              const style = doc.createElement('style');
              style.textContent = tokenCSS;
              doc.head.insertBefore(style, doc.head.firstChild);
            }

            const elements = doc.querySelectorAll('*');
            const win = doc.defaultView;

            for (const el of elements) {
              const computed = win.getComputedStyle(el);
              for (const prop of propsToCheck) {
                const val = computed.getPropertyValue(prop).trim();
                if (!val || val === 'none' || val === 'normal' || val === '0px') continue;

                // Use TokenMap to resolve computed value → token
                const token = this.tokenMap.resolve(val);
                if (token) {
                  if (!this.usageMap.has(token.cssVar)) {
                    this.usageMap.set(token.cssVar, []);
                  }
                  const existing = this.usageMap.get(token.cssVar);
                  if (!existing.some(e => e.screenIndex === i)) {
                    existing.push({ screenIndex: i, screenName: screen.name });
                  }
                }
              }
            }
          } catch (e) {
            // Cross-origin or loading error — skip
          }
          resolve();
        };
        iframe.src = url;
      });
    }

    document.body.removeChild(iframe);

    // Update usage badges in the rendered catalog
    this._updateUsageBadges();
  }

  _updateUsageBadges() {
    if (!this.usageMap) return;
    const badges = this.catalogEl.querySelectorAll('[data-usage-token]');
    for (const badge of badges) {
      const cssVar = badge.dataset.usageToken;
      const usages = this.usageMap.get(cssVar);
      if (usages && usages.length > 0) {
        const links = usages.map(u =>
          `<a class="uf-ds-usage-link" data-screen-index="${u.screenIndex}">${u.screenName}</a>`
        ).join(', ');
        badge.innerHTML = `<span class="uf-ds-usage-label">Used in:</span> ${links}`;
      }
    }
  }
}
