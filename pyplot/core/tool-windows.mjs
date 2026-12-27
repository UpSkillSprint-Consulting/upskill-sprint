/* PyPlot tool windows (owner request 2026-12-14, Minitab-style MDI).
 *
 * Commands that open a tool (Statistical profile, Dataset Manager, Import,
 * Transform, Analysis data, Theme gallery, ...) show it in a floating window
 * in the foreground of the workspace instead of in the Results pane. Windows
 * can be moved (drag the title bar), resized (drag an edge or corner),
 * maximized/restored (button or double-click on the title bar), brought to the
 * front (click anywhere in them) and closed. Several can be open at once.
 *
 * Keyboard: the title bar is focusable. Arrow keys move the window, Shift+arrow
 * keys resize it, Enter or F11 toggles maximize. Escape closes the window from
 * anywhere in it, as its Close button does. Window chrome
 * uses PyPlot's own controls and labels rather than imitating an OS.
 *
 * Window geometry lives for the session only; it is not written to saved
 * workspaces (the saved layout contract is unchanged).
 */
const MIN_W = 320, MIN_H = 200, STEP = 16, CASCADE = 28, EDGE_VISIBLE = 64;
const SVG = 'http://www.w3.org/2000/svg';

function icon(document, kind) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.classList.add('pp-tool-window-icon');
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', {
    close: 'M6 6l12 12M18 6L6 18',
    maximize: 'M5 5h14v14H5z',
    restore: 'M8 8h11v11H8zM5 15V5h10',
  }[kind]);
  svg.append(path);
  return svg;
}

export function createToolWindowManager({document, layer, onFocusFallback = () => {}, onChange = () => {}}) {
  const windows = new Map();
  let z = 10, opened = 0;

  const bounds = () => {
    const r = layer.getBoundingClientRect();
    return {width: Math.max(r.width, MIN_W), height: Math.max(r.height, MIN_H)};
  };
  // On a short screen the workspace runs past the bottom edge. A new window stays in the part on screen.
  function room() {
    const {width, height} = bounds(), {top} = layer.getBoundingClientRect();
    const onScreen = document.defaultView.innerHeight - top;
    return {width, height: top >= 0 && onScreen >= MIN_H + 32 ? Math.min(height, onScreen) : height};
  }
  function clampGeometry(g) {
    const {width, height} = bounds();
    const w = Math.max(MIN_W, Math.min(g.w, width));
    const h = Math.max(MIN_H, Math.min(g.h, height));
    // Keep part of the title bar reachable so a window can always be dragged back.
    const x = Math.max(EDGE_VISIBLE - w, Math.min(g.x, width - EDGE_VISIBLE));
    const y = Math.max(0, Math.min(g.y, height - 40));
    return {x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h)};
  }
  function apply(win) {
    const {host} = win;
    if (win.maximized) {
      host.classList.add('pp-tool-window-maximized');
      for (const p of ['left', 'top', 'width', 'height']) host.style.removeProperty(p);
    } else {
      host.classList.remove('pp-tool-window-maximized');
      win.geometry = clampGeometry(win.geometry);
      const {x, y, w, h} = win.geometry;
      host.style.left = x + 'px';
      host.style.top = y + 'px';
      host.style.width = w + 'px';
      host.style.height = h + 'px';
    }
    win.maxButton.replaceChildren(icon(document, win.maximized ? 'restore' : 'maximize'));
    win.maxButton.setAttribute('aria-label', (win.maximized ? 'Restore ' : 'Maximize ') + win.title + ' window');
    win.maxButton.title = win.maximized ? 'Restore' : 'Maximize';
    win.maxButton.setAttribute('aria-pressed', String(win.maximized));
  }
  function front(win) {
    if (win.host.style.zIndex !== String(z)) win.host.style.zIndex = String(++z);
    for (const other of windows.values()) other.host.classList.toggle('pp-tool-window-active', other === win);
  }
  function defaultGeometry(size = {}) {
    const {width, height} = room();
    const w = Math.min(size.w ?? 760, width - 32), h = Math.min(size.h ?? 560, height - 32);
    const step = (opened++ % 8) * CASCADE;
    // A new window opens fully inside the workspace, so every control in it can be reached.
    return {x: Math.max(0, Math.min(16 + step, width - w)), y: Math.max(0, Math.min(16 + step, height - h)), w, h};
  }
  // Until the user moves or resizes a window, it keeps its preferred size as the workspace
  // gets its real size (a window opened during first layout must not stay at the minimum).
  function fitPreferred(win) {
    if (win.userSized || win.maximized || !win.geometry) return;
    const {width, height} = room();
    if (!width || !height) return;
    const w = Math.min(win.size?.w ?? 760, width - 32), h = Math.min(win.size?.h ?? 560, height - 32);
    win.geometry = {x: Math.max(0, Math.min(win.geometry.x, width - w)), y: Math.max(0, Math.min(win.geometry.y, height - h)), w, h};
  }
  function titleOf(host, fallback) {
    const heading = host.querySelector('h2, h3, summary');
    return (heading?.textContent ?? '').trim() || fallback;
  }

  function register(host, {fallbackTitle = 'Tool', title: fixedTitle, size, onClose} = {}) {
    if (windows.has(host)) return windows.get(host);
    const title = fixedTitle ?? titleOf(host, fallbackTitle);
    const titleId = (host.firstElementChild?.id || host.id || 'pp-tool-' + (windows.size + 1)) + '-window-title';
    host.classList.add('pp-tool-window');
    host.setAttribute('role', 'dialog');
    host.setAttribute('aria-modal', 'false');
    host.setAttribute('aria-labelledby', titleId);
    const body = document.createElement('div');
    body.className = 'pp-tool-window-body';
    // A click on an empty part, or on a button in Safari, keeps focus in the window, so Escape still reaches it.
    body.tabIndex = -1;
    body.append(...host.childNodes);
    const bar = document.createElement('div');
    bar.className = 'pp-tool-window-titlebar';
    bar.tabIndex = 0;
    bar.setAttribute('aria-label', title + ' window title bar');
    bar.setAttribute('aria-description', 'Drag or use arrow keys to move. Shift and arrow keys resize. Enter maximizes or restores. Escape closes.');
    const label = document.createElement('span');
    label.className = 'pp-tool-window-title';
    label.id = titleId;
    label.textContent = title;
    const actions = document.createElement('div');
    actions.className = 'pp-tool-window-actions';
    const maxButton = document.createElement('button');
    maxButton.type = 'button';
    const closeButton = document.createElement('button');
    closeButton.type = 'button';
    closeButton.setAttribute('aria-label', 'Close ' + title + ' window');
    closeButton.title = 'Close (Esc)';
    closeButton.append(icon(document, 'close'));
    actions.append(maxButton, closeButton);
    bar.append(label, actions);
    const handles = ['e', 's', 'se'].map(edge => {
      const handle = document.createElement('div');
      handle.className = 'pp-tool-window-resize pp-tool-window-resize-' + edge;
      handle.dataset.edge = edge;
      handle.setAttribute('aria-hidden', 'true');
      return handle;
    });
    host.append(bar, body, ...handles);
    host.hidden = true;
    layer.append(host);

    const win = {host, title, defaultTitle: title, bar, label, body, maxButton, closeButton, geometry: null, maximized: false, trigger: null, size, onClose};
    windows.set(host, win);
    maxButton.addEventListener('click', () => toggleMaximize(win));
    closeButton.addEventListener('click', () => close(host));
    host.addEventListener('pointerdown', () => front(win), true);
    host.addEventListener('focusin', () => front(win));

    // Move by dragging the title bar (not its buttons).
    bar.addEventListener('pointerdown', event => {
      if (event.button !== 0 || event.target.closest('button') || win.maximized) return;
      event.preventDefault();
      const start = {px: event.clientX, py: event.clientY, ...win.geometry};
      bar.setPointerCapture(event.pointerId);
      host.classList.add('pp-tool-window-moving');
      const move = e => { win.userSized = true; win.geometry = {...win.geometry, x: start.x + e.clientX - start.px, y: start.y + e.clientY - start.py}; apply(win); };
      const end = () => {
        bar.removeEventListener('pointermove', move);
        host.classList.remove('pp-tool-window-moving');
        onChange();
      };
      bar.addEventListener('pointermove', move);
      bar.addEventListener('pointerup', end, {once: true});
      bar.addEventListener('pointercancel', end, {once: true});
    });
    bar.addEventListener('dblclick', event => { if (!event.target.closest('button')) toggleMaximize(win); });
    // Resize by dragging the right edge, bottom edge or corner.
    for (const handle of handles) handle.addEventListener('pointerdown', event => {
      if (event.button !== 0 || win.maximized) return;
      event.preventDefault();
      const edge = handle.dataset.edge, start = {px: event.clientX, py: event.clientY, ...win.geometry};
      handle.setPointerCapture(event.pointerId);
      const move = e => {
        win.userSized = true;
        win.geometry = {...win.geometry,
          w: edge.includes('e') ? start.w + e.clientX - start.px : start.w,
          h: edge.includes('s') ? start.h + e.clientY - start.py : start.h};
        apply(win);
      };
      const end = () => { handle.removeEventListener('pointermove', move); onChange(); };
      handle.addEventListener('pointermove', move);
      handle.addEventListener('pointerup', end, {once: true});
      handle.addEventListener('pointercancel', end, {once: true});
    });
    bar.addEventListener('keydown', event => {
      if (event.target !== bar) return;
      const d = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[event.key];
      if (d && !win.maximized) {
        event.preventDefault();
        const g = win.geometry;
        win.userSized = true;
        win.geometry = event.shiftKey ? {...g, w: g.w + d[0] * STEP, h: g.h + d[1] * STEP} : {...g, x: g.x + d[0] * STEP, y: g.y + d[1] * STEP};
        apply(win);
        onChange();
      } else if (event.key === 'Enter' || event.key === 'F11') {
        event.preventDefault();
        toggleMaximize(win);
      }
    });
    // A control that uses Escape itself, such as an open menu, handles it first.
    host.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || event.target.closest('dialog')) return;
      event.preventDefault();
      if (event.target.matches('input[type="search"]') && event.target.value) {
        event.target.value = '';
        event.target.dispatchEvent(new document.defaultView.Event('input', {bubbles: true}));
      } else close(host);
    });
    return win;
  }

  function toggleMaximize(win) {
    win.maximized = !win.maximized;
    apply(win);
    onChange();
  }
  function open(host, {trigger, title} = {}) {
    const win = windows.get(host);
    if (!win) return false;
    const wasHidden = host.hidden;
    if (trigger) win.trigger = trigger;
    const nextTitle = title ?? win.defaultTitle;
    if (win.title !== nextTitle) {
      win.title = win.label.textContent = nextTitle;
      win.bar.setAttribute('aria-label', nextTitle + ' window title bar');
      win.closeButton.setAttribute('aria-label', 'Close ' + nextTitle + ' window');
      if (!wasHidden) apply(win);
    }
    if (wasHidden) {
      win.geometry ??= defaultGeometry(win.size);
      fitPreferred(win);
      host.hidden = false;
      apply(win);
      win.body.scrollTop = 0;
    }
    front(win);
    if (wasHidden) win.bar.focus({preventScroll: true});
    onChange();
    return true;
  }
  function close(host, {restoreFocus = true} = {}) {
    const win = windows.get(host);
    if (!win || host.hidden) return;
    const hadFocus = host.contains(document.activeElement);
    const gallery = host.querySelector('#pp-theme-gallery');
    if (gallery) gallery.open = false;
    host.hidden = true;
    host.classList.remove('pp-tool-window-active');
    const next = [...windows.values()].filter(w => !w.host.hidden).sort((a, b) => b.host.style.zIndex - a.host.style.zIndex)[0];
    if (next) front(next);
    try { win.onClose?.(); } catch {}
    onChange();
    if (!restoreFocus || !hadFocus) return;
    const trigger = win.trigger;
    win.trigger = null;
    if (trigger?.isConnected && !trigger.disabled && !trigger.closest('[hidden], [inert]') && trigger.getClientRects().length) trigger.focus();
    else if (next) next.bar.focus();
    else onFocusFallback();
  }
  function cascade() {
    let i = 0;
    const {width, height} = room();
    for (const win of [...windows.values()].filter(w => !w.host.hidden).sort((a, b) => a.host.style.zIndex - b.host.style.zIndex)) {
      win.maximized = false;
      const w = Math.min(760, width - 32), h = Math.min(560, height - 32);
      win.geometry = {x: Math.max(0, Math.min(16 + i * CASCADE, width - w)), y: Math.max(0, Math.min(16 + i * CASCADE, height - h)), w, h};
      i++;
      apply(win);
      front(win);
    }
    onChange();
  }
  function closeAll(options) { for (const host of windows.keys()) close(host, options); }
  const openWindows = () => [...windows.values()].filter(w => !w.host.hidden).map(w => w.host);
  // Keep windows reachable when the workspace shrinks.
  const view = document.defaultView;
  if (view?.ResizeObserver) new view.ResizeObserver(() => { for (const win of windows.values()) if (!win.host.hidden) { fitPreferred(win); apply(win); } }).observe(layer);

  return Object.freeze({register, open, close, closeAll, cascade, openWindows, isOpen: host => windows.has(host) && !host.hidden});
}
