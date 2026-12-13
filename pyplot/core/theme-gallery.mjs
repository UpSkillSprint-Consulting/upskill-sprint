import { createPlotlyThemeTemplate } from './plotly-theme-adapter.mjs';
import { DEFAULT_THEME_ID, getPalette, getTheme, listPalettes, listThemes } from './theme-catalog.mjs';
import { createSavedThemeStore } from './saved-themes.mjs';

const plotlyUrl = new URL('../../vendor/plotly-basic-3.3.1.min.js', import.meta.url);
let rendererRequest;

export function loadPlotly(document) {
  if (!rendererRequest) {
    rendererRequest = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = plotlyUrl.href;
      script.onload = () => {
        const plotly = document.defaultView.Plotly;
        if (plotly?.react && plotly?.purge) resolve(plotly);
        else {
          script.remove();
          reject(new Error('Plotly is unavailable'));
        }
      };
      script.onerror = () => {
        script.remove();
        reject(new Error('Plotly could not be loaded'));
      };
      document.head.append(script);
    }).catch(error => {
      rendererRequest = undefined;
      throw error;
    });
  }
  return rendererRequest;
}

function sampleTraces() {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'];
  return [
    { type: 'scatter', mode: 'lines+markers', name: 'Line A', x: months, y: [11, 15, 13, 18, 16, 21] },
    { type: 'scatter', mode: 'lines+markers', name: 'Line B', x: months, y: [9, 11, 16, 12, 17, 18] },
  ];
}

export function createThemeGallery(root, {
  loadRenderer = () => loadPlotly(root.ownerDocument),
  savedThemes = createSavedThemeStore(() => root.ownerDocument.defaultView.indexedDB.open('pyplot-saved-themes', 1)),
} = {}) {
  const document = root.ownerDocument;
  const presets = root.querySelector('#pp-theme-presets');
  const plot = root.querySelector('#pp-theme-preview-plot');
  const status = root.querySelector('#pp-theme-preview-status');
  const retry = root.querySelector('#pp-theme-preview-retry');
  const form = root.querySelector('#pp-theme-overrides');
  const fields = Array.from(form.querySelectorAll('input, select'));
  const fieldError = root.querySelector('#pp-theme-override-error');
  const palette = form.elements.namedItem('paletteId');
  const customForm = root.querySelector('#pp-custom-themes');
  const customFields = customForm.querySelector('fieldset');
  const customName = customForm.elements.namedItem('themeName');
  const savedSelect = customForm.elements.namedItem('savedTheme');
  const customStatus = root.querySelector('#pp-custom-theme-status');
  const applyTheme = root.querySelector('#pp-load-custom-theme');
  const overrides = {};
  let ready = false;
  let selected = DEFAULT_THEME_ID;
  let revision = 0;
  let active;
  let customSession;

  for (const entry of listPalettes('categorical')) {
    const option = document.createElement('option');
    option.value = entry.id;
    option.textContent = entry.name;
    palette.append(option);
  }

  function updatePlaceholders() {
    const theme = getTheme(selected);
    form.elements.namedItem('plotColor').placeholder = theme.colors.plot;
    form.elements.namedItem('textColor').placeholder = theme.colors.text;
    form.elements.namedItem('fontSize').placeholder = theme.typography.size;
    form.elements.namedItem('lineWidth').placeholder = theme.marks.lineWidth;
    form.elements.namedItem('markerSize').placeholder = theme.marks.markerSize;
  }

  function resetOverrides() {
    const changed = Object.keys(overrides).length > 0;
    for (const field of fields) {
      field.value = '';
      field.removeAttribute('aria-invalid');
      field.removeAttribute('aria-describedby');
      delete overrides[field.name];
    }
    fieldError.hidden = true;
    fieldError.textContent = '';
    if (changed) revision++;
  }

  function listOptions(themes, selectedKey = '') {
    savedSelect.options.length = 1;
    for (const theme of themes) {
      const option = document.createElement('option');
      option.value = theme.key;
      option.textContent = theme.name;
      savedSelect.append(option);
    }
    savedSelect.value = selectedKey;
    applyTheme.disabled = !savedSelect.value;
  }

  async function loadSavedThemes() {
    const current = customSession;
    if (!current || current.busy) return;
    current.busy = customFields.disabled = true;
    try {
      current.themes = await savedThemes.list(current.owner);
      if (current === customSession) {
        listOptions(current.themes, savedSelect.value);
        customStatus.textContent = '';
      }
    } catch {
      if (current === customSession) customStatus.textContent = 'Saved themes could not be read in this browser.';
    } finally {
      current.busy = false;
      if (current === customSession) customFields.disabled = false;
    }
  }

  customForm.addEventListener('submit', async event => {
    event.preventDefault();
    const current = customSession;
    if (!current || current.busy || !root.open) return;
    if (!fieldError.hidden) {
      customStatus.textContent = 'Fix the highlighted chart formatting before saving.';
      return;
    }
    if (!customName.value.trim()) {
      customStatus.textContent = 'Enter a theme name.';
      return;
    }
    const name = customName.value;
    current.busy = customFields.disabled = true;
    try {
      const theme = await savedThemes.save(current.owner, name, selected, { ...overrides }, () => current === customSession);
      if (current !== customSession) return;
      current.themes.push(theme);
      listOptions(current.themes, theme.key);
      customName.value = '';
      customStatus.textContent = 'Saved ' + theme.name + ' in this browser.';
    } catch (error) {
      if (current === customSession) customStatus.textContent = error?.name === 'ConstraintError'
        ? 'A custom theme already uses that name. Choose another name.'
        : 'The theme could not be saved in this browser.';
    } finally {
      current.busy = false;
      if (current === customSession) customFields.disabled = false;
    }
  });

  savedSelect.addEventListener('change', () => { applyTheme.disabled = !savedSelect.value; });
  applyTheme.addEventListener('click', () => {
    if (!customSession || customSession.busy || !root.open) return;
    const theme = customSession.themes.find(item => item.key === savedSelect.value);
    if (!theme) return;
    selected = theme.presetId;
    presets.querySelector('input[value="' + selected + '"]').checked = true;
    resetOverrides();
    Object.assign(overrides, theme.overrides);
    for (const field of fields) field.value = overrides[field.name] ?? '';
    updatePlaceholders();
    revision++;
    updatePreview();
    customStatus.textContent = 'Applied ' + theme.name + '.';
  });

  for (const theme of listThemes()) {
    const label = document.createElement('label');
    const radio = document.createElement('input');
    const name = document.createElement('span');
    const swatches = document.createElement('span');
    label.className = 'pp-theme-option';
    radio.type = 'radio';
    radio.name = 'pp-theme-preset';
    radio.value = theme.id;
    radio.checked = theme.id === DEFAULT_THEME_ID;
    name.textContent = theme.name;
    swatches.className = 'pp-theme-swatches';
    swatches.setAttribute('aria-hidden', 'true');
    for (const color of getPalette(theme.paletteIds.categorical).colors.slice(0, 4)) {
      const swatch = document.createElement('span');
      swatch.style.backgroundColor = color;
      swatches.append(swatch);
    }
    label.append(radio, name, swatches);
    presets.append(label);
  }

  function clearPreview() {
    const previous = active;
    active = undefined;
    if (previous) {
      previous.host.remove();
      if (!previous.rendering) previous.renderer?.purge(previous.host);
    }
    status.textContent = '';
    retry.hidden = true;
  }

  async function render(view) {
    view.rendering = true;
    retry.hidden = true;
    status.textContent = 'Loading chart preview…';
    try {
      view.renderer ??= await loadRenderer();
      while (view === active && view.rendered !== revision) {
        const requestedRevision = revision;
        const theme = getTheme(selected);
        await view.renderer.react(view.host, sampleTraces(), {
          template: createPlotlyThemeTemplate(theme.id, overrides),
          title: { text: theme.name, x: 0.08 },
          height: 260,
          margin: { l: 44, r: 16, t: 52, b: 54 },
          legend: { orientation: 'h', x: 0, y: -0.19 },
          dragmode: false,
        }, { responsive: true, displayModeBar: false, scrollZoom: false, doubleClick: false });
        view.rendered = requestedRevision;
      }
      if (view === active) status.textContent = getTheme(selected).name + ' preview ready.';
    } catch {
      if (view === active) {
        view.rendered = undefined;
        status.textContent = 'The chart preview could not load.';
        retry.hidden = false;
      }
    } finally {
      view.rendering = false;
      if (view !== active) view.renderer?.purge(view.host);
    }
  }

  function updatePreview() {
    if (!ready || !root.open) {
      clearPreview();
      return;
    }
    if (!active) {
      const host = document.createElement('div');
      host.className = 'pp-theme-plot';
      plot.append(host);
      active = { host };
    }
    if (!active.rendering && active.rendered !== revision) void render(active);
  }

  presets.addEventListener('change', event => {
    if (!ready || !root.open || !event.target.checked || !getTheme(event.target.value)) return;
    selected = event.target.value;
    updatePlaceholders();
    revision++;
    updatePreview();
  });
  form.addEventListener('submit', event => event.preventDefault());
  form.addEventListener('input', event => {
    const field = event.target;
    if (!ready || !root.open || !fields.includes(field)) return;
    const valid = field.validity.valid;
    if (valid) {
      field.removeAttribute('aria-invalid');
      field.removeAttribute('aria-describedby');
    } else {
      field.setAttribute('aria-invalid', 'true');
      field.setAttribute('aria-describedby', fieldError.id);
    }
    const hasInvalidField = fields.some(input => input.hasAttribute('aria-invalid'));
    fieldError.hidden = !hasInvalidField;
    fieldError.textContent = hasInvalidField
      ? 'Use #RRGGBB for colors and numbers within the labeled ranges. The chart keeps each last valid value.'
      : '';
    if (!valid) return;
    const value = field.value === '' ? undefined : field.type === 'number' ? field.valueAsNumber : field.value;
    if (overrides[field.name] === value) return;
    if (value === undefined) delete overrides[field.name];
    else overrides[field.name] = value;
    revision++;
    updatePreview();
  });
  form.addEventListener('reset', event => {
    event.preventDefault();
    if (!ready || !root.open) return;
    resetOverrides();
    updatePreview();
  });
  updatePlaceholders();
  root.addEventListener('toggle', () => {
    updatePreview();
    if (root.open) void loadSavedThemes();
  });
  retry.addEventListener('click', updatePreview);

  return {
    show(state, owner) {
      const authorized = state === 'ready';
      root.hidden = !authorized;
      if (ready && (!authorized || (customSession && customSession.owner !== owner))) {
        root.open = false;
        selected = DEFAULT_THEME_ID;
        presets.querySelector('input[value="' + DEFAULT_THEME_ID + '"]').checked = true;
        resetOverrides();
        updatePlaceholders();
      }
      ready = authorized;
      if (!authorized || !owner || customSession?.owner !== owner) {
        customSession = authorized && owner ? { owner, themes: [] } : undefined;
        customForm.hidden = !customSession;
        customFields.disabled = false;
        customName.value = '';
        customStatus.textContent = '';
        listOptions([]);
        if (root.open) void loadSavedThemes();
      }
      updatePreview();
    },
  };
}
