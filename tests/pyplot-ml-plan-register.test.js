const assert = require('node:assert/strict');
const { readFileSync, existsSync } = require('node:fs');
const { resolve, join } = require('node:path');
const { test } = require('node:test');

const root = resolve(__dirname, '..');
const dir = 'docs/upskillsprint-plotly';
const read = file => readFileSync(join(root, dir, file), 'utf8');
const readJson = file => JSON.parse(read(file));
const matrix = readJson('DEPENDENCY_MATRIX.json');
const execution = readJson('PyPlot_ML_Studio_Execution_Register.json');
const req = readJson('MASTER_REQUIREMENTS.json');
const tools = readJson('STATISTICAL_TOOL_REGISTRY.json');
const plan = read('PyPlot_ML_Studio_Master_Implementation_Plan.md');
const audit = read('PyPlot_ML_Studio_Audit_Remediation.md');
const roadmap = read('ROADMAP.md');
const ml = matrix.nodes.filter(n => n.workstream === 'ml-studio');
const nodes = new Map(matrix.nodes.map(n => [n.id, n]));
const ids = rows => rows.map(n => n.id);
const unique = list => assert.equal(new Set(list).size, list.length);
const range = (prefix, n, first = 1) => Array.from({length:n}, (_, i) => prefix + String(i+first).padStart(2, '0'));
const packageIds = range('ML', 27, 0);
const gateIds = ['ML-GATE-R1','ML-GATE-P6','ML-GATE-P9','ML-GATE-R3','ML-GATE-ADVANCED'];
const findings = [...range('C-', 3), ...range('H-', 9), ...range('M-', 10), ...range('L-', 2)];
const reachable = (start, target, seen = new Set()) => {
  assert.ok(nodes.has(start), start);
  if (start === target) return true;
  if (seen.has(start)) return false;
  seen.add(start);
  return nodes.get(start).requires.some(p => reachable(p, target, seen));
};

test('ML package and gate IDs are complete; canonical graph is acyclic', () => {
  unique(ids(matrix.nodes));
  unique([...ids(req.requirements), ...ids(req.gates), ...ids(matrix.nodes), ...ids(tools.tools)]);
  assert.deepEqual(ids(ml).sort(), [...packageIds, ...gateIds].sort());
  assert.deepEqual(execution.package_ids.slice().sort(), packageIds.sort());
  assert.deepEqual(execution.gate_ids.slice().sort(), gateIds.sort());
  assert.equal(execution.canonical_dependency_source, dir+'/DEPENDENCY_MATRIX.json');
  assert.ok(!Object.hasOwn(execution, 'packages'));
  const visited = new Set(), active = new Set();
  function visit(id) {
    assert.ok(nodes.has(id), 'Unknown dependency '+id);
    assert.ok(!active.has(id), 'Cycle '+id);
    if (visited.has(id)) return;
    active.add(id);
    unique(nodes.get(id).requires);
    nodes.get(id).requires.forEach(visit);
    active.delete(id); visited.add(id);
  }
  ids(matrix.nodes).forEach(visit);
});

test('R1 precedes production contracts, phase entry and R3 conformance protect UI', () => {
  assert.deepEqual(nodes.get('ML02').requires, ['ML-GATE-R1']);
  assert.deepEqual(nodes.get('ML03').requires, ['ML-GATE-R1']);
  for (const dependency of ['ML02','ML03','phase-2B','phase-5']) assert.ok(reachable('ML01',dependency), dependency);
  for (const dependency of ['ML04','phase-6','phase-7','phase-8']) assert.ok(reachable('ML06',dependency), dependency);
  for (const id of ['ML05','ML07','ML08','ML09','ML10']) assert.ok(reachable(id,'ML-GATE-R3'), id);
  assert.ok(!reachable('ML06','phase-9'), 'Phase entry must not depend on Phase 9 exit');
  for (const id of ['ML05','ML07','ML08','ML09']) assert.ok(reachable('ML10',id));
  assert.deepEqual(nodes.get('phase-6').requires, ['phase-2B','phase-5']);
  assert.deepEqual(nodes.get('phase-9').requires, ['phase-6','phase-7','phase-8']);
});

test('independent post-MVP vertical slices and optional track are dependency-limited', () => {
  for (const id of range('ML', 10, 11)) assert.ok(reachable(id,'ML10'), id);
  for (const [a,b] of [['ML13','ML11'],['ML17','ML15'],['ML15','ML13'],['ML19','ML15'],['ML26','ML23'],['ML26','ML22']]) assert.ok(!reachable(a,b), a+' unnecessarily depends on '+b);
  for (const id of ['ML11','ML12','ML14','ML16','ML18','ML20']) assert.ok(reachable('ML21',id));
  assert.ok(reachable('ML22','ML21'));
  for (const id of ['ML23','ML24','ML25','ML26']) assert.ok(reachable(id,'ML-GATE-ADVANCED'));
});

test('all audit findings have nonempty acceptance and valid traceability', () => {
  const rows = [...audit.matchAll(/^\| ([CHML]-\d{2}) \| ([^|]+) \| ([^|]+) \| ([^|]+) \| ([^|]+) \|$/gm)];
  assert.deepEqual(rows.map(r => r[1]).sort(), findings.sort());
  for (const [,id,severity,change,packages,acceptance] of rows) {
    assert.ok(severity.trim() && change.trim() && acceptance.trim(),id);
    const references = packages.trim().split(/,\s*/);
    references.forEach(p => assert.ok(nodes.has(p) && nodes.get(p).workstream === 'ml-studio',id+': '+p));
  }
  assert.match(audit,/plan-addressed \/ implementation-open/);
  assert.match(plan,/audit remediation matrix/i);
});

test('prospective shared reservations, claims, role separation and documentation evidence are valid', () => {
  const shared = execution.shared_paths_require_reservation;
  unique(shared);
  for (const path of ['scripts/pyplot-shell-browser.mjs',dir+'/WORKSPACE_INVENTORY.json','pyplot/core/chart-axis-bounds.mjs','pyplot/core/result-chart-view.mjs']) {
    assert.ok(shared.includes(path),path);
    assert.ok(nodes.get('ML06').sharedWriteReservations.includes(path),path);
  }
  for (const id of ['ML00','ML04','ML06','ML10']) assert.ok(nodes.get(id).sharedWriteReservations.length,id);
  for (const n of ml) {
    unique(n.writeGlobs); unique(n.sharedWriteReservations);
    assert.ok(n.acceptance && n.evidence.length && n.ownerRole && n.stage, n.id);
    for (const p of n.sharedWriteReservations) {
      assert.ok(shared.includes(p), p);
      assert.ok(n.writeGlobs.includes(p), n.id+': '+p);
    }
    for (const e of n.evidence) {
      assert.ok(Object.hasOwn(req.evidence,e),e);
      assert.ok(existsSync(join(root,req.evidence[e])),e);
    }
    assert.match(plan, new RegExp('^\\| '+n.id+' \\|','m'),n.id);
    // Proposed package does not claim live qualification or activation.
    if (n.status === 'proposed') assert.ok(!n.head && !n.activationEvidence,n.id);
  }
  assert.deepEqual(execution.claim_protocol.active_claims,[]);
  assert.ok(execution.claim_protocol.lease_hours > 0);
  assert.equal(execution.global_rules.no_merge_or_deploy_without_owner,true);
  assert.equal(execution.global_rules.no_activation_without_separate_owner_decision,true);
  assert.ok(execution.claim_protocol.required_before_edit.length >= 5);
  assert.ok(nodes.get('ML22').ownerRole === 'Q' && nodes.get('ML-GATE-R3').ownerRole === 'Q');
  for (const name of ['PyPlot_ML_Studio_Master_Implementation_Plan.md','PyPlot_ML_Studio_Audit_Remediation.md','PyPlot_ML_Studio_Execution_Register.json','DEPENDENCY_MATRIX.json']) assert.ok(roadmap.includes(name),name);
  const tool = tools.tools.find(t => t.id === 'stat.ml-studio');
  assert.ok(tool && tool.phase === '9' && tool.ownership);
  tool.requires.forEach(p => assert.ok(nodes.has(p),p));
});

test('canonical governance baseline and pre-existing audit rows remain consistent', () => {
  assert.equal(matrix.schemaVersion,1);
  assert.equal(matrix.baseline,req.baseline);
  assert.equal(tools.baseline,req.baseline);
  const auditRows = [...roadmap.matchAll(/^\| ([ABC]\d{2}) \| (\w+) \| ([^|]+?) \|/gm)]
    .map(([,id,priority,acceptance]) => ({id,priority:priority.toLowerCase(),acceptance}));
  assert.deepEqual(req.requirements.map(({id,priority,acceptance})=>({id,priority,acceptance})),auditRows);
  const packages = [...roadmap.matchAll(/^\| (2[AB]\.\d{2}) \|/gm)].map(m => m[1]);
  assert.deepEqual(ids(matrix.nodes.filter(n => /^2[AB]\./.test(n.id))),packages);
  for (const row of [...req.requirements,...req.gates,...matrix.nodes,...tools.tools]) {
    assert.ok(row.evidence.length && row.evidence.every(e=>Object.hasOwn(req.evidence,e)), row.id);
    assert.ok(['proposed','implemented','verified','externally-blocked','activated'].includes(row.status),row.id);
  }
});
