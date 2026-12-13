import { DataError } from './data-error.mjs';
import { isCancellableWorkspaceOperation, isWorkspaceOperation } from './workspace-operations.mjs';

const abandoned = () => new DataError('ABORTED', 'The workspace operation was cancelled or its view changed');
const recoveryCodes = new Set(['WORKER_CLOSED', 'WORKER_FAILURE', 'WORKER_LOST', 'WORKER_TIMEOUT']);

export function createWorkspaceOperationManager(request, { onChange = () => {} } = {}) {
  const queued = [];
  let nextId = 0;
  let active = null;
  let last = null;

  function getState() {
    const current = active && !active.stale ? active : null;
    return Object.freeze({
      queued: queued.length,
      active: current && Object.freeze({
        id: current.id,
        operation: current.operation,
        status: current.controller?.signal.aborted ? 'cancelling' : 'running',
        canCancel: Boolean(current.clientSignal && !current.controller?.signal.aborted),
        progress: current.progress,
        phase: current.phase,
      }),
      last,
    });
  }

  function publish() {
    try { onChange(getState()); } catch { /* A view cannot interrupt dispatch or settlement. */ }
  }

  async function drain() {
    if (active || !queued.length) return;
    const task = queued.shift();
    active = task;
    last = null;
    publish();
    try {
      if (task.stale || task.controller?.signal.aborted) throw abandoned();
      const result = await request(task.operation, task.args, task.transportOptions);
      if (task.stale) throw abandoned();
      // The worker may already have committed when cancellation arrived.
      task.resolve(result);
      last = Object.freeze({ id: task.id, status: 'succeeded', cancelRequested: task.controller?.signal.aborted === true });
    } catch (error) {
      task.reject(error);
      if (!task.stale) {
        const status = error?.code === 'ABORTED' ? 'cancelled' : 'failed';
        last = Object.freeze({ id: task.id, status, recoveryRequired: recoveryCodes.has(error?.code) });
      }
    } finally {
      task.cleanup();
      active = null;
      publish();
      queueMicrotask(drain);
    }
  }

  function cancel(task) {
    if (active === task) {
      if (!task.controller || task.controller.signal.aborted) return false;
      task.controller.abort();
    } else {
      const index = queued.indexOf(task);
      if (index < 0) return false;
      queued.splice(index, 1);
      task.cleanup();
      task.reject(abandoned());
    }
    publish();
    return true;
  }

  function enqueue(operation, args, options = {}) {
    if (!isWorkspaceOperation(operation)) return Promise.reject(new DataError('UNKNOWN_OPERATION', 'Unsupported workspace operation'));
    const { signal, onProgress, onActivity } = options;
    if (signal?.aborted) return Promise.reject(abandoned());
    if ([onProgress, onActivity].some(callback => callback !== undefined && typeof callback !== 'function')) {
      return Promise.reject(new DataError('INVALID_OPERATION', 'Invalid progress callback'));
    }
    const cancellable = isCancellableWorkspaceOperation(operation);
    if (signal && !cancellable) return Promise.reject(new DataError('INVALID_OPERATION', 'This operation does not support cancellation'));
    const controller = cancellable ? new AbortController() : null;
    const task = {
      id: ++nextId, operation, args, controller, clientSignal: signal,
      stale: false, progress: null, phase: null,
    };
    const current = () => active === task && !task.stale && !controller?.signal.aborted;
    task.transportOptions = {
      ...options,
      signal: controller?.signal,
      onProgress(completed, total) {
        if (!current() || !Number.isSafeInteger(completed) || !Number.isSafeInteger(total) ||
            completed < 0 || total < 1 || completed > total ||
            (task.progress && (total !== task.progress.total || completed <= task.progress.completed))) return;
        task.progress = Object.freeze({ completed, total });
        publish();
        if (current()) onProgress?.(completed, total);
      },
      onActivity(phase) {
        if (!current() || (phase !== 'process' && phase !== 'register')) return;
        if (task.phase !== phase) {
          task.phase = phase;
          publish();
        }
        if (current()) onActivity?.(phase);
      },
    };
    const result = new Promise((resolve, reject) => Object.assign(task, { resolve, reject }));
    task.drained = result.then(() => undefined, () => undefined);
    const abort = () => cancel(task);
    task.cleanup = () => signal?.removeEventListener('abort', abort);
    queued.push(task);
    signal?.addEventListener('abort', abort, { once: true });
    publish();
    queueMicrotask(drain);
    return result;
  }

  return Object.freeze({
    request: enqueue,
    getState,
    cancelActive(id) {
      return active?.id === id && !active.stale && Boolean(active.clientSignal) ? cancel(active) : false;
    },
    invalidate() {
      const previous = active;
      if (previous) previous.stale = true;
      for (const task of queued.splice(0)) {
        task.cleanup();
        task.reject(abandoned());
      }
      last = null;
      previous?.controller?.abort();
      publish();
      return previous?.drained ?? Promise.resolve();
    },
  });
}
