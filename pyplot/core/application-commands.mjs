const commands = [
  { id: 'file.workspaces', category: 'File', label: 'Workspaces', icon: 'open', target: 'pp-workspace-persistence', key: 'w' },
  { id: 'data.datasets', category: 'Data', label: 'Datasets', target: 'pp-dataset-manager', key: 'd' },
  { id: 'file.import', category: 'File', label: 'Import wizard', icon: 'import', target: 'pyplot-import-wizard', key: 'i' },
  { id: 'view.explorer', category: 'View', label: 'Data explorer', target: 'pp-explorer', key: 'e' },
  { id: 'data.validate', category: 'Data', label: 'Data validation', target: 'pv-panel', key: 'v' },
  { id: 'stat.profile', category: 'Stat', label: 'Statistical profile', icon: 'stat', target: 'pp-statistical-profile', key: 'p' },
  { id: 'data.transform', category: 'Data', label: 'Transform data', target: 'pp-transformation', key: 't' },
  { id: 'data.select-variables', category: 'Data', label: 'Select variables', target: 'pp-variable-selector', key: 'r' },
  { id: 'data.prepare-analysis', category: 'Data', label: 'Prepare analysis data', target: 'pp-analysis-data', key: 'a' },
  { id: 'view.theme-gallery', category: 'View', label: 'Theme gallery', target: 'pp-theme-gallery', key: 'g' },
  { id: 'graph.create', category: 'Graph', label: 'Create graph', icon: 'graph', reason: 'The plot designer is planned for Phase 3.' },
  { id: 'assistant.open', category: 'Assistant', label: 'Assistant', reason: 'The Assistant requires separate authorization and qualification.' },
];

export const APPLICATION_COMMANDS = Object.freeze(commands.map(command => Object.freeze(command)));
const byId = new Map(APPLICATION_COMMANDS.map(command => [command.id, command]));
const byAnchor = new Map(APPLICATION_COMMANDS.filter(command => command.target).map(command => ['#' + command.target, command]));
const byKey = new Map(APPLICATION_COMMANDS.filter(command => command.key).map(command => [command.key, command]));

export function bindApplicationCommands({ document, getState, authorize }) {
  const workspace = document.getElementById('pyplot-member');
  const navigation = workspace.querySelector('nav[aria-label="PyPlot workspace"]');
  const status = document.getElementById('pp-command-status');
  const browser = document.defaultView;
  let revision = 0;
  let disposed = false;

  function capability(id) {
    const command = byId.get(id);
    let reason = command?.reason;
    if (!command) reason = 'Unknown workspace command.';
    else if (disposed || getState() !== 'ready') reason = 'Verified administrator access is required.';
    else if (!reason) {
      const target = workspace.querySelector('#' + command.target);
      if (!target || target.closest('[hidden]')) reason = 'This workspace view is unavailable.';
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
    const target = document.getElementById(byId.get(id).target);
    const hash = '#' + target.id;
    if (browser.location.hash !== hash) browser.history.pushState(null, '', hash);
    if (target.localName === 'details') target.open = true;
    const focus = target.localName === 'details' ? target.querySelector('summary') : target;
    focus.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'start' });
    return availability;
  }

  function linkCommand(link) {
    return link && byAnchor.get(link.getAttribute('href'));
  }

  for (const link of navigation.querySelectorAll('a[href]')) {
    const command = linkCommand(link);
    if (command) link.setAttribute('aria-keyshortcuts', command.key.toUpperCase());
  }
  // Use this document's AbortSignal, including when another window renders the workspace.
  const events = new browser.AbortController();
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
