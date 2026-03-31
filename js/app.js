/**
 * app.js — Main App Orchestration
 *
 * Wires together the device shell, screen navigator, element inspector,
 * design system catalog, and all UI controls (toolbar, keyboard shortcuts, overlays).
 */

import { DeviceShell, DEVICES } from './shell.js';
import { ScreenNavigator } from './navigator.js';
import { Inspector } from './inspector.js';
import { DesignSystemCatalog } from './designsystem.js';
import { TokenMap } from './tokenmap.js';

// --- App State ---
const state = {
  gridVisible: false,
  spacingVisible: false,
  inspectorVisible: true,
  navigatorVisible: true,
  currentScreen: null,
  viewMode: 'device', // 'device' | 'designsystem'
};

// --- DOM References ---
const $ = (sel) => document.querySelector(sel);
const projectNameEl = $('#uf-project-name');
const deviceSelect = $('#uf-device-select');
const dimensionsEl = $('#uf-screen-dimensions');
const gridToggle = $('#uf-grid-toggle');
const spacingToggle = $('#uf-spacing-toggle');
const inspectorToggle = $('#uf-inspector-toggle');
const copyClaudeBtn = $('#uf-copy-claude');
const navToggle = $('.uf-nav-toggle');
const navigatorEl = $('#uf-navigator');
const inspectorEl = $('#uf-inspector');
const screenList = $('#uf-screen-list');
const deviceContainer = $('#uf-device-container');
const previewArea = $('#uf-preview-area');
const inspectorContent = $('#uf-inspector-content');
const inspectorEmpty = $('#uf-inspector-empty');
const toastEl = $('#uf-toast');
const dsNavEl = $('#uf-ds-section-nav');
const themeToggle = $('#uf-theme-toggle');

// --- Custom Tooltips ---
const tooltipEl = document.createElement('div');
tooltipEl.className = 'uf-tooltip';
document.body.appendChild(tooltipEl);

let tooltipTimer = null;

document.addEventListener('pointerenter', (e) => {
  const btn = e.target.closest('[data-tooltip]');
  if (!btn) return;

  const text = btn.dataset.tooltip;
  const shortcut = btn.dataset.shortcut;

  tooltipEl.innerHTML = `<span>${text}</span>${shortcut ? `<span class="uf-tooltip-shortcut">${shortcut}</span>` : ''}`;

  const rect = btn.getBoundingClientRect();
  tooltipEl.style.left = `${rect.left + rect.width / 2}px`;
  tooltipEl.style.top = `${rect.bottom + 8}px`;
  tooltipEl.style.transform = 'translateX(-50%)';

  clearTimeout(tooltipTimer);
  tooltipTimer = setTimeout(() => tooltipEl.classList.add('visible'), 50);
}, true);

document.addEventListener('pointerleave', (e) => {
  const btn = e.target.closest('[data-tooltip]');
  if (!btn) return;
  clearTimeout(tooltipTimer);
  tooltipEl.classList.remove('visible');
}, true);

// --- Toast ---
let toastTimer = null;
function showToast(message) {
  toastEl.textContent = message;
  toastEl.hidden = false;
  toastEl.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.classList.remove('visible');
    setTimeout(() => { toastEl.hidden = true; }, 200);
  }, 1500);
}

// --- Device Shell ---
const shell = new DeviceShell(deviceContainer, (iframe) => {
  inspector.attach(iframe, shell.getOverlayContainer());
});

// --- Design System Catalog ---
const catalog = new DesignSystemCatalog(previewArea, {
  onScreenNavigate: (screenIndex) => {
    switchToDeviceView();
    navigator_.select(screenIndex);
  },
  showToast,
});

// --- Inspector ---
const inspector = new Inspector({
  contentEl: inspectorContent,
  emptyEl: inspectorEmpty,
  showToast,
  onTokenNavigate: (cssVar) => {
    switchToCatalogView();
    // Delay to let catalog DOM render and stabilize before scrolling
    setTimeout(() => catalog.highlightToken(cssVar), 100);
  },
});
inspector.initCopyHandlers();

// --- Navigator ---
const navigator_ = new ScreenNavigator(screenList, {
  onScreenSelect: (screen, index) => {
    if (state.viewMode === 'designsystem') switchToDeviceView();
    state.currentScreen = screen;
    const url = navigator_.getScreenUrl(screen);
    shell.loadScreen(url);
  },
  onDesignSystemSelect: () => {
    switchToCatalogView();
  },
});

// DS section nav click handler
if (dsNavEl) {
  dsNavEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-section-id]');
    if (btn) catalog.scrollToSection(btn.dataset.sectionId);
  });
}

// --- View mode switching ---
function switchToCatalogView() {
  if (state.viewMode === 'designsystem') return;
  state.viewMode = 'designsystem';
  deviceContainer.hidden = true;
  catalog.show();
  navigator_.setMode('designsystem');

  // Hide device-specific topbar controls
  deviceSelect.closest('.uf-device-picker').style.display = 'none';
  dimensionsEl.style.display = 'none';

  inspector.deselect();
  inspectorEl.classList.add('collapsed');
}

function switchToDeviceView() {
  if (state.viewMode === 'device') return;
  state.viewMode = 'device';
  catalog.hide();
  deviceContainer.hidden = false;

  // Restore device topbar controls
  deviceSelect.closest('.uf-device-picker').style.display = '';
  dimensionsEl.style.display = '';

  // Restore inspector if it was visible before
  if (state.inspectorVisible) {
    inspectorEl.classList.remove('collapsed');
  }
}

// --- Populate device picker ---
DEVICES.forEach(d => {
  const opt = document.createElement('option');
  opt.value = d.id;
  opt.textContent = d.name;
  deviceSelect.appendChild(opt);
});

function updateDimensions() {
  const d = shell.getDevice();
  dimensionsEl.textContent = `${d.width} × ${d.height}`;
}

function updatePlatform() {
  const platform = shell.getDevice().platform || 'web';
  inspector.setPlatform(platform);
  catalog.setPlatform(platform);
}

deviceSelect.addEventListener('change', () => {
  shell.setDevice(deviceSelect.value);
  navigator_.setSafeAreaCSS(shell.getSafeAreaCSS());
  updateDimensions();
  updatePlatform();
  const iframe = shell.getIframe();
  if (iframe && iframe.contentDocument) {
    inspector.attach(iframe, shell.getOverlayContainer());
  }
});

// --- Toolbar toggles ---
function toggleGrid() {
  state.gridVisible = !state.gridVisible;
  shell.setGridVisible(state.gridVisible);
  gridToggle.classList.toggle('active', state.gridVisible);
}

function toggleSpacing() {
  state.spacingVisible = !state.spacingVisible;
  inspector.setSpacingEnabled(state.spacingVisible);
  spacingToggle.classList.toggle('active', state.spacingVisible);
}

function toggleInspector() {
  state.inspectorVisible = !state.inspectorVisible;
  inspectorEl.classList.toggle('collapsed', !state.inspectorVisible);
  inspectorToggle.classList.toggle('active', state.inspectorVisible);
}

function toggleNavigator() {
  state.navigatorVisible = !state.navigatorVisible;
  navigatorEl.classList.toggle('collapsed', !state.navigatorVisible);
  navToggle.classList.toggle('active', state.navigatorVisible);
}

function toggleTheme() {
  const isLight = document.documentElement.classList.toggle('uf-light');
  themeToggle.classList.toggle('active', isLight);
  localStorage.setItem('uf-theme', isLight ? 'light' : 'dark');
}

// Restore saved theme
if (localStorage.getItem('uf-theme') === 'light') {
  document.documentElement.classList.add('uf-light');
  themeToggle.classList.add('active');
}

gridToggle.addEventListener('click', toggleGrid);
spacingToggle.addEventListener('click', toggleSpacing);
inspectorToggle.addEventListener('click', toggleInspector);
navToggle.addEventListener('click', toggleNavigator);
themeToggle.addEventListener('click', toggleTheme);

inspectorToggle.classList.add('active');

// --- Copy for Claude ---
copyClaudeBtn.addEventListener('click', () => {
  const description = inspector.generateScreenDescription();
  if (!description) {
    showToast('No screen loaded');
    return;
  }
  window.navigator.clipboard.writeText(description).then(() => {
    showToast('Screen description copied!');
  }).catch(() => {
    showToast('Copy failed');
  });
});

// --- Keyboard shortcuts ---
document.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;

  switch (e.key.toLowerCase()) {
    case 'i':
      toggleInspector();
      break;
    case 'g':
      toggleGrid();
      break;
    case 's':
      if (!e.metaKey && !e.ctrlKey) {
        toggleSpacing();
      }
      break;
    case 'n':
      toggleNavigator();
      break;
    case 't':
      toggleTheme();
      break;
    case 'd':
      // Toggle design system catalog view
      if (catalog.getManifest()) {
        state.viewMode === 'designsystem' ? switchToDeviceView() : switchToCatalogView();
        // Also update navigator tab state
        if (state.viewMode === 'device' && navigator_.activeIndex >= 0) {
          navigator_.select(navigator_.activeIndex);
        }
      }
      break;
    case 'escape':
      inspector.deselect();
      break;
  }
});

// --- Initialize ---
async function init() {
  shell.init();
  updateDimensions();
  updatePlatform();

  const params = new URLSearchParams(window.location.search);
  const projectName = params.get('project') || 'demo';

  try {
    const manifest = await navigator_.loadProject(`projects/${projectName}/project.json`);
    projectNameEl.textContent = manifest.name || '';

    // Inject safe-area CSS for current device into thumbnails
    navigator_.setSafeAreaCSS(shell.getSafeAreaCSS());

    // Load design system if declared
    if (manifest.designSystem) {
      const dsUrl = navigator_.getAssetUrl(manifest.designSystem);
      await catalog.load(dsUrl);
      navigator_.enableDesignSystemTab(catalog.getSections());
      catalog.setScreens(manifest.screens, navigator_.projectBasePath);

      // Build TokenMap from DS manifest (JSON = source of truth)
      const tokenMap = new TokenMap();
      tokenMap.loadFromManifest(catalog.getManifest());
      inspector.setTokenMap(tokenMap);
      catalog.setTokenMap(tokenMap);
      shell.setTokenCSS(tokenMap.getCSS());
      navigator_.setTokenCSS(tokenMap.getCSS());

      // Reload current screen so token CSS gets injected
      // (the first screen loaded before the TokenMap was ready)
      if (state.currentScreen) {
        shell.loadScreen(navigator_.getScreenUrl(state.currentScreen));
      }
    }
  } catch (err) {
    console.warn(`No project manifest found at projects/${projectName}/project.json:`, err.message);
    projectNameEl.textContent = 'No project loaded';
  }
}

init();
