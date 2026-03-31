/**
 * navigator.js — Screen Navigation Sidebar
 *
 * Manages the left sidebar with two modes:
 * - "screens" tab: screen list with thumbnails
 * - "designsystem" tab: DS section navigation
 * Handles project manifest loading and screen switching.
 */

export class ScreenNavigator {
  /**
   * @param {HTMLElement} listEl - The <ul> element for screen items
   * @param {Object} opts
   * @param {Function} opts.onScreenSelect - (screen, index) => void
   * @param {Function} opts.onDesignSystemSelect - () => void
   */
  constructor(listEl, { onScreenSelect, onDesignSystemSelect }) {
    this.listEl = listEl;
    this.onScreenSelect = onScreenSelect;
    this.onDesignSystemSelect = onDesignSystemSelect;
    this.screens = [];
    this.activeIndex = -1;
    this.projectBasePath = '';
    this.mode = 'screens'; // 'screens' | 'designsystem'
    this.tokenCSS = '';
    this.safeAreaCSS = '';

    // Tab elements (set up after DOM is ready)
    this.tabsEl = document.getElementById('uf-navigator-tabs');
    this.dsNavEl = document.getElementById('uf-ds-section-nav');
    this.screensTab = this.tabsEl?.querySelector('[data-tab="screens"]');
    this.dsTab = this.tabsEl?.querySelector('[data-tab="designsystem"]');

    this._initTabs();
  }

  /**
   * Load a project manifest and populate the screen list.
   * @param {string} manifestUrl - URL to project.json
   * @returns {Promise<Object>} The parsed project manifest
   */
  async loadProject(manifestUrl) {
    const response = await fetch(manifestUrl);
    if (!response.ok) throw new Error(`Failed to load manifest: ${manifestUrl}`);

    const manifest = await response.json();
    this.projectBasePath = manifestUrl.substring(0, manifestUrl.lastIndexOf('/') + 1);

    this.screens = manifest.screens || [];
    this.render();

    if (this.screens.length > 0) {
      this.select(0);
    }

    return manifest;
  }

  getScreenUrl(screen) {
    return this.projectBasePath + screen.file;
  }

  getAssetUrl(relativePath) {
    return this.projectBasePath + relativePath;
  }

  /**
   * Select a screen by index. Also switches to screens mode.
   * @param {number} index
   */
  select(index) {
    if (index < 0 || index >= this.screens.length) return;

    this.activeIndex = index;
    this.setMode('screens');

    const items = this.listEl.querySelectorAll('.uf-screen-item');
    items.forEach((item, i) => {
      item.classList.toggle('active', i === index);
    });

    if (this.onScreenSelect) {
      this.onScreenSelect(this.screens[index], index);
    }
  }

  /**
   * Switch sidebar mode between screens and design system.
   * @param {'screens'|'designsystem'} mode
   */
  setMode(mode) {
    this.mode = mode;

    // Update tab active states
    this.screensTab?.classList.toggle('active', mode === 'screens');
    this.dsTab?.classList.toggle('active', mode === 'designsystem');

    // Toggle content visibility
    this.listEl.hidden = mode !== 'screens';
    if (this.dsNavEl) this.dsNavEl.hidden = mode !== 'designsystem';

    // Deselect screens when switching to DS
    if (mode === 'designsystem') {
      const items = this.listEl.querySelectorAll('.uf-screen-item');
      items.forEach(item => item.classList.remove('active'));
    }
  }

  /**
   * Enable the Design System tab and populate its section navigation.
   * Called from app.js after the DS manifest loads.
   * @param {Array<{id: string, label: string}>} sections
   */
  /**
   * Set token CSS for thumbnail injection. Re-renders thumbnails.
   * @param {string} css
   */
  setTokenCSS(css) {
    this.tokenCSS = css;
    this._reRenderThumbnails();
  }

  /**
   * Set safe-area CSS for thumbnail injection. Re-renders thumbnails.
   * @param {string} css
   */
  setSafeAreaCSS(css) {
    this.safeAreaCSS = css;
    this._reRenderThumbnails();
  }

  /** Re-render thumbnails and restore active state. */
  _reRenderThumbnails() {
    if (this.screens.length > 0) {
      this.render();
      if (this.activeIndex >= 0) {
        const items = this.listEl.querySelectorAll('.uf-screen-item');
        items.forEach((item, i) => item.classList.toggle('active', i === this.activeIndex));
      }
    }
  }

  enableDesignSystemTab(sections) {
    // Show the DS tab
    if (this.dsTab) {
      this.dsTab.hidden = false;
    }

    // Render section nav items
    this._renderDSNav(sections);
  }

  /**
   * Render the screen list.
   */
  render() {
    this.listEl.innerHTML = '';

    this.screens.forEach((screen, index) => {
      const li = document.createElement('li');
      li.className = 'uf-screen-item';
      li.addEventListener('click', () => this.select(index));

      const thumb = document.createElement('div');
      thumb.className = 'uf-screen-thumb';

      const thumbIframe = document.createElement('iframe');
      thumbIframe.setAttribute('tabindex', '-1');
      thumbIframe.setAttribute('loading', 'lazy');
      const scale = 36 / 390;
      thumbIframe.style.transform = `scale(${scale})`;
      // Inject safe-area + token CSS on load
      const css = this.tokenCSS;
      const saCss = this.safeAreaCSS;
      if (css || saCss) {
        thumbIframe.addEventListener('load', () => {
          try {
            const doc = thumbIframe.contentDocument;
            if (doc) {
              if (saCss) {
                const saStyle = doc.createElement('style');
                saStyle.textContent = saCss;
                doc.head.insertBefore(saStyle, doc.head.firstChild);
              }
              if (css) {
                const style = doc.createElement('style');
                style.textContent = css;
                doc.head.insertBefore(style, doc.head.firstChild);
              }
            }
          } catch (e) { /* cross-origin */ }
        });
      }
      thumbIframe.src = this.getScreenUrl(screen);
      thumb.appendChild(thumbIframe);

      const info = document.createElement('div');
      info.className = 'uf-screen-info';

      const name = document.createElement('span');
      name.className = 'uf-screen-name';
      name.textContent = screen.name;

      const file = document.createElement('span');
      file.className = 'uf-screen-file';
      file.textContent = screen.file;

      info.appendChild(name);
      info.appendChild(file);

      li.appendChild(thumb);
      li.appendChild(info);
      this.listEl.appendChild(li);
    });
  }

  // --- Private ---

  _initTabs() {
    if (!this.tabsEl) return;

    // DS tab hidden by default until manifest loads
    if (this.dsTab) this.dsTab.hidden = true;

    this.tabsEl.addEventListener('click', (e) => {
      const tab = e.target.closest('[data-tab]');
      if (!tab) return;

      const mode = tab.dataset.tab;
      if (mode === 'designsystem') {
        this.setMode('designsystem');
        if (this.onDesignSystemSelect) this.onDesignSystemSelect();
      } else {
        this.setMode('screens');
        // Re-select current screen to restore device view
        if (this.activeIndex >= 0) {
          this.select(this.activeIndex);
        }
      }
    });
  }

  _renderDSNav(sections) {
    if (!this.dsNavEl) return;
    this.dsNavEl.innerHTML = '';

    for (const s of sections) {
      const btn = document.createElement('button');
      btn.className = 'uf-ds-sidebar-btn';
      btn.textContent = s.label;
      btn.dataset.sectionId = s.id;
      this.dsNavEl.appendChild(btn);
    }
  }
}
