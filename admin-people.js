/* "People with access" for the admin pages: a table on Exams, Tools and PyPlot, a side list on Accounts.
   Exposes window.UpskillAdminPeople.create(options) -> { node, refresh(), clear() }.
   The page passes in its own guarded request function; this file never calls the server itself, holds no
   permission logic and stores nothing. A list that can't load says so and leaves the page usable. */
(function () {
  'use strict';
  const PAGE = 25;
  const SOON_MS = 14 * 24 * 60 * 60 * 1000;
  let made = 0;
  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }
  function attrs(node, values) { Object.entries(values).forEach(([key, value]) => node.setAttribute(key, value)); return node; }
  const day = value => new Date(value).toLocaleDateString(undefined, {day:'numeric', month:'short', year:'numeric'});
  function status(row) {
    if (row.access_status !== 'granted') return ['Ended', 'none'];
    const end = row.expires_at ? new Date(row.expires_at).getTime() : NaN;
    return Number.isFinite(end) && end - Date.now() <= SOON_MS ? ['Ends soon', 'expiring'] : ['Active', 'active'];
  }
  const ends = row => row.access_status === 'revoked' ? 'Revoked' : !row.expires_at ? 'No end date' :
    (row.access_status === 'granted' ? '' : 'Ended ') + day(row.expires_at);

  /* options: heading, help, person ('Account'), item ('Tool', or '' with one thing to manage), itemText(row),
     items(data) -> [[value, label]], compact, emptyText, load({find, item, offset}) -> Promise<{people,total}>,
     manage(row, button), drawn() after the rows change */
  function create(options) {
    const id = 'adm-people-' + (++made);
    let ticket = 0, offset = 0, timer = null;
    const node = attrs(el('section', '', options.compact ? 'adm-layout-list' : 'adm-panel adm-people'), {'aria-labelledby': id});
    const head = el('div', '', 'adm-list-head');
    const heading = el('h2', options.heading, 'adm-section-title'); heading.id = id;
    const count = el('span', '', 'adm-count'); count.hidden = true;
    head.append(heading, count);
    const filters = el('div', '', 'adm-filters');
    function field(name, label, input) {
      const wrap = el('div', '', 'adm-field'), text = el('label', label);
      input.id = id + '-' + name; text.htmlFor = input.id; wrap.append(text, input); filters.append(wrap);
      return input;
    }
    const find = field('find', 'Filter by email', attrs(el('input'), {type:'search', maxlength:'254', autocomplete:'off', spellcheck:'false', placeholder:'Any part of an email'}));
    const item = options.items ? field('item', options.item, el('select')) : null;
    const setItems = values => {
      const chosen = item.value;
      item.replaceChildren(...[['', 'All'], ...values].map(([value, text]) => { const o = el('option', text); o.value = value; return o; }));
      item.value = values.some(([value]) => value === chosen) ? chosen : '';
    };
    if (item) setItems([]);
    const note = attrs(el('p', '', 'adm-help'), {role:'status'});
    const again = el('button', 'Try again', 'adm-btn adm-btn--secondary'); again.type = 'button'; again.hidden = true;
    again.addEventListener('click', () => refresh());
    const body = attrs(el(options.compact ? 'ul' : 'tbody'), {role: options.compact ? 'list' : 'rowgroup'});
    let list = body;
    if (options.compact) body.className = 'adm-rows';
    else {
      list = attrs(el('table', '', 'adm-table'), {role:'table', 'aria-labelledby': id});
      const top = attrs(el('thead'), {role:'rowgroup'}), row = attrs(el('tr'), {role:'row'});
      [options.person, options.item, 'Status', 'Ends'].filter(Boolean).forEach(text => row.append(attrs(el('th', text), {scope:'col', role:'columnheader'})));
      const last = attrs(el('th'), {scope:'col', role:'columnheader'}); last.append(el('span', 'Action', 'sr-only'));
      row.append(last); top.append(row); list.append(top, body);
    }
    list.hidden = true;
    const pager = el('div', '', 'adm-pager'); pager.hidden = true;
    const previous = el('button', 'Previous', 'adm-btn adm-btn--secondary'), next = el('button', 'Next', 'adm-btn adm-btn--secondary');
    previous.type = next.type = 'button'; pager.append(previous, next);
    previous.addEventListener('click', () => { offset = Math.max(0, offset - PAGE); refresh(true); });
    next.addEventListener('click', () => { offset += PAGE; refresh(true); });
    node.append(head); if (options.help) node.append(el('p', options.help, 'adm-help'));
    node.append(filters, note, again, list, pager);

    function rowNode(row) {
      const [text, tone] = status(row), chip = el('span', text, 'adm-chip adm-chip--' + tone);
      const button = el('button', '', options.compact ? 'adm-row' : 'adm-btn adm-btn--secondary'); button.type = 'button';
      button.dataset.user = row.user_id;
      button.addEventListener('click', () => options.manage(row, button));
      if (options.compact) {
        const li = el('li'), detail = el('span', '', 'adm-row-detail');
        detail.append(options.itemText(row) + ' · ' + ends(row));
        button.append(el('strong', row.email || row.user_id), detail, chip); li.append(button);
        return li;
      }
      const tr = attrs(el('tr'), {role:'row'});
      const cell = (label, content) => { const td = attrs(el('td'), {role:'cell', 'data-label': label}); td.append(content); tr.append(td); };
      cell(options.person, el('strong', row.email || row.user_id));
      if (options.item) cell(options.item, options.itemText(row));
      cell('Status', chip); cell('Ends', ends(row));
      button.textContent = 'Manage';
      button.setAttribute('aria-label', 'Manage ' + (options.item ? options.itemText(row) + ' access for ' : 'access for ') + (row.email || row.user_id));
      cell('', button);
      return tr;
    }
    async function refresh(keepPage) {
      clearTimeout(timer);
      if (!keepPage) offset = 0;
      const mine = ++ticket;
      again.hidden = true;
      if (list.hidden) note.textContent = 'Loading…';
      node.setAttribute('aria-busy', 'true');
      try {
        const data = await options.load({find: find.value.trim(), item: item ? item.value : '', offset});
        if (mine !== ticket) return;
        const people = data.people, total = Number(data.total) || 0;
        // The last person on a later page may just have been removed.
        if (!people.length && offset > 0) { refresh(); return; }
        if (item) setItems(options.items(data));
        body.replaceChildren(...people.map(rowNode));
        if (options.drawn) options.drawn();
        list.hidden = !people.length;
        const filtered = !!(find.value.trim() || (item && item.value));
        if (!filtered) { count.textContent = String(total); count.hidden = false; }
        note.textContent = people.length ? 'Showing ' + (offset + 1) + ' to ' + (offset + people.length) + ' of ' + total + '.' :
          filtered ? 'Nobody matches this filter.' : options.emptyText;
        pager.hidden = total <= PAGE; previous.disabled = offset === 0; next.disabled = offset + PAGE >= total;
      } catch (error) {
        if (mine !== ticket) return;
        body.replaceChildren(); list.hidden = pager.hidden = count.hidden = true; again.hidden = false;
        note.textContent = 'This list isn’t available right now. Finding an account by email still works.';
      } finally { if (mine === ticket) node.removeAttribute('aria-busy'); }
    }
    find.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(refresh, 300); });
    if (item) item.addEventListener('change', () => refresh());
    return {node, refresh: () => refresh(true), clear() { ticket++; clearTimeout(timer); body.replaceChildren(); find.value = ''; }};
  }
  window.UpskillAdminPeople = {create};
}());
