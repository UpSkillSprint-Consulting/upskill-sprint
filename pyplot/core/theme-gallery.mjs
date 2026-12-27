import { createPlotlyThemeTemplate } from './plotly-theme-adapter.mjs';
import { LIGHT_STANDARD_ID } from './page-colors.mjs';
import { DEFAULT_THEME_ID, getPalette, getTheme, listPalettes, listThemes } from './theme-catalog.mjs';
import { decodeTheme,encodeTheme,MAX_THEME_FILE_BYTES } from './theme-exchange.mjs';
import { createSavedThemeStore } from './saved-themes.mjs';

import { createChartSizingView } from './chart-sizing-view.mjs';
import { fusionToolbar } from './scatter-fusion-render.mjs';
import { loadPlotly } from './plotly-renderer.mjs';
export { loadPlotly } from './plotly-renderer.mjs';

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
  const favorite=root.querySelector('#pp-theme-favorite'),favoritesOnly=root.querySelector('#pp-theme-show-favorites');
  const noFavorites=root.querySelector('#pp-theme-no-favorites');
  const exportTheme=root.querySelector('#pp-theme-export'),importTheme=root.querySelector('#pp-theme-import');
  const print=root.querySelector('#pp-theme-print'),printData=root.querySelector('#pp-theme-print-data');
  const browser=document.defaultView;
  const clearPrint=()=>document.body.classList.remove('pp-print-theme');
  if(print)browser.addEventListener('afterprint',clearPrint);
  // The same corner handle and size controls as a result chart. The chosen size lasts until the page closes.
  let chartSize = null;
  const place = document.createComment('Chart preview');
  plot.before(place);
  const sizing = createChartSizingView(document, plot, (_id, size) => { chartSize = size; }, { label: 'Resize chart preview' });
  place.replaceWith(sizing.viewport);
  status.after(sizing.controls);
  sizing.load(null);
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

  function updateFavorites() {
    if(!favorite)return;
    const selectedFavorites=customSession?.favorites;
    favorite.disabled=!selectedFavorites||customSession.busy;
    favorite.setAttribute('aria-pressed',String(selectedFavorites?.has(selected)??false));
    favoritesOnly.disabled=!selectedFavorites;
    noFavorites.hidden=!favoritesOnly.checked||Boolean(selectedFavorites?.size);
    for(const radio of presets.querySelectorAll('input[type="radio"]')){
      radio.parentElement.hidden=favoritesOnly.checked&&!selectedFavorites?.has(radio.value);
    }
  }

  function updatePlaceholders() {
    const theme = getTheme(selected);
    form.elements.namedItem('plotColor').placeholder = theme.colors.plot;
    form.elements.namedItem('textColor').placeholder = theme.colors.text;
    form.elements.namedItem('fontSize').placeholder = theme.typography.size;
    form.elements.namedItem('lineWidth').placeholder = theme.marks.lineWidth;
    form.elements.namedItem('markerSize').placeholder = theme.marks.markerSize;
    updateFavorites();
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
      const [themes,favorites]=await Promise.all([
        savedThemes.list(current.owner),
        savedThemes.favorites?.(current.owner)??[],
      ]);
      current.themes=themes;
      current.favorites=new Set(favorites);
      if (current === customSession) {
        listOptions(current.themes, savedSelect.value);
        customStatus.textContent = '';
      }
    } catch {
      if (current === customSession) customStatus.textContent = 'Saved themes could not be read in this browser.';
    } finally {
      current.busy = false;
      if (current === customSession) {customFields.disabled=false;updateFavorites();}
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
      if (current === customSession) {customFields.disabled=false;updateFavorites();}
    }
  });

  favorite?.addEventListener('click',async()=>{
    const current=customSession,preset=selected;
    if(!current?.favorites||current.busy||!root.open||!savedThemes.setFavorite)return;
    const add=!current.favorites.has(preset);
    current.busy=customFields.disabled=true;
    try{
      await savedThemes.setFavorite(current.owner,preset,add,()=>current===customSession);
      if(current!==customSession)return;
      if(add)current.favorites.add(preset);else current.favorites.delete(preset);
      customStatus.textContent=add?'Preset added to favorites.':'Preset removed from favorites.';
    }catch{
      if(current===customSession)customStatus.textContent='Favorites could not be updated in this browser.';
    }finally{
      current.busy=false;
      if(current===customSession){customFields.disabled=false;updateFavorites();}
    }
  });
  favoritesOnly?.addEventListener('change',updateFavorites);
  exportTheme?.addEventListener('click',()=>{
    if(!customSession||customSession.busy||!root.open||!fieldError.hidden)return;
    const json=encodeTheme({name:getTheme(selected).name,presetId:selected,overrides});
    const url=browser.URL.createObjectURL(new browser.Blob([json],{type:'application/json'}));
    const link=document.createElement('a');link.href=url;link.download='pyplot-theme.json';
    document.body.append(link);link.click();link.remove();
    browser.setTimeout(()=>browser.URL.revokeObjectURL(url),1000);
    customStatus.textContent='Theme formatting exported.';
  });
  importTheme?.addEventListener('change',async()=>{
    const current=customSession,file=importTheme.files?.[0],ticket=revision;
    importTheme.value='';
    if(!current||current.busy||!root.open||!file)return;
    if(file.size>MAX_THEME_FILE_BYTES){customStatus.textContent='Theme files are limited to 8 KiB.';return;}
    current.busy=customFields.disabled=true;
    try{
      const theme=decodeTheme(await file.text());
      if(current!==customSession||!root.open||ticket!==revision)return;
      applyFormatting(theme);
      customName.value=theme.name;
      customStatus.textContent='Imported formatting applied. Use Save as custom theme to keep it.';
    }catch{
      if(current===customSession)customStatus.textContent='Theme file rejected. Choose a supported PyPlot theme JSON file.';
    }finally{
      current.busy=false;
      if(current===customSession){customFields.disabled=false;updateFavorites();}
    }
  });

  savedSelect.addEventListener('change', () => { applyTheme.disabled = !savedSelect.value; });
  applyTheme.addEventListener('click', () => {
    if (!customSession || customSession.busy || !root.open) return;
    const theme = customSession.themes.find(item => item.key === savedSelect.value);
    if (!theme) return;
    applyFormatting(theme);
    customStatus.textContent = 'Applied ' + theme.name + '.';
  });
  function applyFormatting(theme){
    if(favoritesOnly)favoritesOnly.checked=false;
    selected = theme.presetId;
    presets.querySelector('input[value="' + selected + '"]').checked = true;
    resetOverrides();
    Object.assign(overrides, theme.overrides);
    for (const field of fields) field.value = overrides[field.name] ?? '';
    updatePlaceholders();
    revision++;
    updatePreview();
  }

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
    if(print)print.disabled=true;
    clearPrint();
    const previous = active;
    active = undefined;
    if (previous) {
      sizing.load(null);
      previous.resize?.disconnect();
      previous.host.remove();
      if (!previous.rendering) previous.renderer?.purge(previous.host);
    }
    status.textContent = '';
    retry.hidden = true;
  }

  async function render(view) {
    view.rendering = true;
    retry.hidden = true;
    if (view.rendered === undefined) status.textContent = 'Loading chart preview…';
    if(print)print.disabled=true;
    try {
      view.renderer ??= await loadRenderer();
      while (view === active && view.rendered !== revision) {
        const requestedRevision = revision;
        const theme = getTheme(selected);
        await view.renderer.react(view.host, sampleTraces(), {
          template: createPlotlyThemeTemplate(theme.id === DEFAULT_THEME_ID ? LIGHT_STANDARD_ID : theme.id, overrides),
          title: { text: theme.name, x: 0.08 },
          // The chart fills its frame, which grows and shrinks with the window.
          width: view.host.clientWidth || undefined,
          height: view.host.clientHeight || 260,
          margin: { l: 44, r: 16, t: 52, b: 54 },
          legend: { orientation: 'h', x: 0, y: -0.19 },
          dragmode: 'zoom',
          hovermode: 'closest',
          // A zoom stays while the theme or the size changes.
          uirevision: 'preview',
        }, { ...fusionToolbar(true), displayModeBar: true, responsive: false });
        view.rendered = requestedRevision;
      }
      if (view === active) {
        status.textContent=getTheme(selected).name+' preview ready.';
        if(print)print.disabled=false;
      }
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
      host.dataset.ppChartFrame = '';
      plot.append(host);
      active = { host };
      sizing.load('theme-preview', chartSize);
      const view = active;
      if (browser.ResizeObserver) {
        let size = '';
        view.resize = new browser.ResizeObserver(() => {
          const next = host.clientWidth + 'x' + host.clientHeight;
          if (view !== active || !host.clientWidth || next === size) return;
          const first = !size;
          size = next;
          if (first && !view.rendering && view.rendered === undefined) return;
          revision++;
          updatePreview();
        });
        view.resize.observe(host);
      }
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
  print?.addEventListener('click',()=>{
    if(!ready||!root.open||!active||print.disabled)return;
    document.body.classList.add('pp-print-theme');
    try{browser.print();}catch{clearPrint();status.textContent='The browser could not open its print dialog.';}
  });
  if(printData){
    const chartData=sampleTraces();
    const title=document.createElement('h2');title.textContent='PyPlot theme preview';
    const table=document.createElement('table');
    const caption=table.createCaption();caption.textContent='Synthetic monthly output';
    const header=table.createTHead().insertRow();
    for(const label of ['Month',...chartData.map(trace=>trace.name)]){
      const th=document.createElement('th');th.scope='col';th.textContent=label;header.append(th);
    }
    const body=table.createTBody();
    chartData[0].x.forEach((month,index)=>{
      const row=body.insertRow();
      for(const value of [month,...chartData.map(trace=>trace.y[index])])row.insertCell().textContent=value;
    });
    printData.append(title,table);printData.hidden=false;
  }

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
        if(favoritesOnly)favoritesOnly.checked=false;
        if(importTheme)importTheme.value='';
        customStatus.textContent = '';
        updateFavorites();
        listOptions([]);
        if (root.open) void loadSavedThemes();
      }
      updatePreview();
    },
  };
}
