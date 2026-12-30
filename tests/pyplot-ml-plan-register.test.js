const assert = require('node:assert/strict');
const { readFileSync, existsSync, globSync } = require('node:fs');
const { mkdtemp, mkdir, writeFile, rm, readFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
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
const catalogIds = range('ML11.', 7);
const packageIds = [...range('ML', 27, 0), ...catalogIds];
const gateIds = ['ML-GATE-R1','ML-GATE-P6','ML-GATE-P9','ML-GATE-R3','ML-GATE-ADVANCED','ML-GATE-R5-ACTIVATION','ML-GATE-R6-SCOPE'];
const findings = [...range('C-', 3), ...range('H-', 9), ...range('M-', 10), ...range('L-', 2), ...range('R-', 8)];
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
    const node = nodes.get(id);
    // Validate the maximum (all optional capabilities included) graph too.
    const conditional = (node.conditionalRequires || []).map(c => c.package);
    unique([...node.requires, ...conditional]);
    [...node.requires, ...conditional].forEach(visit);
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
  for (const id of [...range('ML', 10, 11), ...catalogIds]) assert.ok(reachable(id,'ML10'), id);
  for (const [a,b] of [['ML13','ML11'],['ML17','ML15'],['ML15','ML13'],['ML19','ML15'],['ML20','ML19'],['ML21','ML19'],['ML26','ML23'],['ML26','ML22']]) assert.ok(!reachable(a,b), a+' unnecessarily depends on '+b);
  for (const id of ['ML12','ML14','ML16','ML18','ML20','ML-GATE-R6-SCOPE']) assert.ok(reachable('ML21',id));
  assert.ok(reachable('ML22','ML21'));
  for (const id of ['ML23','ML24','ML25','ML26']) assert.ok(reachable(id,'ML-GATE-ADVANCED'));
});

test('all audit findings have nonempty acceptance and valid traceability', () => {
  const rows = [...audit.matchAll(/^\| ([CHMLR]-\d{2}) \| ([^|]+) \| ([^|]+) \| ([^|]+) \| ([^|]+) \|$/gm)];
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
    assert.ok(plan.split('\n').some(line => line.startsWith('| '+n.id+' |')),n.id);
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


test('re-audit release scope, early probe, catalog and styling are independently claimable', () => {
  const r5 = nodes.get('ML-GATE-R5-ACTIVATION');
  assert.deepEqual(r5.requires,['ML10']);
  assert.equal(r5.ownerRole,'Owner');
  assert.match(r5.acceptance,/independent review/);
  assert.match(r5.acceptance,/CSP/);
  assert.match(r5.acceptance,/rollback/);
  assert.ok(!reachable('ML11','ML-GATE-R5-ACTIVATION'));
  assert.deepEqual(nodes.get('ML20').requires,['ML17']);
  const scope = nodes.get('ML-GATE-R6-SCOPE');
  assert.equal(scope.ownerRole,'Owner');
  assert.deepEqual(scope.conditionalRequires.map(c=>c.package).sort(), ['ML11',...catalogIds,'ML19'].sort());
  scope.conditionalRequires.forEach(c => {
    assert.match(c.when,/included/);
    assert.match(c.otherwise,/Owner-signed/);
    assert.ok(!reachable('ML21',c.package),c.package+' must not block explicitly reduced scope');
  });
  assert.ok(reachable('ML21','ML-GATE-R6-SCOPE'));
  for (const id of catalogIds) assert.deepEqual(nodes.get(id).requires,['ML10']);
  const catalog = [nodes.get('ML11'),...catalogIds.map(id=>nodes.get(id))];
  unique(catalog.flatMap(n=>n.writeGlobs));
  assert.match(nodes.get('ML04').acceptance,/runtime\/ridge-probe\.json/);
  assert.match(nodes.get('ML-GATE-R3').acceptance,/runtime\/ridge-probe\.json/);
  assert.ok(reachable('ML-GATE-R3','ML04'));
  assert.ok(!reachable('ML-GATE-R3','ML08'));
  for (const id of ['ML05','ML07','ML09']) {
    const node = nodes.get(id);
    assert.ok(node.scopedStylesheet.endsWith('.css'));
    assert.ok(node.writeGlobs.some(glob=>glob.endsWith('/**') && node.scopedStylesheet.startsWith(glob.slice(0,-2))));
    assert.ok(!node.sharedWriteReservations.includes('pyplot/ml-studio.css'));
  }
  unique(['ML05','ML07','ML09'].map(id=>nodes.get(id).scopedStylesheet));
});

function validateReservationPaths(mlRows, shared, pathMatches) {
  const prospective = new Map();
  for (const n of mlRows) {
    for (const path of n.newSharedPaths || []) {
      assert.ok(!/[?*\[\]{}]/.test(path), 'New shared path must be a literal: '+path);
      assert.ok(n.sharedWriteReservations.includes(path) && n.writeGlobs.includes(path), n.id+' missing reservation '+path);
      assert.ok(!prospective.has(path),'Multiple owners declare new shared path '+path);
      prospective.set(path,n.id);
    }
  }
  for (const path of shared) {
    assert.ok(pathMatches(path) || prospective.has(path),'Reserved path does not exist and is not explicitly new: '+path);
  }
  for (const path of prospective.keys()) assert.ok(shared.includes(path),'Unregistered new reservation: '+path);
}

test('missing reservation and wildcard prospective exemption fail closed', () => {
  assert.throws(()=>validateReservationPaths([],['missing.mjs'],()=>false),/does not exist/);
  assert.throws(()=>validateReservationPaths([{ id:'ML99', newSharedPaths:['fake/**'], sharedWriteReservations:['fake/**'], writeGlobs:['fake/**']}],['fake/**'],()=>false),/literal/);
  assert.doesNotThrow(()=>validateReservationPaths([{ id:'ML99', newSharedPaths:['literal.mjs'], sharedWriteReservations:['literal.mjs'],writeGlobs:['literal.mjs']}],['literal.mjs'],()=>false));
});

test('all shared reservations match this checkout or have one explicit new-file owner', () => {
  validateReservationPaths(ml,execution.shared_paths_require_reservation,path => {
    return /[?*\[\]{}]/.test(path) ? globSync(path,{cwd:root}).length > 0 : existsSync(join(root,path));
  });
  const roots = {
    ML04: ['pyplot/core/session.mjs','pyplot/access.js','package.json','package-lock.json','scripts/stage-public-site.mjs','scripts/build-*.mjs'],
    ML06: ['pyplot/core/variable-schemas.mjs','pyplot/core/variable-selection-contract.mjs','pyplot/core/analysis-data-*.mjs','pyplot/core/worker-service.mjs','pyplot/core/workspace-operations.mjs','pyplot/core/quantile-holdout.mjs']
  };
  for (const [id,paths] of Object.entries(roots)) for (const path of paths) assert.ok(nodes.get(id).sharedWriteReservations.includes(path), id+': '+path);
  for (const path of ['pyplot/core/variable-roles.mjs','pyplot/core/workspace-operation-contract.mjs']) assert.ok(!execution.shared_paths_require_reservation.includes(path),path);
});

test('actual public staging excludes both private synthetic ML prototype namespaces', async () => {
  const { stagePublicSite } = await import('../scripts/stage-public-site.mjs');
  const temp = await mkdtemp(join(tmpdir(),'pyplot-ml-staging-'));
  const source = join(temp,'source'), destination = join(temp,'publish');
  const prototypes = [
    ['ML02', 'scripts/pyplot-ml-experiments/runtime/probe.html'],
    ['ML03', 'scripts/pyplot-ml-experiments/ux/mock.html']
  ];
  try {
    for (const [id,path] of prototypes) {
      assert.ok(nodes.get(id).writeGlobs.some(glob=>glob.endsWith('/**') && path.startsWith(glob.slice(0,-2))),id);
      await mkdir(join(source,path,'..'),{recursive:true});
      await writeFile(join(source,path),'synthetic private prototype');
    }
    await mkdir(join(source,'pyplot','core'),{recursive:true});
    await writeFile(join(source,'pyplot','public.html'),'public control');
    await stagePublicSite(source,destination);
    for (const [,path] of prototypes) assert.ok(!existsSync(join(destination,path)), 'Published '+path);
    assert.ok(!existsSync(join(destination,'scripts')));
    assert.equal(await readFile(join(destination,'pyplot','public.html'),'utf8'),'public control');
  } finally { await rm(temp,{recursive:true,force:true}); }
});

function prerequisites(gate) {
  const found = new Set(), queue = [gate];
  while (queue.length) for (const id of nodes.get(queue.pop()).requires) if (!found.has(id)) { found.add(id); queue.push(id); }
  return [...found].filter(id => nodes.get(id).workstream !== 'ml-studio');
}
function validateLedger(ledger, required) {
  unique(ids(ledger.rows));
  const rows = new Map(ledger.rows.map(row => [row.id, row]));
  for (const [gate, list] of Object.entries(required)) for (const id of list) {
    assert.ok(rows.has(id), 'Missing blocker ' + id);
    assert.ok(rows.get(id).neededBy.includes(gate), id + ' is needed by ' + gate);
  }
  for (const row of ledger.rows) {
    assert.ok(nodes.has(row.id), row.id);
    assert.ok(['consumer-blocking', 'external-qualification', 'activation-only'].includes(row.impact), row.id);
    assert.ok(Object.hasOwn(ledger.dispositions, row.proposedDisposition), row.id);
    assert.ok(row.finding && row.remaining && row.accountableOwner, row.id);
    assert.ok(row.evidence.pullRequests.length, row.id);
    for (const pr of row.evidence.pullRequests) assert.match(pr.head, /^[a-f0-9]{40}$/, row.id);
    for (const path of row.evidence.documents) assert.ok(existsSync(join(root, path)), path);
    // A recommendation is never an approval. A recorded decision names who, when and where.
    if (row.ownerDecision !== null) {
      const { decision, by, date, reference } = row.ownerDecision;
      assert.ok(['accepted', 'exception', 'carried', 'rejected'].includes(decision) && by && /^\d{4}-\d{2}-\d{2}$/.test(date) && /^https:\/\//.test(reference), row.id + ': incomplete owner decision');
    }
  }
}

test('ML00 ledger covers every phase prerequisite and records no unsigned approval', () => {
  const ledger = readJson('ML00_BLOCKER_LEDGER.json');
  const required = Object.fromEntries(['ML-GATE-P6', 'ML-GATE-P9'].map(gate => [gate, prerequisites(gate)]));
  assert.ok(required['ML-GATE-P9'].includes('phase-8'));
  validateLedger(ledger, required);
  assert.throws(() => validateLedger({ ...ledger, rows: ledger.rows.filter(row => row.id !== 'phase-6') }, required), /Missing blocker phase-6/);
  const unsigned = structuredClone(ledger);
  unsigned.rows[0].ownerDecision = { decision: 'accepted' };
  assert.throws(() => validateLedger(unsigned, required), /incomplete owner decision/);
});

// What still stands in the way of a gate, after the owner's recorded decisions. Phase links are never removed from the graph.
function openPrerequisites(gate, ledger, byId = nodes) {
  const rows = new Map(ledger.rows.map(row => [row.id, row]));
  const exempt = new Set(byId.get(gate).phaseExitException?.exempts);
  const carried = new Set(byId.get('ML-GATE-R5-ACTIVATION').carriedRequires);
  const packages = byId.get(gate).requires.filter(id => byId.get(id).workstream === 'ml-studio' && byId.get(id).status === 'proposed');
  return [...packages, ...prerequisites(gate).filter(id => {
    const decision = rows.get(id)?.ownerDecision?.decision;
    return !(byId.get(id).status === 'verified' || decision === 'accepted' || (decision === 'exception' && exempt.has(id)) || (decision === 'carried' && carried.has(id)));
  })];
}

test('a phase gate opens only when every prerequisite has an owner decision that covers it', () => {
  const ledger = readJson('ML00_BLOCKER_LEDGER.json');
  assert.deepEqual(openPrerequisites('ML-GATE-P6', ledger), []);
  assert.deepEqual(openPrerequisites('ML-GATE-P9', ledger), nodes.get('ML04').status === 'proposed' ? ['ML04'] : []);
  for (const gate of ['ML-GATE-P6', 'ML-GATE-P9']) if (nodes.get(gate).status !== 'proposed') {
    assert.deepEqual(openPrerequisites(gate, ledger), [], gate);
    assert.ok(nodes.get(gate).ownerDisposition, gate);
  }
  const without = (id, change) => { const copy = structuredClone(ledger); change(copy.rows.find(row => row.id === id)); return copy; };
  assert.deepEqual(openPrerequisites('ML-GATE-P6', without('2B.03', row => { row.ownerDecision = null; })), ['2B.03']);
  assert.deepEqual(openPrerequisites('ML-GATE-P6', without('phase-5', row => { row.ownerDecision.decision = 'rejected'; })), ['phase-5']);
  const narrowed = new Map(structuredClone([...nodes]));
  narrowed.get('ML-GATE-P6').phaseExitException.exempts = ['phase-1'];
  assert.ok(openPrerequisites('ML-GATE-P6', ledger, narrowed).includes('phase-5'));
});

test('the phase exit exception stays limited to ML01 to ML10 and ends at activation', () => {
  const ledger = readJson('ML00_BLOCKER_LEDGER.json');
  const decided = decision => ledger.rows.filter(row => row.ownerDecision?.decision === decision).map(row => row.id).sort();
  const phases = ids(matrix.nodes.filter(node => node.phaseExitException));
  assert.deepEqual(phases, ['ML-GATE-P6', 'ML-GATE-P9']);
  for (const gate of phases) {
    const { exempts, packages, endsAt, reference } = nodes.get(gate).phaseExitException;
    assert.deepEqual([...exempts].sort(), prerequisites(gate).filter(id => id.startsWith('phase-')).sort(), gate);
    assert.deepEqual(packages, range('ML', 10));
    assert.equal(endsAt, 'ML-GATE-R5-ACTIVATION');
    assert.match(reference, /^https:\/\//);
  }
  assert.deepEqual([...nodes.get('ML-GATE-P9').phaseExitException.exempts].sort(), decided('exception'));
  // The exception never turns into a phase exit, and carried items stay due at activation.
  for (const id of decided('exception')) assert.equal(nodes.get(id).status, 'proposed', id);
  assert.deepEqual([...nodes.get('ML-GATE-R5-ACTIVATION').carriedRequires].sort(), decided('carried'));
  assert.equal(nodes.get('ML-GATE-R5-ACTIVATION').status, 'proposed');
  assert.ok(existsSync(join(root, dir, 'ML_STUDIO_OWNER_DECISIONS.md')));
});
