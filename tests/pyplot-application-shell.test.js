const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const markup = readFileSync(join(__dirname, '../pyplot/index.html'), 'utf8');
const modules = Promise.all([
  import('../pyplot/core/application-shell.mjs'),
  import('../pyplot/core/application-commands.mjs'),
  import('../pyplot/core/worksheet-selection.mjs'),
  import('../pyplot/core/analysis-configuration.mjs'),
]);

test('shell routes authorized tools, retains worksheet identity and clears account state', async t => {
  const [{ createApplicationShell }, { bindApplicationCommands }] = await modules;
  const { window } = new JSDOM(markup, { url: 'https://pyplot.invalid/pyplot/' });
  t.after(() => window.close());
  const { document } = window;
  window.HTMLElement.prototype.scrollIntoView = () => {};
  const shell = createApplicationShell(document);
  const element = id => document.getElementById(id);
  const calls = [];
  const deletionReviews = [];
  let state = 'ready';
  let authorized = true;
  const commands = bindApplicationCommands({document,
    getState: () => state, authorize: async () => () => authorized,
    reveal: shell.reveal, canReveal: shell.canReveal, onExecuted: shell.recordCommand,
  });
  t.after(() => commands.dispose());
  shell.attach(commands, (id, version) => calls.push({id, version}), () => {}, undefined, undefined, undefined,
    (id, trigger) => { deletionReviews.push({id, trigger}); });
  element('pyplot-member').hidden = false;
  for (const id of ['pp-dataset-manager', 'pp-explorer', 'pe-work']) element(id).hidden = false;
  shell.show('ready');
  await new Promise(resolve => setImmediate(resolve));

  const manager = element('pp-dataset-manager');
  assert.equal(manager.closest('.pp-shell-tool').hidden, true);
  authorized = false;
  assert.equal((await commands.execute('data.datasets')).enabled, false);
  assert.equal(manager.closest('.pp-shell-tool').hidden, true);
  authorized = true;
  assert.equal((await commands.execute('data.datasets')).enabled, true);
  assert.equal(document.activeElement, manager);

  for(const id of ['pp-scatterplot','pp-statistical-profile','pp-density'])element(id).hidden=false;
  await commands.execute('graph.create');
  const stopSetup=element('pp-scatterplot').querySelector('[data-pp-stop-setup]');
  let setupStops=0;
  stopSetup.hidden=false;
  stopSetup.addEventListener('click',()=>setupStops++);
  shell.windows.close(element('pp-scatterplot').closest('.pp-tool-window'));
  assert.equal(setupStops,1);
  await commands.execute('graph.histogram');
  authorized=false;
  await commands.execute('graph.density');
  authorized=true;
  const graphList=document.querySelector('.pp-flat-chart-menu select');
  graphList.value='recent';
  graphList.dispatchEvent(new window.Event('change'));
  const recent=()=>[...graphList.parentElement.querySelectorAll(':scope > button:not([hidden])')].map(button=>button.textContent);
  assert.deepEqual(recent(),['Histogram','Scatterplot']);

  const datasets = [
    {id:'218261e2-example', name:'Readings', version:3},
    {id:'b598f412-example', name:'Readings', version:2},
  ];
  shell.setDatasets({datasets, active:{id:datasets[0].id, version:2}});
  const tab = element('pp-worksheet-tab-' + datasets[0].id);
  assert.equal(tab.textContent, 'Readings · 218261e2');
  tab.click();
  element('pp-worksheet-tab-' + datasets[1].id).click();
  assert.deepEqual(calls, [{id:datasets[0].id, version:2}, {id:datasets[1].id, version:2}]);
  const deleteSecond = document.querySelector('[aria-label="Delete worksheet Readings · b598f412"]');
  deleteSecond.click();
  assert.deepEqual(deletionReviews, [{id:datasets[1].id, trigger:deleteSecond}]);
  assert.equal(calls.length, 2);
  tab.dispatchEvent(new window.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
  assert.equal(document.activeElement, element('pp-worksheet-tab-' + datasets[1].id));
  deleteSecond.focus();
  shell.setDatasets({datasets:[datasets[0]], active:{id:datasets[0].id, version:2}});
  assert.equal(document.activeElement,tab);

  datasets[0] = {...datasets[0], name:'Renamed'};
  shell.setDatasets({datasets, active:{id:datasets[0].id, version:3}});
  assert.equal(element(tab.id), tab);
  assert.equal(tab.textContent, 'Renamed');
  assert.equal(tab.getAttribute('aria-selected'), 'true');
  const collapse = document.querySelector('[aria-controls=pp-worksheet-pane]:is(button)');
  collapse.click();
  assert.equal(element('pp-worksheet-pane').hidden, true);
  assert.equal((await commands.execute('data.validate')).enabled, true);
  assert.equal(element('pp-worksheet-pane').hidden, false);
  state = 'denied';
  shell.show(state);
  assert.equal(document.querySelector('[role=tab]'), null);
  graphList.value='recent';
  graphList.dispatchEvent(new window.Event('change'));
  assert.deepEqual(recent(),[]);
  assert.equal((await commands.execute('data.datasets')).enabled, false);
});

test('welcome Quick Import is the only picker button and sits beside Import data', async t => {
  const [{createApplicationShell}] = await modules;
  const {createQuickImport} = await import('../pyplot/core/quick-import.mjs');
  const {window} = new JSDOM(markup);
  t.after(() => window.close());
  const {document} = window;
  const shell = createApplicationShell(document);
  const surface = shell.quickImportSurface;
  const welcome = surface.welcomeButton;
  assert.equal(welcome.previousElementSibling.textContent, 'Import data');
  assert.equal(welcome.textContent, 'Quick Import');
  assert.ok(welcome.querySelector('svg[data-icon="quick-import"][aria-hidden="true"] [data-part="lightning"]'));
  assert.equal(welcome.hidden, true);

  const quickImport = createQuickImport({document,...surface,canImport:() => true});
  t.after(() => quickImport.dispose());
  const picker = surface.toolbar.querySelector('input[type=file]');
  const panel = picker.parentElement;
  assert.equal(panel.querySelector('button:not([hidden])'), null);
  assert.equal(panel.querySelector('[role=status]').textContent, '');
  let opened = 0;
  picker.addEventListener('click', () => opened++);
  welcome.click();
  assert.equal(opened, 0);
  quickImport.show('ready');
  assert.equal(welcome.hidden, false);
  welcome.click();
  assert.equal(opened, 1);
  quickImport.show('suspended');
  assert.equal(welcome.hidden, true);
  welcome.click();
  assert.equal(opened, 1);
});

test('direct toolbar and menu Quick Import use the same authorized file picker', async t => {
  const [{createApplicationShell}] = await modules;
  const {createQuickImport} = await import('../pyplot/core/quick-import.mjs');
  const {window} = new JSDOM(markup);
  t.after(() => window.close());
  const {document} = window;
  const {quickImportSurface:surface} = createApplicationShell(document);
  const quickImport = createQuickImport({document,...surface,canImport:() => true});
  t.after(() => quickImport.dispose());
  const pickers = document.querySelectorAll('.pp-quick-import input[type=file]');
  assert.equal(pickers.length, 1);
  let opened=0;
  pickers[0].addEventListener('click', () => opened++);
  assert.equal(surface.toolbarButton.hidden,true);
  assert.equal(surface.menuButton.hidden,true);
  surface.toolbarButton.click();
  surface.menuButton.click();
  assert.equal(opened,0);
  quickImport.show('ready');
  assert.equal(surface.toolbarButton.hidden,false);
  assert.equal(surface.toolbarButton.closest('details'),null);
  surface.toolbarButton.click();
  assert.equal(opened,1);
  const importOptions=surface.toolbarButton.parentElement.querySelector('.pp-toolbar-group details');
  assert.ok(importOptions);
  importOptions.open=true;
  const menuQuick=[...importOptions.querySelectorAll('button')].find(item=>item.textContent==='Quick Import');
  assert.equal(menuQuick.hidden,false);
  menuQuick.click();
  assert.equal(opened,2);
  assert.equal(importOptions.open,false);
  assert.equal(document.activeElement,importOptions.querySelector('summary'));
  quickImport.show('suspended');
  assert.equal(surface.toolbarButton.hidden,true);
  assert.equal(menuQuick.hidden,true);
  surface.toolbarButton.click();
  menuQuick.click();
  assert.equal(opened,2);
});

test('mouse opens menus, touch waits for activation and layouts preserve both workspace panes', async t => {
  const [{createApplicationShell}] = await modules;
  const {window}=new JSDOM(markup,{url:'https://pyplot.invalid/pyplot/'});
  t.after(()=>window.close());
  const {document}=window;
  const shell=createApplicationShell(document);
  document.getElementById('pyplot-member').hidden=false;
  shell.show('ready');
  const menu=document.querySelector('.pp-shell-menubar .pp-chart-picker');
  const family=menu.querySelector('.pp-chart-family');
  const enter=(target,pointerType)=>target.dispatchEvent(Object.assign(new window.Event('pointerenter'),{pointerType}));
  const wait=()=>new Promise(resolve=>setTimeout(resolve,140));
  enter(menu,'touch');await wait();assert.equal(menu.open,false);
  enter(menu,'mouse');await wait();assert.equal(menu.open,true);
  assert.equal(document.activeElement,document.body);
  enter(family,'mouse');await wait();assert.equal(family.open,true);
  family.firstElementChild.dispatchEvent(new window.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
  assert.equal(family.open,false);
  assert.equal(document.activeElement,family.firstElementChild);
  const action=label=>[...document.querySelectorAll('.pp-shell-titlebar button')].find(item=>item.textContent===label);
  action('Worksheet only').click();
  assert.equal(shell.resultSurface.captureLayout().resultsCollapsed,true);
  assert.equal(shell.resultSurface.captureLayout().worksheetCollapsed,false);
  action('Chart only').click();
  assert.equal(shell.resultSurface.captureLayout().resultsCollapsed,undefined);
  assert.equal(shell.resultSurface.captureLayout().worksheetCollapsed,true);
  action('Standard').click();
  assert.equal(shell.resultSurface.captureLayout().worksheetCollapsed,false);
  assert.equal(shell.resultSurface.captureLayout().navigatorCollapsed,false);
});

test('worksheet opens on its data, with tools collapsed and the view state and column paging in reach', async t => {
  const [{ createApplicationShell }] = await modules;
  const { window } = new JSDOM(markup, { url: 'https://pyplot.invalid/pyplot/' });
  t.after(() => window.close());
  const { document } = window;
  const element = id => document.getElementById(id);
  const shell = createApplicationShell(document);
  shell.show('ready');
  for (const id of ['pyplot-member', 'pp-explorer', 'pe-work']) element(id).hidden = false;
  const dataset = {id:'218261e2-example', name:'Readings', version:1, rowCount:40, columnCount:30};
  shell.setDatasets({datasets:[dataset], active:{id:dataset.id, version:1}});
  // Appending a missing element writes the word "null" on the page.
  const texts = document.createTreeWalker(element('pyplot-member'), window.NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) assert.doesNotMatch(texts.currentNode.data, /^\s*(null|undefined)\s*$/);
  const panels = [element('pp-worksheet-tools'), element('pp-worksheet-view-controls')];
  const toggle = document.querySelector('[aria-controls~=pp-worksheet-tools]');
  const expanded = value => {
    assert.equal(toggle.getAttribute('aria-expanded'), String(value));
    assert.equal(toggle.textContent, value ? 'Hide worksheet tools' : 'Show worksheet tools');
    assert.deepEqual(panels.map(panel => panel.hidden), [!value, !value]);
  };
  assert.equal(toggle.hidden, false);
  expanded(false);
  // Collapsing the tools must not hide the data, the cell editor, an applied filter, or columns past the first page.
  for (const id of ['pe-scroll', 'pe-edit', 'pe-cell', 'pp-applied-sheet-view', 'pe-cols-prev', 'pe-cols-next']) {
    // The editor hides itself until a cell is chosen, so check what it sits in.
    assert.equal(element(id).parentElement.closest('[hidden]'), null, id + ' stays available');
  }
  toggle.click();
  expanded(true);
  shell.setDatasets({datasets:[{...dataset, version:2}], active:{id:dataset.id, version:2}});
  expanded(true);
  shell.show('denied');
  expanded(false);
  assert.equal(element('pe-cols-next').closest('[hidden]') !== null, true, 'no paging without a worksheet');
});

test('worksheet selection copies bounded values, preserves text fields and neutralizes formulas', async () => {
  const [, , { worksheetRange, worksheetClipboardText }] = await modules;
  const tile = { columns: ['x', 'y'], rows: [
    {values:[{value:' =1+2'}, {value:'line 1\t"line 2"'}]},
    {values:[{value:-3}, {value:null}]},
  ]};
  const range = worksheetRange(tile, {row:1,column:1}, {row:0,column:0});
  assert.deepEqual(range, {top:0,bottom:1,left:0,right:1});
  assert.equal(worksheetClipboardText(tile, range, String), "' =1+2\t\"line 1\t\"\"line 2\"\"\"\n-3\t");
  assert.deepEqual(worksheetRange(tile, {row:1,column:1}, {row:1,column:1}, 'column'),
    {top:0,bottom:1,left:1,right:1});
  tile.rows[0].values[0].truncated = true;
  assert.equal(worksheetClipboardText(tile, range, String), null);
});

test('worksheet paste respects the pinned destination, scalar type, and rectangular bounds', async () => {
  const {worksheetPasteCells}=await import('../pyplot/core/worksheet-paste.mjs');
  const tile={columns:[{id:'label',type:'text'},{id:'value',type:'number'}],
    rows:[{index:9,id:'row-nine'},{index:2,id:'row-two'}]};
  const start={top:0,left:0};
  const cells=worksheetPasteCells('"literal\ttext"\t-0\r\n0002\t7\r\n',tile,start,'typed');
  assert.deepEqual(cells.map(cell=>[cell.rowIndex,cell.rowId,cell.columnId,cell.value]),
    [[9,'row-nine','label','literal\ttext'],[9,'row-nine','value',-0],[2,'row-two','label','0002'],[2,'row-two','value',7]]);
  assert.equal(worksheetPasteCells('001',tile,{top:0,left:1},'text')[0].value,'001');
  assert.throws(()=>worksheetPasteCells('a\t1\nb',tile,start,'typed'),/rectangular/);
  assert.throws(()=>worksheetPasteCells('"unfinished',tile,start,'typed'),/quoted/);
});

test('independent analysis tools reuse a versioned selection contract without changing built-ins', async()=>{
  const {createVariableSchemaRegistry, getSchema} = await import('../pyplot/core/variable-schemas.mjs');
  const [, , , {createAnalysisConfiguration}] = await modules;
  const extension = {id:'quality-histogram',label:'Quality histogram',description:'Review quality measurements.',
    selectionContract:{id:'histogram',version:1}};
  const registry = createVariableSchemaRegistry([extension]);
  const schema = registry.get(extension.id);
  assert.deepEqual(schema.roles,getSchema('histogram').roles);
  assert.equal(getSchema(extension.id),null);
  assert.equal(Object.isFrozen(schema.roles[0]),true);
  const input = {schemaVersion:1,analysisId:extension.id,analysisSchemaVersion:1,
    datasetPin:{datasetId:'source',version:2},roles:{measurement:['diameter']}};
  assert.equal(createAnalysisConfiguration().commit(input,schema).analysisId,extension.id);
  assert.throws(()=>createVariableSchemaRegistry([{...extension,id:'histogram'}]),{code:'INVALID_ANALYSIS_TOOL'});
  assert.throws(()=>createVariableSchemaRegistry([{...extension,selectionContract:{id:'histogram',version:2}}]),{code:'INVALID_ANALYSIS_TOOL'});
});

test('analysis drafts preserve the last accepted configuration across invalid changes and discard', async () => {
  const [, , , { createAnalysisConfiguration }] = await modules;
  const schema = {id:'profile', version:1, roles:[{id:'response'}], pairingModes:['none'],
    missingPolicies:['preserve-missing'], invalidPolicies:['exclude-and-report'],
    censoredPolicies:['exclude-and-report'], observationOrderPolicies:['source-order']};
  const config = createAnalysisConfiguration();
  const selection = {schemaVersion:1, analysisId:'profile', analysisSchemaVersion:1,
    datasetPin:{datasetId:'source',version:3}, roles:{response:['column-a']}};
  const snapshot = config.commit(selection, schema);
  selection.roles.response[0] = 'caller-mutation';
  const draft = config.draft();
  draft.roles.response[0] = 'draft-mutation';
  assert.equal(snapshot.roles.response[0], 'column-a');
  assert.equal(Object.isFrozen(snapshot.roles.response), true);
  assert.throws(() => config.commit({...draft, schemaVersion:2}, schema), {code:'UNSUPPORTED_SELECTION_VERSION'});
  assert.throws(() => config.commit({...draft, analysisId:'different'}, schema), {code:'UNSUPPORTED_SELECTION_VERSION'});
  assert.equal(config.get(), snapshot);
  config.clear();
  assert.equal(config.draft(), null);
});

test('choosing a command keeps its menu closed when the layout moves under a still pointer', async t => {
  const [{ createApplicationShell }] = await modules;
  const { window } = new JSDOM(markup, { url: 'https://pyplot.invalid/pyplot/' });
  t.after(() => window.close());
  const { document } = window;
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const shell = createApplicationShell(document);
  shell.attach({ capability: () => ({ enabled: true, reason: null }), execute: async () => {} });
  shell.show('ready');
  const menu = document.querySelector('.pp-shell-toolbar .pp-flat-chart-menu');
  const enter = () => {
    menu.dispatchEvent(Object.assign(new window.Event('pointerenter'), { pointerType: 'mouse' }));
    t.mock.timers.tick(150);
  };
  enter();
  assert.equal(menu.open, true, 'hovering opens the menu');
  [...menu.querySelectorAll('button')].find(button => /Density Plot/.test(button.textContent)).click();
  assert.equal(menu.open, false);
  enter();
  assert.equal(menu.open, false, 'the menu does not reopen over the window it launched');
  t.mock.timers.tick(500);
  enter();
  assert.equal(menu.open, true, 'a later hover opens it again');
});

test('menus leave out commands that are not built yet, and any menu that would be empty', async t => {
  const [{ createApplicationShell }, { APPLICATION_COMMANDS, bindApplicationCommands }] = await modules;
  const { window } = new JSDOM(markup, { url: 'https://pyplot.invalid/pyplot/' });
  t.after(() => window.close());
  const { document } = window;
  const shell = createApplicationShell(document);
  const commands = bindApplicationCommands({ document, getState: () => 'ready',
    authorize: async () => () => true, reveal: shell.reveal, canReveal: shell.canReveal });
  t.after(() => commands.dispose());
  shell.attach(commands, () => {}, () => {});
  const unavailable = APPLICATION_COMMANDS.filter(command => command.reason);
  assert.ok(unavailable.length);
  const labels = [...document.querySelectorAll('.pp-shell-menu button, .pp-shell-menu a, .pp-shell-menu summary')]
    .map(item => item.textContent.trim());
  for (const { label } of unavailable) assert.ok(!labels.includes(label), label + ' is not offered');
  const menus = [...document.querySelectorAll('.pp-shell-menubar .pp-shell-menu')];
  assert.ok(menus.some(menu => menu.querySelector('summary').textContent === 'Help'));
  for (const menu of menus) assert.ok(menu.querySelector('button, a'), menu.textContent + ' has an entry');
  assert.doesNotMatch(document.querySelector('.pp-chart-picker').textContent, /Planned/);
});

test('the navigator explains empty groups and shows saved setups only when there are some', async t => {
  const [{ createApplicationShell }] = await modules;
  const { window } = new JSDOM(markup, { url: 'https://pyplot.invalid/pyplot/' });
  t.after(() => window.close());
  const { document } = window;
  const shell = createApplicationShell(document);
  const groups = () => [...document.querySelectorAll('#pp-project-navigator details:not([hidden]) > summary')].map(item => item.textContent);
  const notes = () => [...document.querySelectorAll('#pp-project-navigator details:not([hidden]) > p:not([hidden])')].map(item => item.textContent);
  assert.deepEqual(groups(), ['Worksheets (0)', 'Analyses (0)', 'Graphs (0)']);
  assert.deepEqual(notes(), ['No worksheets', 'No analyses yet', 'No graphs yet']);
  assert.ok([...document.querySelectorAll('#pp-project-navigator details')].every(item => item.open));
  shell.resultSurface.showResultCounts({ analyses: 2, graphs: 1 });
  shell.setAnalysis([{ id: 'setup-1', label: 'Histogram · Sample' }]);
  assert.deepEqual(groups(), ['Worksheets (0)', 'Analyses (2)', 'Graphs (1)', 'Saved setups (1)']);
  assert.deepEqual(notes(), ['No worksheets']);
  shell.setAnalysis([]);
  assert.ok(!groups().some(label => label.startsWith('Saved setups')));
});

test('copied cells keep commas, lose blank edge rows, and flag numbers Excel copied as text', async () => {
  const { pastedSource, formattedNumberColumns } = await import('../pyplot/core/quick-import.mjs');
  assert.deepEqual(pastedSource('\t\r\nA\tB\r\n1\t2\r\n\t\r\n\t\r\n', true), { text: 'A\tB\r\n1\t2', type: { kind: 'tsv', format: 'tsv' } });
  assert.equal(pastedSource('A\tB\n1\t\n', true).text, 'A\tB\n1\t', 'a blank last cell stays');
  assert.equal(pastedSource('Load\n1,234\n', true).type.kind, 'tsv', 'one copied column is not split at its commas');
  assert.equal(pastedSource('Load,Lot\n1,A\n').type.kind, 'csv');
  assert.equal(pastedSource('Load\n1,234\n').type.kind, 'tsv');
  const columns = [['Load', 'text'], ['Share', 'text'], ['Lot', 'text'], ['Cost', 'text'], ['Temp', 'number'], ['Empty', 'text'], ['Code', 'text']]
    .map(([name, type]) => ({ name, type }));
  const rows = ['Load\tShare\tLot\tCost\tTemp\tEmpty\tCode', '1,234.5\t12%\tA,1\t$5.00\t7\t\t007', '980\t3%\tB\t($1.25)\t8\t\t010'];
  assert.deepEqual(formattedNumberColumns(rows.join('\r\n'), columns), ['Load', 'Share', 'Cost']);
});

test('Paste data imports copied cells through Quick Import, and page paste leaves text boxes and the worksheet alone', async t => {
  const [{ createApplicationShell }] = await modules;
  const { createQuickImport } = await import('../pyplot/core/quick-import.mjs');
  const { window } = new JSDOM(markup);
  t.after(() => window.close());
  const { document } = window;
  document.getElementById('pyplot-member').hidden = false;
  const surface = createApplicationShell(document).quickImportSurface;
  const sent = [], imported = [], datasets = [{ name: 'Worksheet 1' }];
  let allowed = true;
  const cells = 'Heat\tLoad\r\n1\t2.5\r\n2\t3.5\r\n';
  const api = {
    list: async () => ({ datasets }),
    async discoverSource({ blob, source }) {
      sent.push({ name: blob.name, kind: source.kind, text: await blob.text() });
      return { fingerprint: { size: blob.size, sha256: 'a'.repeat(64) }, discovery: { locations: [],
        previews: { file: { headers: ['Heat', 'Load'], rows: [['1', '2.5'], ['2', '3.5']], rowCount: 2, columnCount: 2 } }, details: {}, diagnostics: {} } };
    },
    validateSource: async () => ({ rows: 2, invalid: 0, columns: [], examples: [] }),
    async importSource({ configuration }) {
      datasets.push({ name: configuration.name });
      return { dataset: { name: configuration.name, rowCount: 2, columnCount: 2, columns: configuration.columns } };
    },
  };
  const quick = createQuickImport({ document, ...surface, api, policy: { kinds: ['csv', 'tsv'], maxSourceBytes: 200 },
    canImport: () => allowed, onReview: () => true, onImported: dataset => imported.push(dataset.name) });
  t.after(() => quick.dispose());
  const [welcome, menu] = surface.pasteButtons;
  const status = surface.toolbar.querySelector('.pp-quick-import > [role=status]');
  const paste = (element, text, html = '') => {
    const event = new window.Event('paste', { bubbles: true, cancelable: true });
    event.clipboardData = { getData: type => type === 'text/html' ? html : text };
    element.dispatchEvent(event);
    return event.defaultPrevented;
  };
  const settle = async count => {
    for (let turn = 0; turn < 200 && imported.length < count; turn++) await new Promise(resolve => setTimeout(resolve, 5));
    await new Promise(resolve => setTimeout(resolve, 5));
    assert.equal(imported.length, count, status.textContent);
  };
  assert.ok(welcome.hidden && menu.hidden);
  assert.equal(paste(document.body, cells), false, 'nothing is read before access is confirmed');
  quick.show('ready');
  assert.ok(!welcome.hidden && !menu.hidden);

  welcome.click();
  const area = document.querySelector('.pp-paste-data textarea');
  assert.equal(document.activeElement, area);
  paste(area, '  ');
  assert.match(status.textContent, /no cells to paste/);
  paste(area, 'x'.repeat(300));
  assert.match(status.textContent, /exceed/);
  allowed = false; paste(area, cells); allowed = true;
  assert.match(status.textContent, /Finish the current workspace edit/);
  assert.equal(sent.length, 0);
  paste(area, cells, '<table><tr><td>');
  await settle(1);
  assert.deepEqual(sent[0], { name: 'Worksheet 2', kind: 'tsv', text: cells.trimEnd() });
  assert.match(status.textContent, /Imported Worksheet 2 · 2 rows × 2 columns\./);
  assert.equal(document.querySelector('.pp-paste-data'), null);

  menu.click();
  const typed = document.querySelector('.pp-paste-data textarea');
  typed.value = cells; typed.dispatchEvent(new window.Event('input'));
  [...document.querySelectorAll('.pp-paste-data button')].find(item => item.textContent === 'Import pasted data').click();
  await settle(2);
  welcome.click();
  document.querySelector('.pp-paste-data textarea').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  assert.equal(document.querySelector('.pp-paste-data'), null);

  assert.equal(paste(document.body, 'an ordinary sentence\nand another'), false);
  assert.equal(paste(document.querySelector('.pp-shell-worksheet'), cells), false);
  assert.equal(paste(document.querySelector('[aria-label="Find in project"]'), cells), false);
  assert.equal(imported.length, 2);
  assert.equal(paste(document.body, cells), true);
  await settle(3);
  assert.deepEqual(imported, ['Worksheet 2', 'Worksheet 3', 'Worksheet 4']);
  quick.show('suspended');
  assert.ok(welcome.hidden && menu.hidden);
  assert.equal(paste(document.body, cells), false);
});

test('an empty worksheet is ready for a paste, and the pasted row decides the headers', async t => {
  const [{ createApplicationShell }] = await modules;
  const { createQuickImport } = await import('../pyplot/core/quick-import.mjs');
  const { window } = new JSDOM(markup);
  t.after(() => window.close());
  const { document } = window;
  document.getElementById('pyplot-member').hidden = false;
  const shell = createApplicationShell(document), surface = shell.quickImportSurface;
  shell.show('ready');
  const sheet = document.querySelector('.pp-blank-sheet'), grid = sheet.querySelector('[role=grid]');
  assert.equal(sheet.hidden, true, 'no paste target before importing is allowed');
  const imported = [];
  const discovery = headers => ({ locations: [], details: {}, diagnostics: {}, previews: { file: headers
    ? { headers: ['7', '2.5'], rows: [['8', '3.5']], rowCount: 1, columnCount: 2 }
    : { headers: null, rows: [['7', '2.5'], ['8', '3.5']], rowCount: 2, columnCount: 2 } } });
  const api = {
    list: async () => ({ datasets: [] }),
    discoverSource: async ({ blob, options }) => ({ fingerprint: { size: blob.size, sha256: 'a'.repeat(64) }, discovery: discovery(options.hasHeaders !== false) }),
    validateSource: async ({ preview }) => ({ rows: preview.rowCount, invalid: 0, columns: [], examples: [] }),
    importSource: async ({ configuration, preview }) => ({ dataset: { name: configuration.name, rowCount: preview.rowCount, columnCount: 2, columns: configuration.columns } }),
  };
  const quick = createQuickImport({ document, ...surface, api, policy: { kinds: ['csv', 'tsv'], maxSourceBytes: 200 },
    canImport: () => true, onReview: () => true, onImported: dataset => imported.push(dataset) });
  t.after(() => quick.dispose());
  quick.show('ready');
  assert.equal(sheet.hidden, false);
  assert.equal(document.querySelector('.pp-blank-sheet-tab').textContent, 'Worksheet 1');
  const at = (row, column) => grid.querySelector(`[data-row="${row}"][data-column="${column}"]`);
  assert.equal(grid.querySelector('[aria-selected]'), at(0, 0));
  assert.deepEqual([...grid.querySelectorAll('[tabindex="0"]')], [at(0, 0)]);
  const key = name => document.activeElement.dispatchEvent(new window.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
  at(0, 0).focus();
  key('ArrowUp');
  assert.equal(document.activeElement.getAttribute('aria-label'), 'Data type of C1');
  key('ArrowLeft'); key('ArrowDown'); key('ArrowLeft');
  assert.equal(document.activeElement, at(0, 0));
  key('ArrowDown'); key('ArrowRight');
  assert.equal(document.activeElement, at(1, 1));
  assert.deepEqual([...grid.querySelectorAll('.pp-sheet-current')].map(item => item.textContent), ['C2', '1']);
  key('5');
  assert.equal(document.activeElement.value, '5', 'typing starts an entry');
  key('Escape');
  assert.equal(document.activeElement, at(1, 1));
  assert.equal(at(1, 1).textContent, '');
  const paste = async (element, count) => {
    const event = new window.Event('paste', { bubbles: true, cancelable: true });
    event.clipboardData = { getData: type => type === 'text/html' ? '' : '7\t2.5\r\n8\t3.5\r\n' };
    element.dispatchEvent(event);
    assert.equal(event.defaultPrevented, true);
    for (let turn = 0; turn < 200 && imported.length < count; turn++) await new Promise(resolve => setTimeout(resolve, 5));
    await new Promise(resolve => setTimeout(resolve, 5));
    assert.equal(imported.length, count, surface.toolbar.textContent);
  };
  await paste(at(1, 1), 1);
  assert.deepEqual([imported[0].name, imported[0].rowCount, imported[0].columns.map(({ name }) => name)], ['Worksheet 1', 2, ['Column 1', 'Column 2']]);
  at(0, 0).focus();
  await paste(at(0, 0), 2);
  assert.deepEqual([imported[1].rowCount, imported[1].columns.map(({ name }) => name)], [1, ['7', '2.5']]);
  const dataset = { id: 'one', name: 'Worksheet 1', version: 1, rowCount: 1, columnCount: 2 };
  shell.setDatasets({ datasets: [dataset], active: dataset });
  assert.ok(sheet.hidden && document.querySelector('.pp-blank-sheet-tab').hidden);
  shell.setDatasets({ datasets: [], active: null });
  assert.equal(sheet.hidden, false, 'deleting the last worksheet brings the empty one back');
  quick.show('suspended');
  assert.equal(sheet.hidden, true);
});

test('worksheet settings start on, survive a reload, and work when storage is blocked', async () => {
  const { WORKSHEET_SETTINGS, worksheetSettings } = await import('../pyplot/core/worksheet-settings.mjs');
  const { createBlankWorksheet } = await import('../pyplot/core/blank-worksheet.mjs');
  const stored = new Map();
  const page = storage => {
    const { window } = new JSDOM('<body></body>', { url: 'https://pyplot.invalid/' });
    Object.defineProperty(window, 'localStorage', storage);
    return window.document;
  };
  const working = { value: { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) } };
  const document = page(working), settings = worksheetSettings(document);
  assert.equal(worksheetSettings(document), settings);
  for (const [id] of WORKSHEET_SETTINGS) assert.equal(settings.on(id), true);
  const sheet = createBlankWorksheet(document);
  const editors = () => sheet.root.querySelectorAll('input').length;
  document.body.append(sheet.root);
  sheet.root.hidden = false;
  const click = (selector, type = 'click') => [...sheet.root.querySelectorAll(selector)][1]
    .dispatchEvent(new document.defaultView.MouseEvent(type, { bubbles: true }));
  // Only the rows on screen exist, plus the names row.
  const rows = sheet.root.querySelectorAll('[data-column="0"]').length;
  assert.ok(rows > 20 && rows < 80);
  const count = name => sheet.root.querySelectorAll('.pp-sheet-' + name).length;
  assert.deepEqual([count('focus'), count('current')], [rows + 100 - 1, 2]);
  click('thead tr:first-child th');
  assert.deepEqual([count('picked'), count('focus'), count('current')], [rows, 0, 1]);
  click('tbody th');
  assert.deepEqual([count('picked'), count('current')], [100, 1]);
  click('thead tr:first-child th', 'dblclick');
  assert.equal(editors(), 1);
  sheet.root.querySelector('input').dispatchEvent(new document.defaultView.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  for (const [id] of WORKSHEET_SETTINGS) settings.set(id, false);
  const reloaded = worksheetSettings(page(working));
  for (const [id] of WORKSHEET_SETTINGS) assert.equal(reloaded.on(id), false);
  sheet.root.querySelector('[data-row="3"][data-column="3"]').focus();
  click('thead tr:first-child th'); click('thead tr:first-child th', 'dblclick');
  assert.deepEqual([count('picked'), count('focus'), count('current'), editors()], [0, 0, 0, 0]);
  settings.set('focus', true);
  assert.equal(count('focus'), rows + 100 - 1);
  const blocked = worksheetSettings(page({ get() { throw new Error('Blocked'); } }));
  blocked.set('row', false);
  assert.deepEqual([blocked.on('row'), blocked.on('focus')], [false, true]);
});

test('a phone shows results first and the project list last, and the pane buttons go there', async t => {
  const [{ createApplicationShell }] = await modules;
  const { window } = new JSDOM(markup, { url: 'https://pyplot.invalid/pyplot/', pretendToBeVisual: true });
  t.after(() => window.close());
  const { document } = window, scrolled = [];
  const phone = { matches: true, addEventListener(type, listener) { this.change = listener; } };
  window.matchMedia = query => query === '(max-width: 750px)' ? phone : { matches: false, addEventListener() {} };
  window.HTMLElement.prototype.scrollIntoView = function () { scrolled.push(this.id); };
  const shell = createApplicationShell(document);
  document.getElementById('pyplot-member').hidden = false;
  shell.show('ready');
  const panes = () => [...document.querySelectorAll('#pp-results-pane, #pp-worksheet-pane, #pp-project-navigator')].map(pane => pane.id);
  const button = name => [...document.querySelectorAll('.pp-shell-titlebar button')].find(item => item.textContent === name);
  assert.deepEqual(panes(), ['pp-results-pane', 'pp-worksheet-pane', 'pp-project-navigator']);
  button('Project navigator').click();
  assert.deepEqual(scrolled, ['pp-project-navigator']);
  const navigator = document.getElementById('pp-project-navigator');
  assert.equal(navigator.hidden, false, 'a pane further down is shown, not hidden out of sight');
  assert.equal(document.activeElement, navigator);
  phone.matches = false;
  phone.change();
  assert.equal(panes()[0], 'pp-project-navigator', 'a wide screen keeps the list on the left');
  button('Project navigator').click();
  assert.equal(navigator.hidden, true);
  assert.equal(scrolled.length, 1);
});

test('the open workspace hides the site footer, keeps its legal links, and showing rows leaves the tools closed', async t => {
  const [{ createApplicationShell }] = await modules;
  const { window } = new JSDOM(markup, { url: 'https://pyplot.invalid/pyplot/' });
  t.after(() => window.close());
  const { document } = window, open = () => document.body.classList.contains('pp-workspace-open');
  const shell = createApplicationShell(document);
  assert.equal(open(), false, 'visitors keep the ordinary page');
  shell.show('ready'); assert.equal(open(), true);
  assert.deepEqual([...document.querySelectorAll('.pp-shell-status details a')].map(link => [link.textContent, link.getAttribute('href')]),
    [['Privacy Policy', '/privacy'], ['Terms of Use', '/terms']]);
  const tools = document.getElementById('pp-worksheet-tools');
  shell.reveal(document.getElementById('pe-scroll')); assert.equal(tools.hidden, true);
  shell.reveal(document.getElementById('pp-explorer')); assert.equal(tools.hidden, false, 'the Data explorer command still opens them');
  shell.show('denied'); assert.equal(open(), false);
  assert.match(readFileSync(new URL('../pyplot/shell.css', require('node:url').pathToFileURL(__filename)), 'utf8'), /body\.pp-workspace-open > footer\.site \{ display: none; \}/);
});
