(function () {
  'use strict';
  // Shared by /admin-exam-access, /admin-tool-access (body data-access-scope="tool")
  // and /admin-pyplot-access ("pyplot": the same tool grants, for the one key 'pyplot').
  // The static pages ship only a neutral "Checking access…" state. Nothing below
  // is built until the existing administrator check passes; the RPCs enforce
  // permissions on every call regardless of what this page shows.
  const byId = id => document.getElementById(id);
  const pyplot = document.body.dataset.accessScope === 'pyplot';
  const tools = pyplot || document.body.dataset.accessScope === 'tool';
  // PyPlot is managed on its own page only.
  const inScope = row => !tools || (row.tool_key === 'pyplot') === pyplot;
  const item = tools ? 'tool' : 'certification';
  const PAGE_PATH = pyplot ? '/admin-pyplot-access' : tools ? '/admin-tool-access' : '/admin-exam-access';
  const SOON_MS = 14 * 24 * 60 * 60 * 1000;
  const SVG_NS = 'http://www.w3.org/2000/svg';
  // Wording that changes with the scope: exams have learners, tools have accounts.
  const words = tools ? {
    title: pyplot ? 'PyPlot access' : 'Tool access', person: 'account', Person: 'Account', items: 'tools', Items: pyplot ? 'PyPlot' : 'Tools', Item: 'Tool',
    lede: pyplot ? 'Answer requests, see who can open the workspace, or look up any account.' :
      'Answer requests, see who has each tool, or look up any account.',
    find: 'Find an account', findButton: 'Find account',
    back: pyplot ? {href: '/pyplot/', text: '← PyPlot'} : {href: '/engineering-tools', text: '← Engineering tools'},
    noun: 'account'
  } : {
    title: 'Exam access', person: 'learner', Person: 'Learner', items: 'certifications', Items: 'Certifications', Item: 'Certification',
    lede: 'Answer requests, see who has each certification, or look up any learner.',
    find: 'Find a learner', findButton: 'Find learner',
    back: {href: '/exam-practice', text: '← Practice Certification Exams'},
    noun: 'learner'
  };
  // Both screens share confirmation, timeout, revision and stale-account guards.
  // Normalize at this boundary; database tool/exam grants remain independent.
  function responseData(data) {
    if (!tools || !data) return data;
    const row = value => ({...value, exam_key:value.tool_key});
    return {...data, exams:data.tools?.filter(inScope).map(row), requests:data.requests?.filter(inScope).map(row),
      history:data.history?.filter(inScope).map(row), next_cursor:data.next_cursor ? {
        after_time:data.next_cursor.after_time, after_user:data.next_cursor.after_user,
        after_exam:data.next_cursor.after_tool
      } : null};
  }
  const labels = {locked:'No access',granted:'Access granted',expired:'Expired',revoked:'Revoked',administrator:'Administrator access',coming_soon:'Coming soon',retired:'Retired'};
  let auth, account = null, selected = null, cursor = null, epoch = 0, busy = false, ready = false, decision = null, people = null, queueTicket = 0;
  const active = new Set(); // every outstanding request, so sign-out can stop them all
  let built = false, requestRows = [], lastCard = null, sheetInert = [], sheetTrigger = null, sheetModal = false;
  const shell = () => window.UpskillAdminShell;
  const message = text => { const node = byId('exam-admin-status'); if (node) node.textContent = text; };
  const notify = (text, tone) => { const s = shell(); if (s && typeof s.toast === 'function') s.toast(text, {tone}); };
  const dateText = value => value ? new Date(value).toLocaleString() : 'No expiry';
  const midnight = date => new Date(date.getFullYear(), date.getMonth(), date.getDate());
  function ago(value) {
    const days = Math.round((midnight(new Date()) - midnight(new Date(value))) / 86400000);
    return !Number.isFinite(days) ? '' : days <= 0 ? 'today' : days === 1 ? 'yesterday' : days < 30 ? days + ' days ago' : 'on ' + new Date(value).toLocaleDateString();
  }
  const localValue = date => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  function element(tag, text, className) {
    const node = document.createElement(tag); node.textContent = text;
    if (className) node.className = className;
    return node;
  }
  function attrs(node, values) { Object.entries(values).forEach(([key, value]) => node.setAttribute(key, value)); return node; }
  function icon(d) {
    const svg = attrs(document.createElementNS(SVG_NS, 'svg'), {viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.8','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',focusable:'false'});
    const path = document.createElementNS(SVG_NS, 'path'); path.setAttribute('d', d); svg.appendChild(path);
    return svg;
  }
  const ICON_SEARCH = 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4';
  const ICON_INBOX = 'M4 13h4l2 3h4l2-3h4M5.5 5h13L21 13v6H3v-6z';
  function empty(id, title, text, action) {
    const box = element('div', '', 'adm-empty'); box.id = id;
    box.append(icon(id === 'exam-detail-empty' ? ICON_INBOX : ICON_SEARCH),
      element('h3', title), element('p', text));
    if (action) {
      const button = element('button', action.label, 'adm-btn adm-btn--secondary'); button.type = 'button';
      if (action.id) button.id = action.id;
      button.addEventListener('click', action.run); box.append(button);
    }
    return box;
  }
  function field(id, labelText, input, helpText) {
    const wrap = element('div', '', 'adm-field');
    const label = element('label', labelText); label.htmlFor = id; input.id = id;
    wrap.append(label, input);
    if (helpText) { const help = element('p', helpText, 'adm-help'); help.id = id + '-help'; input.setAttribute('aria-describedby', help.id); wrap.append(help); }
    return wrap;
  }
  function button(id, text, variant, type = 'button') {
    const node = element('button', text, 'adm-btn adm-btn--' + variant); node.id = id; node.type = type;
    return node;
  }

  /* ---------- Build the workspace (only after the administrator check passes) ---------- */
  function build() {
    const main = byId('admin-main');
    const back = element('p', '', 'adm-help');
    const backLink = element('a', words.back.text); backLink.href = words.back.href; back.append(backLink);
    const title = element('h1', words.title, 'adm-page-title'); title.id = 'exam-admin-title'; title.tabIndex = -1;
    const lede = element('p', words.lede, 'adm-lede');
    // Polite live region for search, load and save progress (toasts add a visual summary).
    const status = attrs(element('p', '', 'adm-help'), {role:'status','aria-live':'polite'}); status.id = 'exam-admin-status';

    const controls = element('div', ''); controls.id = 'exam-admin-controls';

    // Title on the left, find box on the right.
    const topline = element('div', '', 'adm-topline'), intro = element('div', '');
    intro.append(title, lede);
    const search = element('form', '', 'adm-search'); search.id = 'exam-member-search'; search.noValidate = false;
    const email = attrs(document.createElement('input'), {type:'email',required:'',maxlength:'254',autocomplete:'off',placeholder:tools ? 'Complete email, such as name@example.com' : 'Complete email, such as learner@example.com'});
    const emailField = field('exam-member-email', words.find, email); emailField.firstChild.id = 'member-heading';
    search.append(emailField, button('exam-member-find', words.findButton, 'primary', 'submit'));
    topline.append(intro, search);

    // One card: requests on the left, the open account on the right.
    const layout = element('div', '', 'adm-layout');
    const requestsPanel = attrs(element('section', '', 'adm-layout-list'), {'aria-labelledby':'exam-requests-heading'}); requestsPanel.id = 'exam-requests';
    const requestsHead = element('div', '', 'adm-list-head');
    const requestsHeading = element('h2', 'Requests', 'adm-section-title'); requestsHeading.id = 'exam-requests-heading';
    const requestsCount = element('span', '', 'adm-count adm-count--waiting'); requestsCount.id = 'exam-requests-count'; requestsCount.hidden = true;
    requestsHead.append(requestsHeading, requestsCount, button('exam-requests-refresh', 'Refresh', 'quiet'));
    const filters = element('div', '', 'adm-filters'); filters.id = 'exam-requests-filters'; filters.hidden = true;
    filters.append(field('exam-filter-item', words.Item, document.createElement('select')));
    const requestsStatus = attrs(element('p', 'Loading…', 'adm-help'), {role:'status'}); requestsStatus.id = 'exam-requests-status';
    const list = attrs(element('ul', '', 'adm-rows'), {role:'list','aria-labelledby':'exam-requests-heading'}); list.id = 'exam-request-list';
    const next = button('exam-requests-next', 'Next 25 requests', 'secondary'); next.hidden = true;
    requestsPanel.append(requestsHead, filters, list, requestsStatus, next);

    const detail = attrs(element('section', '', 'adm-layout-detail'), {'aria-label':'Selected ' + words.noun}); detail.id = 'exam-detail';
    const nothing = empty('exam-detail-empty', 'Nothing selected', 'Choose a request, or find ' + (tools ? 'an account' : 'a learner') + ' by email.');
    const notFound = empty('exam-member-empty', 'No account found',
      'Check the complete email address and try again. Only existing, confirmed accounts can receive access.',
      {label:'Try another email', run:() => { const input = byId('exam-member-email'); input.select(); input.focus(); }});
    notFound.hidden = true;

    const member = attrs(element('div', ''), {role:'group','aria-labelledby':'exam-member-title'}); member.id = 'exam-member'; member.hidden = true;
    const summary = element('div', '', 'adm-summary');
    const who = element('div', '');
    const memberTitle = element('h2', ''); memberTitle.id = 'exam-member-title'; memberTitle.tabIndex = -1;
    const memberState = element('p', ''); memberState.id = 'exam-member-state';
    const memberNote = element('p', ''); memberNote.id = 'exam-member-note';
    who.append(memberTitle, memberNote, memberState);
    summary.append(who, button('exam-member-reload', 'Reload', 'quiet'));
    summary.lastChild.setAttribute('aria-label', 'Reload account');
    const items = element('div', ''); items.id = 'exam-items';
    const itemsHeading = element('h3', words.Items, 'adm-label'); itemsHeading.id = 'exam-items-heading';
    const cards = attrs(element('div', '', 'adm-picks'), {role:'group','aria-labelledby':'exam-items-heading'}); cards.id = 'exam-member-cards';
    items.append(itemsHeading, cards);

    // The decision, inside the detail (a bottom sheet under 800px), with only the actions valid for the state.
    const panel = attrs(element('section', '', 'adm-sidepanel'), {'aria-labelledby':'exam-edit-title'}); panel.id = 'exam-access-panel'; panel.hidden = true;
    const close = attrs(element('button', '', 'adm-sidepanel-close'), {type:'button','aria-label':'Close ' + item + ' details'}); close.id = 'exam-panel-close';
    close.append(icon('M6 6l12 12M18 6L6 18'));
    const form = element('form', ''); form.id = 'exam-access-edit'; form.hidden = true;
    const editTitle = element('h3', ''); editTitle.id = 'exam-edit-title'; editTitle.tabIndex = -1;
    const editState = element('p', ''); editState.id = 'exam-edit-state';
    const reason = element('p', '', 'adm-help'); reason.id = 'exam-edit-reason'; reason.hidden = true;
    // The date box holds the answer. The quick choices fill it in, and it shows only for "Choose a date".
    const expiryField = element('fieldset', '', 'adm-choices'); expiryField.id = 'exam-expiry-field';
    expiryField.append(element('legend', 'How long should access last?'));
    const choices = element('div', '');
    [['none','No end date'],['30','30 days'],['90','90 days'],['date','Choose a date']].forEach(([value, text]) => {
      const label = element('label', ''), radio = attrs(document.createElement('input'), {type:'radio',name:'exam-expiry-choice',value});
      radio.addEventListener('change', () => pickExpiry(value));
      label.append(radio, element('span', text)); choices.append(label);
    });
    const expiry = attrs(document.createElement('input'), {type:'datetime-local'});
    const expiryDate = field('exam-grant-expiry', 'Access ends (your local time)', expiry); expiryDate.id = 'exam-expiry-date'; expiryDate.hidden = true;
    expiryField.append(choices, expiryDate);
    const actions = element('div', ''); actions.id = 'exam-actions';
    [['exam-grant','Grant access','primary','grant'],['exam-approve','Approve request','primary','approve'],
      ['exam-revoke','Revoke access','caution','revoke'],['exam-decline','Decline request','caution','decline']].forEach(([id, text, variant, operation]) => {
      const node = button(id, text, variant, 'submit'); node.dataset.operation = operation; actions.append(node);
    });
    const editWho = element('p', '', 'adm-sidepanel-who'); editWho.id = 'exam-edit-who';
    form.append(editWho, editTitle, editState, reason, expiryField, actions);
    panel.append(close, form);

    const historyHeading = element('h3', 'History for this account', 'adm-label'); historyHeading.id = 'exam-history-heading';
    if (!tools) historyHeading.textContent = 'History for this learner';
    const history = attrs(element('ol', '', 'adm-log'), {'aria-labelledby':'exam-history-heading'}); history.id = 'exam-member-history';
    const noHistory = element('p', 'No decisions in the last 90 days.', 'adm-help'); noHistory.id = 'exam-history-empty'; noHistory.hidden = true;
    member.append(summary, items, panel, historyHeading, history, noHistory);
    detail.append(nothing, notFound, member);
    layout.append(requestsPanel, detail);

    // Everyone holding a grant. admin-people.js draws it; this page makes the calls.
    const lists = window.UpskillAdminPeople;
    people = lists ? lists.create({
      heading: 'People with access', help: 'Individual grants only. Administrators always have access and aren’t listed.',
      person: words.Person, item: pyplot ? '' : words.Item, itemText: row => row.badge,
      items: pyplot ? null : data => (data.items || []).map(entry => [entry.key, entry.badge]),
      emptyText: 'Nobody has been given access yet.',
      load: ({find, item: key, offset}) => guarded(call({find_email: find || null, page_offset: offset,
        [tools ? 'requested_tool_key' : 'requested_exam_key']: pyplot ? 'pyplot' : key || null}, tools ? 'admin_list_tool_access' : 'admin_list_exam_access')),
      manage: (row, trigger) => open(row.user_id, row.exam_key || row.tool_key, trigger, 'Review this ' + words.noun + '’s access.')
    }) : null;

    // Maintenance, clearly labelled and out of the main flow.
    const settings = attrs(element('section', '', 'adm-settings'), {'aria-labelledby':'exam-maintenance-heading'}); settings.id = 'exam-settings';
    const settingsHeading = element('h2', 'History maintenance', 'sr-only'); settingsHeading.id = 'exam-maintenance-heading';
    settings.append(settingsHeading, element('p', 'Decision history is kept for 90 days. Cleaning removes older decisions only; access and requests stay as they are.'),
      button('exam-history-prune', 'Clean old history', 'quiet'));
    controls.append(topline, status, layout); if (people) controls.append(people.node); controls.append(settings);

    // Confirmation before every decision.
    const dialog = attrs(element('dialog', '', 'adm-dialog'), {'aria-labelledby':'exam-decision-title','aria-describedby':'exam-decision-summary'}); dialog.id = 'exam-decision-dialog';
    const dialogTitle = element('h2', 'Review access decision'); dialogTitle.id = 'exam-decision-title';
    const dialogSummary = element('p', ''); dialogSummary.id = 'exam-decision-summary';
    const dialogActions = element('div', '');
    const cancel = button('exam-decision-cancel', 'Cancel', 'secondary'); cancel.autofocus = true;
    dialogActions.append(cancel, button('exam-decision-confirm', 'Confirm decision', 'primary'));
    dialog.append(dialogTitle, dialogSummary, dialogActions);

    main.replaceChildren(back, controls, dialog);
    built = true;
    wire();
  }

  /* ---------- Clearing ---------- */
  function clearAccount() {
    closeDecision();
    account = selected = null;
    if (!built) return;
    closePanel(false);
    byId('exam-member').hidden = true; byId('exam-member-empty').hidden = true; byId('exam-detail-empty').hidden = false;
    byId('exam-member-title').textContent = ''; byId('exam-edit-who').textContent = ''; byId('exam-member-note').textContent = ''; byId('exam-member-state').replaceChildren();
    byId('exam-member-cards').replaceChildren(); byId('exam-member-history').replaceChildren(); byId('exam-history-empty').hidden = true;
    setExpiry(null); markRequest();
  }
  function clearQueue() {
    cursor = null; requestRows = [];
    if (!built) return;
    byId('exam-request-list').replaceChildren(); byId('exam-requests-next').hidden = true;
    byId('exam-requests-filters').hidden = true; byId('exam-requests-count').hidden = true;
    byId('exam-requests-status').textContent = '';
  }
  // Remove every trace of the workspace and header (sign-out, account switch, denial).
  function teardown() {
    ready = false; clearAccount(); clearQueue(); if (people) people.clear(); people = null;
    const dialog = byId('exam-decision-dialog'); if (dialog && dialog.open) dialog.close();
    releaseSheet(); built = false; lastCard = null; sheetTrigger = null;
    const s = shell(); if (s && typeof s.unmount === 'function') s.unmount();
    else { const host = byId('admin-shell-header'); if (host) host.replaceChildren(); }
    const checking = attrs(element('p', 'Checking access…', 'adm-checking'), {role:'status','aria-live':'polite'});
    byId('admin-main').replaceChildren(checking);
  }
  function deny(signedOut) {
    teardown();
    const s = shell();
    if (s) s.renderDenied(byId('admin-main'), {signedOut, next: PAGE_PATH});
    else byId('admin-main').replaceChildren(element('p', 'This area isn\u2019t available.', 'adm-denied'));
  }

  /* ---------- RPC ---------- */
  async function call(args, name = tools ? 'admin_manage_tool_access' : 'admin_manage_exam_access') {
    const controller = new AbortController(); active.add(controller); let timer;
    try {
      const payload = {...args};
      if (tools) {
        if ('requested_exam_key' in payload) { payload.requested_tool_key=payload.requested_exam_key; delete payload.requested_exam_key; }
        if ('after_exam' in payload) { payload.after_tool=payload.after_exam; delete payload.after_exam; }
      }
      const query = auth.getClient().rpc(name, payload).abortSignal(controller.signal);
      const result = await Promise.race([query, new Promise((_, reject) => {
        timer = setTimeout(() => { controller.abort(); reject(new Error('The request timed out. Its result is unconfirmed.')); }, 12000);
      })]);
      if (!result || result.error) throw Object.assign(new Error(result?.error?.message || 'Unable to complete this request.'), {code:result?.error?.code});
      const data = responseData(result.data);
      // One queue holds every tool's requests. Skip pages with none for this screen.
      if (tools && args.operation === 'requests' && !data.requests.length && data.next_cursor) return await call({operation:'requests', ...data.next_cursor});
      return data;
    } finally { clearTimeout(timer); active.delete(controller); }
  }
  // Lists load beside the main work: they never lock the page, and only a lost permission closes it.
  async function guarded(request) {
    const requestEpoch = epoch;
    try { return await request; }
    catch (error) { if (requestEpoch === epoch && ready && error.code === '42501') deny(false); throw error; }
  }
  async function loadQueue(from = null) {
    if (!ready) return;
    const mine = ++queueTicket, requestEpoch = epoch, current = () => mine === queueTicket && requestEpoch === epoch && built;
    const refresh = byId('exam-requests-refresh'); refresh.disabled = true;
    if (!requestRows.length) byId('exam-requests-status').textContent = 'Loading…';
    try {
      const data = await guarded(call({operation:'requests', ...from}));
      if (current()) renderQueue(data);
    } catch (error) {
      if (current()) { clearQueue(); byId('exam-requests-status').textContent = 'Requests didn’t load. Choose Refresh to try again.'; }
    } finally { if (current()) refresh.disabled = false; }
  }
  const open = (userId, key, trigger, text) => run({operation:'account',target_id:userId}, data => renderAccount(data, key, trigger), text);
  // Unlock before rendering so the render can move focus into controls that are no longer inert.
  function unlock() {
    busy = false;
    const controls = byId('exam-admin-controls');
    if (controls) { controls.inert = false; controls.removeAttribute('aria-busy'); }
  }
  async function run(args, render, success, options = {}) {
    if (busy || !ready) return;
    const requestEpoch = epoch; busy = true; const controls = byId('exam-admin-controls');
    controls.inert = true; controls.setAttribute('aria-busy', 'true'); message('Working…');
    try {
      const data = await call(args);
      if (requestEpoch !== epoch) return;
      unlock();
      render(data);
      if (success && data.found !== false) { message(success); if (options.toast) notify(success, 'success'); }
    } catch (error) {
      if (requestEpoch !== epoch) return;
      unlock();
      if (error.code === '42501') { deny(false); notify('Administrator access is required for this page.', 'error'); return; }
      clearAccount();
      const text = error.message + ' Reload the account before retrying.';
      message(text); notify(text, 'error');
    } finally {
      if (requestEpoch === epoch && busy) unlock();
    }
  }

  /* ---------- Item status ---------- */
  function chipFor(exam) {
    if (exam.access_status === 'administrator') return ['Active (administrator)', 'active'];
    if (exam.access_status === 'granted') {
      const end = exam.expires_at ? new Date(exam.expires_at).getTime() : NaN;
      if (Number.isFinite(end) && end - Date.now() <= SOON_MS) return ['Ends soon', 'expiring'];
      return ['Active', 'active'];
    }
    if (exam.request_status === 'pending') return ['Pending request', 'pending'];
    return ['No access', 'none'];
  }
  function chip(exam) {
    const [text, tone] = chipFor(exam);
    return element('span', text, 'adm-chip adm-chip--' + tone);
  }

  /* ---------- Side panel ---------- */
  const narrow = () => typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 799.98px)').matches;
  // Under 800px the panel is a modal bottom sheet: everything outside it is inert
  // (admin header, back link, workspace, settings), Tab is contained, Esc closes it
  // and focus returns to the trigger. Two exceptions stay live: the confirmation
  // <dialog> (opened from the sheet) and the toast region, so results are still
  // announced; Tab containment keeps toast buttons out of keyboard reach.
  function releaseSheet() {
    sheetInert.forEach(node => { node.inert = false; });
    sheetInert = []; sheetModal = false;
    const panel = byId('exam-access-panel');
    if (panel) { panel.removeAttribute('role'); panel.removeAttribute('aria-modal'); }
  }
  function containSheet() {
    releaseSheet();
    const panel = byId('exam-access-panel');
    if (!panel || panel.hidden || !narrow()) return;
    const keep = new Set([byId('exam-decision-dialog'), ...document.querySelectorAll('.adm-toast-region')]);
    for (let node = panel; node.parentElement && node !== document.body; node = node.parentElement) {
      for (const sibling of node.parentElement.children) {
        if (sibling === node || keep.has(sibling) || sibling.inert || sibling.tagName === 'SCRIPT') continue;
        sibling.inert = true; sheetInert.push(sibling);
      }
    }
    panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'true'); sheetModal = true;
  }
  function sheetFocusables() {
    return [...byId('exam-access-panel').querySelectorAll('button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])')]
      .filter(node => !node.disabled && !node.closest('[hidden]'));
  }
  function trapTab(event) {
    if (event.key !== 'Tab' || !sheetModal) return;
    const items = sheetFocusables(); if (!items.length) return;
    const first = items[0], last = items[items.length - 1], current = document.activeElement;
    const inside = items.includes(current);
    if (event.shiftKey && (current === first || !inside)) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && (current === last || !inside)) { event.preventDefault(); first.focus(); }
  }
  // trigger: the card or Review button that opened the panel (focus returns to it on close).
  function openPanel(trigger) {
    const panel = byId('exam-access-panel');
    if (trigger) sheetTrigger = trigger; else if (panel.hidden) sheetTrigger = null;
    byId('exam-access-edit').hidden = false; panel.hidden = false;
    containSheet();
  }
  function closePanel(returnFocus) {
    if (!built) return;
    closeDecision();
    selected = null; markRequest();
    byId('exam-access-edit').hidden = true; byId('exam-access-panel').hidden = true;
    releaseSheet();
    document.querySelectorAll('#exam-member-cards [data-exam]').forEach(card => card.setAttribute('aria-pressed', 'false'));
    const usable = sheetTrigger && sheetTrigger.isConnected && !sheetTrigger.closest('[hidden]');
    const target = usable ? sheetTrigger : lastCard;
    sheetTrigger = null;
    if (returnFocus && target && target.isConnected) target.focus();
  }
  function setExpiry(date) {
    byId('exam-grant-expiry').value = date ? localValue(date) : '';
    markExpiry(date ? 'date' : 'none');
  }
  function markExpiry(choice) {
    document.querySelectorAll('input[name="exam-expiry-choice"]').forEach(radio => { radio.checked = radio.value === choice; });
    byId('exam-expiry-date').hidden = choice !== 'date';
    byId('exam-grant-expiry').removeAttribute('aria-invalid');
  }
  function pickExpiry(choice) {
    const input = byId('exam-grant-expiry');
    if (choice !== 'date') { const end = new Date(); end.setDate(end.getDate() + Number(choice)); input.value = choice === 'none' ? '' : localValue(end); }
    markExpiry(choice);
    if (choice === 'date') input.focus();
  }
  const expiryChoice = () => document.querySelector('input[name="exam-expiry-choice"]:checked')?.value;
  // Show which waiting request is the one open on the right.
  function markRequest() {
    requestRows.forEach(({button: node, request}) => {
      const on = !!account && !!selected && request.user_id === account.user_id && request.exam_key === selected.exam_key;
      if (on) node.setAttribute('aria-current', 'true'); else node.removeAttribute('aria-current');
    });
  }
  function show(id, visible, enabled) { const node = byId(id); node.hidden = !visible; node.disabled = !enabled; }
  function chooseExam(key, focus = true, trigger = null) {
    closeDecision();
    selected = account.exams.find(exam => exam.exam_key === key);
    if (!selected) return;
    document.querySelectorAll('#exam-member-cards [data-exam]').forEach(card => {
      const on = card.dataset.exam === key; card.setAttribute('aria-pressed', String(on)); if (on) lastCard = card;
    });
    openPanel(trigger || lastCard);
    byId('exam-edit-who').textContent = account.email || account.user_id;
    byId('exam-edit-title').textContent = selected.badge + ' · ' + selected.display_name;
    markRequest();
    byId('exam-edit-state').textContent = (labels[selected.access_status] || 'Not granted') + '.' +
      (selected.access_status === 'granted' ? ' ' + (selected.expires_at ? 'Ends ' + dateText(selected.expires_at) : 'No end date') + '.' : selected.access_status === 'expired' && selected.expires_at ? ' Ended ' + dateText(selected.expires_at) + '.' : '') +
      (selected.request_status === 'pending' ? ' A request is waiting.' : '');
    const granted = selected.access_status === 'granted';
    setExpiry(granted && selected.expires_at ? new Date(selected.expires_at) : null);
    const grantable = account.can_receive_grants && selected.publication_status === 'published';
    const pending = selected.request_status === 'pending';
    const revocable = !account.is_administrator && selected.grant_status === 'active';
    byId('exam-grant').textContent = granted ? 'Save end date' : 'Grant access';
    // Only the actions valid for this state are shown; hidden actions are also disabled.
    show('exam-grant', !pending && grantable, !pending && grantable);
    show('exam-approve', pending && grantable, pending && grantable);
    show('exam-decline', pending, pending);
    show('exam-revoke', revocable, revocable);
    byId('exam-expiry-field').hidden = !grantable; byId('exam-expiry-field').disabled = !grantable; byId('exam-grant-expiry').disabled = !grantable;
    const reason = account.is_administrator ? 'Administrators inherit access to published ' + words.items + '. Membership changes remain owner-only.' :
      selected.publication_status !== 'published' ? 'This ' + item + ' isn’t published, so access can’t be granted yet.' :
      !account.can_receive_grants ? 'This account must be confirmed and active before receiving new grants.' : '';
    byId('exam-edit-reason').textContent = reason; byId('exam-edit-reason').hidden = !reason;
    if (focus) byId('exam-edit-title').focus();
  }

  /* ---------- Rendering ---------- */
  function renderAccount(data, examKey, trigger) {
    clearAccount(); byId('exam-detail-empty').hidden = true;
    if (!data.found) {
      message('No account found. Check the complete email and try again.');
      byId('exam-member-empty').hidden = false;
      return;
    }
    account = data; byId('exam-member').hidden = false;
    byId('exam-member-title').textContent = data.email || data.user_id;
    byId('exam-member-note').textContent = data.is_administrator ? 'Administrators inherit access to published '+(tools ? 'tools' : 'exams')+'. Membership changes remain owner-only.' :
      data.can_receive_grants ? 'Each grant applies only to the selected '+item+'.' : 'This account must be confirmed and active before receiving new grants.';
    const state = data.is_administrator ? ['Administrator', 'active'] : data.can_receive_grants ? ['Confirmed account', 'active'] : ['Not yet eligible', 'none'];
    byId('exam-member-state').append(element('span', state[0], 'adm-chip adm-chip--' + state[1]));
    data.exams.forEach(exam => {
      const card = element('button', '', 'adm-pick'); card.type = 'button'; card.dataset.exam = exam.exam_key; card.setAttribute('aria-pressed','false');
      const bodyNode = element('span', '', 'adm-pick-name');
      bodyNode.append(element('strong', exam.badge), element('span', exam.display_name));
      const detail = element('span', '', 'adm-pick-state');
      detail.append(chip(exam));
      if (exam.request_status === 'pending' && chipFor(exam)[1] !== 'pending') detail.append(' ', element('span', 'Request pending', 'adm-chip adm-chip--pending'));
      card.append(bodyNode, detail);
      card.addEventListener('click', () => chooseExam(exam.exam_key, true, card)); byId('exam-member-cards').appendChild(card);
    });
    data.history.forEach(event => {
      const li = document.createElement('li');
      const time = element('time', dateText(event.changed_at)); if (event.changed_at) time.dateTime = event.changed_at;
      // The full account id stays available as the tooltip.
      const by = event.actor_id && event.actor_id === data.user_id ? '' : event.actor_id && event.actor_id === auth.getUser()?.id ? 'By you' :
        event.actor_source === 'database' ? 'By the database' : event.actor_id ? 'By another administrator' : '';
      const what = element('p', (pyplot ? '' : event.exam_key.toUpperCase() + ': ') + happened(event)); if (by) { const who = element('small', by); if (event.actor_id) who.title = event.actor_id; what.append(' ', who); }
      li.append(time, what);
      byId('exam-member-history').appendChild(li);
    });
    byId('exam-history-empty').hidden = data.history.length > 0;
    if (examKey) chooseExam(examKey, true, trigger); else byId('exam-member-title').focus();
  }
  function happened(event) {
    const until = event.next_expiry ? ' until ' + dateText(event.next_expiry) : ', no end date';
    if (event.event_kind === 'request') return {pending:'Access requested',approved:'Request approved',declined:'Request declined'}[event.next_status] || 'Request ' + (event.next_status || 'removed');
    if (event.next_status === 'active') return (event.previous_status === 'active' ? 'End date changed: access' : 'Access granted') + until;
    return event.next_status === 'revoked' ? 'Access revoked' : 'Access ' + (event.next_status || 'removed');
  }
  function option(value, text) { const node = element('option', text); node.value = value; return node; }
  function fillFilter(id, allText, values) {
    const select = byId(id); const previous = select.value;
    select.replaceChildren(option('', allText), ...values.map(([value, text]) => option(value, text)));
    select.value = values.some(([value]) => value === previous) ? previous : '';
  }
  function applyFilters() {
    const key = byId('exam-filter-item').value, total = requestRows.length; let shown = 0;
    requestRows.forEach(({row, request}) => { row.hidden = !!key && request.exam_key !== key; if (!row.hidden) shown++; });
    byId('exam-requests-status').textContent = !total ? 'No requests are waiting.' : shown < total ? 'Showing ' + shown + ' of ' + total + ' requests.' :
      cursor ? 'Oldest first. More are waiting.' : 'That is everyone waiting.';
  }
  function renderQueue(data) {
    clearQueue(); cursor = data.next_cursor;
    byId('exam-requests-next').hidden = !cursor;
    data.requests.forEach(request => {
      const row = document.createElement('li'), review = element('button', '', 'adm-row'); review.type = 'button';
      const name = request.email || request.user_id, detail = element('span', pyplot ? '' : request.badge + ' · ', 'adm-row-detail');
      const when = element('time', 'Requested ' + ago(request.requested_at));
      if (request.requested_at) { when.dateTime = request.requested_at; when.title = dateText(request.requested_at); }
      detail.append(when); review.append(element('strong', name), detail);
      review.addEventListener('click', () => open(request.user_id, request.exam_key, review, 'Review this ' + words.noun + ' before deciding.'));
      row.append(review); byId('exam-request-list').append(row);
      requestRows.push({row, request, button: review});
    });
    const total = requestRows.length, count = byId('exam-requests-count');
    count.textContent = total + (cursor ? '+' : ''); count.hidden = !total;
    const items = [...new Map(data.requests.map(r => [r.exam_key, r.badge])).entries()];
    fillFilter('exam-filter-item', 'All ' + words.items, items);
    byId('exam-requests-filters').hidden = items.length < 2;
    applyFilters(); markRequest();
  }

  /* ---------- Decisions ---------- */
  function closeDecision() {
    decision = null;
    const dialog = byId('exam-decision-dialog');
    if (!dialog) return;
    if (dialog.open) dialog.close();
    byId('exam-decision-summary').textContent = '';
  }
  // With one thing to manage, a found account opens straight at its actions.
  const found = text => pyplot ? [data => renderAccount(data, 'pyplot'), 'Review this account’s PyPlot access.'] : [renderAccount, text];
  function wire() {
    byId('exam-member-search').addEventListener('submit', event => {
      event.preventDefault(); if (busy || !ready) return;
      clearAccount(); run({operation:'search',account_email:byId('exam-member-email').value.trim()}, ...found('Choose a '+item+' to manage.'));
    });
    byId('exam-member-email').addEventListener('input', () => { if (!busy) clearAccount(); });
    byId('exam-member-reload').addEventListener('click', () => {
      if (account) run({operation:'account',target_id:account.user_id}, ...found('Account refreshed. Choose a '+item+'.'));
    });
    byId('exam-panel-close').addEventListener('click', () => closePanel(true));
    byId('exam-access-panel').addEventListener('keydown', event => {
      if (event.key === 'Escape' && !byId('exam-decision-dialog').open && (sheetModal || !pyplot)) { event.preventDefault(); closePanel(true); return; }
      trapTab(event);
    });
    byId('exam-decision-cancel').addEventListener('click', closeDecision);
    byId('exam-decision-dialog').addEventListener('cancel', event => { event.preventDefault(); closeDecision(); });
    byId('exam-decision-confirm').addEventListener('click', () => {
      const current = decision;
      if (!current) return;
      closeDecision();
      if (!ready || busy || current.epoch !== epoch || !account || !selected ||
        current.args.target_id !== account.user_id || current.args.requested_exam_key !== selected.exam_key ||
        current.args.expected_grant_revision !== selected.grant_revision || current.args.expected_request_revision !== selected.request_revision) return;
      if (current.args.expiry && new Date(current.args.expiry) <= new Date()) { message('Choose a future expiry and review the decision again.'); notify('Choose a future expiry and review the decision again.', 'error'); return; }
      run(current.args, data => { renderAccount(data,current.args.requested_exam_key); loadQueue(); if (people) people.refresh(); },
        'Decision saved. Access is checked on the next protected request.', {toast:true});
    });
    byId('exam-access-edit').addEventListener('submit', event => {
      event.preventDefault(); if (!account || !selected || busy || !ready || decision) return;
      const operation = event.submitter && event.submitter.dataset.operation;
      if (!['grant','approve','revoke','decline'].includes(operation) || event.submitter.disabled || event.submitter.hidden) return;
      const granting = operation === 'grant' || operation === 'approve';
      const value = byId('exam-grant-expiry').value;
      const expiry = granting && value ? new Date(value) : null;
      if (granting && !value && expiryChoice() === 'date') {
        byId('exam-grant-expiry').setAttribute('aria-invalid', 'true');
        message('Choose a date, or pick No end date.'); notify('Choose a date, or pick No end date.', 'error'); return;
      }
      if (expiry && (!Number.isFinite(expiry.getTime()) || expiry <= new Date())) {
        byId('exam-grant-expiry').setAttribute('aria-invalid', 'true');
        message('Choose a future date.'); notify('Choose a future date.', 'error'); return;
      }
      byId('exam-grant-expiry').removeAttribute('aria-invalid');
      const action = {grant:'Grant access',approve:'Approve request and grant access',revoke:'Revoke access',decline:'Decline request'}[operation];
      byId('exam-decision-title').textContent = action + '?';
      byId('exam-decision-summary').textContent = (tools ? 'Account: ' : 'Learner: ') + account.email + (tools ? '\nTool: ' : '\nCertification: ') + selected.display_name + ' (' + selected.badge + ')' +
        (granting ? '\nExpiry: ' + (expiry ? expiry.toLocaleString() : 'No expiry') : '') +
        (operation === 'decline' ? '\nThis does not revoke an existing grant.' : '') +
        (operation === 'revoke' ? '\nThis blocks the ' + (tools ? 'account’s' : 'learner’s') + ' next protected request. Material already loaded cannot be recalled.' : '');
      byId('exam-decision-confirm').textContent = {grant:'Confirm grant',approve:'Confirm approval',revoke:'Confirm revocation',decline:'Confirm decline'}[operation];
      decision = {epoch,args:{operation,target_id:account.user_id,requested_exam_key:selected.exam_key,expiry:expiry ? expiry.toISOString() : null,
        expected_grant_revision:selected.grant_revision,expected_request_revision:selected.request_revision}};
      byId('exam-decision-dialog').showModal();
      byId('exam-decision-cancel').focus();
    });
    byId('exam-requests-refresh').addEventListener('click', () => loadQueue());
    byId('exam-requests-next').addEventListener('click', () => { if (cursor) loadQueue(cursor); });
    byId('exam-filter-item').addEventListener('change', applyFilters);
    byId('exam-history-prune').addEventListener('click', () => run({operation:'prune'}, data => {
      const text = data.removed + ' old history records removed.' + (data.removed === 200 ? ' Run again to check for more.' : ' Cleanup complete.');
      message(text); notify(text, 'success');
    }));
    if (typeof window.matchMedia === 'function') {
      const query = window.matchMedia('(max-width: 799.98px)');
      if (query.addEventListener) query.addEventListener('change', () => { if (built && !byId('exam-access-panel').hidden) containSheet(); });
    }
  }

  /* ---------- Session and gate ---------- */
  function sessionChanged(user) {
    active.forEach(controller => controller.abort()); active.clear();
    const check = ++epoch; busy = false; teardown();
    if (!user) { deny(true); return; }
    // The existing administrator check, unchanged: {operation:'status'} -> data.administrator === true.
    Promise.resolve().then(() => { if (check === epoch) return call({operation:'status'}); }).then(async data => {
      if (check !== epoch) return;
      if (!data || data.administrator !== true) throw new Error('Administrator access is required.');
      const s = shell();
      const isOwner = await s.checkOwner(auth.getClient());
      if (check !== epoch) return;
      s.mount({page: pyplot ? 'pyplot' : tools ? 'tools' : 'exams', isOwner: isOwner === true});
      build(); ready = true;
      message(''); loadQueue(); if (people) people.refresh();
      const title = byId('exam-admin-title');
      if (!document.activeElement || document.activeElement === document.body) title.focus();
    }).catch(() => { if (check === epoch) deny(false); });
  }
  function initialize() {
    auth = window.UpskillAuth;
    if (!auth || !auth.isConfigured() || !shell()) { deny(false); return; }
    auth.onChange(sessionChanged);
    window.addEventListener('pageshow', event => { if (event.persisted) sessionChanged(auth.getUser()); });
  }
  if (window.UpskillAuth) initialize();
  else document.addEventListener('upskill-auth-ready',initialize,{once:true});
}());
