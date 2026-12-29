import {createTabOwner} from './tab-owner.mjs';
import {createToolFinder} from './tool-finder.mjs';
import {createBlankWorksheet} from './blank-worksheet.mjs';
import {WORKSHEET_SETTINGS,worksheetSettings} from './worksheet-settings.mjs';
import {createApplicationDialog} from './application-dialog.mjs';
import {APPLICATION_COMMANDS, CONTROL_CHART_GROUPS, PLOT_COMMANDS, PLOT_FAMILIES} from './application-commands.mjs';
import {createApplicationIcon} from './application-icons.mjs';
import {createToolWindowManager} from './tool-windows.mjs';
import {addSettingsSidebar} from './settings-sidebar.mjs';
import {WORKSHEET_TAB_COLORS,tabTextColor} from './worksheet-tab-colors.mjs';
import {createSheetTabMenu,editTabName} from './sheet-tab-menu.mjs';

const menuNames = ['File', 'Edit', 'Data', 'Calc', 'Stat', 'Graph', 'View', 'Tools', 'Assistant', 'Help'];
const toolbar = [
  ['file.new', 'New', 'new'], ['file.workspaces', 'Open', 'open'],
  ['file.save', 'Save', 'save'], ['edit.undo'], ['edit.redo'], ['file.import', 'Import', 'import'],
  ['stat.profile'], ['stat.capability', 'Capability'],
];
// These keep their labels when the other toolbar buttons shrink to icons.
const labelledToolbarCommands = new Set(['Import', 'Graph', 'Stat', 'DOE', 'Capability']);
const tools = [
  'pp-doe-design','pp-doe-define-factorial','pp-doe-experiment','pp-doe-factorial','pp-doe-foldover','pp-doe-axial','pp-doe-mixture-design','pp-doe-mixture','pp-doe-taguchi-design','pp-doe-taguchi','pp-doe-optimal','pp-doe-optimizer',
  'pp-workspace-persistence', 'pp-dataset-manager', 'pyplot-import-wizard',
  'pp-statistical-profile', 'pp-transformation', 'pp-variable-selector',
  'pp-analysis-data', 'pp-theme-gallery', 'pp-scatterplot', 'pp-boxplot', 'pp-violin', 'pp-boxviolin', 'pp-density', 'pp-ecdf', 'pp-probability', 'pp-ecdf-probability', 'pp-bar-chart', 'pp-tornado', 'pp-time-series', 'pp-pareto', 'pp-scatter-3d',
  'pp-correlation-heatmap','pp-correlation-bubble-matrix','pp-scatter-matrix','pp-generalized-scatter-matrix','pp-i-mr','pp-xbar-r','pp-xbar-s','pp-median-r','pp-run-chart','pp-c-chart','pp-u-chart','pp-p-chart','pp-np-chart','pp-capability','pp-one-way-anova','pp-two-way-anova','pp-one-sample-t','pp-two-sample-t','pp-paired-t','pp-quantile-model','pp-quantile-saved-model','pp-raincloud','pp-probability-distributions','pp-distribution-fit-comparison','pp-box-histogram',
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
  const chartIds = new Set(PLOT_COMMANDS.map(({id})=>id));
  let recentCharts=[],favoriteCharts=new Set(),refreshChartList=()=>{};
  function rememberChart(id) {
    if(!ready||!chartIds.has(id))return;
    recentCharts=[id,...recentCharts.filter(item=>item!==id)].slice(0,8);
  }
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
      let owner = menu;
      while (owner) {
        owner.open = false;
        owner.querySelector('summary').focus();
        owner = owner.parentElement.closest('details.pp-shell-menu');
      }
      if (id === 'stat.configure') analysisTrigger = menu?.querySelector('summary') ?? trigger;
      void commands.execute(id);
    });
    if (icon ?? command.icon) trigger.prepend(createApplicationIcon(document, icon ?? command.icon));
    buttons.push({id, trigger});
    return trigger;
  }
  // Opening a window can move the toolbar under a mouse that stays still. Only a mouse that moved is hovering.
  let pointer = null;
  document.addEventListener('pointermove', event => { pointer = {x: event.clientX, y: event.clientY}; }, {capture: true, passive: true});
  function menuNavigation(menu, panel, open, {position = false, family = false} = {}) {
    const summary = menu.firstElementChild;
    const view=document.defaultView;
    let enterTimer, leaveTimer, pickedAt = -Infinity;
    const clear = () => { clearTimeout(enterTimer); clearTimeout(leaveTimer); };
    menu.addEventListener('pointerenter', event => {
      if (event.pointerType !== 'mouse' || !ready) return;
      clear();
      // The layout moves under a still pointer when a command opens a window. That is not a new hover.
      if (Date.now() - pickedAt < 500 || pointer && pointer.x === event.clientX && pointer.y === event.clientY) return;
      if (!menu.open) enterTimer = setTimeout(() => { if (ready) open(); }, 120);
    });
    menu.addEventListener('pointerleave', event => {
      if (event.pointerType !== 'mouse') return;
      clear();
      leaveTimer = setTimeout(() => {
        if (!panel.contains(document.activeElement)) menu.open = false;
      }, 240);
    });
    summary.addEventListener('pointerdown', clear);
    // A chosen command has already closed the menu by the time its click arrives here.
    menu.addEventListener('click', event => {
      if (menu.open || summary.contains(event.target)) return;
      clear();
      pickedAt = Date.now();
    });
    function placePanel() {
      if (!menu.open) return;
      if(menu.parentElement.closest('.pp-toolbar-more'))return;
      const flyout = family && view.matchMedia?.('(hover: hover) and (min-width: 900px) and (min-height: 480px)').matches;
      if (!position && !flyout) return;
      const width = document.documentElement.clientWidth;
      const height = view.innerHeight;
      if (!width || !height) return;
      menu.classList.remove('pp-family-flip');
      panel.style.translate = '';
      panel.style.maxHeight = '';
      if (flyout && panel.getBoundingClientRect().right > width - 8) menu.classList.add('pp-family-flip');
      const anchor = summary.getBoundingClientRect();
      const rect = panel.getBoundingClientRect();
      const above = !flyout && rect.bottom > height - 8 && anchor.top > height - anchor.bottom;
      const space = flyout ? height - 16 : above ? anchor.top - 8 : height - anchor.bottom - 8;
      panel.style.maxHeight = Math.max(1,Math.min(rect.height,space)) + 'px';
      const measured = panel.getBoundingClientRect();
      const x = Math.max(8 - measured.left, Math.min(0,width - measured.right - 8));
      const top = above ? anchor.top - measured.height : Math.max(8,Math.min(measured.top,height - measured.height - 8));
      panel.style.translate = `${x}px ${top - measured.top}px`;
    }
    menu.addEventListener('toggle', placePanel);
    if (position) panel.addEventListener('toggle', placePanel, true);
    menu.addEventListener('focusout', event => {
      if(event.relatedTarget&&!menu.contains(event.relatedTarget))menu.open=false;
    });
    view.addEventListener('resize', placePanel);
    view.addEventListener('scroll', placePanel, {passive:true});
    menu.addEventListener('keydown', event => {
      if (event.key === 'Escape') clear();
      if (event.defaultPrevented || event.target.closest('details') !== menu || event.target.matches('input, select')) return;
      const key = event.key;
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key)) return;
      const items = [...panel.querySelectorAll(':scope > :is(button:not(:disabled), a, input, select), :scope > details > summary, :scope > .pp-toolbar-group > button:not(:disabled), :scope > .pp-toolbar-group > details > summary')]
        .filter(item => !item.closest('[hidden]'));
      if (!items.length) return;
      event.preventDefault();
      open();
      const index = items.indexOf(event.target);
      const next = key === 'Home' ? 0 : key === 'End' ? items.length - 1 :
        key === 'ArrowDown' ? (index + 1) % items.length : (index <= 0 ? items.length - 1 : index - 1);
      items[next].focus();
    });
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
    menuNavigation(menu, group, () => {
      for (const other of menus) {
        if (other !== menu && !other.contains(menu) && !menu.contains(other) &&
            !other.lastElementChild.contains(document.activeElement)) other.open = false;
      }
      if (!menus.some(other => other !== menu && !other.contains(menu) && !menu.contains(other) &&
          other.open && other.lastElementChild.contains(document.activeElement))) menu.open = true;
    }, {position:true});
    menu.addEventListener('toggle', () => {
      if (menu.open) {
        for (const other of menus) if (other !== menu && !other.contains(menu) && !menu.contains(other)) other.open = false;
      } else {
        for (const nested of group.querySelectorAll('details[open]')) nested.open = false;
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

  function menuFamily(label, icon, items) {
    const family = node('details', null, 'pp-chart-family');
    const summary = node('summary', label);
    summary.prepend(createApplicationIcon(document, icon));
    const entries = node('div', null, 'pp-chart-family-items');
    entries.append(...items);
    family.append(summary, entries);
    const siblings = () => [...family.parentElement.children].filter(item => item !== family && item.matches('.pp-chart-family[open]'));
    menuNavigation(family, entries, () => {
      if (!siblings().some(other => other.contains(document.activeElement))) family.open = true;
    }, {family:true});
    family.addEventListener('toggle', () => {
      if (family.open) for (const other of siblings()) other.open = false;
    });
    family.addEventListener('keydown', event => {
      if (event.defaultPrevented) return;
      if (event.key === 'ArrowRight' && event.target === summary) {
        event.preventDefault();
        family.open = true;
        (entries.querySelector(':scope > button:not(:disabled), :scope > a, :scope > details > summary') ?? summary).focus();
        return;
      }
      if (!['Escape','ArrowLeft'].includes(event.key) || !family.open) return;
      event.preventDefault();
      family.open = false;
      summary.focus();
    });
    return family;
  }

  function plotMenu(label, {buttonStyle = false, scatterLink} = {}) {
    const families = PLOT_FAMILIES.map(({label: familyName, icon, charts}) => {
      const entries = charts.map(id => id === 'graph.create' && scatterLink ? scatterLink : commandButton(id));
      return menuFamily(familyName, icon, entries);
    });
    const menu = disclosure(label, families, {icon: buttonStyle ? 'graph' : undefined, buttonStyle});
    menu.classList.add('pp-chart-picker');
    return menu;
  }

  function statMenu(label, {buttonStyle = false, links = [], icon} = {}) {
    const commandEntry = id => {
      const {target, icon} = commandsById.get(id);
      const link = links.find(item => item.hash === '#' + target);
      if (!link) return commandButton(id);
      if (icon) link.prepend(createApplicationIcon(document, icon));
      return link;
    };
    const controlCharts = CONTROL_CHART_GROUPS.map(({label, ids}) =>
      menuFamily(label, 'control', ids.map(id => commandButton(id))));
    const menu = disclosure(label, [
      commandEntry('stat.profile'),
      menuFamily('Basic Statistics', 'stat', [commandButton('stat.one-sample-t'),commandButton('stat.two-sample-t'),commandButton('stat.paired-t')]),
      menuFamily('ANOVA', 'stat', [commandButton('stat.one-way-anova'),commandButton('stat.two-way-anova')]),
      menuFamily('DOE','doe',[commandButton('stat.doe'),commandButton('stat.doe-define-factorial'),commandButton('stat.doe-factorial'),commandButton('stat.doe-experiment'),commandButton('stat.doe-foldover'),commandButton('stat.doe-axial'),commandButton('stat.doe-mixture-design'),commandButton('stat.doe-mixture'),commandButton('stat.doe-taguchi-design'),commandButton('stat.doe-taguchi'),commandButton('stat.doe-optimal'),commandButton('stat.doe-optimizer')]),
      menuFamily('Control Charts', 'control', controlCharts),
      menuFamily('Quality Tools', 'control', [commandButton('stat.run-chart')]),
      commandButton('stat.capability'),
      menuFamily('Time Series','time-series',[commandButton('stat.time-series')]),
      menuFamily('Regression', 'regression', [
        commandButton('stat.regression', 'Simple Linear Regression'),
        commandButton('stat.quantile-regression'),
        commandButton('stat.quantile-saved-model'),
      ]),
      menuFamily('Analysis setup', 'stat', [
        commandButton('stat.configure'),
        commandEntry('data.select-variables'),
        commandEntry('data.prepare-analysis'),
      ]),
    ], {buttonStyle, icon});
    menu.classList.add('pp-stat-picker');
    return menu;
  }

  function updateCapabilities() {
    if (!commands || !ready) return;
    for (const {id, trigger} of buttons) {
      const {enabled, reason} = commands.capability(id);
      if (trigger.disabled === enabled) trigger.disabled = !enabled;
      if (enabled) {
        const command=commandsById.get(id);
        if (trigger.closest('.pp-chart-family-items') && !command.key) trigger.removeAttribute('title');
        else trigger.title = (command.hint ?? command.label) + (command.key ? ` (${command.key.toUpperCase()} when navigating commands)` : '');
        trigger.removeAttribute('aria-description');
      } else {
        trigger.title = reason;
        trigger.setAttribute('aria-description', reason);
      }
    }
    const format=byId('pp-format-active-result');
    const hasFormat=Boolean(format&&!format.closest('[hidden]'));
    if(formatCurrent.hidden===hasFormat){formatCurrent.hidden=!hasFormat;scheduleToolbarFit();}
  }

  const chrome = node('header', null, 'pp-shell-chrome');
  const root = member.closest('main');
  const originalIntro = member.querySelectorAll(':scope > h2, :scope > p:not([id])');
  for (const part of originalIntro) part.hidden = true;
  const title = node('h1', 'PyPlot');
  const project = node('span');
  const titleBar = node('div', null, 'pp-shell-titlebar');
  titleBar.append(title, project);
  const navToggle = button('Project navigator', () => paneButton(navigator, navToggle));
  const resultsToggle = button('Results', () => paneButton(top, resultsToggle));
  const worksheetToggle = button('Worksheet', () => paneButton(worksheet, worksheetToggle));
  const layouts = disclosure('Layout', [
    button('Standard', () => selectLayout(true,true,true)),
    button('Chart only', () => selectLayout(false,true,false)),
    button('Worksheet only', () => selectLayout(false,false,true)),
    button('Split view', () => selectLayout(false,true,true)),
  ], {buttonStyle:true});
  const toolFinder = createToolFinder({document, getTools: findableTools, createIcon: icon => createApplicationIcon(document, icon)});
  titleBar.append(toolFinder.root, layouts, navToggle, resultsToggle, worksheetToggle);
  document.addEventListener('keydown', event => {
    if (event.key.toLowerCase() !== 'k' || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.isComposing) return;
    // A modal dialog keeps the keyboard to itself.
    if (!ready || member.hidden || document.querySelector('dialog[open]')) return;
    event.preventDefault();
    toolFinder.focus();
  });
  // The path under each tool is where it sits in the menus.
  function menuPath(element) {
    const names = [];
    for (let menu = element?.closest('details'); menu; menu = menu.parentElement.closest('details')) names.unshift(menu.firstElementChild.textContent);
    return names.join(' › ');
  }
  function findableTools() {
    const listed = new Set(), tools = [];
    for (const command of APPLICATION_COMMANDS) {
      if (command.reason) continue;
      // The same tool can sit in two menus. One result is enough.
      const key = command.plotType ?? command.control ?? command.target;
      const entry = buttons.find(({id, trigger}) => id === command.id && workspaceNav.contains(trigger))?.trigger ??
        [...workspaceNav.querySelectorAll('a')].find(link => link.hash === '#' + command.target);
      if (!entry || listed.has(key)) continue;
      listed.add(key);
      const {enabled, reason} = commands?.capability(command.id) ?? {enabled: false, reason: 'Not available yet.'};
      tools.push({id: command.id, label: entry.textContent, path: menuPath(entry), icon: command.icon, reason: enabled ? null : reason, run() {
        if (command.id === 'stat.configure') analysisTrigger = toolFinder.root.firstElementChild;
        void commands.execute(command.id);
      }});
    }
    for (const entry of [quickMenu, pasteMenu]) if (!entry.hidden) tools.push({id: '', label: entry.textContent, path: 'File', icon: entry === pasteMenu ? 'paste' : 'quick-import', run: () => entry.click()});
    for (const entry of layouts.querySelectorAll('button')) tools.push({id: '', label: entry.textContent + ' layout', path: 'Layout', run: () => entry.click()});
    tools.push({id: '', label: 'Worksheet settings', path: 'View', run: openSheetSettings});
    return tools;
  }

  workspaceNav.className = 'pp-shell-menubar';
  const originalLinks = [...workspaceNav.querySelectorAll('a')];
  for (const name of menuNames) {
    if (name === 'Graph') {
      const scatterLink = originalLinks.find(link => link.hash === '#pp-scatterplot');
      scatterLink?.prepend(createApplicationIcon(document, 'scatterplot'));
      workspaceNav.append(plotMenu(name, {scatterLink}));
      continue;
    }
    if (name === 'Stat') {
      workspaceNav.append(statMenu(name, {links: originalLinks}));
      continue;
    }
    // A fixed reason marks a command that is not built yet. Leave it out, and its menu if nothing is left.
    const category = APPLICATION_COMMANDS.filter(command => !command.reason && (menuOverrides[command.id] ?? command.category) === name);
    if (!category.length) continue;
    const entries = category.flatMap(command => {
      const link = command.key && originalLinks.find(item => item.hash === '#' + command.target);
      if (!link) return commandButton(command.id);
      if (command.id === 'view.explorer') link.textContent = 'Worksheet';
      return link;
    });
    if (name === 'View') entries.push(button('Worksheet settings', event => {
      event.stopPropagation();
      event.currentTarget.closest('.pp-shell-menu').open = false;
      openSheetSettings();
    }));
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
  function quickImportTrigger(label='Quick Import',icon='quick-import'){
    const trigger=node('button',label,'pp-shell-quick-import');
    trigger.type='button';
    trigger.hidden=true;
    trigger.title=icon==='paste'?'Paste cells copied from Excel or another program':'Quick Import: load a file straight away with automatic settings';
    trigger.prepend(createApplicationIcon(document,icon));
    return trigger;
  }
  const quickToolbar=quickImportTrigger(),quickMenu=quickImportTrigger();
  const pasteMenu=quickImportTrigger('Paste data','paste'),pasteWelcome=quickImportTrigger('Paste data','paste');
  const formatCurrent=button('Format active chart',()=>{
    more.open=false;
    byId('pp-format-active-result')?.click();
  });
  formatCurrent.hidden=true;
  formatCurrent.prepend(createApplicationIcon(document,'format'));
  function toolbarGroup(primary,label,entries){
    const group=node('div',null,'pp-toolbar-group');
    const options=disclosure(label,entries,{buttonStyle:true});
    group.append(primary,options);
    return group;
  }
  for (const args of toolbar) {
    if (args[0] === 'file.import') {
      toolbarElement.append(toolbarGroup(commandButton('file.import','Import'),'Import options',
        [quickMenu,pasteMenu,commandButton('file.import')]),quickToolbar);
      continue;
    }
    if (args[0] === 'stat.profile') {
      const plots = new Map(PLOT_COMMANDS.map(({id}) => [id, commandButton(id)]));
      const search = node('input');
      search.type = 'search';
      search.placeholder = 'Find a chart';
      search.setAttribute('aria-label', 'Find a chart');
      const showCharts=node('select');
      showCharts.setAttribute('aria-label','Show charts');
      const Option=document.defaultView.Option;
      showCharts.append(new Option('All charts','all'),new Option('Recent charts','recent'),new Option('Favorites','favorites'));
      const favorites=node('details',null,'pp-chart-favorites');
      favorites.append(node('summary','Manage favorites'));
      for(const {id,label} of PLOT_COMMANDS){
        const row=node('label');
        const check=node('input');check.type='checkbox';check.value=id;
        check.addEventListener('change',()=>{
          if(check.checked)favoriteCharts.add(id);
          else favoriteCharts.delete(id);
          try{document.defaultView.localStorage.setItem('pyplot-chart-favorites',JSON.stringify([...favoriteCharts]));}catch{}
          refreshChartList();
        });
        row.append(check,document.createTextNode(label));favorites.append(row);
      }
      refreshChartList=()=>{
        const query = search.value.trim().toLowerCase();
        const order=showCharts.value==='recent'?[...recentCharts,...[...chartIds].filter(id=>!recentCharts.includes(id))]:chartIds;
        for(const id of order){
          const plot=plots.get(id);
          const inView=showCharts.value==='all'||(showCharts.value==='favorites'?favoriteCharts.has(id):recentCharts.includes(id));
          plot.hidden=!inView||!plot.textContent.toLowerCase().includes(query);
          if(!plot.hidden)favorites.before(plot);
        }
      };
      search.addEventListener('input',refreshChartList);
      showCharts.addEventListener('change',refreshChartList);
      const graph = disclosure('Graph', [search, showCharts, ...plots.values(), favorites], {icon:'graph',buttonStyle:true});
      graph.classList.add('pp-flat-chart-menu');
      graph.addEventListener('toggle', () => {
        if(graph.open){
          try{
            const stored=JSON.parse(document.defaultView.localStorage.getItem('pyplot-chart-favorites')??'[]');
            if(Array.isArray(stored))favoriteCharts=new Set(stored.filter(id=>chartIds.has(id)));
          }catch{}
          for(const check of favorites.querySelectorAll('input'))check.checked=favoriteCharts.has(check.value);
          refreshChartList();
          return;
        }
        search.value = '';
        showCharts.value='all';
        favorites.open=false;
        refreshChartList();
      });
      toolbarElement.append(graph);
      toolbarElement.append(statMenu('Stat', {buttonStyle:true, icon:'stat'}));
      toolbarElement.append(disclosure('DOE', [commandButton('stat.doe'), commandButton('stat.doe-define-factorial'), commandButton('stat.doe-factorial'), commandButton('stat.doe-experiment'), commandButton('stat.doe-foldover'), commandButton('stat.doe-axial'), commandButton('stat.doe-mixture-design'), commandButton('stat.doe-mixture'),commandButton('stat.doe-taguchi-design'),commandButton('stat.doe-taguchi'),commandButton('stat.doe-optimal'),commandButton('stat.doe-optimizer')], {icon:'doe',buttonStyle:true}));
      continue;
    }
    toolbarElement.append(commandButton(...args));
  }
  const windowControls = node('div',null,'pp-tool-window-controls');
  const cascadeWindows = button('Cascade windows', () => toolWindows.cascade());
  const closeWindows = button('Close all windows', () => {
    worksheetToggle.focus();
    toolWindows.closeAll();
  });
  windowControls.hidden = true;
  windowControls.append(cascadeWindows,closeWindows);
  // Holds only the buttons that do not fit.
  const more = disclosure('More', [], {buttonStyle:true});
  more.hidden = true;
  more.classList.add('pp-toolbar-more');
  toolbarElement.append(formatCurrent,windowControls,more);
  const toolbarItems=[...toolbarElement.children].filter(item=>item!==more);
  const overflow=more.lastElementChild;
  for(const item of toolbarItems){
    for(const control of item.matches('button')?[item]:item.matches('details')?[item.firstElementChild]:
      item.matches('.pp-toolbar-group')?[...item.children].map(child=>child.matches('details')?child.firstElementChild:child):[]){
      const label=control.textContent;
      const caption=node('span',label,'pp-toolbar-label');
      for(const child of [...control.childNodes])if(child.nodeType===3)child.remove();
      control.append(caption);
      if(labelledToolbarCommands.has(label))control.classList.add('pp-toolbar-key');
      control.setAttribute('aria-label',label);
      if(!control.title)control.title=label;
    }
  }
  function fitToolbar(){
    const width=toolbarElement.clientWidth;
    if(!width)return;
    const focused=document.activeElement;
    const openMenus=[...toolbarElement.querySelectorAll('details[open]')];
    for(const item of toolbarItems)toolbarElement.insertBefore(item,more);
    more.hidden=true;
    toolbarElement.classList.remove('pp-toolbar-compact','pp-toolbar-icons');
    const style=document.defaultView.getComputedStyle(toolbarElement);
    const number=value=>Number.parseFloat(value)||0;
    const fits=()=>{
      const visible=[...toolbarElement.children].filter(item=>!item.hidden);
      return visible.reduce((total,item)=>total+item.getBoundingClientRect().width,0)+
        Math.max(0,visible.length-1)*number(style.columnGap)+number(style.paddingLeft)+number(style.paddingRight)<=width;
    };
    // Shrink in steps: other labels first, then the main ones, then move buttons into More.
    if(!fits())toolbarElement.classList.add('pp-toolbar-compact');
    if(!fits())toolbarElement.classList.add('pp-toolbar-icons');
    if(!fits())more.hidden=false;
    const moved=[];
    for(const item of [...toolbarItems].reverse()){
      if(fits())break;
      if(item.hidden)continue;
      moved.unshift(item);
      overflow.insertBefore(item,overflow.firstChild);
    }
    if(focused!==document.activeElement&&toolbarElement.contains(focused)){
      if(moved.some(item=>item.contains(focused)))more.open=true;
      for(const menu of openMenus)if(menu.contains(focused))menu.open=true;
      focused.focus({preventScroll:true});
    }
  }
  const toolbarView=document.defaultView;
  let toolbarFrame=0,observedToolbarWidth=-1;
  function scheduleToolbarFit(){
    if(toolbarFrame||!toolbarView.requestAnimationFrame)return;
    toolbarFrame=toolbarView.requestAnimationFrame(()=>{
      toolbarFrame=0;
      fitToolbar();
    });
  }
  if(toolbarView.ResizeObserver)new toolbarView.ResizeObserver(()=>{
    const width=toolbarElement.clientWidth;
    if(width===observedToolbarWidth)return;
    observedToolbarWidth=width;
    scheduleToolbarFit();
  }).observe(toolbarElement);
  toolbarElement.addEventListener('keydown',event=>{
    if(!ready||event.defaultPrevented||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||
       event.target.matches('input, select, textarea')||event.isComposing||event.repeat)return;
    const command=APPLICATION_COMMANDS.find(item=>item.key===event.key.toLowerCase());
    if(!command||!commands.capability(command.id).enabled)return;
    event.preventDefault();
    for(const menu of menus)menu.open=false;
    void commands.execute(command.id);
  });
  chrome.append(titleBar, workspaceNav, toolbarElement);

  const split = node('div', null, 'pp-shell-split');
  const navigator = node('aside', null, 'pp-shell-navigator');
  navigator.id = 'pp-project-navigator';
  navigator.setAttribute('aria-label', 'Project navigator');
  const worksheetHeading = node('summary', 'Worksheets (0)');
  const emptyWorksheets = node('p', 'No worksheets');
  const worksheetList = node('ul');
  const analysisList = node('ul');
  const analysisEntries = new Map();
  const analysisHeading = node('summary', 'Saved setups (0)');
  function group(heading, content, open = false) {
    const disclosure = node('details');
    disclosure.open = open;
    disclosure.append(heading, ...content);
    return disclosure;
  }
  const resultHeading = node('summary', 'Analyses (0)');
  const graphHeading = node('summary', 'Graphs (0)');
  const emptyResults = node('p', 'No analyses yet');
  const emptyGraphs = node('p', 'No graphs yet');
  const resultNavigator=node('div',null,'pp-result-navigator');
  const graphNavigator=node('div',null,'pp-result-navigator');
  // Setups saved from Stat > Analysis setup are inputs, not results, so they show only when there are some.
  const setupGroup = group(analysisHeading, [analysisList], true);
  setupGroup.hidden = true;
  function showResultCounts({analyses, graphs}) {
    resultHeading.textContent = 'Analyses (' + analyses + ')';
    graphHeading.textContent = 'Graphs (' + graphs + ')';
    emptyResults.hidden = analyses > 0;
    emptyGraphs.hidden = graphs > 0;
  }
  // Results taken out of the project can be put back from here while the project is open.
  const removedHosts = {heading: node('summary', 'Removed (0)'), list: node('ul'), notice: node('div', null, 'pp-undo-notice')};
  removedHosts.group = group(removedHosts.heading, [removedHosts.list], true);
  removedHosts.group.hidden = true;
  removedHosts.notice.setAttribute('role', 'status');
  const navigatorSearch=node('input');navigatorSearch.type='search';navigatorSearch.placeholder='Find in project';
  navigatorSearch.setAttribute('aria-label','Find in project');
  function filterNavigator(){
    const query=navigatorSearch.value.trim().toLowerCase();
    for(const item of navigator.querySelectorAll('li, .pp-result-item')){
      item.hidden=!item.textContent.toLowerCase().includes(query);
    }
  }
  navigatorSearch.addEventListener('input',filterNavigator);
  navigator.append(node('h2', 'Project'), commandButton('file.workspaces', 'Project settings'),navigatorSearch,
    group(worksheetHeading, [emptyWorksheets, worksheetList], true),
    group(resultHeading, [emptyResults, resultNavigator], true),
    group(graphHeading, [emptyGraphs, graphNavigator], true),
    setupGroup, removedHosts.group);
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
  // The result tabs share this line, which leaves more height for the chart.
  const resultTabs = node('div', null, 'pp-result-tabs');
  resultHeader.append(node('h2', 'Results'), resultTabs, closeTool);
  const welcome = node('div', null, 'pp-shell-welcome');
  const welcomeTitle = node('h3', 'PyPlot');
  welcomeTitle.prepend(createApplicationIcon(document, 'graph'));
  const newProject = commandButton('file.new', 'New project');
  newProject.classList.add('pp-shell-new-project');
  const quickImportButton=quickImportTrigger();
  const tagline = node('p', 'Data to Insight');
  const suggestions = node('div', null, 'pp-suggested-steps');
  suggestions.hidden = true;
  function showSuggestions(name, steps = [], choose = () => {}) {
    const title = node('h3', 'Suggested next steps'), list = node('ul');
    title.id = 'pp-suggested-title';
    list.setAttribute('aria-labelledby', title.id);
    list.append(...steps.map(step => {
      const item = node('li'), open = button('', () => {
        choose(step);
        void commands.execute(step.id);
      });
      open.append(createApplicationIcon(document, commandsById.get(step.id).icon), node('strong', step.title), node('span', step.reason));
      item.append(open);
      return item;
    }));
    suggestions.replaceChildren(...(steps.length ? [title, list] : []));
    if (steps.length) title.title = name;
    suggestions.hidden = !steps.length;
    welcomeTitle.hidden = tagline.hidden = Boolean(steps.length);
  }
  welcome.append(suggestions, welcomeTitle, tagline,
    commandButton('file.workspaces', 'Open project'), commandButton('file.import', 'Import data'), quickImportButton, pasteWelcome,
    plotMenu('Create Graph', {buttonStyle: true}), statMenu('Statistical analysis', {buttonStyle: true}),
    newProject);
  const resultHost=node('div',null,'pp-shell-tool pp-result-workspace');
  resultHost.hidden=true;
  top.append(resultHeader, welcome,resultHost);

  const selector = byId('pp-variable-selector');
  const windowLayer = node('div', null, 'pp-tool-window-layer');
  const toolWindows = createToolWindowManager({
    document, layer: windowLayer,
    onFocusFallback: focusResultFallback,
    onChange: () => {
      const hidden=!toolWindows?.openWindows().length;
      if(windowControls.hidden!==hidden){windowControls.hidden=hidden;scheduleToolbarFit();}
    },
  });
  const toolSettings=new Map();
  for (const id of tools) {
    const host = node('div', null, 'pp-shell-tool');
    const target = byId(id);
    host.hidden = true;
    host.append(target);
    toolWindows.register(host,{...(id==='pp-theme-gallery'?{size:{w:1480,h:920}}:{}),onClose:()=>{
      toolSettings.get(host)?.reset();
      host.querySelector('[data-pp-stop-setup]:not([hidden]):not(:disabled)')?.click();
      if(host.contains(target))target.dispatchEvent(new document.defaultView.Event('pp-tool-close'));
    }});
  }
  // Every setup window keeps its run button in view, however long the form is.
  function pinSetupActions(target,host){
    const form=target.querySelector('button[type=submit]')?.form;
    const submit=form?.querySelector('button[type=submit]');
    if(!submit||form.querySelector('.pp-plot-setup-footer'))return;
    const footer=node('div',null,'pp-plot-setup-footer');
    const cancel=[...form.querySelectorAll('button[type=button]')].find(control=>/^Cancel(?: calculation)?$/.test(control.textContent.trim()));
    if(cancel){cancel.textContent='Cancel calculation';cancel.dataset.ppStopSetup='';}
    const close=button('Close setup',()=>toolWindows.close(host));
    footer.append(submit,...(cancel?[cancel]:[]),close);
    form.append(footer);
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
    settingsSidebar: true,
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
  const tabOwner = createTabOwner(document, 'Worksheets');
  tabs.append(tabOwner.root);
  const sheetActionStatus = node('div');
  sheetActionStatus.setAttribute('role', 'status');
  const explorer = byId('pp-explorer');
  const gridScroll = byId('pe-scroll');
  const worksheetData = byId('pe-work');
  const worksheetTools = node('div');
  worksheetTools.id = 'pp-worksheet-tools';
  const sheetFilters = node('div', null, 'pp-sheet-filters');
  sheetFilters.id = 'pp-worksheet-view-controls';
  const viewControls = node('div');
  const query = byId('pe-query');
  query.dataset.ppSettingSection = 'Filter and sort';
  const clearFilters = button('Clear filters and sort', () => {
    if (query.querySelector('button[type=submit]').disabled) return;
    for (const id of ['pe-search','pe-filter','pe-sort']) byId(id).value='';
    query.requestSubmit();
  });
  clearFilters.id='pp-clear-worksheet-view';
  const appliedView = node('span');appliedView.id='pp-applied-sheet-view';
  appliedView.setAttribute('role','status');
  query.append(clearFilters);
  // Columns past the first page are reachable only with these buttons, so they stay beside the tabs.
  const columnPager = node('div', null, 'pp-sheet-column-pager');
  columnPager.hidden = true;
  columnPager.append(byId('pe-cols-prev'), byId('pe-cols-next'));
  const renameColumn = byId('pe-rename-column');
  renameColumn.dataset.ppSettingSection = 'Column name';
  viewControls.append(query,byId('pe-rows-prev').parentElement,byId('pe-selection-controls'),renameColumn);
  sheetFilters.append(viewControls);
  const profile = byId('pe-profile');
  const validation = byId('pv-panel');
  // Take these before the rest moves: a detached element can't be found by ID.
  // The cell editor stays under the grid, so it opens even when the tools are collapsed.
  const cellEditor = [byId('pe-cell'), byId('pe-edit')];
  worksheetTools.append(...worksheetData.children);
  const advancedSheetTools = node('details');
  advancedSheetTools.id = 'pp-worksheet-advanced';
  const validationSettings = node('div');
  validationSettings.append(validation);
  advancedSheetTools.append(node('summary', 'Profiles and data validation'), profile.previousElementSibling, profile, validationSettings);
  worksheetTools.append(advancedSheetTools);
  worksheetData.append(gridScroll, ...cellEditor, worksheetTools);
  explorer.prepend(worksheetData);
  explorer.setAttribute('role', 'tabpanel');
  const explorerSidebar=addSettingsSidebar({document,container:sheetFilters,content:viewControls});
  const validationSidebar=addSettingsSidebar({document,container:validationSettings,content:validation});
  advancedSheetTools.addEventListener('toggle',()=>{if(advancedSheetTools.open)validationSidebar.refresh();});
  const worksheetHeader = node('div', null, 'pp-shell-pane-heading pp-worksheet-pane-heading');
  const addWorksheet = commandButton('file.import', 'Add worksheet');
  addWorksheet.setAttribute('aria-label', 'Add worksheet');
  addWorksheet.append(document.createTextNode(' +'));
  const worksheetToolsToggle = button('', () => setWorksheetToolsExpanded(worksheetTools.hidden));
  worksheetToolsToggle.setAttribute('aria-controls', sheetFilters.id+' '+worksheetTools.id);
  worksheetToolsToggle.hidden = true;
  function setWorksheetToolsExpanded(expand) {
    if (!expand && [worksheetTools,sheetFilters].some(area=>area.contains(document.activeElement))) worksheetToolsToggle.focus();
    worksheetTools.hidden = !expand;
    sheetFilters.hidden = !expand;
    explorerSidebar.reset();
    validationSidebar.reset();
    worksheetToolsToggle.textContent = expand ? 'Hide worksheet tools' : 'Show worksheet tools';
    worksheetToolsToggle.setAttribute('aria-expanded', String(expand));
  }
  // Start with the data in view. The tools open on request.
  setWorksheetToolsExpanded(false);
  worksheetLabel.className = '';
  // The empty sheet has no ID yet. Its name and color wait here for the worksheet it becomes.
  let blankName = '', blankColor = '';
  const isBlankTab = tab => tab === blankTab;
  const colorOf = tab => (isBlankTab(tab) ? blankColor : worksheetTabColors.get(tab?.dataset.id)) ?? '';
  function setTabColor(id,color) {
    if (!ready || !entries.has(id) || (worksheetTabColors.get(id) ?? '') === color) return;
    if (color) worksheetTabColors.set(id, color);
    else worksheetTabColors.delete(id);
    syncWorksheetColor(id);
    if (!restoringLayout) onLayoutChange();
  }
  let renameWorksheet=()=>{};
  let reviewWorksheetDeletion=()=>{};
  function renameTab(tab){
    if(!ready||!tab)return;
    if(isBlankTab(tab)){
      editTabName(document,tab,tab.textContent,name=>{blankName=tab.textContent=name;});
      return;
    }
    const id=tab.dataset.id,name=entries.get(id)?.name;
    if(name===undefined)return;
    editTabName(document,tab,name,async next=>{
      sheetActionStatus.textContent='';
      const problem=await renameWorksheet(id,next);
      if(problem&&ready)sheetActionStatus.textContent=problem;
    });
  }
  const tabMenu=createSheetTabMenu(document,{host:member,colorOf,onRename:renameTab,onColor(tab,color){
    if(!isBlankTab(tab)){setTabColor(tab.dataset.id,color);return;}
    blankColor=color;syncTabColor(null,tab,color);
  }});
  const tabMenuTrigger=button('Worksheet tab actions',()=>{
    const tab=entries.get(currentDataset?.id)?.tab;
    if(ready&&tab)tabMenu.open(tab);
  });
  tabMenuTrigger.setAttribute('aria-haspopup','menu');tabMenuTrigger.hidden=true;
  function openTabMenu(event){
    const tab=event.target.closest('[role=tab], .pp-blank-sheet-tab');
    if(!ready||!tab)return;
    event.preventDefault();
    tabMenu.open(tab,event.type==='contextmenu'&&(event.clientX||event.clientY)?{x:event.clientX,y:event.clientY}:undefined);
  }
  const sheetSettings = node('details', null, 'pp-sheet-settings');
  const sheetSettingsPanel = node('div', null, 'pp-sheet-settings-panel');
  const sheetOptions = node('div'), clicks = worksheetSettings(document);
  const selectionSettings = node('fieldset');
  selectionSettings.append(node('legend', 'Selection and highlighting'));
  const columnSettings = node('fieldset');
  columnSettings.append(node('legend', 'Column headings'));
  sheetOptions.append(selectionSettings, columnSettings);
  for (const [id, text] of WORKSHEET_SETTINGS) {
    const row = node('label'), check = node('input');
    check.type = 'checkbox'; check.checked = clicks.on(id);
    check.addEventListener('change', () => clicks.set(id, check.checked));
    row.append(check, text);
    (id === 'rename' || id === 'types' ? columnSettings : selectionSettings).append(row);
  }
  sheetSettingsPanel.append(sheetOptions);
  const sheetPreferences = addSettingsSidebar({document,container:sheetSettingsPanel,content:sheetOptions});
  sheetSettings.append(node('summary', 'Worksheet settings'), sheetSettingsPanel);
  sheetSettings.addEventListener('toggle', () => { if (sheetSettings.open) sheetPreferences.reset(); });
  sheetSettings.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !sheetSettings.open) return;
    event.preventDefault(); sheetSettings.open = false; sheetSettings.firstElementChild.focus();
  });
  document.addEventListener('click', event => {
    if (sheetSettings.open && !event.composedPath().includes(sheetSettings)) sheetSettings.open = false;
  });
  function openSheetSettings() {
    toggle(worksheet, worksheetToggle, true);
    sheetSettings.open = true;
    sheetPreferences.refresh();
    sheetSettingsPanel.querySelector('input[type="search"]').focus();
  }
  worksheetHeader.append(worksheetLabel, byId('pe-pin'), appliedView, worksheetToolsToggle,tabMenuTrigger,sheetSettings);
  const sheetTabs = node('div', null, 'pp-sheet-tabs');
  // With no data yet, an empty sheet is ready for copied cells. Quick Import turns it on once importing is allowed.
  const blankTab = button('Worksheet 1', () => {});
  blankTab.className = 'pp-blank-sheet-tab';
  const blankSheet = createBlankWorksheet(document, {onUse: () => useDraft(), onCommand: command => runCommand(command), onNote: message => { sheetActionStatus.textContent = message; }});
  let canPaste = false, useDraft = () => {}, runCommand = () => {};
  function updateBlankSheet() {
    const blank = canPaste && !entries.size;
    if (!blank && !blankSheet.root.hidden) sheetActionStatus.textContent = '';
    blankSheet.root.hidden = blankTab.hidden = !blank;
    worksheet.classList.toggle('pp-worksheet-blank', blank);
    if (blank) blankSheet.resize();
  }
  sheetTabs.append(blankTab, tabs, addWorksheet, columnPager);
  sheetTabs.addEventListener('contextmenu',openTabMenu);
  sheetTabs.addEventListener('keydown',event=>{
    if(event.key==='ContextMenu'||event.shiftKey&&event.key==='F10')openTabMenu(event);
    else if(event.key==='F2'){const tab=event.target.closest('[role=tab], .pp-blank-sheet-tab');if(tab){event.preventDefault();renameTab(tab);}}
  });
  sheetTabs.addEventListener('dblclick',event=>renameTab(event.target.closest('[role=tab], .pp-blank-sheet-tab')));
  worksheetData.prepend(sheetFilters);
  // The worksheet tabs share the heading's line, which leaves more rows in view.
  worksheetLabel.after(sheetTabs);
  worksheet.append(worksheetHeader, sheetActionStatus, blankSheet.root, explorer);
  explorer.addEventListener('pp-show-worksheet-tools',()=>{
    if(ready)setWorksheetToolsExpanded(true);
  });

  function createSplitter({label, controls, min, max, value, axis, container, property}) {
    const separator = node('div', null, 'pp-shell-divider'), initial = value;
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
      container.classList.toggle(property.slice(2) + '-default', value === initial);
      if(previous!==value&&!restoringLayout)onLayoutChange();
    };
    update(value);
    const arrows = axis === 'x' ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown'];
    separator.addEventListener('keydown', event => {
      const index = arrows.indexOf(event.key);
      if (index === -1 && event.key !== 'Home' && event.key !== 'End') return;
      event.preventDefault();
      // Until it is moved, the style sheet may give the pane another size. Start from what is on screen.
      const {height}=container.getBoundingClientRect(),shown=axis==='y'&&value===initial&&height?100*separator.previousElementSibling.getBoundingClientRect().height/height:value;
      update(event.key === 'Home' ? min : event.key === 'End' ? max : shown + (index === 0 ? -2 : 2));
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
    axis: 'y', min: 30, max: 82, value: 62, container: work, property: '--pp-results-height'});
  work.append(top, worksheetDivider, worksheet);
  split.append(navigator, navDivider, work, windowLayer, removedHosts.notice);
  // Panes stack on a phone. Results come first there, and the project list last, in reading and Tab order too.
  const phoneWidth = () => document.defaultView.matchMedia?.('(max-width: 750px)');
  const isPhone = () => Boolean(phoneWidth()?.matches);
  function placeNavigator() {
    const focused = navigator.contains(document.activeElement) ? document.activeElement : null;
    if (isPhone()) work.after(navigator);
    else split.prepend(navigator);
    focused?.focus({preventScroll: true});
  }
  placeNavigator();
  phoneWidth()?.addEventListener?.('change', placeNavigator);
  navigator.tabIndex = worksheet.tabIndex = -1;
  function scrollToPane(pane) {
    // The site's header stays at the top of the screen, so the pane stops just below it.
    pane.style.scrollMarginTop = (document.querySelector('header.site')?.offsetHeight ?? 0) + 'px';
    pane.scrollIntoView({block: 'start'});
  }
  function goTo(pane) {
    scrollToPane(pane);
    pane.focus({preventScroll: true});
  }
  // On a phone the other panes are off the screen, so these buttons go to one. The Layout menu still hides them.
  function paneButton(pane, trigger) {
    if (!isPhone()) { toggle(pane, trigger); return; }
    toggle(pane, trigger, true);
    goTo(pane);
  }
  navigator.addEventListener('click', event => {
    if (!isPhone()) return;
    if (event.target.closest('[data-result]')) goTo(top);
    else if (worksheetList.contains(event.target.closest('button'))) goTo(worksheet);
  });

  const status = node('footer', null, 'pp-shell-status');
  const statusText = node('span', 'Ready');
  const dimensions = node('span');
  const connection = node('details');
  connection.append(node('summary', 'Connection'), byId('pyplot-test-workspace'), byId('pyplot-workspace-status'));
  // The site footer is hidden while the workspace is open, so its legal links are kept here.
  const legal = node('p', null, 'pp-shell-legal');
  for (const [text, href] of [['Privacy Policy', '/privacy'], ['Terms of Use', '/terms']]) {
    const link = node('a', text); link.href = href; link.target = '_blank'; link.rel = 'noopener'; legal.append(link);
  }
  connection.append(legal);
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
  function selectLayout(nav, results, sheet) {
    layouts.open = false;
    layouts.querySelector('summary').focus();
    restoringLayout = true;
    try {
      toggle(navigator, navToggle, nav);
      if (results) toggle(top, resultsToggle, true);
      if (sheet) toggle(worksheet, worksheetToggle, true);
      if (!results) toggle(top, resultsToggle, false);
      if (!sheet) toggle(worksheet, worksheetToggle, false);
    } finally {
      restoringLayout = false;
    }
    onLayoutChange();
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
    resultTabs.hidden = host !== resultHost;
    if(previouslyShowing||host===resultHost)onResultVisibility(host===resultHost&&!top.hidden);
  }
  selectView(null);

  function reveal(target, title) {
    if (analysisDialog.isOpen() && !selector.contains(target)) analysisDialog.dismiss({cancel: true, restoreFocus: false});
    if (worksheet.contains(target)) {
      toggle(worksheet, worksheetToggle, true);
      // Undo and Redo work without their buttons in view, so the sheet keeps its size.
      if (!target.matches('#pe-undo, #pe-redo') && (target===explorer||worksheetTools.contains(target)||sheetFilters.contains(target))) setWorksheetToolsExpanded(true);
      if (advancedSheetTools.contains(target)) advancedSheetTools.open = true;
      return;
    }
    const host = target.closest('.pp-shell-tool');
    if (host === resultHost) {
      toggle(top, resultsToggle, true);
      selectView(host);
    }
    // Configure analysis opens the modal dialog; it does not also open the panel's window.
    else if (host && target !== configure) {
      pinSetupActions(target,host);
      toolWindows.open(host, {trigger: document.activeElement, title});
      const body=host.querySelector('.pp-tool-window-body');
      if(!toolSettings.has(host)&&body.contains(target)&&!target.querySelector('.pp-settings-surface')){
        toolSettings.set(host,addSettingsSidebar({document,container:body,content:target}));
      }
      toolSettings.get(host)?.refresh();
    }
    const connectionPanel = target.closest('.pp-shell-status details');
    if (connectionPanel) connectionPanel.open = true;
  }
  function pickDataset(id) {
    if (!ready || !entries.has(id)) return;
    const entry = entries.get(id);
    chooseDataset(id, currentDataset?.id === id ? currentDataset.version : entry.version);
  }
  let chooseDataset = () => {};
  function syncTabColor(id, tab, chosen = worksheetTabColors.get(id)) {
    const color = WORKSHEET_TAB_COLORS.find(option => option.id === chosen);
    if (color) {
      tab.dataset.tabColor = color.id;
      tab.style.setProperty('--pp-worksheet-tab-color', color.fill);
      tab.style.setProperty('--pp-worksheet-tab-text', tabTextColor(color.fill));
    } else {
      delete tab.dataset.tabColor;
      tab.style.removeProperty('--pp-worksheet-tab-color');
    }
  }
  function linkWorksheetColor(id, item) {
    item.dataset.worksheetSource = id;
    syncTabColor(id, item);
  }
  function syncLinkedWorksheetColors(id) {
    for (const item of member.querySelectorAll('[data-worksheet-source]')) {
      if (id === undefined || item.dataset.worksheetSource === id) syncTabColor(item.dataset.worksheetSource, item);
    }
  }
  function syncWorksheetColor(id) {
    syncTabColor(id, entries.get(id).tab);
    syncLinkedWorksheetColors(id);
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
        const tabItem = node('div', null, 'pp-worksheet-tab-item');
        tabItem.setAttribute('role', 'presentation');
        const remove = button('×', () => {
          if (!ready || !entries.has(dataset.id)) return;
          sheetActionStatus.textContent = reviewWorksheetDeletion(dataset.id, remove) ?? '';
        });
        remove.className = 'pp-worksheet-tab-delete';
        tabItem.append(tab, remove);
        row.append(item);
        worksheetList.append(row);
        tabs.append(tabItem);
        entry = {row, item, tab, tabItem, remove};
        if (!blankSheet.root.hidden && !entries.size && datasets.length === 1) {
          if (blankColor) worksheetTabColors.set(dataset.id, blankColor);
          blankName = blankColor = ''; blankTab.textContent = 'Worksheet 1'; syncTabColor(null, blankTab, '');
        }
        entries.set(dataset.id, entry);
      }
      entry.version = dataset.version;
      entry.name = dataset.name;
      const label = dataset.name + (names.get(dataset.name) > 1 ? ' · ' + dataset.id.slice(0, 8) : '');
      entry.item.textContent = entry.tab.textContent = label;
      entry.remove.title = 'Delete worksheet ' + label;
      entry.remove.setAttribute('aria-label', entry.remove.title);
      const active = currentDataset?.id === dataset.id;
      entry.tab.setAttribute('aria-selected', String(active));
      entry.tab.tabIndex = active || (!currentDataset && dataset === datasets[0]) ? 0 : -1;
      syncTabColor(dataset.id, entry.tab);
      linkWorksheetColor(dataset.id, entry.item);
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
      const restoreFocus = entry.row.contains(document.activeElement) || entry.tabItem.contains(document.activeElement);
      entry.row.remove();
      entry.tabItem.remove();
      entries.delete(id);
      worksheetTabColors.delete(id);
      syncLinkedWorksheetColors(id);
      if (restoreFocus) (entries.get(currentDataset?.id)?.tab ?? (addWorksheet.disabled ? worksheetToggle : addWorksheet)).focus();
    }
    if (!entries.has(currentDataset?.id)) explorer.setAttribute('aria-labelledby', 'pp-explorer-title');
    emptyWorksheets.hidden = Boolean(datasets.length);
    worksheetHeading.textContent = 'Worksheets (' + datasets.length + ')';
    tabOwner.own([...entries.values()].map(entry => entry.tab));
    tabs.hidden = !datasets.length;
    updateBlankSheet();
    const active = datasets.find(dataset => dataset.id === currentDataset?.id);
    worksheetToolsToggle.hidden = columnPager.hidden = !active;
    tabMenuTrigger.hidden=!datasets.length;
    if(tabMenu.tab&&!tabMenu.tab.isConnected)tabMenu.close();
    dimensions.textContent = active && Number.isInteger(active.rowCount) ?
      active.rowCount.toLocaleString() + ' rows × ' + active.columnCount.toLocaleString() + ' columns' : '';
    updateCapabilities();
    filterNavigator();
  }
  tabs.addEventListener('keydown', event => {
    const items = [...tabs.querySelectorAll('[role="tab"]')];
    const from = items.indexOf(event.target);
    if (from < 0) return;
    const offsets = {ArrowLeft: (from + items.length - 1) % items.length, ArrowRight: (from + 1) % items.length, Home: 0, End: items.length - 1};
    if (!Object.hasOwn(offsets, event.key)) return;
    event.preventDefault();
    items[offsets[event.key]].focus();
  });

  const workspaceName = byId('wp-name');
  function setName(name) { project.textContent = name.trim() || 'Untitled project'; }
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
      linkWorksheetColor(configuration.specification?.datasetPin?.datasetId ?? '', row.firstElementChild);
    }
    for (const [id,row] of analysisEntries) {
      if (remaining.has(id)) continue;
      if (row.contains(document.activeElement)) (configurations.length ? analysisHeading : worksheetHeading).focus();
      row.remove();
      analysisEntries.delete(id);
    }
    analysisHeading.textContent = 'Saved setups (' + configurations.length + ')';
    setupGroup.hidden = !configurations.length;
    filterNavigator();
  }
  setName(workspaceName.value);
  const observer = new document.defaultView.MutationObserver(updateCapabilities);
  observer.observe(member, {subtree: true, attributes: true, attributeFilter: ['hidden', 'inert', 'disabled', 'aria-disabled']});
  return Object.freeze({
    recordCommand:rememberChart,
    quickImportSurface:{target:top,toolbar:resultHeader,welcomeButton:quickImportButton,
      toolbarButton:quickToolbar,menuButton:quickMenu,pasteButtons:[pasteWelcome,pasteMenu],
      blankSheet:{...blankSheet,name:()=>blankName,onUse(use){useDraft=use;},onCommand(run){runCommand=run;},show(allowed){canPaste=allowed;updateBlankSheet();}},revealTarget:()=>toggle(top,resultsToggle,true)},
    resultSurface:{root:resultHost,tabHost:resultTabs,removedHosts,showSuggestions,navigator:resultNavigator,graphNavigator,showResultCounts,linkWorksheetColor,filterNavigator,
    closeSetup(target){toolWindows.close(target.closest('.pp-shell-tool'),{restoreFocus:false});},
    // Panes stack on narrow screens, where a new result can open below the fold.
    showStacked(){
      if(isPhone())scrollToPane(top);
    },
    reveal(show=true,{expand=true}={}){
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
      syncLinkedWorksheetColors();
      restoringLayout=false;
    }},
    attach(registry, selectDataset, cancelConfiguration, newConfiguration = () => {}, openConfiguration = () => {}, rename = () => {}, reviewDeletion = () => {}) {
      commands = registry;
      chooseDataset = selectDataset;
      cancelAnalysis = cancelConfiguration;
      startAnalysis = newConfiguration;
      editAnalysis = openConfiguration;
      renameWorksheet = rename;
      reviewWorksheetDeletion = reviewDeletion;
    },
    closeAnalysis(restoreFocus = true) { analysisDialog.dismiss({restoreFocus}); },
    windows: toolWindows,
    reveal,
    canReveal(target) {
      for (let element = target; element && element !== member; element = element.parentElement) {
        if (element.hidden && element !== worksheet && element !== worksheetTools && element !== sheetFilters &&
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
      document.body?.classList.toggle('pp-workspace-open', ready);
      if (!ready) {
        recentCharts=[];
        navigatorSearch.value='';
        sheetActionStatus.textContent='';
        tabMenu.close();blankName=blankColor='';blankTab.textContent='Worksheet 1';syncTabColor(null,blankTab,'');
        analysisDialog.dismiss({restoreFocus: false});
        toolWindows.closeAll({restoreFocus: false});
        worksheetTabColors.clear();
        setDatasets(null);
        setWorksheetToolsExpanded(false);
        setAnalysis();
        selectView(null);
        for (const menu of menus) menu.open = false;
      }
      updateCapabilities();
    },
  });
}
