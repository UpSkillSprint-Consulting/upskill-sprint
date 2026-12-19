import {createApplicationDialog} from './application-dialog.mjs';
import {APPLICATION_COMMANDS, PLOT_COMMANDS, PLOT_FAMILIES} from './application-commands.mjs';
import {createApplicationIcon} from './application-icons.mjs';
import {createToolWindowManager} from './tool-windows.mjs';
import {WORKSHEET_TAB_COLORS} from './worksheet-tab-colors.mjs';

const menuNames = ['File', 'Edit', 'Data', 'Calc', 'Stat', 'Graph', 'View', 'Tools', 'Assistant', 'Help'];
const toolbar = [
  ['file.new', 'New', 'new'], ['file.workspaces', 'Open', 'open'],
  ['file.save', 'Save', 'save'], ['file.import', 'Import', 'import'],
  ['stat.profile', 'Stat', 'stat'],
  ['stat.doe'], ['stat.control'], ['stat.capability'], ['stat.regression'],
  ['stat.configure', 'Analysis'],
];
const tools = [
  'pp-workspace-persistence', 'pp-dataset-manager', 'pyplot-import-wizard',
  'pp-statistical-profile', 'pp-transformation', 'pp-variable-selector',
  'pp-analysis-data', 'pp-theme-gallery', 'pp-scatterplot', 'pp-boxplot', 'pp-violin', 'pp-boxviolin', 'pp-density', 'pp-ecdf', 'pp-probability', 'pp-ecdf-probability', 'pp-bar-chart',
  'pp-correlation-heatmap','pp-scatter-matrix',
];

export function createApplicationShell(document) {
  const byId = id => document.getElementById(id);
  const member = byId('pyplot-member');
  const workspaceNav = member.querySelector('nav[aria-label="PyPlot workspace"]');
  const commandsById = new Map(APPLICATION_COMMANDS.map(command => [command.id, command]));
  const menuOverrides = {'data.transform': 'Calc', 'data.prepare-analysis': 'Stat', 'data.select-variables': 'Stat'};
  let onLayoutChange=()=>{},onResultVisibility=()=>{},restoringLayout=false;
  let commands, selectedView, currentDataset = null, ready = false;
  const entries = new Map(), worksheetTabColors = new Map();
  const buttons = [], menus = [];
  function node(tag, label, className) {
    const element = document.createElement(tag);
    if (label) element.textContent = label;
    if (className) element.className = className;
    return element;
  }
  function button(label, activate) {
    const element = node('button', label);
    element.type = 'button';
    element.addEventListener('click', activate);
    return element;
  }
  function commandButton(id, label, icon) {
    const command = commandsById.get(id);
    const trigger = button(label ?? command.label, () => {
      const menu = trigger.closest('details.pp-shell-menu');
      if (menu) {
        menu.open = false;
        menu.querySelector('summary').focus();
      }
      if (id === 'stat.configure') analysisTrigger = menu?.querySelector('summary') ?? trigger;
      void commands.execute(id);
    });
    if (icon ?? command.icon) trigger.prepend(createApplicationIcon(document, icon ?? command.icon));
    buttons.push({id, trigger});
    return trigger;
  }
  function disclosure(label, entries, {icon, buttonStyle = false} = {}) {
    const menu = node('details', null, 'pp-shell-menu');
    const summary = node('summary', label);
    if (buttonStyle) menu.classList.add('pp-plot-menu');
    if (icon) summary.prepend(createApplicationIcon(document, icon));
    const group = node('div', null, 'pp-shell-menu-items');
    group.append(...entries);
    menu.append(summary, group);
    menus.push(menu);
    menu.addEventListener('toggle', () => {
      if (menu.open) {
        for (const other of menus) if (other !== menu) other.open = false;
      } else if (menu.classList.contains('pp-chart-picker')) {
        for (const family of group.querySelectorAll('details[open]')) family.open = false;
      }
    });
    menu.addEventListener('keydown', event => {
      if (event.defaultPrevented || event.key !== 'Escape' || !menu.open) return;
      event.preventDefault();
      menu.open = false;
      summary.focus();
    });
    return menu;
  }

  function plotMenu(label, {buttonStyle = false, scatterLink} = {}) {
    const families = PLOT_FAMILIES.map(({label: familyName, icon, charts, planned}) => {
      const family = node('details', null, 'pp-chart-family');
      const summary = node('summary', familyName);
      summary.prepend(createApplicationIcon(document, icon));
      const entries = node('div', null, 'pp-chart-family-items');
      for (const id of charts) {
        if (id === 'graph.create' && scatterLink) entries.append(scatterLink);
        else entries.append(commandButton(id));
      }
      for (const chart of planned) {
        const item = node('span', chart, 'pp-chart-planned');
        item.append(node('span', 'Planned'));
        entries.append(item);
      }
      family.append(summary, entries);
      family.addEventListener('toggle', () => {
        if (family.open) for (const other of families) if (other !== family) other.open = false;
      });
      family.addEventListener('keydown', event => {
        if (event.key !== 'Escape' || !family.open) return;
        event.preventDefault();
        family.open = false;
        summary.focus();
      });
      return family;
    });
    const menu = disclosure(label, families, {icon: buttonStyle ? 'graph' : undefined, buttonStyle});
    menu.classList.add('pp-chart-picker');
    return menu;
  }

  function updateCapabilities() {
    if (!commands || !ready) return;
    for (const {id, trigger} of buttons) {
      const {enabled, reason} = commands.capability(id);
      if (trigger.disabled === enabled) trigger.disabled = !enabled;
      if (enabled) {
        trigger.removeAttribute('title');
        trigger.removeAttribute('aria-description');
      } else {
        trigger.title = reason;
        trigger.setAttribute('aria-description', reason);
      }
    }
  }

  const chrome = node('header', null, 'pp-shell-chrome');
  const root = member.closest('main');
  const originalIntro = member.querySelectorAll(':scope > h2, :scope > p:not([id])');
  for (const part of originalIntro) part.hidden = true;
  const title = node('h1', 'PyPlot');
  const project = node('span');
  const titleBar = node('div', null, 'pp-shell-titlebar');
  titleBar.append(title, project);
  const navToggle = button('Project navigator', () => toggle(navigator, navToggle));
  const resultsToggle = button('Results', () => toggle(top, resultsToggle));
  const worksheetToggle = button('Worksheet', () => toggle(worksheet, worksheetToggle));
  titleBar.append(navToggle, resultsToggle, worksheetToggle);

  workspaceNav.className = 'pp-shell-menubar';
  const originalLinks = [...workspaceNav.querySelectorAll('a')];
  for (const name of menuNames) {
    if (name === 'Graph') {
      const scatterLink = originalLinks.find(link => link.hash === '#pp-scatterplot');
      scatterLink?.prepend(createApplicationIcon(document, 'scatterplot'));
      workspaceNav.append(plotMenu(name, {scatterLink}));
      continue;
    }
    const category = APPLICATION_COMMANDS.filter(command => (menuOverrides[command.id] ?? command.category) === name);
    if (!category.length) continue;
    const entries = category.map(command => {
      const link = command.key && originalLinks.find(item => item.hash === '#' + command.target);
      if (!link) return commandButton(command.id);
      if (command.id === 'view.explorer') link.textContent = 'Worksheet';
      return link;
    });
    workspaceNav.append(disclosure(name, entries));
  }
  workspaceNav.addEventListener('click', event => {
    const menu = event.target.closest('a')?.closest('.pp-shell-menu');
    if (menu && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
      menu.open = false;
      menu.querySelector('summary').focus();
    }
  });
  document.addEventListener('click', event => {
    for (const menu of menus) if (menu.open && !menu.contains(event.target)) menu.open = false;
  });
  const toolbarElement = node('div', null, 'pp-shell-toolbar');
  toolbarElement.setAttribute('role', 'group');
  toolbarElement.setAttribute('aria-label', 'Workspace and analysis commands');
  for (const args of toolbar) {
    if (args[0] === 'stat.profile') {
      const plots = PLOT_COMMANDS.map(({id}) => commandButton(id));
      toolbarElement.append(disclosure('Graph', plots, {icon: 'graph', buttonStyle: true}));
    }
    toolbarElement.append(commandButton(...args));
  }
  chrome.append(titleBar, workspaceNav, toolbarElement);

  const split = node('div', null, 'pp-shell-split');
  const navigator = node('aside', null, 'pp-shell-navigator');
  navigator.id = 'pp-project-navigator';
  navigator.setAttribute('aria-label', 'Project navigator');
  const worksheetHeading = node('summary', 'Worksheets (0)');
  const emptyWorksheets = node('p', 'No worksheets');
  const worksheetList = node('ul');
  const analyses = node('p', 'No confirmed configuration');
  const analysisList = node('ul');
  const analysisEntries = new Map();
  const analysisHeading = node('summary', 'Analyses (0)');
  function group(heading, content, open = false) {
    const disclosure = node('details');
    disclosure.open = open;
    disclosure.append(heading, ...content);
    return disclosure;
  }
  const resultNavigator=node('div',null,'pp-result-navigator');
  const graphNavigator=node('div',null,'pp-result-navigator');
  navigator.append(node('h2', 'Project'), commandButton('file.workspaces', 'Workspace settings'),
    group(worksheetHeading, [emptyWorksheets, worksheetList], true),
    group(analysisHeading, [analyses, analysisList], true),
    group(node('summary', 'Graphs'), [graphNavigator]),
    group(node('summary', 'Reports'), [resultNavigator], true));
  const work = node('div', null, 'pp-shell-work');
  // The plot area stays docked above the worksheet and shows output only;
  // menu tools open as floating windows over both (owner request 2026-12-14).
  const top = node('section', null, 'pp-shell-results');
  top.id = 'pp-results-pane';
  top.setAttribute('aria-label', 'Results');
  top.tabIndex = -1;
  const resultHeader = node('div', null, 'pp-shell-pane-heading');
  const closeTool = button('Close result', () => {
    selectView(null);
    (welcome.querySelector('button:not(:disabled)') ?? worksheetToggle).focus();
  });
  // Tool windows float over the workspace (owner request 2026-12-14).
  const windowControls = node('div', null, 'pp-tool-window-controls');
  const cascadeWindows = button('Cascade windows', () => toolWindows.cascade());
  const closeWindows = button('Close all windows', () => {
    worksheetToggle.focus();
    toolWindows.closeAll();
  });
  windowControls.append(cascadeWindows, closeWindows);
  windowControls.hidden = true;
  resultHeader.append(node('h2', 'Results'), closeTool);
  const welcome = node('div', null, 'pp-shell-welcome');
  const welcomeTitle = node('h3', 'PyPlot');
  welcomeTitle.prepend(createApplicationIcon(document, 'graph'));
  const newProject = commandButton('file.new', 'New project');
  newProject.classList.add('pp-shell-new-project');
  const quickImportButton = node('button', 'Quick Import', 'pp-shell-quick-import');
  quickImportButton.type = 'button';
  quickImportButton.hidden = true;
  quickImportButton.prepend(createApplicationIcon(document, 'quick-import'));
  welcome.append(welcomeTitle, node('p', 'Data to Insight'),
    commandButton('file.workspaces', 'Open project'), commandButton('file.import', 'Import data'), quickImportButton,
    plotMenu('Create Graph', {buttonStyle: true}), commandButton('stat.configure', 'Statistical analysis'),
    newProject);
  const resultHost=node('div',null,'pp-shell-tool pp-result-workspace');
  resultHost.hidden=true;
  top.append(resultHeader, welcome,resultHost);

  const selector = byId('pp-variable-selector');
  const windowLayer = node('div', null, 'pp-tool-window-layer');
  const toolWindows = createToolWindowManager({
    document, layer: windowLayer,
    onFocusFallback: focusResultFallback,
    onChange: () => { windowControls.hidden = !toolWindows?.openWindows().length; },
  });
  for (const id of tools) {
    const host = node('div', null, 'pp-shell-tool');
    host.hidden = true;
    host.append(byId(id));
    toolWindows.register(host);
  }

  const configure = button('Open analysis dialog', () => {
    if (analysisDialog.isOpen()) return;
    startAnalysis();
    analysisDialog.show(analysisTrigger || configure);
  });
  configure.id = 'pp-open-analysis';
  selector.prepend(configure);
  let analysisTrigger, cancelAnalysis = () => {}, startAnalysis = () => {}, editAnalysis = () => {};
  const analysisDialog = createApplicationDialog({
    document, panel: selector, labelId: 'vs-title',
    onCancel: () => cancelAnalysis(),
    onReturn: () => configure.focus(),
  });
  // The modal analysis dialog must not live inside a (possibly hidden) tool window.
  const analysisDialogElement = selector.nextElementSibling;

  const worksheet = node('section', null, 'pp-shell-worksheet');
  worksheet.id = 'pp-worksheet-pane';
  worksheet.setAttribute('aria-labelledby', 'pp-worksheet-label');
  const worksheetLabel = node('h2', 'Worksheet', 'pp-shell-pane-heading');
  worksheetLabel.id = 'pp-worksheet-label';
  const tabs = node('div', null, 'pp-shell-tabs');
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-label', 'Worksheets');
  const explorer = byId('pp-explorer');
  const gridScroll = byId('pe-scroll');
  const worksheetData = byId('pe-work');
  const worksheetTools = node('div');
  worksheetTools.id = 'pp-worksheet-tools';
  worksheetTools.append(...worksheetData.children);
  worksheetData.append(gridScroll, byId('pe-cell'), byId('pe-edit'), worksheetTools);
  explorer.prepend(worksheetData);
  explorer.setAttribute('role', 'tabpanel');
  const worksheetHeader = node('div', null, 'pp-shell-pane-heading pp-worksheet-pane-heading');
  const addWorksheet = commandButton('file.import', 'Add worksheet');
  const worksheetToolsToggle = button('Hide worksheet tools', () => setWorksheetToolsExpanded(worksheetTools.hidden));
  worksheetToolsToggle.setAttribute('aria-controls', worksheetTools.id);
  worksheetToolsToggle.setAttribute('aria-expanded', 'true');
  worksheetToolsToggle.hidden = true;
  function setWorksheetToolsExpanded(expand) {
    if (!expand && worksheetTools.contains(document.activeElement)) worksheetToolsToggle.focus();
    worksheetTools.hidden = !expand;
    worksheetToolsToggle.textContent = expand ? 'Hide worksheet tools' : 'Show worksheet tools';
    worksheetToolsToggle.setAttribute('aria-expanded', String(expand));
  }
  worksheetLabel.className = '';
  const tabColorLabel = node('label', null, 'pp-worksheet-tab-color-control');
  const tabColorCaption = node('span', 'Tab color');
  tabColorCaption.id = 'pp-worksheet-tab-color-label';
  const tabColor = node('select');
  tabColor.setAttribute('aria-labelledby', tabColorCaption.id);
  const Option = document.defaultView.Option;
  tabColor.append(new Option('Default (blue)', ''), ...WORKSHEET_TAB_COLORS.map(({id,label}) => new Option(label, id)));
  tabColorLabel.append(tabColorCaption, tabColor);
  tabColorLabel.hidden = true;
  tabColor.addEventListener('change', () => {
    const id = currentDataset?.id;
    if (!ready || !entries.has(id) || (worksheetTabColors.get(id) ?? '') === tabColor.value) return;
    if (tabColor.value) worksheetTabColors.set(id, tabColor.value);
    else worksheetTabColors.delete(id);
    syncWorksheetColor(id);
    if (!restoringLayout) onLayoutChange();
  });
  worksheetHeader.append(worksheetLabel, byId('pe-pin'), tabColorLabel, worksheetToolsToggle, windowControls, addWorksheet);
  worksheet.append(worksheetHeader, tabs, explorer);

  function createSplitter({label, controls, min, max, value, axis, container, property}) {
    const separator = node('div', null, 'pp-shell-divider');
    separator.tabIndex = 0;
    separator.setAttribute('role', 'separator');
    separator.setAttribute('aria-label', label);
    separator.setAttribute('aria-orientation', axis === 'x' ? 'vertical' : 'horizontal');
    separator.setAttribute('aria-controls', controls);
    separator.setAttribute('aria-valuemin', min);
    separator.setAttribute('aria-valuemax', max);
    const update = next => {
      const previous=value;
      value = Math.max(min, Math.min(max, Math.round(next)));
      container.style.setProperty(property, value + '%');
      separator.setAttribute('aria-valuenow', value);
      if(previous!==value&&!restoringLayout)onLayoutChange();
    };
    update(value);
    const arrows = axis === 'x' ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown'];
    separator.addEventListener('keydown', event => {
      const index = arrows.indexOf(event.key);
      if (index === -1 && event.key !== 'Home' && event.key !== 'End') return;
      event.preventDefault();
      update(event.key === 'Home' ? min : event.key === 'End' ? max : value + (index === 0 ? -2 : 2));
    });
    function drag(event) {
      const bounds = container.getBoundingClientRect();
      const fraction = axis === 'x' ? (event.clientX - bounds.left) / bounds.width :
        (event.clientY - bounds.top) / bounds.height;
      update(fraction * 100);
    }
    separator.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      separator.setPointerCapture(event.pointerId);
      drag(event);
    });
    separator.addEventListener('pointermove', event => {
      if (separator.hasPointerCapture(event.pointerId)) drag(event);
    });
    separator.setSize=update;
    return separator;
  }
  const navDivider = createSplitter({label: 'Project navigator width', controls: navigator.id,
    axis: 'x', min: 14, max: 38, value: 17, container: split, property: '--pp-navigator-width'});
  const worksheetDivider = createSplitter({label: 'Results pane height', controls: worksheet.id,
    axis: 'y', min: 30, max: 74, value: 62, container: work, property: '--pp-results-height'});
  work.append(top, worksheetDivider, worksheet);
  split.append(navigator, navDivider, work, windowLayer);

  const status = node('footer', null, 'pp-shell-status');
  const statusText = node('span', 'Ready');
  const dimensions = node('span');
  const connection = node('details');
  connection.append(node('summary', 'Connection'), byId('pyplot-test-workspace'), byId('pyplot-workspace-status'));
  status.append(statusText, byId('pp-command-status'), byId('pp-operation-panel'), dimensions, connection);
  member.append(chrome, split, status, analysisDialogElement);

  for (const [pane, toggleButton] of [[navigator, navToggle], [top, resultsToggle], [worksheet, worksheetToggle]]) {
    toggleButton.setAttribute('aria-controls', pane.id);
    toggleButton.setAttribute('aria-expanded', 'true');
  }
  function setPaneVisibility(pane, trigger, expand) {
    if (!expand && pane.contains(document.activeElement)) trigger.focus();
    pane.hidden = !expand;
    trigger.setAttribute('aria-expanded', String(expand));
  }
  function toggle(pane, trigger, expand = pane.hidden) {
    if (pane.hidden !== expand) return;
    setPaneVisibility(pane, trigger, expand);
    if (pane === navigator) {
      split.classList.toggle('pp-pane-collapsed', navigator.hidden);
      navDivider.hidden = navigator.hidden;
    } else {
      if (top.hidden && worksheet.hidden) {
        if (pane === top) setPaneVisibility(worksheet, worksheetToggle, true);
        else setPaneVisibility(top, resultsToggle, true);
      }
      work.classList.toggle('pp-worksheet-only', top.hidden);
      work.classList.toggle('pp-pane-collapsed', top.hidden || worksheet.hidden);
      worksheetDivider.hidden = top.hidden || worksheet.hidden;
      if (selectedView === resultHost) onResultVisibility(!top.hidden);
    }
    if (!restoringLayout) onLayoutChange();
  }
  function focusResultFallback() {
    (top.hidden ? resultsToggle : welcome.querySelector('button:not(:disabled)') ?? resultsToggle).focus();
  }
  function selectView(host) {
    const previouslyShowing=selectedView===resultHost;
    if(selectedView&&selectedView!==host){
      const gallery=selectedView.querySelector('#pp-theme-gallery');
      if(gallery)gallery.open=false;
    }
    if (selectedView) selectedView.hidden = true;
    selectedView = host;
    if (host) {
      host.hidden = false;
      top.scrollTop = 0;
    }
    welcome.hidden = Boolean(host);
    closeTool.hidden = !host;
    if(previouslyShowing||host===resultHost)onResultVisibility(host===resultHost&&!top.hidden);
  }
  selectView(null);

  function reveal(target, title) {
    if (analysisDialog.isOpen() && !selector.contains(target)) analysisDialog.dismiss({cancel: true, restoreFocus: false});
    if (worksheet.contains(target)) {
      toggle(worksheet, worksheetToggle, true);
      if (worksheetTools.contains(target)) setWorksheetToolsExpanded(true);
      return;
    }
    const host = target.closest('.pp-shell-tool');
    if (host === resultHost) {
      toggle(top, resultsToggle, true);
      selectView(host);
    }
    // Configure analysis opens the modal dialog; it does not also open the panel's window.
    else if (host && target !== configure) toolWindows.open(host, {trigger: document.activeElement, title});
    const connectionPanel = target.closest('.pp-shell-status details');
    if (connectionPanel) connectionPanel.open = true;
  }
  function pickDataset(id) {
    if (!ready || !entries.has(id)) return;
    const entry = entries.get(id);
    chooseDataset(id, currentDataset?.id === id ? currentDataset.version : entry.version);
  }
  let chooseDataset = () => {};
  function syncTabColor(id, tab) {
    const color = WORKSHEET_TAB_COLORS.find(option => option.id === worksheetTabColors.get(id));
    if (color) {
      tab.dataset.tabColor = color.id;
      tab.style.setProperty('--pp-worksheet-tab-color', color.fill);
    } else {
      delete tab.dataset.tabColor;
      tab.style.removeProperty('--pp-worksheet-tab-color');
    }
  }
  function linkNavigatorColor(id, item) {
    item.dataset.worksheetSource = id;
    syncTabColor(id, item);
  }
  function syncNavigatorColors(id) {
    for (const item of navigator.querySelectorAll('[data-worksheet-source]')) {
      if (id === undefined || item.dataset.worksheetSource === id) syncTabColor(item.dataset.worksheetSource, item);
    }
  }
  function syncWorksheetColor(id) {
    syncTabColor(id, entries.get(id).tab);
    syncNavigatorColors(id);
  }
  function syncTabColorControl() {
    const id = currentDataset?.id;
    tabColorLabel.hidden = !entries.has(id);
    tabColor.value = worksheetTabColors.get(id) ?? '';
  }
  function setDatasets(workspace) {
    const datasets = workspace?.datasets ?? [];
    currentDataset = workspace?.active ?? null;
    const names = new Map();
    for (const dataset of datasets) names.set(dataset.name, (names.get(dataset.name) ?? 0) + 1);
    for (const dataset of datasets) {
      let entry = entries.get(dataset.id);
      if (!entry) {
        const row = node('li');
        const item = button(dataset.name, () => pickDataset(dataset.id));
        const tab = button(dataset.name, () => pickDataset(dataset.id));
        tab.id = 'pp-worksheet-tab-' + dataset.id;
        tab.dataset.id = dataset.id;
        tab.setAttribute('role', 'tab');
        tab.setAttribute('aria-controls', explorer.id);
        row.append(item);
        worksheetList.append(row);
        tabs.append(tab);
        entry = {row, item, tab};
        entries.set(dataset.id, entry);
      }
      entry.version = dataset.version;
      const label = dataset.name + (names.get(dataset.name) > 1 ? ' · ' + dataset.id.slice(0, 8) : '');
      entry.item.textContent = entry.tab.textContent = label;
      const active = currentDataset?.id === dataset.id;
      entry.tab.setAttribute('aria-selected', String(active));
      entry.tab.tabIndex = active || (!currentDataset && dataset === datasets[0]) ? 0 : -1;
      syncTabColor(dataset.id, entry.tab);
      linkNavigatorColor(dataset.id, entry.item);
      if (active) {
        entry.item.setAttribute('aria-current', 'true');
        explorer.setAttribute('aria-labelledby', entry.tab.id);
        entry.tab.title = label + ' · Version ' + currentDataset.version;
      } else {
        entry.item.removeAttribute('aria-current');
        entry.tab.title = label;
      }
    }
    const ids = new Set(datasets.map(dataset => dataset.id));
    for (const [id, entry] of entries) {
      if (ids.has(id)) continue;
      const restoreFocus = entry.row.contains(document.activeElement) || entry.tab === document.activeElement;
      entry.row.remove();
      entry.tab.remove();
      entries.delete(id);
      worksheetTabColors.delete(id);
      syncNavigatorColors(id);
      if (restoreFocus) (entries.get(currentDataset?.id)?.tab ?? navToggle).focus();
    }
    if (!entries.has(currentDataset?.id)) explorer.setAttribute('aria-labelledby', 'pp-explorer-title');
    emptyWorksheets.hidden = Boolean(datasets.length);
    worksheetHeading.textContent = 'Worksheets (' + datasets.length + ')';
    tabs.hidden = !datasets.length;
    syncTabColorControl();
    const active = datasets.find(dataset => dataset.id === currentDataset?.id);
    worksheetToolsToggle.hidden = !active;
    dimensions.textContent = active && Number.isInteger(active.rowCount) ?
      active.rowCount.toLocaleString() + ' rows × ' + active.columnCount.toLocaleString() + ' columns' : '';
    updateCapabilities();
  }
  tabs.addEventListener('keydown', event => {
    const items = [...tabs.children];
    const from = items.indexOf(event.target);
    if (from < 0) return;
    const offsets = {ArrowLeft: (from + items.length - 1) % items.length, ArrowRight: (from + 1) % items.length, Home: 0, End: items.length - 1};
    if (!Object.hasOwn(offsets, event.key)) return;
    event.preventDefault();
    items[offsets[event.key]].focus();
  });

  const workspaceName = byId('wp-name');
  function setName(name) { project.textContent = name.trim() || 'Untitled workspace'; }
  function setAnalysis(configurations = []) {
    const remaining = new Set();
    for (const [index, configuration] of configurations.entries()) {
      const {id,label} = configuration;
      remaining.add(id);
      let row = analysisEntries.get(id);
      if (!row) {
        row = node('li');
        const trigger = button('', () => {
          if (!ready || analysisDialog.isOpen()) return;
          analysisDialog.show(trigger);
          editAnalysis(id);
        });
        trigger.dataset.analysisId = id;
        row.append(trigger);
        analysisList.append(row);
        analysisEntries.set(id,row);
      }
      row.firstElementChild.textContent = (index+1) + '. ' + label;
      linkNavigatorColor(configuration.specification?.datasetPin?.datasetId ?? '', row.firstElementChild);
    }
    for (const [id,row] of analysisEntries) {
      if (remaining.has(id)) continue;
      if (row.contains(document.activeElement)) analysisHeading.focus();
      row.remove();
      analysisEntries.delete(id);
    }
    analysisHeading.textContent = 'Analyses (' + configurations.length + ')';
    analyses.hidden = configurations.length > 0;
  }
  setName(workspaceName.value);
  const observer = new document.defaultView.MutationObserver(updateCapabilities);
  observer.observe(member, {subtree: true, attributes: true, attributeFilter: ['hidden', 'inert', 'disabled', 'aria-disabled']});
  return Object.freeze({
    quickImportSurface:{target:top,toolbar:resultHeader,welcomeButton:quickImportButton},
    resultSurface:{root:resultHost,navigator:resultNavigator,graphNavigator,linkNavigatorColor,reveal(show=true,{expand=true}={}){
      if(show){
        if(expand)toggle(top,resultsToggle,true);
        selectView(resultHost);
      }
      else if(selectedView===resultHost)selectView(null);
    },
    connect({visible,changed}){onResultVisibility=visible;onLayoutChange=changed;},
    focusFallback:focusResultFallback,
    captureLayout(){
      const tabColors = [...worksheetTabColors].filter(([id]) => entries.has(id)).map(([datasetId, color]) => ({datasetId, color}));
      return {navigator:Number(navDivider.getAttribute('aria-valuenow')),
      results:Number(worksheetDivider.getAttribute('aria-valuenow')),navigatorCollapsed:navigator.hidden,worksheetCollapsed:worksheet.hidden,
      ...(top.hidden?{resultsCollapsed:true}:{}),...(tabColors.length?{worksheetTabColors:tabColors}:{})};
    },
    restoreLayout(layout){
      restoringLayout=true;
      navDivider.setSize(layout?.navigator??17);worksheetDivider.setSize(layout?.results??62);
      toggle(navigator,navToggle,!layout?.navigatorCollapsed);toggle(worksheet,worksheetToggle,!layout?.worksheetCollapsed);
      toggle(top,resultsToggle,!layout?.resultsCollapsed);
      worksheetTabColors.clear();
      for (const {datasetId, color} of layout?.worksheetTabColors ?? []) worksheetTabColors.set(datasetId, color);
      for (const [id, {tab}] of entries) syncTabColor(id, tab);
      syncNavigatorColors();
      syncTabColorControl();
      restoringLayout=false;
    }},
    attach(registry, selectDataset, cancelConfiguration, newConfiguration = () => {}, openConfiguration = () => {}) {
      commands = registry;
      chooseDataset = selectDataset;
      cancelAnalysis = cancelConfiguration;
      startAnalysis = newConfiguration;
      editAnalysis = openConfiguration;
    },
    closeAnalysis(restoreFocus = true) { analysisDialog.dismiss({restoreFocus}); },
    windows: toolWindows,
    reveal,
    canReveal(target) {
      for (let element = target; element && element !== member; element = element.parentElement) {
        if (element.hidden && element !== worksheet && element !== worksheetTools &&
            element !== top && !element.classList.contains('pp-shell-tool')) return false;
      }
      return true;
    },
    setDatasets,
    setName,
    setSaveState(label) { statusText.textContent = label || 'Ready'; },
    setAnalysis,
    show(state) {
      ready = state === 'ready';
      root.classList.toggle('pp-shell-ready', ready);
      if (!ready) {
        analysisDialog.dismiss({restoreFocus: false});
        toolWindows.closeAll({restoreFocus: false});
        worksheetTabColors.clear();
        setDatasets(null);
        setWorksheetToolsExpanded(true);
        setAnalysis();
        selectView(null);
        for (const menu of menus) menu.open = false;
      }
      updateCapabilities();
    },
  });
}
