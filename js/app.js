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

let currentProjectId = null;

// --- URL Hash Persistence ---
function getHashParams() {
  const hash = location.hash.slice(1);
  return Object.fromEntries(new URLSearchParams(hash));
}

function setHashParams(params) {
  history.replaceState(null, '', '#' + new URLSearchParams(params).toString());
}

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
  if (!e.target.closest) return;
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
  if (!e.target.closest) return;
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
    inspector.setScreen(screen);
    const url = navigator_.getScreenUrl(screen);
    shell.loadScreen(url);
    if (currentProjectId) {
      setHashParams({ project: currentProjectId, screen: index });
    }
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

// --- Project Picker ---
const pickerEl = $('#uf-project-picker');
const pickerGrid = $('#uf-picker-grid');
const mainEl = $('main.uf-main');
const topbar = $('header.uf-topbar');
const logoEl = $('.uf-logo');

function showPicker() {
  pickerEl.hidden = false;
  mainEl.hidden = true;
  topbar.hidden = true;
  currentProjectId = null;
  history.replaceState(null, '', location.pathname + location.search);
}

function hidePicker() {
  pickerEl.hidden = true;
  mainEl.hidden = false;
  topbar.hidden = false;
}

// Click on Unfigma logo → return to project picker
logoEl.style.cursor = 'pointer';
logoEl.addEventListener('click', () => {
  showPicker();
  renderPicker();
});

/**
 * Discover projects by fetching the `projects/` directory listing
 * from the HTTP server and parsing subdirectory names from the HTML.
 * Then try to load `project.json` from each discovered subdirectory.
 */
async function discoverProjects() {
  const res = await fetch('projects/');
  const html = await res.text();

  // Parse directory listing: look for links to subdirectories (trailing slash)
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const links = [...doc.querySelectorAll('a')];

  const dirs = links
    .map(a => a.getAttribute('href'))
    .filter(href => href && href.endsWith('/') && href !== '../' && href !== './')
    .map(href => href.replace(/\/$/, '')); // strip trailing slash

  // Try to load project.json from each directory
  const projects = [];
  await Promise.all(dirs.map(async (dir) => {
    try {
      const manifestRes = await fetch(`projects/${dir}/project.json`);
      if (!manifestRes.ok) return;
      const manifest = await manifestRes.json();
      projects.push({ id: dir, manifest, basePath: `projects/${dir}/` });
    } catch (_) { /* not a valid project, skip */ }
  }));

  // Sort alphabetically by name for stable ordering
  projects.sort((a, b) => (a.manifest.name || a.id).localeCompare(b.manifest.name || b.id));
  return projects;
}

async function renderPicker() {
  pickerGrid.innerHTML = '';
  try {
    const projects = await discoverProjects();

    if (projects.length === 0) {
      pickerGrid.innerHTML = '<p style="color: var(--uf-text-muted)">No projects found in <code>projects/</code></p>';
      return;
    }

    for (const { id, manifest, basePath } of projects) {
      const card = document.createElement('div');
      card.className = 'uf-picker-card';
      card.addEventListener('click', () => openProject(id));

      // Thumbnail: render first screen in a scaled iframe
      const thumb = document.createElement('div');
      thumb.className = 'uf-picker-card-thumb';

      if (manifest.screens && manifest.screens.length > 0) {
        const iframe = document.createElement('iframe');
        const iframeW = 390;
        const iframeH = 844;
        const thumbW = 240;
        const scale = thumbW / iframeW;
        iframe.width = iframeW;
        iframe.height = iframeH;
        iframe.style.transform = `scale(${scale})`;
        iframe.setAttribute('tabindex', '-1');
        iframe.setAttribute('loading', 'lazy');
        iframe.src = basePath + manifest.screens[0].file;

        // Inject token CSS once loaded
        if (manifest.designSystem) {
          const dsPath = basePath + manifest.designSystem;
          iframe.addEventListener('load', async () => {
            try {
              const dsRes = await fetch(dsPath);
              const dsManifest = await dsRes.json();
              const tm = new TokenMap();
              tm.loadFromManifest(dsManifest);
              const style = iframe.contentDocument.createElement('style');
              style.id = 'uf-injected-tokens';
              style.textContent = tm.getCSS();
              iframe.contentDocument.head.appendChild(style);
            } catch (_) { /* ignore token errors */ }
          });
        }

        thumb.appendChild(iframe);
      }

      const info = document.createElement('div');
      info.className = 'uf-picker-card-info';
      info.innerHTML = `
        <div class="uf-picker-card-name">${manifest.name || id}</div>
        <div class="uf-picker-card-meta">${manifest.screens ? manifest.screens.length : 0} screens</div>
      `;

      card.appendChild(thumb);
      card.appendChild(info);
      pickerGrid.appendChild(card);
    }
  } catch (err) {
    console.warn('Failed to discover projects:', err.message);
    pickerGrid.innerHTML = '<p style="color: var(--uf-text-muted)">Could not scan projects folder</p>';
  }
}

// --- Load a project by ID ---
async function openProject(projectId, initialScreen) {
  hidePicker();
  currentProjectId = projectId;
  shell.init();
  updateDimensions();
  updatePlatform();

  try {
    const manifest = await navigator_.loadProject(`projects/${projectId}/project.json`);
    projectNameEl.textContent = manifest.name || '';

    // Restore screen from parameter or default to 0
    if (initialScreen != null && initialScreen > 0 && initialScreen < (manifest.screens?.length || 0)) {
      navigator_.select(initialScreen);
    }

    // Update hash to reflect current state
    setHashParams({ project: projectId, screen: navigator_.activeIndex });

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
    console.warn(`No project manifest found at projects/${projectId}/project.json:`, err.message);
    projectNameEl.textContent = 'No project loaded';
  }
}

// --- Initialize ---
async function init() {
  // Check URL hash first (persisted navigation state)
  const hashParams = getHashParams();
  if (hashParams.project) {
    const screenIndex = hashParams.screen != null ? parseInt(hashParams.screen, 10) : undefined;
    openProject(hashParams.project, screenIndex);
    return;
  }

  // Fallback: check query param
  const params = new URLSearchParams(window.location.search);
  const projectParam = params.get('project');

  if (projectParam) {
    openProject(projectParam);
  } else {
    showPicker();
    renderPicker();
  }
}

init();
