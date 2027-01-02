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
const gateIds = ['ML-GATE-R1','ML-GATE-P6','ML-GATE-P9','ML-GATE-R3','ML-GATE-ADVANCED','ML-GATE-R5-ACTIVATION','ML-GATE-R6-SCOPE','ML-GATE-R6-DEVELOPMENT'];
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
  for (const id of catalogIds) assert.deepEqual(nodes.get(id).requires,['ML10','ML-GATE-R6-DEVELOPMENT']);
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


test('ML20 explicitly owns PDP, ICE and ALE without a SHAP dependency or scope bypass', () => {
  const inspection = nodes.get('ML20');
  assert.deepEqual(inspection.requires, ['ML17']);
  assert.ok(!reachable('ML20','ML19'));
  assert.ok(reachable('ML21','ML20'));
  for (const method of ['PDP','ICE','ALE']) {
    assert.match(inspection.acceptance, new RegExp('\\b'+method+'\\b'));
    assert.match(nodes.get('ML-GATE-R6-SCOPE').acceptance, new RegExp('\\b'+method+'\\b'));
    assert.match(plan, new RegExp('\\b'+method+'\\b'));
  }
  assert.match(inspection.acceptance,/training-reference/);
  assert.match(inspection.acceptance,/no holdout-based selection/);
  assert.match(inspection.acceptance,/frozen restore\/export without model execution/);
  assert.match(nodes.get('ML-GATE-R6-SCOPE').acceptance,/owner-signed reduced scope/);
  assert.match(plan,/Never refit or rescore the sealed holdout/);
  assert.match(roadmap,/PDP, ICE and one-dimensional numeric ALE/);
});


test('visual output is model-aware, selectable and independent of semantic fitting', () => {
  assert.match(plan,/Model-aware visual output catalog/);
  for (const mode of ['Recommended','All applicable','Custom']) assert.ok(plan.includes(mode),mode);
  for (const id of ['ML06','ML09','ML11','ML11.01','ML11.02','ML11.03','ML11.04','ML12','ML13','ML14','ML15','ML16','ML19','ML20','ML21','ML23','ML24','ML25']) {
    assert.ok(/visual|chart|view|plot|diagnostic/i.test(nodes.get(id).acceptance),id);
  }
  for (const method of ['DummyRegressor','LinearRegression','Ridge','Lasso','ElasticNet','RandomForestRegressor','HistGradientBoostingRegressor','SVR','MLPRegressor','DummyClassifier','LogisticRegression','RandomForestClassifier','HistGradientBoostingClassifier','SVC','MLPClassifier','KMeans','IsolationForest','LocalOutlierFactor']) assert.ok(plan.includes(method),method);
  assert.match(plan,/edits do not change recipe hash, retrain, retune, re-score held-back rows/);
  assert.match(nodes.get('ML09').acceptance,/no hidden fit\/score/);
  assert.match(nodes.get('ML21').acceptance,/semantic hash unchanged/);
  assert.match(roadmap,/model-aware chart selector/);
});


test('ML chart appearance reuses every shared PyPlot theme and custom theme without model execution', () => {
  assert.match(plan,/listThemes\(\)/);
  assert.match(plan,/theme-catalog\.mjs/);
  assert.match(plan,/saved custom themes/);
  assert.match(plan,/\*\*All graphs\*\*/);
  assert.match(plan,/individual graph override/);
  assert.match(nodes.get('ML09').acceptance,/every built-in preset dynamically from shared listThemes\(\)/);
  assert.match(nodes.get('ML09').acceptance,/no theme-triggered fit\/score or semantic-hash change/);
  assert.match(nodes.get('ML21').acceptance,/theme catalog parity/);
  assert.match(roadmap,/existing dynamic PyPlot catalog/);
});

test('every qualified ML analysis requires executable standalone Python reproduction before qualification', () => {
  for (const token of ['Export Python Analysis', 'DATA_PATH', 'INPUT_FORMAT', 'SHEET_NAME', 'requirements.txt', 'Original Analysis / exact replay', 'Reusable Analysis Template', 'fresh kernel', 'clean pinned offline CPython', 'no raw dataset', 'never automatically open a still-sealed holdout', 'no hidden fit on export']) {
    assert.ok(plan.toLowerCase().includes(token.toLowerCase()), token);
  }
  for (const id of ["ML06","ML08","ML09","ML10","ML-GATE-R5-ACTIVATION","ML18","ML21","ML22","ML26","ML11","ML11.01","ML11.02","ML11.03","ML11.04","ML11.05","ML11.06","ML11.07","ML12","ML13","ML14","ML15","ML16","ML17","ML19","ML20","ML23","ML24","ML25"]) {
    const acceptance = nodes.get(id).acceptance;
    assert.match(acceptance, /standalone Python reproduction/i, id);
    assert.ok(plan.split('\n').some(line => line.startsWith('| '+id+' |') && /standalone Python reproduction/i.test(line)), id);
  }
  for (const id of ['ML08','ML10','ML11','ML13','ML15','ML19','ML20','ML23','ML24','ML25','ML22','ML26']) {
    assert.match(nodes.get(id).acceptance, /\.py/);
    assert.match(nodes.get(id).acceptance, /\.ipynb/);
  }
  assert.ok(!reachable('ML10','ML18'), 'first export must not wait for ML18');
  for (const id of ['ML11','ML13','ML15','ML19','ML20','ML23','ML24','ML25']) assert.ok(!reachable(id,'ML18'), id);
  assert.match(nodes.get('ML18').acceptance,/not its first implementation/);
  assert.match(nodes.get('ML-GATE-R5-ACTIVATION').acceptance,/both \.py and \.ipynb/);
  assert.match(roadmap,/Standalone Python reproduction is mandatory/);
  assert.match(execution.global_rules.standalone_python_reproduction,/ML10 integrated offline/);
});


test('v1.6 explicit duplicate policy, fold-local outlier caps and named standalone and advanced models have scoped owners', () => {
  for (const [id, required] of [
    ['ML06', /duplicate.*target-independent retention/i],
    ['ML07', /duplicate removal workflow.*preview and confirm drop/i],
    ['ML10', /duplicate removal\/keep\/group workflow/i],
    ['ML11.05', /percentile winsorization and IQR clipping.*training fold.*preserve all row identities/i],
    ['ML11', /DecisionTreeRegressor before HistGradientBoostingRegressor.*tree diagram.*decision path/i],
    ['ML13', /DecisionTreeClassifier after the baseline\/logistic.*tree diagram.*decision path/i],
    ['ML14', /DecisionTreeClassifier multiclass/i],
    ['ML23', /XGBRegressor, XGBClassifier.*CatBoostRegressor, CatBoostClassifier.*LGBMRegressor, LGBMClassifier.*no remote fallback/i]
  ]) {
    assert.match(nodes.get(id).acceptance, required, id);
    assert.ok(plan.split('\n').some(line => line.startsWith('| '+id+' |') && required.test(line)), id);
  }
  for (const name of ['DecisionTreeRegressor','DecisionTreeClassifier','XGBRegressor','XGBClassifier','CatBoostRegressor','CatBoostClassifier','LGBMRegressor','LGBMClassifier']) {
    assert.ok(plan.includes(name) && roadmap.includes(name), name);
  }
  assert.match(plan, /no target-dependent retention or ranking/);
  assert.match(plan, /never silently remove validation\/test observations after lock/);
  assert.match(plan, /Fit caps separately on each CV training fold/);
  assert.match(plan, /keep original row counts\/order\/identity and y/);
  assert.match(plan, /no hidden remote compute/);
  assert.match(nodes.get('ML23').acceptance, /owner-signed reduced scope/);
  assert.deepEqual(nodes.get('ML23').requires,['ML-GATE-ADVANCED']);
  for (const id of ['ML10','ML13','ML21','ML22']) assert.ok(!reachable(id,'ML23'), id);
  assert.ok(!reachable('ML13','ML11'));
  assert.match(execution.global_rules.explicit_data_preparation_and_model_expansion, /no new edges/);
});


test('v1.7 hybrid local execution is a first-class draft export without browser qualification or fitted results', () => {
  for (const token of ['Browser + Local','Local Only','Not Qualified','Untrained Analysis Template','without MLResultSnapshot or model handle','no automatic import of local results','Core R1–R5 browser qualification','local-only palette','both formats generated with no fitted artifacts','browser failure alone not an omission']) {
    assert.ok(plan.toLowerCase().includes(token.toLowerCase()), token);
  }
  for (const id of ['ML06','ML05','ML07','ML08','ML09','ML10','ML11','ML11.05','ML13','ML15','ML19','ML20','ML23','ML24','ML25','ML26']) {
    assert.match(nodes.get(id).acceptance,/hybrid execution|local-first|local-only/i,id);
    assert.ok(plan.split('\n').some(line=>line.startsWith('| '+id+' |') && /hybrid execution|local-first|local-only/i.test(line)),id);
  }
  assert.match(nodes.get('ML05').acceptance,/Local Only.*selectable.*Disable Run in Browser.*retain Export Python Analysis/);
  assert.match(nodes.get('ML06').acceptance,/without MLResultSnapshot, fitted handle, worker or execution/);
  assert.match(nodes.get('ML10').acceptance,/before fit with worker missing\/disabled.*no fitted result/);
  assert.match(nodes.get('ML23').acceptance,/Mandatory local-first qualification of all six named models irrespective of browser availability/);
  assert.match(nodes.get('ML23').acceptance,/Local Only if browser cannot qualify but both local formats pass/);
  assert.match(nodes.get('ML-GATE-ADVANCED').acceptance,/regardless of browser feasibility/);
  assert.match(nodes.get('ML-GATE-R5-ACTIVATION').acceptance,/not a waiver of base browser activation/);
  assert.match(nodes.get('ML-GATE-R6-SCOPE').acceptance,/browser failure alone is not model exclusion/);
  assert.ok(!reachable('ML10','ML18') && !reachable('ML21','ML23'));
  assert.match(roadmap,/validated untrained draft exports/);
  assert.match(execution.global_rules.hybrid_execution,/required core browser gates unchanged/);
});


test('v1.8 eight clustering and four anomaly targets have explicit owners, visual scope and local qualification', () => {
  const clustering = ['KMeans','AgglomerativeClustering','DBSCAN','HDBSCAN','GaussianMixture','SpectralClustering','MeanShift','Birch'];
  const anomaly = ['IsolationForest','LocalOutlierFactor','OneClassSVM','EllipticEnvelope'];
  for (const [id, methods] of [['ML24',clustering],['ML25',anomaly]]) {
    const a = nodes.get(id).acceptance;
    const row = plan.split('\n').find(line=>line.startsWith('| '+id+' |'));
    for (const method of methods) {
      for (const source of [a,row,roadmap,execution.global_rules.named_unsupervised_expansion,nodes.get('ML-GATE-ADVANCED').acceptance]) assert.ok(source.includes(method),id+' '+method);
    }
    assert.match(a,/local-first/i);
    assert.match(a,/\.py and \.ipynb/);
    assert.match(a,/owner-signed reduced scope/);
  }
  assert.match(nodes.get('ML24').acceptance,/do not fabricate predict for transductive\/fit-only methods/);
  assert.match(nodes.get('ML25').acceptance,/novelty scoring/);
  assert.match(nodes.get('ML25').acceptance,/nu is not guaranteed realized anomaly fraction/);
  for (const name of ['dendrogram','noise','eigengap','AIC/BIC','bandwidth','subcluster','Mahalanobis','support-vector','no automatic deletion','label permutation','no hidden fit','no target']) assert.ok(plan.toLowerCase().includes(name.toLowerCase()),name);
  assert.match(nodes.get('ML26').acceptance,/all eight clustering and four anomaly targets/);
  assert.deepEqual(nodes.get('ML24').requires,['ML-GATE-ADVANCED']);
  assert.deepEqual(nodes.get('ML25').requires,['ML24']);
  assert.deepEqual(nodes.get('ML26').requires,['ML25']);
  assert.ok(!reachable('ML26','ML23') && !reachable('ML26','ML22'));
  assert.match(execution.global_rules.named_unsupervised_expansion,/no new edges/);
});


test('v1.9 Polynomial Regression named preset is an editable manual-equivalent pipeline with explicit diagnostics and local export', () => {
  for (const [id, regex] of [
    ['ML06', /data-only pipeline preset descriptor.*canonical ordinary nodes/],
    ['ML05', /named pipeline preset chooser.*manual equivalent/],
    ['ML11.05', /Named Polynomial Regression pipeline preset.*PolynomialFeatures degree.*LinearRegression or Ridge.*manual composition.*\.py and \.ipynb/],
    ['ML12', /Polynomial-specific diagnostics.*fitted curve.*response surface.*VIF.*no confidence\/prediction intervals unless separately qualified/],
    ['ML15', /polynomial degree search.*regularization tuning.*no holdout tuning/],
    ['ML16', /polynomial degree validation curve.*training versus CV score.*holdout sealed/],
    ['ML20', /qualified polynomial recipe.*original raw predictors/],
    ['ML21', /preset versus equivalent manual canonical recipe/],
    ['ML22', /Polynomial Regression preset\/manual equivalence/]
  ]) {
    assert.match(nodes.get(id).acceptance,regex,id);
    assert.ok(plan.split('\n').some(line=>line.startsWith('| '+id+' |') && regex.test(line)),id);
  }
  for (const term of ['degree 2','degree 1','interaction_only','include_bias','semantic hash','no universal best degree','combinatorial feature-count bound','joint empirical support','out-of-range extrapolation','same visual setup as manual composition','optional raw-polynomial coefficients','Local Only','no additional estimator count']) assert.ok(plan.toLowerCase().includes(term.toLowerCase()),term);
  assert.match(nodes.get('ML11.05').acceptance,/Local Only if browser blocked but local qualified/);
  assert.match(nodes.get('ML-GATE-R6-SCOPE').acceptance,/Polynomial Regression preset.*owner-signed reduced scope/);
  for (const id of ['ML05','ML06','ML12','ML15','ML16','ML20','ML21']) assert.ok(!reachable(id,'ML11.05'),id);
  assert.ok(!reachable('ML11.05','ML11.01'));
  assert.match(roadmap,/Polynomial Regression as editable ML11.05 preset/);
  assert.match(execution.global_rules.polynomial_regression_preset,/no new edges/);
});

test('ML07 owns dedicated leakage-safe EDA and Data Profiler with shared PyPlot reuse and offline exports', () => {
  for (const token of ['EDA and Data Profiler (ML07; first integrated release)', 'profile-numeric.mjs','profile-discrete.mjs','profile-paired.mjs','descriptive-statistics.mjs','correlation-heatmap.mjs','scatter-matrix.mjs','boxplot.mjs','analysis-data-provider.mjs','theme-catalog.mjs','pre-split structural','noncontiguous','Pearson correlation heatmap','Tukey box plot','pair counts','co-missingness','no extra result slot','Mutate held-out predictors and targets separately','zero heldout measurement/target access','no fit/score','clean offline CPython/Jupyter','human development-wide exploratory feature choices']) {
    assert.ok(plan.toLowerCase().includes(token.toLowerCase()),token);
  }
  for (const id of ["ML06","ML07","ML10","ML-GATE-R5-ACTIVATION","ML13","ML21","ML22","ML24","ML26"]) {
    assert.match(nodes.get(id).acceptance,/EDA and Data Profiler|EDA and Data Profiler core/i,id);
    assert.ok(plan.split('\n').some(line=>line.startsWith('| '+id+' |') && /EDA and Data Profiler/i.test(line)),id);
  }
  const eda=nodes.get('ML07');
  assert.deepEqual(eda.requires,['ML-GATE-R3']);
  assert.deepEqual(eda.writeGlobs,['pyplot/core/ml/ui/setup/**','tests/pyplot-ml-setup*.test.js','scripts/pyplot-fixtures/ml/setup*.mjs']);
  assert.deepEqual(eda.sharedWriteReservations,[]);
  assert.match(eda.acceptance,/both holdout-predictor and holdout-target mutation\/no-access/);
  assert.match(eda.acceptance,/\.py and \.ipynb/);
  assert.ok(reachable('ML10','ML07'));
  for (const id of ['ML08','ML09','ML18']) assert.ok(!reachable('ML07',id),id);
  assert.match(roadmap,/ML07 owns the dedicated EDA and Data Profiler/);
  assert.match(execution.global_rules.eda_data_profiler,/ML07 owns dedicated EDA and Data Profiler/);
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
    // A recommendation is never an approval. A recorded decision points to one that names who, when, where and what for.
    if (row.ownerDecision !== null) {
      const { decision, record } = row.ownerDecision, source = ledger.decisionRecords[record];
      assert.ok(['accepted', 'exception', 'carried', 'rejected'].includes(decision), row.id + ': incomplete owner decision');
      assert.ok(source && ['approved', 'rejected', 'revoked', 'superseded'].includes(source.state) && source.by && source.source && source.scope && source.effective
        && /^\d{4}-\d{2}-\d{2}$/.test(source.date) && /^https:\/\//.test(source.reference), row.id + ': incomplete owner decision');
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

// The rules live in scripts/pyplot-ml-eligibility.mjs. These tests change copies of the registers and ask it again.
const checker = import('../scripts/pyplot-ml-eligibility.mjs');
const tenPackages = range('ML', 10);
/** A complete test decision of one type that covers exactly `authorizes`. */
const decide = (type, authorizes, extra = {}) => ({ state: 'approved', type, authorizes, by: 'Test owner', date: '2027-01-02', source: 'Test decision', scope: 'Test',
  effective: { condition: 'pull-request-merged', pullRequest: 1 }, reference: 'https://github.com/example/repository/pull/1', ...extra });
/** Returns the registers after `change`, with short names for the parts tests edit. */
function world(change = () => {}) {
  const governance = structuredClone({ matrix, requirements: req, ledger: readJson('ML00_BLOCKER_LEDGER.json'), mergedPullRequests: 'preview' });
  const node = id => governance.matrix.nodes.find(item => item.id === id);
  const row = id => governance.ledger.rows.find(item => item.id === id);
  const finish = (...list) => list.forEach(id => { node(id).status = node(id).ownerRole === 'Q' ? 'verified' : 'implemented'; });
  const approve = (gate, extra = {}) => { governance.ledger.decisionRecords['T-' + gate] = decide(gate === 'ML-GATE-R5-ACTIVATION' ? 'activation-approval' : 'gate-approval', { gates: [gate], ...(extra.authorizedPackages?.length ? { packages: [...extra.authorizedPackages] } : {}) }); Object.assign(node(gate), { status: 'implemented', authorization: 'T-' + gate }, extra); };
  change({ governance, node, row, finish, approve, records: governance.ledger.decisionRecords });
  return governance;
}
const upToTen = ({ finish, approve }) => { finish('ML01', 'ML04'); approve('ML-GATE-P9'); finish('ML06', 'ML-GATE-R3', 'ML05', 'ML07', 'ML08', 'ML09', 'ML10'); };
async function state(id, change) { return (await checker).eligibility(id, world(change)).state; }
async function blockedBy(id, change) { return (await checker).blockers(id, world(change)); }
async function refused(id, change, blocker, why) {
  const list = await blockedBy(id, change), found = list.find(item => item.id === blocker);
  assert.ok(found, `${id} should be blocked by ${blocker}, but got: ${JSON.stringify(list)}`);
  assert.match(found.why, why);
}

test('today ML01 may start once this is merged, and nothing after it may', async () => {
  const { eligibility } = await checker, now = world();
  const states = Object.fromEntries(ml.map(node => [node.id, eligibility(node.id, now).state]));
  for (const id of ['ML00', 'ML02', 'ML03', 'ML-GATE-R1', 'ML-GATE-P6']) assert.equal(states[id], 'done', id);
  if (nodes.get('ML01').status === 'proposed') {
    assert.deepEqual(Object.keys(states).filter(id => states[id] === 'eligible'), ['ML01']);
  }
});
test('with ML01 implemented, only ML04 may start next', async () => {
  const { eligibility } = await checker, now = world();
  const states = Object.fromEntries(ml.map(node => [node.id, eligibility(node.id, now).state]));
  assert.equal(states.ML01, 'done');
  if (nodes.get('ML04').status === 'proposed') {
    assert.deepEqual(Object.keys(states).filter(id => states[id] === 'eligible'), ['ML04']);
  }
});

test('with ML04 implemented, nothing may start until the owner decides on ML-GATE-P9', async () => {
  const { eligibility } = await checker, now = world();
  const states = Object.fromEntries(ml.map(node => [node.id, eligibility(node.id, now).state]));
  assert.equal(states.ML04, 'done');
  if (nodes.get('ML-GATE-P9').status === 'proposed' && !nodes.get('ML-GATE-P9').authorization) {
    assert.deepEqual(Object.keys(states).filter(id => states[id] === 'eligible'), []);
    assert.deepEqual((await blockedBy('ML-GATE-P9')).map(item => [item.id, item.why]), [['ML-GATE-P9', 'has no recorded owner decision']]);
  }
});
test('accepting the ML04-08 risk opens nothing and does not settle it for activation', async () => {
  const record = readJson('ML00_BLOCKER_LEDGER.json').decisionRecords['OD-6'], gate = 'ML-GATE-R5-ACTIVATION';
  for (const condition of [/documented/, /stays disabled/, /not marked as fixed/, /reviewed again before production activation/, /no security policy is weakened/]) assert.match(record.scope, condition);
  await refused(gate, () => {}, 'ML04-08', /due at activation/);
  await refused(gate, ({ node }) => { node(gate).activationObligations.find(item => item.id === 'ML04-08').disposition = 'OD-6'; }, 'ML04-08', /type is risk-acceptance, not obligation-disposition/);
  await refused(gate, ({ node }) => { node(gate).authorization = 'OD-6'; }, gate, /type is risk-acceptance, not activation-approval/);
});

/** The registers as they were before the owner decided on ML-GATE-P9. */
const undecided = ({ node }) => { node('ML-GATE-P9').status = 'proposed'; delete node('ML-GATE-P9').authorization; };
// ML06 with everything it needs, including a separate decision on ML-GATE-P9.
// As it was before ML06 was finished.
const readyForSix = ({ approve, node }) => { approve('ML-GATE-P9'); node('ML06').status = 'proposed'; };
const verifyRisk = ({ governance }) => { governance.requirements.gates.find(item => item.id === 'ML04-08').status = 'verified'; };
/** Ways in which OD-6 can fail, and what the checker says. */
const badAcceptance = [
  ['missing', world => { delete world.records['OD-6']; }, /has no recorded owner decision/],
  ['not named', ({ node }) => { delete node('ML-GATE-R5-ACTIVATION').activationObligations.find(item => item.id === 'ML04-08').acceptedBy; }, /has no recorded owner decision/],
  ['revoked', world => { world.records['OD-6'].state = 'revoked'; }, /which is revoked/],
  ['superseded', world => { world.records['OD-6'].supersededBy = 'OD-8'; }, /replaced by OD-8/],
  ['for another risk', world => { world.records['OD-6'].authorizes = { risks: ['ML04-CSP'] }; }, /does not cover ML04-08/],
  ['another type', world => { world.records['OD-6'] = decide('obligation-disposition', { obligations: ['ML04-08'] }); }, /not risk-acceptance/],
  ['without a list', world => { world.records['OD-6'].authorizes = {}; }, /incomplete/],
  ['without a source', world => { world.records['OD-6'].source = ''; }, /no source/],
  ['not merged', world => { world.governance.mergedPullRequests = [1, 626, 628]; }, /takes effect only when #641 is merged/],
];
test('while ML04-08 is open, building on ML04 needs a valid OD-6', async () => {
  assert.equal(await state('ML06', readyForSix), 'eligible');
  for (const [name, spoil, why] of badAcceptance) {
    const change = world => { readyForSix(world); spoil(world); };
    assert.equal(await state('ML06', change), 'blocked', name);
    await refused('ML06', change, 'ML04-08', why);
    await refused('ML-GATE-P9', spoil, 'ML04-08', why);
    await refused('ML10', world => { upToTen(world); world.node('ML10').status = 'proposed'; spoil(world); }, 'ML04-08', why);
    // Records and repairs stay possible, and so does work that does not stand on ML04.
    assert.equal(await state('ML00', spoil), 'done', name);
    assert.equal(await state('ML04', world => { spoil(world); world.node('ML04').status = 'proposed'; }), 'eligible', name);
    assert.ok(!(await blockedBy('ML01', spoil)).some(item => item.id === 'ML04-08'), name);
    // Once the risk is verified as solved, the old decision no longer matters.
    if (name !== 'not merged') assert.equal(await state('ML06', world => { change(world); verifyRisk(world); }), 'eligible', name);
  }
  // Only independent verification solves it.
  await refused('ML06', world => { readyForSix(world); delete world.records['OD-6']; world.governance.requirements.gates.find(item => item.id === 'ML04-08').status = 'implemented'; }, 'ML04-08', /open risk in ML04/);
  const { activationObligations } = nodes.get('ML-GATE-R5-ACTIVATION'), risk = activationObligations.find(item => item.id === 'ML04-08');
  assert.deepEqual([risk.riskOf, risk.acceptedBy], ['ML04', 'OD-6']);
});
test('OD-6 never replaces the decision on ML-GATE-P9', async () => {
  await refused('ML06', undecided, 'ML-GATE-P9', /is proposed/);
  await refused('ML06', ({ node }) => { Object.assign(node('ML-GATE-P9'), { status: 'implemented', authorization: 'OD-6' }); }, 'ML-GATE-P9', /type is risk-acceptance, not gate-approval/);
  assert.notEqual(nodes.get('ML-GATE-P9').authorization, 'OD-6');
});
test('two packages at once need proof that GitHub enforces claims, and one package does not', async () => {
  const { eligibility } = await checker, id = 'ML-CLAIM-ENFORCEMENT';
  const ask = (name, alongside, change = () => {}) => eligibility(name, world(value => { readyForSix(value); value.finish('ML06', 'ML-GATE-R3'); change(value); }), { alongside });
  const parts = ({ governance, node }) => [governance.requirements.gates.find(item => item.id === id), node('ML-GATE-R5-ACTIVATION').openRequirements.find(item => item.id === id)];
  const prove = value => { const [gate, item] = parts(value); gate.status = 'verified'; for (const part of item.conditions) part.evidence = 'https://github.com/example/repository/pull/1'; };
  // One authorized package may go on. Its own name and the records package do not count as a second one.
  for (const alone of [[], ['ML07'], ['ML00']]) assert.equal(ask('ML07', alone).state, 'eligible', alone.join());
  const refusal = ask('ML07', ['ML08'], value => { for (const part of parts(value)[1].conditions) part.evidence = null; }); assert.equal(refusal.state, 'blocked');
  assert.match(refusal.blockers.find(item => item.id === id).why, /no evidence yet for trusted-workflow, status-published, status-required, up-to-date, so ML07 may not start while ML08 is in progress/);
  assert.equal(ask('ML00', ['ML08']).state, 'done');
  // The limit ends when all of it is proven, and not before.
  assert.equal(ask('ML07', ['ML08'], prove).state, 'eligible');
  for (const index of [0, 1, 2, 3]) assert.equal(ask('ML07', ['ML08'], value => { prove(value); parts(value)[1].conditions[index].evidence = ' '; }).state, 'blocked');
  for (const undo of [value => { parts(value)[0].status = 'implemented'; }, value => { value.governance.requirements.gates = value.governance.requirements.gates.filter(item => item.id !== id); }, value => { delete parts(value)[1].conditions; }]) assert.equal(ask('ML07', ['ML08'], value => { prove(value); undo(value); }).state, 'blocked');
  const [gate, item] = [req.gates.find(value => value.id === id), nodes.get('ML-GATE-R5-ACTIVATION').openRequirements.find(value => value.id === id)];
  assert.deepEqual(ids(item.conditions), ['trusted-workflow', 'status-published', 'status-required', 'up-to-date']);
  if (gate.status !== 'verified') { assert.match(execution.global_rules.parallel_development, /^Not allowed until ML-CLAIM-ENFORCEMENT is verified/); assert.match(readFileSync(join(root, dir, 'ML_STUDIO_OWNER_DECISIONS.md'), 'utf8'), /They are not yet\./); }
  const { spawnSync } = require('node:child_process'), run = (...args) => spawnSync(process.execPath, ['scripts/pyplot-ml-eligibility.mjs', ...args, '--working-tree'], { cwd: root, encoding: 'utf8' });
  assert.match(run('ML06', '--alongside', 'ML07').stdout, /ML-CLAIM-ENFORCEMENT has no evidence/); assert.equal(run('ML06', '--alongside').status, 2);
});
test('the ML04-08 records say that code runs before the check is finished', () => {
  const text = readFileSync(join(root, dir, 'ML_STUDIO_OWNER_DECISIONS.md'), 'utf8');
  for (const source of [text, req.gates.find(item => item.id === 'ML04-08').acceptance]) { assert.match(source, /runs (?:its|the file's) top-level code before (?:the|our) integrity check is finished/); assert.match(source, /cannot undo code that has already run/); }
});

test('the owner approved ML-GATE-P9, so ML06 may start, alone and in four parts', async () => {
  const { eligibility } = await checker, now = world();
  if (nodes.get('ML06').status === 'proposed') assert.deepEqual(ids(ml).filter(id => eligibility(id, now).state === 'eligible'), ['ML06']);
  assert.equal(nodes.get('ML-GATE-P9').authorization, 'OD-8');
  // Without OD-8, before it is merged, or with ML04 reopened, the approval does not hold.
  await refused('ML06', ({ records }) => { delete records['OD-8']; }, 'ML-GATE-P9', /no recorded owner decision/);
  await refused('ML06', ({ governance }) => { governance.mergedPullRequests = [626, 628, 641]; }, 'ML-GATE-P9', /takes effect only when #642 is merged/);
  await refused('ML06', ({ node }) => { node('ML04').status = 'proposed'; }, 'ML-GATE-P9', /waits until ML04 is finished again/);
  assert.equal(await state('ML04', ({ node }) => { node('ML04').status = 'proposed'; }), 'eligible');
  // It approves this gate and nothing else.
  await refused('ML-GATE-R5-ACTIVATION', ({ node }) => { node('ML-GATE-R5-ACTIVATION').authorization = 'OD-8'; }, 'ML-GATE-R5-ACTIVATION', /not activation-approval/);
  for (const id of ['ML05', 'ML07', 'ML08', 'ML09', 'ML10']) if (nodes.get('ML06').status === 'proposed') assert.equal(eligibility(id, now).state, 'blocked', id);
  assert.deepEqual(ids(nodes.get('ML06').deliveredIn), ['data-and-splits', 'saved-results', 'charts-and-results', 'python-export']);
  const text = readFileSync(join(root, dir, 'ML_STUDIO_OWNER_DECISIONS.md'), 'utf8');
  for (const part of nodes.get('ML06').deliveredIn) assert.ok(text.includes(`| ${part.title} | ${part.scope} |`), part.id);
  assert.match(readJson('ML00_BLOCKER_LEDGER.json').decisionRecords['OD-8'].scope, /four pull requests, one after another, each with its own independent audit/);
  assert.match(execution.global_rules.ml06_delivery, /only after the one before it was independently audited and merged/);
});

test('ML06 may renew the ML04 browser results, and change nothing else of ML04', async () => {
  const { matches } = await import('../scripts/pyplot-ml-runtime-claims.mjs'), may = path => nodes.get('ML06').writeGlobs.some(glob => matches(glob, path)), folder = 'tests/fixtures/pyplot-reference/ml/runtime/';
  // The results are tied to the contracts, which ML06 owns now. Only the browser run itself can write them.
  for (const file of ['evidence.json', 'endurance.json']) assert.ok(may(folder + file), file);
  for (const path of [folder + 'harness.mjs', folder + 'ridge-probe.json', folder + 'README.md', 'pyplot/core/ml/runtime/job-lane.mjs', 'scripts/pyplot-ml-runtime-browser.mjs', 'tests/pyplot-ml-runtime-probe.test.js', 'tests/pyplot-ml-contracts.test.js', '.github/workflows/pyplot-ml-runtime.yml', 'pyplot/core/session.mjs', 'netlify.toml']) assert.ok(!may(path), path);
  assert.ok(may('scripts/pyplot-ml-foundation-browser.mjs') && may('.github/workflows/pyplot-ml-foundation.yml'));
});

test('ML06 waits for ML-GATE-P9, which waits for ML04 and its own owner decision', async () => {
  const early = world => { undecided(world); world.finish('ML01'); world.node('ML04').status = 'proposed'; };
  await refused('ML-GATE-P9', early, 'ML04', /is proposed/);
  await refused('ML-GATE-P9', early, 'ML-GATE-P9', /no recorded owner decision/);
  await refused('ML-GATE-P9', world => { early(world); world.node('ML04').status = 'externally-blocked'; }, 'ML04', /externally-blocked/);
  const ready = world => { undecided(world); world.finish('ML01', 'ML04'); world.node('ML06').status = 'proposed'; };
  await refused('ML06', ready, 'ML-GATE-P9', /is proposed/);
  await refused('ML06', world => { ready(world); world.node('ML-GATE-P9').status = 'implemented'; }, 'ML-GATE-P9', /no recorded owner decision/);
  assert.equal(await state('ML06', world => { ready(world); world.approve('ML-GATE-P9'); }), 'eligible');
  await refused('ML06', world => { ready(world); world.approve('ML-GATE-P9'); world.node('ML04').status = 'externally-blocked'; }, 'ML04', /externally-blocked/);
});

test('a missing prerequisite, a loop, a duplicate or an unknown status blocks everything', async () => {
  await refused('ML01', ({ node }) => node('ML01').requires.push('ML99'), 'ML99', /does not exist/);
  await refused('ML01', ({ governance }) => { governance.matrix.nodes = governance.matrix.nodes.filter(item => item.id !== '2B.03'); }, '2B.03', /does not exist/);
  assert.ok((await blockedBy('ML01', ({ node }) => node('2B.03').requires.push('phase-2B'))).some(item => /depends on itself/.test(item.why)));
  await refused('ML01', ({ governance, node }) => governance.matrix.nodes.push(structuredClone(node('ML02'))), 'ML02', /listed twice/);
  await refused('ML01', ({ node }) => { node('ML02').status = 'nearly'; }, 'ML02', /unknown status/);
  await refused('ML99', () => {}, 'ML99', /not an ML Studio package/);
});

test('an earlier acceptance never outweighs a new blocker', async () => {
  for (const id of ['2B.03', '2A.05', 'phase-5', '2A.14', 'ML02', 'ML00', 'checkpoint-459']) {
    await refused('ML01', ({ node }) => { node(id).status = 'externally-blocked'; }, id, /externally-blocked/);
  }
  await refused('ML01', ({ node }) => { node('2B.03').status = 'proposed'; }, '2B.03', /nobody is tracking it/);
  await refused('ML01', ({ node }) => { node('ML01').status = 'externally-blocked'; }, 'ML01', /externally-blocked/);
  await refused('ML01', ({ governance }) => governance.requirements.gates.push({ id: 'NEW-1', status: 'externally-blocked', impact: 'consumer-blocking' }), 'NEW-1', /no stated effect/);
});

test('an owner decision counts only while it is present, approved, current and complete', async () => {
  await refused('ML01', ({ row }) => { row('2B.03').ownerDecision = null; }, '2B.03', /no recorded owner decision/);
  await refused('ML01', ({ row }) => { row('2B.03').ownerDecision.decision = 'rejected'; }, '2B.03', /was rejected/);
  await refused('ML01', ({ row }) => { row('2B.03').ownerDecision = { decision: 'exception', record: 'OD-4' }; }, '2B.03', /cannot be waived/);
  await refused('ML01', ({ governance }) => { governance.ledger.rows = governance.ledger.rows.filter(item => item.id !== '2B.03'); }, '2B.03', /no recorded owner decision/);
  for (const value of ['rejected', 'revoked', 'superseded', undefined]) {
    await refused('ML01', ({ records }) => { records['OD-2'].state = value; }, '2B.03', /relies on OD-2, which is/);
    await refused('ML01', ({ records }) => { records['OD-3'].state = value; }, 'ML-GATE-P6', /relies on OD-3, which is/);
    await refused('ML01', ({ records }) => { records['OD-4'].state = value; }, 'phase-5', /relies on OD-4, which is/);
  }
  await refused('ML01', ({ records }) => { records['OD-3'].supersededBy = 'OD-9'; }, 'ML-GATE-P6', /replaced by OD-9/);
  await refused('ML01', ({ records }) => { records['OD-3'].authorizes.gates = ['ML-GATE-R1']; }, 'ML-GATE-P6', /does not cover ML-GATE-P6/);
  await refused('ML01', ({ node }) => { delete node('ML-GATE-P6').authorization; }, 'ML-GATE-P6', /no recorded owner decision/);
  await refused('ML01', ({ node }) => { node('ML-GATE-P6').authorization = 'constructor'; }, 'ML-GATE-P6', /no recorded owner decision/);
  for (const [field, value] of [['reference', ''], ['reference', 'https://example.com/pull/628'], ['reference', undefined], ['by', ''], ['source', undefined], ['date', '2026-13-45'], ['date', 'today']]) {
    await refused('ML01', ({ records }) => { records['OD-3'][field] = value; }, 'ML-GATE-P6', /incomplete/);
  }
});

test('the phase exception covers only named packages and phases, and ends at activation', async () => {
  await refused('ML01', ({ node }) => { node('ML-GATE-P6').phaseExitException.packages = []; }, 'phase-5', /does not cover ML01/);
  await refused('ML01', ({ node }) => { node('ML-GATE-P6').phaseExitException.packages = ['ML02']; }, 'phase-5', /ML-GATE-P6 does not cover ML01/);
  await refused('ML01', ({ node }) => { node('ML-GATE-P6').phaseExitException.exempts = ['phase-1']; }, 'phase-5', /is not complete/);
  for (const status of ['implemented', 'verified', 'activated']) {
    await refused('ML01', ({ node }) => { node('ML-GATE-R5-ACTIVATION').status = status; }, 'phase-5', /has ended/);
  }
  // A blocked activation gate has not been reached, so the exception still runs.
  assert.deepEqual(await blockedBy('ML01', ({ node }) => { node('ML-GATE-R5-ACTIVATION').status = 'externally-blocked'; }), []);
  await refused('ML01', ({ node }) => { node('ML-GATE-P6').phaseExitException.endsAt = 'ML-GATE-NONE'; }, 'phase-5', /ends at ML-GATE-R5-ACTIVATION and not at ML-GATE-NONE/);
  // Naming something else as exempt waives nothing.
  await refused('ML01', ({ node, row }) => { node('ML-GATE-P6').phaseExitException.exempts.push('2B.03'); row('2B.03').ownerDecision = null; }, '2B.03', /no recorded owner decision/);
  await refused('ML01', ({ node }) => { node('ML-GATE-P6').phaseExitException.exempts.push('ML02'); node('ML02').status = 'proposed'; }, 'ML02', /is proposed/);
  await refused('ML01', ({ node }) => { node('ML-GATE-P6').phaseExitException.exempts.push('2B.03'); }, 'phase-5', /does not cover 2B\.03/);
  for (const gate of ['ML-GATE-P6', 'ML-GATE-P9']) {
    const { exempts, packages, endsAt } = nodes.get(gate).phaseExitException;
    assert.deepEqual([...exempts].sort(), prerequisites(gate).filter(id => id.startsWith('phase-')).sort(), gate);
    assert.deepEqual(packages, tenPackages);
    assert.equal(endsAt, 'ML-GATE-R5-ACTIVATION');
  }
  assert.deepEqual(ids(matrix.nodes.filter(node => node.phaseExitException)), ['ML-GATE-P6', 'ML-GATE-P9']);
  for (const id of nodes.get('ML-GATE-P9').phaseExitException.exempts) assert.equal(nodes.get(id).status, 'proposed', id);
});

test('ML01 to ML10 can all be built in order, and independent review counts only when verified', async () => {
  for (const id of ['ML05', 'ML07', 'ML08', 'ML09']) {
    assert.equal(await state(id, world => { upToTen(world); world.node(id).status = 'proposed'; world.node('ML10').status = 'proposed'; }), 'eligible', id);
  }
  assert.equal(await state('ML10', world => { upToTen(world); world.node('ML10').status = 'proposed'; }), 'eligible');
  assert.equal(await state('ML-GATE-R3', world => { upToTen(world); world.node('ML-GATE-R3').status = 'proposed'; }), 'eligible');
  await refused('ML08', world => { upToTen(world); world.node('ML-GATE-R3').status = 'implemented'; }, 'ML-GATE-R3', /needs independent verification/);
});

test('finishing ML10 opens nothing after it', async () => {
  const { eligibility } = await checker, governance = world(upToTen);
  const later = ids(ml).filter(id => id !== 'ML10' && reachable(id, 'ML10'));
  assert.ok(later.length >= 26);
  for (const id of later) {
    const result = eligibility(id, governance);
    assert.equal(result.state, 'blocked', id);
    if (!['ML-GATE-R5-ACTIVATION', 'ML-GATE-R6-DEVELOPMENT'].includes(id)) assert.ok(result.blockers.some(item => item.id === 'ML-GATE-R6-DEVELOPMENT'), id);
    assert.ok(result.blockers.some(item => item.id === 'phase-5'), id + ' must not inherit the exception');
  }
});

test('development after ML10 needs its own decision, for named packages, and never permits activation', async () => {
  const phases = nodes.get('ML-GATE-P9').phaseExitException.exempts;
  const open = packages => world => {
    upToTen(world);
    world.records['T-exception'] = decide('phase-exit-exception', { packages: packages.length ? packages : ['ML11'], phaseExits: phases }, { endsAt: 'ML22' });
    world.approve('ML-GATE-R6-DEVELOPMENT', { authorizedPackages: packages, phaseExitException: { record: 'T-exception', exempts: phases, packages, endsAt: 'ML22' } });
  };
  for (const id of ['ML11', ...catalogIds, 'ML12', 'ML13', 'ML15', 'ML17']) assert.equal(await state(id, open([id])), 'eligible', id);
  await refused('ML12', open(['ML11']), 'ML-GATE-R6-DEVELOPMENT', /does not authorize ML12/);
  await refused('ML11', open([]), 'ML-GATE-R6-DEVELOPMENT', /does not authorize ML11/);
  // Listing a package is not enough while the phase exits are open and no new exception names it.
  await refused('ML11', world => { open(['ML11'])(world); delete world.node('ML-GATE-R6-DEVELOPMENT').phaseExitException; }, 'phase-5', /does not cover ML11/);
  // Real phase exits work as well as an exception.
  assert.equal(await state('ML11', world => { upToTen(world); phases.forEach(id => { world.node(id).status = 'verified'; }); world.approve('ML-GATE-R6-DEVELOPMENT', { authorizedPackages: ['ML11'] }); }), 'eligible');
  await refused('ML24', open(['ML24']), 'ML-GATE-ADVANCED', /is proposed/);
  await refused('ML-GATE-R5-ACTIVATION', open(['ML11']), 'ML-GATE-R5-ACTIVATION', /no recorded owner decision/);
  await refused('ML-GATE-R5-ACTIVATION', open(['ML11']), '2A-VISUAL', /due at activation/);
  assert.ok(!reachable('ML-GATE-R6-DEVELOPMENT', 'ML-GATE-R5-ACTIVATION'));
  assert.ok(!reachable('ML-GATE-R5-ACTIVATION', 'ML-GATE-R6-DEVELOPMENT'));
});

const laterException = (packages, extra = {}) => world => {
  upToTen(world);
  world.records['T-exception'] = decide('phase-exit-exception', { packages, phaseExits: nodes.get('ML-GATE-P9').phaseExitException.exempts }, { endsAt: 'ML22' });
  world.approve('ML-GATE-R6-DEVELOPMENT', { authorizedPackages: [...packages], phaseExitException: { record: 'T-exception', exempts: nodes.get('ML-GATE-P9').phaseExitException.exempts, packages, endsAt: 'ML22', ...extra } });
};

test('GOV-02A: a real approval cannot be used for something it does not cover', async () => {
  // 1. A prototype approval is not a phase exception.
  await refused('ML01', ({ node }) => { node('ML-GATE-P6').phaseExitException.record = 'OD-1'; }, 'phase-5', /relies on OD-1, whose type is gate-approval, not phase-exit-exception/);
  // 2. Nor does it accept an earlier record.
  await refused('ML01', ({ row }) => { row('2B.03').ownerDecision.record = 'OD-1'; }, '2B.03', /relies on OD-1, whose type is gate-approval, not record-acceptance/);
  // 3. The ML01 to ML10 exception cannot be reused for ML11, even with the development gate approved.
  await refused('ML11', laterException(['ML11'], { record: 'OD-4' }), 'phase-5', /relies on OD-4, which does not cover ML11/);
  await refused('ML11', laterException(['ML11'], { record: 'OD-4', endsAt: 'ML-GATE-R5-ACTIVATION' }), 'phase-5', /relies on OD-4, which does not cover ML11/);
  // 4. A prototype approval is not the owner's visual signoff.
  await refused('ML-GATE-R5-ACTIVATION', ({ node }) => { node('ML-GATE-R5-ACTIVATION').activationObligations.find(item => item.id === '2A-VISUAL').disposition = 'OD-1'; }, '2A-VISUAL', /relies on OD-1, whose type is gate-approval, not obligation-disposition/);
  // 5. A decision without its scope or effective condition is not a decision.
  await refused('ML01', ({ records }) => { delete records['OD-3'].scope; }, 'ML-GATE-P6', /incomplete: no scope/);
  await refused('ML01', ({ records }) => { delete records['OD-3'].effective; }, 'ML-GATE-P6', /incomplete: no valid effective condition/);
  await refused('ML01', ({ records }) => { delete records['OD-3'].authorizes; }, 'ML-GATE-P6', /incomplete: no list/);
});

test('every use of every current decision is refused when the decision is swapped for another', async () => {
  const all = Object.keys(readJson('ML00_BLOCKER_LEDGER.json').decisionRecords);
  const uses = [
    ['ML-GATE-R1', 'OD-1', ({ node }, id) => { node('ML-GATE-R1').authorization = id; }],
    ['ML-GATE-P6', 'OD-3', ({ node }, id) => { node('ML-GATE-P6').authorization = id; }],
    ['phase-5', 'OD-4', ({ node }, id) => { node('ML-GATE-P6').phaseExitException.record = id; }],
    ['phase-5', 'OD-4', ({ row }, id) => { row('phase-5').ownerDecision.record = id; }],
    ['2B.03', 'OD-2', ({ row }, id) => { row('2B.03').ownerDecision.record = id; }],
    ['2A.14', 'OD-2', ({ row }, id) => { row('2A.14').ownerDecision.record = id; }],
  ];
  for (const [blocker, right, apply] of uses) for (const id of all) {
    const list = await blockedBy('ML01', world => apply(world, id));
    assert.equal(list.some(item => item.id === blocker), id !== right, `${id} used for ${blocker}`);
  }
});

test('a decision needs a known type and exact lists, and the matrix cannot widen it', async () => {
  for (const type of [undefined, 'approval', 'constructor', 7]) await refused('ML01', ({ records }) => { records['OD-3'].type = type; }, 'ML-GATE-P6', /incomplete: no known type/);
  for (const gates of [[], ['ML-GATE-P6', 'ML-GATE-P6'], ['ML-GATE-NONE'], 'ML-GATE-P6', undefined]) await refused('ML01', ({ records }) => { records['OD-3'].authorizes.gates = gates; }, 'ML-GATE-P6', /incomplete/);
  await refused('ML01', ({ records }) => { records['OD-3'].authorizes.phaseExits = ['phase-1']; }, 'ML-GATE-P6', /a gate-approval cannot cover phaseExits/);
  await refused('ML01', ({ records }) => { records['OD-2'].authorizes.accepts = records['OD-2'].authorizes.accepts.filter(id => id !== '2B.03'); }, '2B.03', /does not cover 2B\.03/);
  await refused('ML01', ({ row }) => { row('2A.14').ownerDecision.decision = 'accepted'; }, '2A.14', /does not cover 2A\.14/);
  // Packages, phases and the end point in the matrix may not go past what the owner approved.
  await refused('ML01', ({ node }) => { node('ML-GATE-P6').phaseExitException.packages.push('ML11'); }, 'phase-5', /does not cover ML11/);
  await refused('ML01', ({ records }) => { records['OD-4'].authorizes.phaseExits = ['phase-1']; }, 'phase-5', /does not cover/);
  await refused('ML01', ({ node }) => { node('ML-GATE-P6').phaseExitException.exempts.push('phase-9'); }, 'phase-5', /does not cover phase-9/);
  await refused('ML01', ({ node }) => { node('ML-GATE-P6').phaseExitException.endsAt = 'ML22'; }, 'phase-5', /ends at ML-GATE-R5-ACTIVATION and not at ML22/);
  await refused('ML01', ({ records }) => { delete records['OD-2'].authorizes.accepts; }, '2A.14', /incomplete: no list of what it covers/);
  await refused('ML01', ({ records }) => { records['OD-3'].reference = 'https://example.com/pull/628'; }, 'ML-GATE-P6', /incomplete: no valid reference/);
  await refused('ML01', ({ records }) => { delete records['OD-4'].endsAt; }, 'phase-5', /incomplete: no valid end/);
  await refused('ML12', world => { laterException(['ML11'])(world); world.node('ML-GATE-R6-DEVELOPMENT').authorizedPackages.push('ML12'); }, 'ML-GATE-R6-DEVELOPMENT', /does not cover ML12/);
  await refused('ML12', world => { laterException(['ML11'])(world); delete world.node('ML-GATE-R6-DEVELOPMENT').authorizedPackages; }, 'ML-GATE-R6-DEVELOPMENT', /does not authorize ML12/);
});

test('a decision takes effect only when the pull request that records it is merged', async () => {
  const merged = list => ({ governance }) => { governance.mergedPullRequests = list; };
  assert.deepEqual(await blockedBy('ML01', merged([626, 628])), []);
  await refused('ML01', merged([626]), 'ML-GATE-P6', /takes effect only when #628 is merged/);
  await refused('ML01', merged(undefined), 'ML-GATE-P6', /takes effect only when/);
  await refused('ML01', ({ records }) => { records['OD-3'].effective.pullRequest = 626; }, 'ML-GATE-P6', /no valid effective condition/);
  await refused('ML01', ({ records }) => { records['OD-3'].effective.condition = 'now'; }, 'ML-GATE-P6', /no valid effective condition/);
});

test('correctly scoped new decisions work, and permission to build is never permission to activate', async () => {
  assert.equal(await state('ML11', laterException(['ML11'])), 'eligible');
  assert.equal(await state('ML-GATE-ADVANCED', world => { laterException(['ML24'])(world); world.governance.ledger.decisionRecords['T-advanced'] = decide('gate-approval', { gates: ['ML-GATE-ADVANCED'] }); world.node('ML-GATE-ADVANCED').authorization = 'T-advanced'; }), 'eligible');
  assert.equal(await state('ML24', world => { laterException(['ML24'])(world); world.approve('ML-GATE-ADVANCED'); }), 'eligible');
  await refused('ML-GATE-R5-ACTIVATION', world => {
    world.records['T-build'] = decide('gate-approval', { gates: ['ML-GATE-R5-ACTIVATION'] }); world.node('ML-GATE-R5-ACTIVATION').authorization = 'T-build';
  }, 'ML-GATE-R5-ACTIVATION', /whose type is gate-approval, not activation-approval/);
  await refused('ML11', world => { laterException(['ML11'])(world); world.records['T-ML-GATE-R6-DEVELOPMENT'] = decide('activation-approval', { gates: ['ML-GATE-R6-DEVELOPMENT'] }); }, 'ML-GATE-R6-DEVELOPMENT', /not gate-approval/);
});

// Also covers OD-6 to OD-8. The name stays, because the regression comparison counts a renamed test as missing.
test('OD-1 to OD-5 cover exactly what the owner approved', () => {
  const ledger = readJson('ML00_BLOCKER_LEDGER.json'), chosen = decision => ids(ledger.rows.filter(row => row.ownerDecision?.decision === decision)).sort();
  const covers = Object.fromEntries(Object.entries(ledger.decisionRecords).map(([id, item]) => [id, [item.type, Object.fromEntries(Object.entries(item.authorizes).map(([key, list]) => [key, [...list].sort()]))]]));
  const earlier = [...range('2A.', 13), '2A.17', ...range('2B.', 8)];
  assert.deepEqual(covers, {
    'OD-1': ['gate-approval', { gates: ['ML-GATE-R1'], packages: ['ML02', 'ML03'] }],
    'OD-2': ['record-acceptance', { accepts: earlier, carries: ['2A.14', '2A.15', '2A.16'] }],
    'OD-3': ['gate-approval', { gates: ['ML-GATE-P6'] }],
    'OD-4': ['phase-exit-exception', { packages: tenPackages, phaseExits: chosen('exception') }],
    'OD-5': ['release-scope', {}],
    'OD-6': ['risk-acceptance', { risks: ['ML04-08'] }],
    'OD-7': ['release-scope', {}],
    'OD-8': ['gate-approval', { gates: ['ML-GATE-P9'] }],
  });
  assert.equal(earlier.length, 22);
  assert.deepEqual(chosen('accepted'), earlier); assert.equal(chosen('exception').length, 10);
  assert.equal(ledger.decisionRecords['OD-4'].endsAt, 'ML-GATE-R5-ACTIVATION');
});

test('activation waits for every obligation, the phase exits and its own approval', async () => {
  const { activationObligations: due, openRequirements: limits } = nodes.get('ML-GATE-R5-ACTIVATION');
  assert.deepEqual(ids(due).sort(), ['2A-VISUAL', '2A.14', '2A.15', '2A.16', '2A.17', '2B.08', 'ML04-08', 'ML04-CSP', 'ML04-LICENCE', 'ML06-CLOUD-HISTORY', 'ML08-PYTHON-INTERVAL']);
  for (const item of due) assert.ok(item.remaining && item.accountableOwner && item.scope && item.closure && item.blocks === 'activation', item.id);
  const gate = id => req.gates.find(item => item.id === id);
  assert.deepEqual([...ids(limits), '2A-VISUAL', 'ML04-08', 'ML04-CSP', 'ML04-LICENCE', 'ML06-CLOUD-HISTORY', 'ML08-PYTHON-INTERVAL'].sort(), ids(req.gates.filter(item => item.status !== 'verified')).sort());
  for (const id of ['P1-PARSERS', 'P1-CAPACITY', 'P1-CLOUD', 'P1-PORTABLE']) assert.match(limits.find(item => item.id === id).effect, /^Limit in force/);
  assert.equal(nodes.get('2A.17').status, 'proposed');
  assert.equal(gate('2A-VISUAL').status, 'externally-blocked');
  assert.equal(nodes.get('2B.08').status, 'implemented');
  const ready = world => {
    upToTen(world);
    world.approve('ML-GATE-R5-ACTIVATION'); world.node('ML-GATE-R5-ACTIVATION').status = 'proposed';
    for (const id of nodes.get('ML-GATE-P9').phaseExitException.exempts) world.node(id).status = 'verified';
    for (const item of due) (world.governance.matrix.nodes.find(value => value.id === item.id) || world.governance.requirements.gates.find(value => value.id === item.id)).status = 'verified';
  };
  assert.equal(await state('ML-GATE-R5-ACTIVATION', ready), 'eligible');
  await refused('ML-GATE-R5-ACTIVATION', world => { ready(world); world.node('phase-5').status = 'proposed'; }, 'phase-5', /does not cover/);
  await refused('ML-GATE-R5-ACTIVATION', world => { ready(world); delete world.node('ML-GATE-R5-ACTIVATION').authorization; }, 'ML-GATE-R5-ACTIVATION', /no recorded owner decision/);
  for (const item of due) {
    const undo = world => { ready(world); (world.governance.matrix.nodes.find(value => value.id === item.id) || world.governance.requirements.gates.find(value => value.id === item.id)).status = 'implemented'; };
    await refused('ML-GATE-R5-ACTIVATION', undo, item.id, /due at activation/);
    const settle = (names, type = 'obligation-disposition') => world => { undo(world); world.records['T-item'] = decide(type, type === 'obligation-disposition' ? { obligations: names } : { gates: names }); world.node('ML-GATE-R5-ACTIVATION').activationObligations.find(value => value.id === item.id).disposition = 'T-item'; };
    // Independent review can only be done, never settled by a decision.
    if (['2A.16', '2B.08', 'ML04-CSP', 'ML04-LICENCE', 'ML06-CLOUD-HISTORY', 'ML08-PYTHON-INTERVAL'].includes(item.id)) {
      assert.equal(item.ownerMaySettle, false);
      await refused('ML-GATE-R5-ACTIVATION', settle([item.id]), item.id, /cannot replace independent review/);
      await refused('ML-GATE-R5-ACTIVATION', world => { settle([item.id])(world); delete world.node('ML-GATE-R5-ACTIVATION').activationObligations.find(value => value.id === item.id).ownerMaySettle; }, item.id, /cannot replace independent review/);
      continue;
    }
    assert.equal(item.ownerMaySettle, true);
    assert.equal(await state('ML-GATE-R5-ACTIVATION', settle([item.id])), 'eligible', item.id);
    const other = ids(due).find(id => id !== item.id);
    await refused('ML-GATE-R5-ACTIVATION', settle([other]), item.id, new RegExp('does not cover ' + item.id.replace('.', '\\.')));
    await refused('ML-GATE-R5-ACTIVATION', settle(['ML-GATE-R5-ACTIVATION'], 'activation-approval'), item.id, /not obligation-disposition/);
    await refused('ML-GATE-R5-ACTIVATION', world => { settle([item.id])(world); world.records['T-item'].state = 'revoked'; }, item.id, /which is revoked/);
  }
  // None of this holds up development.
  assert.ok(!(await blockedBy('ML01')).length);
  await refused('ML01', ({ node }) => { node('ML-GATE-R5-ACTIVATION').activationObligations = []; }, '2A.17', /nobody is tracking it/);
});

test('the checker reads merged records by default and says no with a failing exit code', () => {
  const { spawnSync } = require('node:child_process');
  const run = (...args) => spawnSync(process.execPath, ['scripts/pyplot-ml-eligibility.mjs', ...args], { cwd: root, encoding: 'utf8' });
  const source = readFileSync(join(root, 'scripts/pyplot-ml-eligibility.mjs'), 'utf8');
  assert.match(source, /:'origin\/main';/);
  const blocked = run('ML22', '--working-tree');
  assert.equal(blocked.status, 1); assert.match(blocked.stdout, /do not authorize a claim until they are merged/); assert.match(blocked.stdout, /ML22: blocked/);
  assert.equal(run('ML01', '--ref', 'no-such-revision').status, 2);
  assert.equal(run('--working-tree').status, 2);
});

test('the owner decision record matches the registers and has a registered owner', () => {
  const file = dir + '/ML_STUDIO_OWNER_DECISIONS.md', text = readFileSync(join(root, file), 'utf8'), ledger = readJson('ML00_BLOCKER_LEDGER.json');
  for (const path of [file, 'scripts/pyplot-ml-eligibility.mjs']) {
    assert.ok(execution.shared_paths_require_reservation.includes(path), path);
    assert.ok(nodes.get('ML00').writeGlobs.includes(path) && nodes.get('ML00').sharedWriteReservations.includes(path), path);
  }
  for (const [id, value] of Object.entries(ledger.decisionRecords)) assert.ok(text.includes(`| ${id} | ${value.state} |`), id);
  const status = id => (nodes.get(id) || req.gates.find(item => item.id === id)).status;
  for (const item of nodes.get('ML-GATE-R5-ACTIVATION').activationObligations) assert.ok(text.includes(`| ${item.id} | ${status(item.id)} | ${item.remaining} |`), item.id);
  assert.ok(execution.claim_protocol.required_before_edit.some(step => step.includes('scripts/pyplot-ml-eligibility.mjs')));
  assert.match(nodes.get('ML04').acceptance, /scripts\/pyplot-ml-eligibility\.mjs/);
});

test('ML06 is finished but not verified, so only its independent review may start, and its open blocker stays due at release', async () => {
  const { eligibility, loadGovernance } = await import('../scripts/pyplot-ml-eligibility.mjs'), now = loadGovernance({ root });
  assert.equal(nodes.get('ML06').status, 'implemented');
  if (nodes.get('ML-GATE-R3').status === 'proposed') {
    assert.deepEqual(ids(ml).filter(id => eligibility(id, now).state === 'eligible'), ['ML-GATE-R3']);
    for (const id of ['ML05', 'ML07', 'ML08', 'ML09', 'ML10']) assert.equal(eligibility(id, now).state, 'blocked', id);
  }
  // Calling the review done is not enough. It has to be verified.
  const claimed = structuredClone(now); claimed.matrix.nodes.find(item => item.id === 'ML-GATE-R3').status = 'implemented';
  assert.match(eligibility('ML05', claimed).blockers.find(item => item.id === 'ML-GATE-R3').why, /needs independent verification/);
  const blocker = nodes.get('ML-GATE-R5-ACTIVATION').activationObligations.find(item => item.id === 'ML06-CLOUD-HISTORY');
  assert.deepEqual([blocker.blocks, blocker.ownerMaySettle], ['activation', false]);
  if (req.gates.find(item => item.id === 'ML06-CLOUD-HISTORY').status !== 'verified') assert.ok(eligibility('ML-GATE-R5-ACTIVATION', now).blockers.some(item => item.id === 'ML06-CLOUD-HISTORY'));
  const shared = readFileSync(join(root, 'tests/fixtures/pyplot-reference/ml/foundation/README.md'), 'utf8'), text = read('ML_STUDIO_OWNER_DECISIONS.md');
  for (const id of ['ML06-CLOUD-HISTORY', 'ML06-ORDINARY-HISTORY']) assert.ok(shared.includes(id) && text.includes(id), id);
  for (const number of [644, 645, 646, 648]) assert.match(text, new RegExp(`pull/${number}\\) \\| \`[0-9a-f]{8}\` \\| \`[0-9a-f]{8}\` \\|`), String(number));
});

test('ML-GATE-R3 is verified for one exact commit, which opens building and not activation', async () => {
  const { eligibility, loadGovernance } = await import('../scripts/pyplot-ml-eligibility.mjs'), now = loadGovernance({ root }), text = read('ML_STUDIO_OWNER_DECISIONS.md');
  assert.equal(nodes.get('ML-GATE-R3').status, 'verified');
  const review = text.slice(text.indexOf('## The independent review (ML-GATE-R3)'), text.indexOf('## One package at a time'));
  assert.ok(review.includes('**Result: PASS** on 2027-01-01, for commit `' + nodes.get('ML-GATE-R3').head + '`')); assert.match(review, /SHA-256 of the report: `[0-9a-f]{64}`/);
  for (const part of ['R3-01', 'R3-02', 'did not build ML04 or ML06', 'Not covered by the review', 'not activation']) assert.ok(review.includes(part), part);
  for (const id of ['ML05', 'ML07', 'ML08', 'ML09']) {
    if (nodes.get(id).status === 'proposed') assert.equal(eligibility(id, now).state, 'eligible', id);
    // Without the review, each of them is blocked again.
    const reopened = structuredClone(now); Object.assign(reopened.matrix.nodes.find(item => item.id === 'ML-GATE-R3'), { status: 'proposed' }); reopened.matrix.nodes.find(item => item.id === id).status = 'proposed';
    assert.equal(eligibility(id, reopened).state, 'blocked', id);
  }
  const left = ids(eligibility('ML-GATE-R5-ACTIVATION', now).blockers.map(item => ({ id: item.id })));
  for (const id of ['2A.16', '2B.08', 'ML04-08', 'ML04-CSP', 'ML04-LICENCE', 'ML06-CLOUD-HISTORY', 'ML08-PYTHON-INTERVAL', 'ML-GATE-R5-ACTIVATION']) if ((nodes.get(id) ?? req.gates.find(item => item.id === id)).status !== 'verified') assert.ok(left.includes(id), id);
});

/** Whether some path fits both patterns. `*` stays inside one folder and `**` does not. */
function overlap(one, two) {
  const parts = text => text.match(/\*\*|\*|[^*]/g) ?? [], a = parts(one), b = parts(two), seen = new Map();
  const meet = (i, j) => {
    const key = i + ' ' + j; if (seen.has(key)) return seen.get(key);
    const x = a[i], y = b[j], wild = part => part === '*' || part === '**';
    const fits = (part, char) => part === '**' || part === '*' && char !== '/';
    // A wildcard may stand for nothing, or take one more sign. Two wildcards that take the same sign need no step of their own.
    const answer = i === a.length && j === b.length || wild(x) && meet(i + 1, j) || wild(y) && meet(i, j + 1) ||
      i < a.length && j < b.length && (wild(x) ? !wild(y) && fits(x, y) && meet(i, j + 1) : wild(y) ? fits(y, x) && meet(i + 1, j) : x === y && meet(i + 1, j + 1));
    seen.set(key, answer); return answer;
  };
  return meet(0, 0);
}
test('two patterns overlap when one path fits both, not only when they are the same text (651-02)', () => {
  for (const [one, two] of [['a/**', 'a/b/c.mjs'], ['a/**', 'a/*/c.mjs'], ['a/*.mjs', 'a/b*'], ['a/b.mjs', 'a/b.mjs'], ['**', 'x/y'], ['a/x-*.js', 'a/*-y.js'], ['a/**/d', 'a/b/**']]) assert.deepEqual([overlap(one, two), overlap(two, one)], [true, true], one + ' ' + two);
  for (const [one, two] of [['a/**', 'b/**'], ['a/*.mjs', 'a/b/c.mjs'], ['a/*.mjs', 'a/*.js'], ['a/b.mjs', 'a/c.mjs'], ['a/x-*', 'a/y-*'], ['a/*/c', 'a/c']]) assert.deepEqual([overlap(one, two), overlap(two, one)], [false, false], one + ' ' + two);
});
test('ML08 comes in three audited parts and has its own checks, and cannot change the frozen foundation', async () => {
  const { matches } = await import('../scripts/pyplot-ml-runtime-claims.mjs'), may = path => nodes.get('ML08').writeGlobs.some(glob => matches(glob, path)), text = read('ML_STUDIO_OWNER_DECISIONS.md');
  assert.deepEqual(ids(nodes.get('ML08').deliveredIn), ['engine', 'evaluation', 'python-export']);
  for (const part of nodes.get('ML08').deliveredIn) assert.ok(text.includes(`| ${part.title} | ${part.scope} |`), part.id);
  for (const path of ['pyplot/core/ml/slices/regression-base/engine/engine.mjs', 'scripts/pyplot-ml-regression-engine-browser.mjs', 'scripts/pyplot-ml-regression-engine-python.mjs', '.github/workflows/pyplot-ml-regression-engine.yml']) assert.ok(may(path), path);
  for (const path of ['pyplot/core/ml/contracts/result.mjs', 'pyplot/core/ml/runtime/regression.worker.mjs', 'pyplot/core/ml/runtime/job-lane.mjs', 'pyplot/core/ml/data/cells.mjs', 'pyplot/core/ml/splits/split-planner.mjs', 'pyplot/core/ml/persistence/saved-experiment.mjs', 'pyplot/core/ml/integration/feature-list.mjs', 'pyplot/core/ml/slices/regression-base/ui/results.css',
    'scripts/pyplot-ml-foundation-python.mjs', 'scripts/pyplot-ml-runtime-browser.mjs', '.github/workflows/pyplot-ml-foundation.yml', 'tests/fixtures/pyplot-reference/ml/runtime/ridge-probe.json', 'tests/fixtures/pyplot-reference/ml/foundation/planned-split.json', 'netlify.toml', 'pyplot/index.html', 'package.json', 'scripts/build-pyplot-ml-runtime.mjs']) assert.ok(!may(path), path);
  // What is shared is named file by file. For everything else, no path that ML08 may write can belong to another package as well.
  const shared = nodes.get('ML08').sharedWriteReservations, seam = shared.slice(1);
  assert.deepEqual(shared, ['scripts/stage-public-site.mjs', ...['features', 'python-code', 'python-export', 'python-source'].map(name => `pyplot/core/ml/integration/${name}.mjs`), 'tests/fixtures/pyplot-reference/ml/foundation/README.md', 'tests/pyplot-ml-foundation-python-helpers.test.js']);
  for (const path of ['feature-list', 'charts', 'data-service', 'zip-files'].map(name => `pyplot/core/ml/integration/${name}.mjs`).concat('tests/pyplot-ml-foundation-python.test.js', 'scripts/pyplot-ml-foundation-python.mjs')) assert.ok(!may(path), path);
  for (const path of seam) assert.ok(nodes.get('ML06').writeGlobs.some(glob => matches(glob, path)), path);
  const found = ml.filter(item => item.id !== 'ML08').flatMap(item => item.writeGlobs.flatMap(theirs => nodes.get('ML08').writeGlobs.filter(mine => !shared.includes(mine) && overlap(mine, theirs)).map(mine => [item.id, theirs, mine])));
  // ML04 looks after all workflows. It is finished, so the claim check refuses it until it is opened again. Nothing else overlaps.
  assert.deepEqual(found, [['ML04', '.github/workflows/**', '.github/workflows/pyplot-ml-regression-engine.yml']]);
});
test('the missing interval in the Python files blocks activation, and no decision can set it aside', async () => {
  const { eligibility, loadGovernance } = await import('../scripts/pyplot-ml-eligibility.mjs'), now = loadGovernance({ root }), id = 'ML08-PYTHON-INTERVAL', gate = req.gates.find(item => item.id === id), due = nodes.get('ML-GATE-R5-ACTIVATION').activationObligations.find(item => item.id === id);
  assert.deepEqual([due.blocks, due.ownerMaySettle, gate.impact], ['activation', false, 'activation-only']); assert.match(gate.acceptance, /not an accepted difference/);
  if (gate.status !== 'verified') assert.ok(eligibility('ML-GATE-R5-ACTIVATION', now).blockers.some(item => item.id === id));
  // It does not hold up building.
  for (const name of ['ML05', 'ML08', 'ML09']) assert.ok(!eligibility(name, now).blockers.some(item => item.id === id), name);
});
