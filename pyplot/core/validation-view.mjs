import {normalizeValidationPolicy} from './validation-policy.mjs';
import {interpretNumber} from './validation-values.mjs';

const PAGE = 25;
const states = ['valid', 'missing', 'invalid', 'censored', 'unresolved'];
const countText = counts => states.map(state => counts[state] + ' ' + state).join(' · ');
const textValue = value => value === null ? 'Stored null' : value === '' ? 'Empty text' : Object.is(value, -0) ? '-0' : String(value);
const policyControls = {
  numericLocale: 'locale', dateFormat: 'date', ignoreCase: 'case', trimTokens: 'trim',
  blankIsMissing: 'blank', whitespaceIsMissing: 'space', recognizeCensoring: 'censor',
  booleanWords: 'words', booleanBinary: 'binary'
};

export function createValidationView({document, api, context, run, setStatus, selectColumn, locate, committed}) {
  const ids = ['panel','infer','validate','filter','sort','summary','columns','column-rows','prev','next','apply','locale',
    'date','missing','nondetect','limit','levels','role','case','trim','blank','space','censor','words','binary',
    'reset','preview','state','inspect','more','details','detail-caption','detail-rows'];
  const el = Object.fromEntries(ids.map(id => [id, document.getElementById('pv-' + id)]));
  const form = document.getElementById('pe-override');
  const type = document.getElementById('pe-type');
  let result, preview, cursor, page = 0, busy = false;
  const node = (tag, text) => {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    return element;
  };
  const appendCells = (row, values) => row.append(...values.map(value => node('td', value)));
  const progress = (done, total) => setStatus('Validation progress ' + Math.floor(100 * done / total) + '%');
  const clearDetails = () => {
    cursor = null;
    el.details.hidden = el.more.hidden = true;
    el['detail-rows'].replaceChildren();
    el['detail-caption'].textContent = '';
  };
  function refreshButtons() {
    for (const id of ['infer', 'validate', 'inspect', 'more', 'reset', 'state']) el[id].disabled = busy;
    for (const control of form.querySelectorAll('input,textarea,select')) control.disabled = busy || context().readOnly;
    el.apply.disabled = busy || !preview || context().readOnly;
    el.panel.setAttribute('aria-busy', String(busy));
  }
  function invalidatePreview() {
    preview = null;
    el.preview.textContent = '';
    clearDetails();
    refreshButtons();
  }
  function fillPolicy(column) {
    const policy = column?.validationPolicy ?? context().dataset?.validationPolicy ?? normalizeValidationPolicy();
    for (const [key,id] of Object.entries(policyControls)) {
      if (el[id].type === 'checkbox') el[id].checked = policy[key];
      else el[id].value = policy[key];
    }
    el.missing.value = policy.missingTokens.join('\n');
    el.nondetect.value = policy.nonDetectTokens.join('\n');
    el.limit.value = policy.detectionLimit === null ? '' : textValue(policy.detectionLimit)
      .replace('.', ['eu','space'].includes(policy.numericLocale) ? ',' : '.');
    el.levels.value = column?.levels ? JSON.stringify(column.levels) : '';
    el.role.value = column?.roles.find(role => role === 'ordinal' || role === 'nominal') ?? '';
  }
  function columnChanged(column) {
    invalidatePreview();
    fillPolicy(column);
  }
  function changeFor(column) {
    const policy = Object.fromEntries(Object.entries(policyControls).map(([key,id]) =>
      [key, el[id].type === 'checkbox' ? el[id].checked : el[id].value]));
    const lines = input => input.split(/\r?\n/).filter(line => line !== '');
    policy.missingTokens = lines(el.missing.value);
    policy.nonDetectTokens = lines(el.nondetect.value);
    if (el.limit.value) {
      const value = interpretNumber(el.limit.value, policy.numericLocale);
      if (value.state !== 'valid') throw new Error('Enter a finite detection limit in the selected locale.');
      policy.detectionLimit = value.interpreted;
    }
    let levels = null;
    if (el.levels.value) {
      try { levels = JSON.parse(el.levels.value); } catch { throw new Error('Enter allowed levels as a JSON array.'); }
      if (!Array.isArray(levels)) throw new Error('Enter allowed levels as a JSON array.');
    }
    const roles = column.roles.filter(role => role !== 'ordinal' && role !== 'nominal');
    if (el.role.value) roles.push(el.role.value);
    return {type: type.value, roles, levels, validationPolicy: normalizeValidationPolicy(policy)};
  }
  function render() {
    const {dataset} = context();
    el.columns.hidden = !result || !dataset;
    el['column-rows'].replaceChildren();
    if (!result || !dataset) return;
    const filter = el.filter.value;
    const sort = el.sort.value;
    const matches = result.columns.filter(column => !filter ||
      (filter === 'mixed' && (column.inference.type === 'mixed' || column.inference.ambiguous)) ||
      (filter === 'disagreement' && column.inference.type !== column.declaredType) ||
      (filter === 'review' && column.warnings?.length) || Boolean(column.counts?.[filter]));
    if (sort) matches.sort((a,b) => (b.counts?.[sort] ?? 0) - (a.counts?.[sort] ?? 0));
    const reviewed = result.columns.filter(column => column.warnings?.length).length;
    const sampled = result.columns.some(column => column.inference.sampled);
    el.summary.textContent = 'Dataset version ' + result.version + ' · ' + result.rows + ' rows · ' + result.totalColumns +
      ' columns · ' + (result.complete ? result.cellsEvaluated + ' cells evaluated · ' + countText(result.counts) +
      ' · ' + reviewed + ' columns require review' : 'Inference only · exact validation pending') +
      (sampled ? ' · Type inference sampled up to 512 rows per column' : ' · Type inference used every row');
    const names = new Map(dataset.columns.map(column => [column.id,column.name]));
    for (const column of matches.slice(page, page + PAGE)) {
      const row = node('tr'), heading = node('th'), pick = node('button', names.get(column.columnId));
      pick.type = 'button';
      pick.addEventListener('click', () => selectColumn(column.columnId));
      heading.scope = 'row';
      heading.append(pick);
      row.append(heading);
      appendCells(row, [column.inference.type, column.declaredType, ...states.map(state => column.counts?.[state] ?? '—'),
        column.warnings?.length ? 'Review' : column.inference.ambiguous ? 'Ambiguous' : result.complete ? 'Checked' : 'Inferred']);
      el['column-rows'].append(row);
    }
    if (!matches.length) {
      const row = node('tr'), cell = node('td','No columns match this filter.');
      cell.colSpan = 9;
      row.append(cell);
      el['column-rows'].append(row);
    }
    el.prev.hidden = page === 0;
    el.next.hidden = page + PAGE >= matches.length;
  }
  function summarize(inferenceOnly) {
    run(async (signal, isCurrent) => {
      const {key} = context();
      const response = await api.validationSummary({...key, inferenceOnly}, {signal, onProgress: progress});
      if (!isCurrent()) return;
      result = response;
      page = 0;
      render();
      setStatus(inferenceOnly ? 'Type inference ready.' : 'Exact validation ready.');
    });
  }
  function inspect(offset) {
    run(async (signal, isCurrent) => {
      const {key,column} = context();
      const response = await api.validationInspect({...key, columnId: column.id, offset,
        states: el.state.value.split(','), ...(preview ? {proposedColumn: preview.change} : {})}, {signal, onProgress: progress});
      if (!isCurrent()) return;
      cursor = response.nextOffset;
      el.more.hidden = cursor === null;
      el.details.hidden = false;
      el['detail-caption'].textContent = column.name + ' · v' + response.version +
        (preview ? ' · proposed declaration' : '') + (response.observations.length ? '' : ' · No matching observations');
      el['detail-rows'].replaceChildren();
      for (const issue of response.observations) {
        const row = node('tr'), heading = node('th'), jump = node('button', issue.rowIndex + 1);
        jump.type = 'button';
        jump.setAttribute('aria-label', 'Go to source row ' + (issue.rowIndex + 1));
        jump.addEventListener('click', () => locate(issue, column.id));
        heading.scope = 'row';
        heading.append(jump);
        row.append(heading);
        const bound = issue.censoring;
        const interpretation = !bound ? '' : bound.kind === 'left' ?
          ' ' + (bound.upperInclusive ? 'At or below ' : 'Below ') + bound.upperBound + '.' :
          ' ' + (bound.lowerInclusive ? 'At or above ' : 'Above ') + bound.lowerBound + '.';
        appendCells(row, [textValue(issue.value) + (issue.truncated ? '…' : ''), issue.state, issue.explanation + interpretation]);
        el['detail-rows'].append(row);
      }
      setStatus('Observation results ready.');
    });
  }
  function showRevision(response, saved) {
    const report = response.validation.columns[0];
    const fraction = report.compatibleFraction;
    el.preview.textContent = (saved ? 'Saved v' + response.version : 'Proposed ' + report.declaredType) +
      ' · inferred ' + report.inference.type + ' · ' + countText(report.counts) +
      (fraction === null ? '' : ' · ' + (fraction * 100).toFixed(1) + '% compatible among ' + report.eligible + ' eligible observations') +
      (report.unusedLevelCount ? ' · ' + report.unusedLevelCount + ' unused declared levels' : '') +
      (report.counts.invalid || report.counts.unresolved ? ' · Review incompatible or unresolved observations.' : '');
  }
  el.infer.addEventListener('click', () => summarize(true));
  el.validate.addEventListener('click', () => summarize(false));
  function paginate(button, opposite, direction) {
    const returnFocus = document.activeElement === button;
    page += direction * PAGE;
    render();
    if (returnFocus && button.hidden) (opposite.hidden ? el.columns : opposite).focus({preventScroll:true});
  }
  el.prev.addEventListener('click', () => paginate(el.prev,el.next,-1));
  el.next.addEventListener('click', () => paginate(el.next,el.prev,1));
  for (const control of [el.filter,el.sort]) control.addEventListener('change', () => { page = 0; render(); });
  form.addEventListener('input', invalidatePreview);
  el.reset.addEventListener('click', () => { fillPolicy(null); invalidatePreview(); });
  el.state.addEventListener('change', clearDetails);
  el.inspect.addEventListener('click', () => inspect(0));
  el.more.addEventListener('click', () => { if (cursor !== null) inspect(cursor); });
  form.addEventListener('submit', event => {
    event.preventDefault();
    if(context().readOnly)return;
    run(async (signal, isCurrent) => {
      const {key,column} = context();
      invalidatePreview();
      const change = changeFor(column);
      const response = await api.validationRevision({...key, columnId: column.id, change, apply: false},
        {signal, onProgress: progress});
      if (!isCurrent()) return;
      preview = {change};
      showRevision(response, false);
      setStatus('Proposed declaration checked.');
    });
  });
  el.apply.addEventListener('click', () => {
    if (!preview||context().readOnly) return;
    run(async (signal, isCurrent) => {
      const {key,column} = context(), {change} = preview;
      const next = await api.validationRevision({...key, columnId: column.id, change, apply: true},
        {signal, onProgress: progress});
      if (!isCurrent()) return;
      committed(next, column.id);
      showRevision(next, true);
      setStatus('Declaration saved. Validate the dataset to refresh all column summaries.');
    });
  });
  return {
    setBusy(value) { busy = value; refreshButtons(); },
    columnChanged,
    reset(column) {
      result = null;
      page = 0;
      el.summary.textContent = '';
      el.filter.value = el.sort.value = '';
      el.prev.hidden = el.next.hidden = true;
      columnChanged(column);
      render();
    }
  };
}
