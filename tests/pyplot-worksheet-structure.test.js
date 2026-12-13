const { test } = require('node:test');
const assert = require('node:assert/strict');
const registryModule = import('../pyplot/core/dataset.mjs');
const explorerModule = import('../pyplot/core/explorer-data.mjs');
const portableModule = import('../pyplot/core/workspace-portable.mjs');

const input = {
  name: 'Worksheet',
  source: { kind: 'manual' },
  columns: [{ name: 'Reading', type: 'number' }, { name: 'Label', type: 'text' }],
  rows: [[-0, 'A'], [7, 'B'], [8, 'C']],
};
const pin = ({ id, version }) => ({ datasetId: id, version });
const facts = sheet => ({
  rowIds: sheet.rows.map(row => row.id),
  rows: sheet.rows.map(row => row.values),
  columns: sheet.columns,
});

test('rows and columns retain identity through structural edits, cell edits, undo and archive restore', async () => {
  const { DatasetRegistry } = await registryModule;
  const { createExplorerData } = await explorerModule;
  const { serializeWorkspace, deserializeWorkspace } = await portableModule;
  const registry = new DatasetRegistry();
  const parent = registry.register(input);
  const initial = registry.duplicate(parent.id, 'Copy');
  const original = facts(initial);
  const explorer = createExplorerData(registry);
  const insertedRow = await explorer.editStructure({ ...pin(initial), axis: 'row', action: 'insert', index: 1 });
  const newRow = insertedRow.rows[1].id;
  const movedRow = await explorer.editStructure({ ...pin(insertedRow), axis: 'row', action: 'move', index: 3, to: 0, identity: original.rowIds[2] });
  const deletedRow = await explorer.editStructure({ ...pin(movedRow), axis: 'row', action: 'delete', index: 2, identity: newRow });
  assert.deepEqual(facts(deletedRow).rowIds, [original.rowIds[2], original.rowIds[0], original.rowIds[1]]);
  assert.notEqual(newRow, original.rowIds[1]);

  const insertedColumn = await explorer.editStructure({ ...pin(deletedRow), axis: 'column', action: 'insert', index: 1, name: 'Notes' });
  const insertedId = insertedColumn.columns[1].id;
  const movedColumn = await explorer.editStructure({
    ...pin(insertedColumn), axis: 'column', action: 'move', index: 2, to: 0, identity: initial.columns[1].id,
  });
  const deletedColumn = await explorer.editStructure({ ...pin(movedColumn), axis: 'column', action: 'delete', index: 2, identity: insertedId });
  assert.deepEqual(facts(deletedColumn).rows, [['C', 8], ['A', -0], ['B', 7]]);
  assert.deepEqual(deletedColumn.columns.map(col => col.id), [initial.columns[1].id, initial.columns[0].id]);
  assert.equal(registry.provenance(initial.id, deletedColumn.version).rows[0].parentRowId, parent.rows[2].id);
  assert.equal(registry.provenance(initial.id, deletedColumn.version).columns[0].parentColumnId, parent.columns[1].id);
  assert.deepEqual(facts(registry.get(initial.id, 1)), original);

  const patched = await explorer.edit({ ...pin(deletedColumn), rowIndex: 0, rowId: original.rowIds[2], columnId: initial.columns[0].id, value: 11 });
  const undoCell = await explorer.replayEdit({ ...pin(patched), direction: 'undo' });
  const undoColumn = await explorer.replayEdit({ ...pin(undoCell), direction: 'undo' });
  assert.deepEqual(facts(undoColumn), facts(movedColumn));
  const redoColumn = await explorer.replayEdit({ ...pin(undoColumn), direction: 'redo' });
  const redoCell = await explorer.replayEdit({ ...pin(redoColumn), direction: 'redo' });
  assert.deepEqual(facts(redoCell), facts(patched));

  const graph = await registry.captureWorkspaceGraph();
  const { blob } = await serializeWorkspace({ mode: 'complete', datasetGraph: graph, configuration: {} });
  const decoded = await deserializeWorkspace(blob);
  assert.equal(decoded.version, 3);
  const restored = await new DatasetRegistry().restoreWorkspaceGraph(decoded.datasetGraph);
  assert.deepEqual(restored.history(initial.id).map(facts), registry.history(initial.id).map(facts));
  assert.deepEqual(restored.usage, registry.usage);
  const malformed = structuredClone(decoded.datasetGraph);
  malformed.datasets[1].versions[movedRow.version - 1].structure.to = 1;
  await assert.rejects(new DatasetRegistry().restoreWorkspaceGraph(malformed), { code: 'INVALID_WORKSPACE_PAYLOAD' });
});

test('worker commit authorization, stale pins and resource limits preserve the current revision', async () => {
  const { makeStack } = await import('./helpers/pyplot-ingestion-stack.mjs');
  let allow = false;
  let checks = 0;
  const { api, client } = await makeStack({ children: 0, authorizeWorksheetCommit: () => { checks++; return allow; } });
  try {
    const data = await api.register(input, { registrationKey: 'worksheet-structure-key' });
    const edit = { ...pin(data), axis: 'row', action: 'insert', index: data.rowCount };
    await assert.rejects(api.explorerEditStructure(edit), { code: 'ACCESS_DENIED' });
    assert.equal((await api.list()).datasets[0].version, 1);
    allow = true;
    const result = await api.explorerEditStructure(edit);
    await assert.rejects(api.explorerEditStructure(edit), { code: 'VERSION_CONFLICT' });
    await assert.rejects(api.explorerEditStructure({
      ...pin(result), axis: 'row', action: 'delete', index: 0, identity: 'a different row',
    }), { code: 'VERSION_CONFLICT' });
    allow = false;
    await assert.rejects(api.explorerReplayEdit({ ...pin(result), direction: 'undo' }), { code: 'ACCESS_DENIED' });
    assert.equal((await api.list()).datasets[0].version, 2);
    assert.equal(checks, 3);
  } finally {
    client.close();
  }
  const { DatasetRegistry } = await registryModule;
  const limited = new DatasetRegistry({ workspaceLimits: { cells: 6 } });
  const data = limited.register(input);
  await assert.rejects(limited.reviseStructure(data.id, 1, { axis: 'row', action: 'insert', index: 0 }), { code: 'WORKSPACE_LIMIT' });
  const narrow = await limited.reviseStructure(data.id, 1, { axis: 'column', action: 'delete', index: 0, identity: data.columns[0].id });
  await assert.rejects(limited.reviseStructure(data.id, 2, {
    axis: 'column', action: 'delete', index: 0, identity: narrow.columns[0].id,
  }), { code: 'INVALID_WORKSHEET_EDIT' });
});
