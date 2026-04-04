/**
 * shell.js — Device Shell Renderer
 *
 * Renders a realistic mobile device frame around the iframe preview.
 * Supports multiple device presets and handles iframe sizing.
 */

/** Device preset definitions */
export const DEVICES = [
  { id: 'iphone-15',  name: 'iPhone 15',  width: 390, height: 844, hasNotch: true,  radius: 44, platform: 'ios', safeArea: { top: 59, bottom: 34 } },
  { id: 'iphone-se',  name: 'iPhone SE',  width: 375, height: 667, hasNotch: false, radius: 32, platform: 'ios', safeArea: { top: 20, bottom: 0 } },
  { id: 'pixel-8',    name: 'Pixel 8',    width: 412, height: 924, hasNotch: true,  radius: 40, platform: 'web', safeArea: { top: 48, bottom: 0 } },
];

export class DeviceShell {
  /**
   * @param {HTMLElement} container - The container element for the device shell
   * @param {Function} onIframeReady - Callback when iframe is loaded and ready
   */
  constructor(container, onIframeReady) {
    this.container = container;
    this.onIframeReady = onIframeReady;
    this.currentDevice = DEVICES[0];
    this.iframe = null;
    this.shellEl = null;
    this.screenEl = null;
    this.gridOverlay = null;
    this.overlayContainer = null;
    this.tokenCSS = ''; // CSS string to inject into iframes
  }

  /**
   * Initialize the device shell with the default device.
   */
  init() {
    this.render();
  }

  /**
   * Switch to a different device preset.
   * @param {string} deviceId
   */
  setDevice(deviceId) {
    const device = DEVICES.find(d => d.id === deviceId);
    if (!device) return;
    this.currentDevice = device;
    this.render();
  }

  /**
   * Get the current device info.
   */
  getDevice() {
    return this.currentDevice;
  }

  /**
   * Set the token CSS string to inject into iframes.
   * @param {string} css - Generated :root { } CSS
   */
  setTokenCSS(css) {
    this.tokenCSS = css;
  }

  /**
   * Get CSS string that sets safe-area custom properties for the current device.
   * Screens use var(--sat), var(--sab) etc. for safe-area-aware padding.
   * @returns {string}
   */
  getSafeAreaCSS() {
    const sa = this.currentDevice.safeArea || { top: 0, bottom: 0 };
    return `:root { --sat: ${sa.top}px; --sar: 0px; --sab: ${sa.bottom}px; --sal: 0px; }`;
  }

  /**
   * Inject token CSS and safe-area CSS into the iframe's document.
   * Called after iframe load to ensure tokens are available.
   * @param {HTMLIFrameElement} iframe
   */
  _injectTokenCSS(iframe) {
    try {
      const doc = iframe.contentDocument;
      if (!doc) return;

      // Inject safe-area CSS (always, regardless of tokenCSS)
      const existingSA = doc.getElementById('uf-injected-safe-area');
      if (existingSA) existingSA.remove();
      const saStyle = doc.createElement('style');
      saStyle.id = 'uf-injected-safe-area';
      saStyle.textContent = this.getSafeAreaCSS();
      doc.head.insertBefore(saStyle, doc.head.firstChild);

      // Hide scrollbars for mobile device previews
      if (!doc.getElementById('uf-injected-hide-scrollbar')) {
        const sbStyle = doc.createElement('style');
        sbStyle.id = 'uf-injected-hide-scrollbar';
        sbStyle.textContent = `
          html { scrollbar-width: none; }
          ::-webkit-scrollbar { display: none; }
        `;
        doc.head.insertBefore(sbStyle, doc.head.firstChild);
      }

      // Inject token CSS
      if (this.tokenCSS) {
        const existing = doc.getElementById('uf-injected-tokens');
        if (existing) existing.remove();
        const style = doc.createElement('style');
        style.id = 'uf-injected-tokens';
        style.textContent = this.tokenCSS;
        doc.head.insertBefore(style, doc.head.firstChild);
      }
    } catch (e) {
      // Cross-origin — skip silently
    }
  }

  /**
   * Load a screen URL into the iframe.
   * @param {string} url
   */
  loadScreen(url) {
    if (!this.iframe) return;
    this.iframe.src = url;
  }

  /**
   * Get the iframe element.
   * @returns {HTMLIFrameElement|null}
   */
  getIframe() {
    return this.iframe;
  }

  /**
   * Get the overlay container (positioned over the iframe for drawing highlights).
   * @returns {HTMLElement|null}
   */
  getOverlayContainer() {
    return this.overlayContainer;
  }

  /**
   * Toggle the 8px grid overlay.
   * @param {boolean} visible
   */
  setGridVisible(visible) {
    if (this.gridOverlay) {
      this.gridOverlay.classList.toggle('visible', visible);
    }
  }

  /**
   * Render the device shell into the container.
   */
  render() {
    const d = this.currentDevice;
    const currentSrc = this.iframe?.src || '';

    this.container.innerHTML = '';

    // Shell (outer device body)
    this.shellEl = document.createElement('div');
    this.shellEl.className = 'uf-device-shell';
    this.shellEl.style.borderRadius = `${d.radius}px`;

    // Notch (for modern phones)
    if (d.hasNotch) {
      const notch = document.createElement('div');
      notch.className = 'uf-device-notch';
      this.shellEl.appendChild(notch);
    }

    // Screen area
    this.screenEl = document.createElement('div');
    this.screenEl.className = 'uf-device-screen';
    this.screenEl.style.width = `${d.width}px`;
    this.screenEl.style.height = `${d.height}px`;
    this.screenEl.style.borderRadius = `${d.radius - 10}px`;

    // Iframe
    this.iframe = document.createElement('iframe');
    this.iframe.setAttribute('sandbox', 'allow-same-origin allow-scripts');
    this.iframe.style.width = `${d.width}px`;
    this.iframe.style.height = `${d.height}px`;
    this.iframe.addEventListener('load', () => {
      this._injectTokenCSS(this.iframe);
      if (this.onIframeReady) {
        this.onIframeReady(this.iframe);
      }
    });

    // Restore previous URL if switching devices
    if (currentSrc && currentSrc !== 'about:blank') {
      this.iframe.src = currentSrc;
    }

    this.screenEl.appendChild(this.iframe);

    // Grid overlay (positioned over the screen area)
    this.gridOverlay = document.createElement('div');
    this.gridOverlay.className = 'uf-grid-overlay';
    this.gridOverlay.style.borderRadius = `${d.radius - 10}px`;
    this.screenEl.appendChild(this.gridOverlay);

    // Overlay container for highlights, spacing, tooltips
    this.overlayContainer = document.createElement('div');
    this.overlayContainer.style.cssText = `
      position: absolute; top: 0; left: 0;
      width: ${d.width}px; height: ${d.height}px;
      pointer-events: none; z-index: 60;
      border-radius: ${d.radius - 10}px; overflow: hidden;
    `;
    this.screenEl.appendChild(this.overlayContainer);

    this.shellEl.appendChild(this.screenEl);

    // Home indicator
    if (d.hasNotch) {
      const homeIndicator = document.createElement('div');
      homeIndicator.className = 'uf-device-home-indicator';
      this.shellEl.appendChild(homeIndicator);
    }

    this.container.appendChild(this.shellEl);
  }
}
