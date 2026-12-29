import {DISTRIBUTION_PLOTS} from './distribution-plot-kinds.mjs';

export const CONTROL_CHART_GROUPS = Object.freeze([
  {label: 'Variable Chart', ids: Object.freeze(['stat.control', 'stat.xbar-r', 'stat.xbar-s', 'stat.median-r'])},
  {label: 'Attributes Charts', ids: Object.freeze(['stat.c-chart', 'stat.u-chart', 'stat.p-chart', 'stat.np-chart'])},
].map(Object.freeze));

export const PLOT_COMMANDS = Object.freeze([
  Object.freeze({id: 'graph.create', category: 'Graph', label: 'Scatterplot', icon: 'scatterplot', target: 'pp-scatterplot', plotType: 'scatter', key: 's'}),
  Object.freeze({id:'graph.scatter-3d',category:'Graph',label:'3D Scatter & Bubble Plot',icon:'scatter-3d',target:'pp-scatter-3d',plotType:'scatter-3d',fragment:'plot-scatter-3d'}),
  Object.freeze({id: 'graph.marginal', category: 'Graph', label: 'Marginal Plot', icon: 'marginal-plot', target: 'pp-scatterplot', plotType: 'marginal', fragment: 'plot-marginal'}),
  Object.freeze({id:'graph.residual360',category:'Graph',label:'Residual360',icon:'residual360',target:'pp-scatterplot',plotType:'residual360',fragment:'plot-residual360'}),
  Object.freeze({id:'graph.scatter-bubble-fusion',category:'Graph',label:'Scatter & Bubble Fusion',icon:'scatter-bubble-fusion',target:'pp-scatterplot',plotType:'scatter-bubble-fusion',fragment:'plot-scatter-bubble-fusion'}),
  Object.freeze({id: 'graph.scatter-trio', category: 'Graph', label: 'ScatterPlot Trio', icon: 'scatter-trio', target: 'pp-scatterplot', plotType: 'trio', fragment: 'plot-scatter-trio'}),
  Object.freeze({id: 'graph.histogram', category: 'Graph', label: 'Histogram', icon: 'histogram', target: 'pp-statistical-profile', plotType: 'histogram', fragment: 'plot-histogram'}),
  Object.freeze({id: 'graph.boxplot', category: 'Graph', label: 'Box Plot', icon: 'boxplot', target: 'pp-boxplot', plotType: 'boxplot', fragment: 'plot-boxplot'}),
  Object.freeze({id: 'graph.boxviolin', category: 'Graph', label: 'BoxViolin', icon: 'boxviolin', target: 'pp-boxviolin', plotType: 'boxviolin', fragment: 'plot-boxviolin'}),
  Object.freeze({id: 'graph.box-histogram', category: 'Graph', label: 'Box Plot + Histogram', icon: 'box-histogram', target: 'pp-box-histogram', plotType: 'box-histogram', fragment: 'plot-box-histogram'}),
  Object.freeze({id: 'graph.raincloud', category: 'Graph', label: 'Raincloud Plot', icon: 'raincloud', target: 'pp-raincloud', plotType: 'raincloud', fragment: 'plot-raincloud'}),
  Object.freeze({id: 'graph.violin', category: 'Graph', label: 'Violin Plot', icon: 'violin', target: 'pp-violin', plotType: 'violin', fragment: 'plot-violin'}),
  Object.freeze({id:'graph.generalized-scatter-matrix',category:'Graph',label:'Enhanced Generalized Scatterplot Matrix (GPM)',icon:'generalized-scatter-matrix',target:'pp-generalized-scatter-matrix',plotType:'generalized-scatter-matrix',fragment:'plot-generalized-scatter-matrix'}),
  Object.freeze({id: 'graph.scatter-matrix', category: 'Graph', label: 'Scatter Matrix', icon: 'scatter-matrix', target: 'pp-scatter-matrix', plotType: 'scatter-matrix', fragment: 'plot-scatter-matrix'}),
  Object.freeze({id: 'graph.correlation-heatmap', category: 'Graph', label: 'Correlation Heatmap', icon: 'correlation-heatmap', target: 'pp-correlation-heatmap', plotType: 'correlation-heatmap', fragment: 'plot-correlation-heatmap'}),
  Object.freeze({id: 'graph.correlation-bubble-matrix', category: 'Graph', label: 'Correlation Bubble Matrix', icon: 'correlation-bubble-matrix', target: 'pp-correlation-bubble-matrix', plotType: 'correlation-bubble-matrix', fragment: 'plot-correlation-bubble-matrix'}),
  Object.freeze({id: 'graph.density', category: 'Graph', label: 'Density Plot', icon: 'density', target: 'pp-density', plotType: 'density', fragment: 'plot-density'}),
  Object.freeze({id:'graph.regression',category:'Graph',label:'Simple Linear Regression',icon:'regression',target:'pp-scatterplot',plotType:'regression',fragment:'plot-regression'}),
  Object.freeze({id:'graph.quantile-regression',category:'Graph',label:'Quantile Regression Plot',icon:'quantile-regression',target:'pp-scatterplot',plotType:'quantile-regression',fragment:'plot-quantile-regression'}),
  ...Object.entries(DISTRIBUTION_PLOTS).map(([kind,label])=>Object.freeze({id:'graph.'+kind,category:'Graph',label,
    icon:kind,target:'pp-'+kind,plotType:kind,fragment:'plot-'+kind})),
  Object.freeze({id:'graph.pareto',category:'Graph',label:'Pareto Chart',icon:'pareto',target:'pp-pareto',plotType:'pareto',fragment:'plot-pareto'}),
  Object.freeze({id:'graph.time-series',category:'Graph',label:'Time Series Plot',icon:'time-series',target:'pp-time-series',plotType:'time-series',fragment:'plot-time-series'}),
  Object.freeze({id:'graph.bar-chart',category:'Graph',label:'Bar Chart',icon:'bar-chart',target:'pp-bar-chart',plotType:'bar-chart',fragment:'plot-bar-chart'}),
  Object.freeze({id:'graph.tornado',category:'Graph',label:'Tornado Chart',icon:'tornado',target:'pp-tornado',plotType:'tornado',fragment:'plot-tornado'}),
]);

export const PLOT_FAMILIES = Object.freeze([
  {label: 'Distribution Analysis', icon: 'histogram',
    charts: ['graph.histogram', 'graph.boxplot', 'graph.violin', 'graph.density', 'graph.ecdf', 'graph.probability', 'graph.probability-distributions', 'graph.distribution-fit-comparison']},
  {label: 'Relationship Analysis', icon: 'scatterplot',
    charts: ['graph.create', 'graph.scatter-3d', 'graph.scatter-matrix', 'graph.generalized-scatter-matrix', 'graph.correlation-heatmap', 'graph.correlation-bubble-matrix', 'graph.regression', 'graph.quantile-regression', 'graph.time-series']},
  {label: 'Comparison Analysis', icon: 'graph',
    charts: ['graph.bar-chart', 'graph.tornado']},
  {label: 'Quality Analysis', icon: 'control',
    charts: ['graph.pareto', 'stat.run-chart', ...CONTROL_CHART_GROUPS.flatMap(group => group.ids)]},
  {label: 'PlotFusion', icon: 'scatter-trio',
    charts: ['graph.scatter-bubble-fusion', 'graph.scatter-trio', 'graph.boxviolin', 'graph.box-histogram', 'graph.marginal', 'graph.ecdf-probability', 'graph.raincloud', 'graph.residual360']},
].map(({charts, ...family}) => Object.freeze({...family, charts: Object.freeze(charts)})));

const commands = [
  { id: 'file.new', category: 'File', label: 'New project', icon: 'new', control: 'wp-new' },
  { id: 'file.save', category: 'File', label: 'Save project', icon: 'save', control: 'wp-save' },
  { id: 'help.connection', category: 'Help', label: 'Check workspace connection', control: 'pyplot-test-workspace' },
  { id: 'file.workspaces', category: 'File', label: 'Open project', hint: 'Open, rename or export a saved project', icon: 'open', target: 'pp-workspace-persistence', key: 'w' },
  { id: 'data.datasets', category: 'Data', label: 'Datasets', target: 'pp-dataset-manager', key: 'd' },
  { id: 'file.import', category: 'File', label: 'Import data', hint: 'Import data: choose the sheets, columns and data types first', icon: 'import', target: 'pyplot-import-wizard', key: 'i' },
  { id: 'view.explorer', category: 'View', label: 'Data explorer', target: 'pp-explorer', key: 'e' },
  { id: 'data.validate', category: 'Data', label: 'Data validation', target: 'pv-panel', key: 'v' },
  { id: 'stat.profile', category: 'Stat', label: 'Statistical profile', icon: 'stat', target: 'pp-statistical-profile', key: 'p' },
  { id: 'data.transform', category: 'Data', label: 'Transform data', target: 'pp-transformation', key: 't' },
  { id: 'stat.configure', category: 'Stat', label: 'Configure analysis', control: 'pp-open-analysis' },
  { id: 'data.select-variables', category: 'Data', label: 'Select variables', target: 'pp-variable-selector', key: 'r' },
  { id: 'data.prepare-analysis', category: 'Data', label: 'Prepare analysis data', target: 'pp-analysis-data', key: 'a' },
  { id: 'view.theme-gallery', category: 'Tools', label: 'Theme gallery', target: 'pp-theme-gallery', key: 'g' },
  { id: 'stat.doe', category: 'Stat', label: 'Create Factorial Design', icon: 'doe', target: 'pp-doe-design', fragment: 'doe-design' },
  { id: 'stat.doe-define-factorial', category: 'Stat', label: 'Define Custom Factorial Design', icon: 'doe', target: 'pp-doe-define-factorial', fragment: 'doe-define-factorial' },
  { id: 'stat.doe-experiment', category: 'Stat', label: 'Manage Factorial Experiment', icon: 'doe', target: 'pp-doe-experiment', fragment: 'doe-experiment' },
  { id: 'stat.doe-mixture-design', category: 'Stat', label: 'Create Mixture Design', icon: 'doe', target: 'pp-doe-mixture-design', fragment: 'doe-mixture-design' },
  { id: 'stat.doe-mixture', category: 'Stat', label: 'Analyze Mixture Design', icon: 'doe', target: 'pp-doe-mixture', plotType: 'doe-mixture', fragment: 'doe-mixture' },
  { id: 'stat.doe-taguchi-design', category: 'Stat', label: 'Create Taguchi Design', icon: 'doe', target: 'pp-doe-taguchi-design', fragment: 'doe-taguchi-design' },
  { id: 'stat.doe-taguchi', category: 'Stat', label: 'Analyze Taguchi Design', icon: 'doe', target: 'pp-doe-taguchi', plotType: 'doe-taguchi', fragment: 'doe-taguchi' },
  { id: 'stat.doe-optimal', category: 'Stat', label: 'Optimal Design', icon: 'doe', target: 'pp-doe-optimal', plotType: 'doe-optimal', fragment: 'doe-optimal' },
  { id: 'stat.doe-optimizer', category: 'Stat', label: 'Response Optimizer', icon: 'doe', target: 'pp-doe-optimizer', plotType: 'doe-optimizer', fragment: 'doe-optimizer' },
  { id: 'stat.doe-axial', category: 'Stat', label: 'Add Axial Points', icon: 'doe', target: 'pp-doe-axial', fragment: 'doe-axial' },
  { id: 'stat.doe-foldover', category: 'Stat', label: 'Fold Over Worksheet', icon: 'doe', target: 'pp-doe-foldover', fragment: 'doe-foldover' },
  { id: 'stat.doe-factorial', category: 'Stat', label: 'Analyze Factorial Design', icon: 'doe', target: 'pp-doe-factorial', plotType: 'doe-factorial', fragment: 'doe-factorial' },
  { id: 'stat.control', category: 'Stat', label: 'I-MR Chart', icon: 'control', target: 'pp-i-mr', plotType: 'i-mr', fragment: 'stat-i-mr' },
  { id: 'stat.xbar-r', category: 'Stat', label: 'Xbar–R Chart', icon: 'control', target: 'pp-xbar-r', plotType: 'xbar-r', fragment: 'stat-xbar-r' },
  { id: 'stat.run-chart', category: 'Stat', label: 'Run Chart', icon: 'time-series', target: 'pp-run-chart', plotType: 'run-chart', fragment: 'stat-run-chart' },
  { id: 'stat.median-r', category: 'Stat', label: 'Median–R Chart', icon: 'control', target: 'pp-median-r', plotType: 'median-r', fragment: 'stat-median-r' },
  { id: 'stat.xbar-s', category: 'Stat', label: 'Xbar–S Chart', icon: 'control', target: 'pp-xbar-s', plotType: 'xbar-s', fragment: 'stat-xbar-s' },
  { id: 'stat.c-chart', category: 'Stat', label: 'C Chart', icon: 'control', target: 'pp-c-chart', plotType: 'c-chart', fragment: 'stat-c-chart' },
  { id: 'stat.u-chart', category: 'Stat', label: 'U Chart', icon: 'control', target: 'pp-u-chart', plotType: 'u-chart', fragment: 'stat-u-chart' },
  { id: 'stat.p-chart', category: 'Stat', label: 'P Chart', icon: 'control', target: 'pp-p-chart', plotType: 'p-chart', fragment: 'stat-p-chart' },
  { id: 'stat.np-chart', category: 'Stat', label: 'NP Chart', icon: 'control', target: 'pp-np-chart', plotType: 'np-chart', fragment: 'stat-np-chart' },
  { id:'stat.time-series',category:'Stat',label:'Time Series Plot',icon:'time-series',target:'pp-time-series',plotType:'time-series',fragment:'stat-time-series' },
  { id: 'stat.one-way-anova', category: 'Stat', label: 'One-Way ANOVA', icon: 'one-way-anova', target: 'pp-one-way-anova', plotType: 'one-way-anova', fragment: 'stat-one-way-anova' },
  { id: 'stat.two-way-anova', category: 'Stat', label: 'Two-Way ANOVA', icon: 'two-way-anova', target: 'pp-two-way-anova', plotType: 'two-way-anova', fragment: 'stat-two-way-anova' },
  { id: 'stat.one-sample-t', category: 'Stat', label: '1-Sample t', icon: 'one-sample-t', target: 'pp-one-sample-t', plotType: 'one-sample-t', fragment: 'stat-one-sample-t' },
  { id: 'stat.two-sample-t', category: 'Stat', label: '2-Sample t', icon: 'two-sample-t', target: 'pp-two-sample-t', plotType: 'two-sample-t', fragment: 'stat-two-sample-t' },
  { id: 'stat.paired-t', category: 'Stat', label: 'Paired t', icon: 'paired-t', target: 'pp-paired-t', plotType: 'paired-t', fragment: 'stat-paired-t' },
  { id: 'stat.capability', category: 'Stat', label: 'Capability Analysis', icon: 'capability', target: 'pp-capability', plotType: 'capability', fragment: 'stat-capability' },
  { id: 'stat.regression', category: 'Stat', label: 'Simple Linear Regression', icon: 'regression', target: 'pp-scatterplot', plotType: 'regression' },
  { id: 'stat.quantile-regression', category: 'Stat', label: 'Quantile Regression', icon: 'quantile-regression', target: 'pp-quantile-model', plotType: 'quantile-model', fragment: 'stat-quantile-regression' },
  { id: 'stat.quantile-saved-model', category: 'Stat', label: 'Score saved quantile model', icon: 'quantile-regression', target: 'pp-quantile-saved-model' },
  { id: 'edit.undo', category: 'Edit', label: 'Undo', icon: 'undo', control: 'pe-undo' },
  { id: 'edit.redo', category: 'Edit', label: 'Redo', icon: 'redo', control: 'pe-redo' },
  {id:'graph.probability-distributions',category:'Graph',label:'Probability Distributions',icon:'probability-distributions',target:'pp-probability-distributions',fragment:'probability-distributions'},
  {id:'calc.probability-distributions',category:'Calc',label:'Probability Distributions',icon:'probability-distributions',target:'pp-probability-distributions'},
  ...PLOT_COMMANDS,
  { id: 'assistant.open', category: 'Assistant', label: 'Assistant', reason: 'The Assistant requires separate authorization and qualification.' },
];

export const APPLICATION_COMMANDS = Object.freeze(commands.map(command => Object.freeze(command)));
const byId = new Map(APPLICATION_COMMANDS.map(command => [command.id, command]));
const byAnchor = new Map(APPLICATION_COMMANDS.filter(command => command.key || command.fragment).map(command => ['#' + (command.fragment ?? command.target), command]));
const byKey = new Map(APPLICATION_COMMANDS.filter(command => command.key).map(command => [command.key, command]));

// A tool window floats over the workspace. Scroll its contents to the target, and
// move the page only as far as needed to keep the title bar and Close button visible.
function showTarget(target) {
  const body = target.closest('.pp-tool-window-body');
  if (!body) {
    target.scrollIntoView({ block: 'start' });
    return;
  }
  const inset = parseFloat(target.ownerDocument.defaultView.getComputedStyle(body).paddingTop) || 0;
  body.scrollTop += target.getBoundingClientRect().top - body.getBoundingClientRect().top - inset;
  body.closest('.pp-tool-window').querySelector('.pp-tool-window-titlebar').scrollIntoView({ block: 'nearest' });
}

export function bindApplicationCommands({ document, getState, authorize, reveal = () => {}, canReveal = () => false,
  prepare = () => {}, onExecuted = () => {} }) {
  const workspace = document.getElementById('pyplot-member');
  const navigation = workspace.querySelector('nav[aria-label="PyPlot workspace"]');
  const status = document.getElementById('pp-command-status');
  const browser = document.defaultView;
  let revision = 0;
  let disposed = false;

  function findTarget(command) {
    return workspace.querySelector('#' + (command.control ?? command.target));
  }
  function capability(id) {
    const command = byId.get(id);
    let reason = command?.reason;
    if (!command) reason = 'Unknown workspace command.';
    else if (disposed || getState() !== 'ready') reason = 'Verified administrator access is required.';
    else if (!reason) {
      const target = findTarget(command);
      if (!target || target.closest('[inert]') ||
          (target.closest('[hidden]') && !canReveal(target))) reason = 'This workspace view is unavailable.';
      else if (command.control && (target.disabled || target.getAttribute('aria-disabled') === 'true')) {
        reason = target.getAttribute('aria-description') || 'Not available right now.';
      }
    }
    return { enabled: !reason, reason: reason ?? null };
  }

  async function execute(id) {
    const ticket = ++revision;
    const availability = capability(id);
    if (!availability.enabled) {
      if (!disposed && getState() === 'ready') status.textContent = availability.reason;
      return availability;
    }
    status.textContent = '';
    let isCurrent;
    try {
      isCurrent = await authorize();
    } catch {
      if (ticket === revision && !disposed && getState() === 'ready') {
        status.textContent = 'Workspace access could not be verified.';
      }
      return { enabled: false, reason: 'Workspace access could not be verified.' };
    }
    if (ticket !== revision || !isCurrent() || !capability(id).enabled) {
      return { enabled: false, reason: 'The workspace command was superseded.' };
    }
    const command = byId.get(id);
    const target = findTarget(command);
    prepare(command);
    // The window is named after the tool, so several open windows can be told apart.
    reveal(target, command.plotType || command.id === 'stat.quantile-regression' ? command.label : undefined);
    if (command.control) {
      target.focus({ preventScroll: true });
      target.click();
      onExecuted(id);
      return availability;
    }
    const hash = '#' + (command.fragment ?? target.id);
    if (browser.location.hash !== hash) browser.history.pushState(null, '', hash);
    if (target.localName === 'details') target.open = true;
    const focus = target.localName === 'details' ? target.querySelector('summary') : target;
    focus.focus({ preventScroll: true });
    showTarget(target);
    onExecuted(id);
    return availability;
  }

  function linkCommand(link) {
    return link && byAnchor.get(link.getAttribute('href'));
  }

  for (const link of navigation.querySelectorAll('a[href]')) {
    const command = linkCommand(link);
    if (command?.key) link.setAttribute('aria-keyshortcuts', command.key.toUpperCase());
  }
  // Use this document's AbortSignal, including when another window renders the workspace.
  const events = new browser.AbortController();
  function routeFragment() {
    const command = byAnchor.get(browser.location.hash);
    if (command && capability(command.id).enabled) void execute(command.id);
  }
  browser.addEventListener('popstate', routeFragment, {signal: events.signal});
  workspace.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const command = linkCommand(event.target.closest?.('a[href]'));
    if (!command) return;
    event.preventDefault();
    void execute(command.id);
  }, { signal: events.signal });
  navigation.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.isComposing || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const link = event.target.closest?.('a[href]');
    if (!linkCommand(link)) return;
    const command = byKey.get(event.key.toLowerCase());
    if (!command || !capability(command.id).enabled) return;
    event.preventDefault();
    void execute(command.id);
  }, { signal: events.signal });

  return Object.freeze({
    capability,
    execute,
    routeFragment,
    clear() {
      revision++;
      status.textContent = '';
    },
    dispose() {
      disposed = true;
      events.abort();
      revision++;
      status.textContent = '';
    },
  });
}
