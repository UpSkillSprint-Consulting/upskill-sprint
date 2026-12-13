import { createPlotlyThemeTemplate } from './plotly-theme-adapter.mjs';
import { DEFAULT_THEME_ID, getPalette, getTheme, listThemes } from './theme-catalog.mjs';

const plotlyUrl = new URL('../../vendor/plotly-basic-3.3.1.min.js', import.meta.url);
let rendererRequest;

function loadPlotly(document) {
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

export function createThemeGallery(root, { loadRenderer = () => loadPlotly(root.ownerDocument) } = {}) {
  const document = root.ownerDocument;
  const presets = root.querySelector('#pp-theme-presets');
  const plot = root.querySelector('#pp-theme-preview-plot');
  const status = root.querySelector('#pp-theme-preview-status');
  const retry = root.querySelector('#pp-theme-preview-retry');
  let ready = false;
  let selected = DEFAULT_THEME_ID;
  let active;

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
      while (view === active && view.rendered !== selected) {
        const id = selected;
        const theme = getTheme(id);
        await view.renderer.react(view.host, sampleTraces(), {
          template: createPlotlyThemeTemplate(id),
          title: { text: theme.name, x: 0.08 },
          height: 260,
          margin: { l: 44, r: 16, t: 52, b: 54 },
          legend: { orientation: 'h', x: 0, y: -0.19 },
          dragmode: false,
        }, { responsive: true, displayModeBar: false, scrollZoom: false, doubleClick: false });
        view.rendered = id;
      }
      if (view === active) status.textContent = getTheme(view.rendered).name + ' preview ready.';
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
    if (!active.rendering && active.rendered !== selected) void render(active);
  }

  presets.addEventListener('change', event => {
    if (!ready || !root.open || !event.target.checked || !getTheme(event.target.value)) return;
    selected = event.target.value;
    updatePreview();
  });
  root.addEventListener('toggle', updatePreview);
  retry.addEventListener('click', updatePreview);

  return {
    show(state) {
      const authorized = state === 'ready';
      root.hidden = !authorized;
      if (ready && !authorized) {
        root.open = false;
        selected = DEFAULT_THEME_ID;
        presets.querySelector('input[value="' + DEFAULT_THEME_ID + '"]').checked = true;
      }
      ready = authorized;
      updatePreview();
    },
  };
}
