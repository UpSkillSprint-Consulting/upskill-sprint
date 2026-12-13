export function createWorkspaceOperationView({ document, cancelActive }) {
  const panel = document.getElementById('pp-operation-panel');
  const status = document.getElementById('pp-operation-status');
  const progress = document.getElementById('pp-operation-progress');
  const cancel = document.getElementById('pp-operation-cancel');
  let currentId;

  cancel.addEventListener('click', () => cancelActive(currentId));
  return ({ active, last }) => {
    const cancelling = active?.status === 'cancelling';
    let message = '';
    if (active) message = cancelling ? 'Cancelling workspace operation…' : 'Workspace operation in progress…';
    else if (last?.recoveryRequired) message = 'Workspace operation stopped. Check the workspace recovery message.';
    else if (last?.status === 'cancelled') message = 'Workspace operation cancelled.';
    else if (last?.cancelRequested) message = 'Workspace operation completed before cancellation took effect.';
    const hideCancel = !active?.canCancel && !cancelling;
    if (message !== status.textContent) status.textContent = message;
    if (hideCancel && document.activeElement === cancel) {
      (message ? status : document.getElementById('pyplot-test-workspace')).focus({ preventScroll: true });
    }
    currentId = active?.id;
    cancel.hidden = hideCancel;
    cancel.setAttribute('aria-disabled', String(cancelling));
    progress.hidden = !active?.progress || cancelling;
    if (!progress.hidden) {
      progress.max = active.progress.total;
      progress.value = active.progress.completed;
    } else {
      progress.removeAttribute('value');
      progress.removeAttribute('max');
    }
    panel.hidden = !message;
  };
}
