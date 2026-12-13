// A controller can edit in its existing panel or reuse it in a native modal.
export function createApplicationDialog({document, panel, labelId, onCancel, onReturn = () => {}}) {
  const dialog = document.createElement('dialog');
  dialog.className = 'pp-shell-dialog';
  dialog.setAttribute('aria-labelledby', labelId);
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = 'Close dialog';
  close.addEventListener('click', () => dismiss({cancel: true}));
  const content = document.createElement('div');
  content.className = 'pp-shell-dialog-content';
  dialog.append(close, content);
  panel.after(dialog);
  const home = document.createComment('Application dialog panel');
  panel.before(home);
  let returnTo;
  function dismiss({cancel = false, restoreFocus = true} = {}) {
    if (!dialog.open) return;
    dialog.close();
    home.after(panel);
    if (cancel) onCancel();
    const previous = returnTo;
    returnTo = null;
    if (restoreFocus && previous?.isConnected && !previous.closest('[hidden], [inert]') &&
        !previous.disabled && previous.getClientRects().length) {
      previous.focus();
    } else if (restoreFocus) onReturn();
  }
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    dismiss({cancel: true});
  });
  return Object.freeze({
    show(trigger) {
      if (dialog.open) return;
      returnTo = trigger;
      content.append(panel);
      content.scrollTop = 0;
      dialog.showModal();
      panel.focus();
    },
    dismiss,
    isOpen: () => dialog.open,
  });
}
