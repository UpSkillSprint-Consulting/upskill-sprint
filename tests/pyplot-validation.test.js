const {test} = require('node:test');
const assert = require('node:assert/strict');
const modules = Promise.all([
  import('../pyplot/core/dataset.mjs'),
  import('../pyplot/core/validation-policy.mjs'),
  import('../pyplot/core/validation-values.mjs'),
  import('../pyplot/core/validation-service.mjs'),
  import('../pyplot/core/data-access.mjs')
]);

function fixture(DatasetRegistry, createValidationService, columns, rows) {
  let index = 0;
  const registry = new DatasetRegistry({idFactory: () => 'validation-' + ++index});
  const dataset = registry.register({name: 'Synthetic measurements', source: {kind: 'sample'}, columns, rows});
  return {registry, dataset, service: createValidationService(registry), key: {datasetId: dataset.id, version: 1}};
}

test('strict precision, signed zero, locale grouping and malformed observations', async () => {
  const [, , {interpretNumber: parse}] = await modules;
  const inputs = [
    ['9007199254740991', 'strict', 9007199254740991],
    ['-0e4', 'strict', -0],
    ['+.25', 'strict', 0.25],
    ['1,234.56', 'en', 1234.56],
    ['1.234,56', 'eu', 1234.56],
    ['1\u202f234,56', 'space', 1234.56],
    ['1,234', 'strict', 'NUMERIC_LOCALE'],
    ['1,234', 'eu', 1.234],
    ['12,34,56', 'en', 'INVALID_NUMBER'],
    ['1e512', 'strict', 'OVERFLOW'],
    ['1e300', 'strict', 1e300],
    ['1e-512', 'strict', 'UNDERFLOW'],
    ['9007199254740993', 'strict', 'UNSAFE_INTEGER'],
    ['0.1234567890123456789', 'strict', 'DECIMAL_PRECISION'],
    ['Infinity', 'strict', 'NONFINITE'],
    ['12abc', 'strict', 'INVALID_NUMBER'],
    ['1\n', 'strict', 'INVALID_NUMBER'],
    ['9'.repeat(32767), 'strict', 'INVALID_NUMBER']
  ];
  for (const [value, locale, expected] of inputs) {
    const result = parse(value, locale);
    if (typeof expected === 'number') assert.ok(Object.is(result.interpreted, expected), value);
    else assert.equal(result.reason, expected);
  }
});

test('regional dates require policy and canonical temporal encodings cannot be assumed', async () => {
  const [, {normalizeValidationPolicy: policy}, {createObservationValidator: validator}] = await modules;
  const date = validator({type: 'date'});
  assert.equal(date('1900-02-29').reason, 'INVALID_DATE');
  assert.equal(date('2000-02-29').interpreted, 11016);
  assert.equal(date('01/02/2026').reason, 'AMBIGUOUS_DATE');
  assert.equal(validator({type: 'date'}, policy({dateFormat:'dmy'}))('01/02/2026').interpreted, 20485);
  assert.equal(validator({type: 'date'}, policy(), 'integer')(44).reason, 'TEMPORAL_ENCODING');
  assert.equal(date('+275760-09-13').interpreted, 100000000);
  assert.equal(date('+275760-09-14').state, 'invalid');
  assert.equal(validator({type: 'datetime'})('1970-01-01T00:45:00+01:00').interpreted, -900000);
  assert.equal(validator({type: 'datetime'})('2026-01-01T01:00').state, 'invalid');
  assert.equal(validator({type: 'time'})('24:00').reason, 'INVALID_TIME');
});

test('censoring distinguishes bounds, missing tokens, and unresolved non-detects', async () => {
  const [, {normalizeValidationPolicy: policy}, {createObservationValidator: validator}] = await modules;
  const validate = validator({type: 'number'}, policy({nonDetectTokens:['ND'], missingTokens:['NA']}));
  assert.deepEqual(validate('≤0.01').censoring,
    {kind:'left', upperBound:0.01, upperInclusive:true, source:'explicit-operator'});
  assert.deepEqual(validate('>-2.5').censoring,
    {kind:'right', lowerBound:-2.5, lowerInclusive:false, source:'explicit-operator'});
  assert.equal(validate('ND').reason, 'MISSING_LIMIT');
  assert.equal(validate('NA').reason, 'MISSING_TOKEN');
  assert.equal(validate('<').reason, 'INVALID_CENSOR');
  assert.equal(validate('<NaN').reason, 'INVALID_CENSOR');
  assert.equal(validate('<label>').state, 'invalid');
  const known = validator({type:'number'}, policy({numericLocale:'eu', nonDetectTokens:['ND'], detectionLimit:0.03}));
  assert.equal(known('< 0,01').censoring.upperBound, 0.01);
  assert.equal(known('ND').censoring.upperBound, 0.03);
  assert.equal(Object.hasOwn(known('ND'), 'interpreted'), false);
  assert.throws(() => policy({missingTokens:['na'], nonDetectTokens:[' NA '], trimTokens:true, ignoreCase:true}), {code:'INVALID_VALIDATION_POLICY'});
  assert.throws(() => policy({numericLocale:'auto'}), {code:'INVALID_VALIDATION_POLICY'});
  assert.throws(() => policy({missingTokens:Array(33).fill('NA')}), {code:'INVALID_VALIDATION_POLICY'});
});

test('deterministic inference samples both endpoints and exact validation finds unsampled errors', async () => {
  const [{DatasetRegistry}, , , {createValidationService}] = await modules;
  const rows = Array.from({length:3001}, (_, i) => [i, i % 10, null, i % 2, i % 2 ? '0002' : '0001']);
  for (const index of [0, 1501, 3000]) rows[index][0] = 'review';
  const {dataset, service, key} = fixture(DatasetRegistry, createValidationService,
    ['measurement','replicate','empty','binary','reference'].map(name => ({name, type:name==='reference'?'text':'integer'})), rows);
  const inferred = await service.summary({...key, inferenceOnly:true});
  assert.deepEqual(inferred.columns.map(column => column.inference.type), ['mixed','integer','unknown','integer','text']);
  assert.ok(inferred.columns.every(column => column.inference.examined === 512 && column.inference.sampled));
  assert.ok(inferred.columns[4].inference.suggestions.includes('identifier'));
  const exact = await service.summary(key);
  assert.equal(exact.cellsEvaluated, 15005);
  assert.deepEqual(exact.columns[0].counts, {valid:2998, missing:0, invalid:3, censored:0, unresolved:0});
  assert.equal(exact.columns[2].counts.missing, 3001);
  assert.equal(exact.columns[2].allMissing, true);
  assert.equal((await service.summary(key)).cached, true);
  const details = await service.inspect({...key,columnId:dataset.columns[0].id,limit:2});
  assert.deepEqual(details.observations.map(o=>o.rowIndex), [0,1501]);
  const next = await service.inspect({...key,columnId:dataset.columns[0].id,offset:details.nextOffset});
  assert.deepEqual(next.observations.map(o=>o.rowIndex), [3000]);
});

test('metadata preview and atomic revision return validation without rewriting categories', async () => {
  const [{DatasetRegistry}, , , {createValidationService}] = await modules;
  const {dataset,registry,service,key} = fixture(DatasetRegistry,createValidationService,[{name:'Ordinal',type:'text'}],
    [['A'], ['a'], [' A'], ['A '], ['Á'], ['A\u0301'], ['01'], [null]]);
  const columnId = dataset.columns[0].id;
  const change = {type:'text',roles:['ordinal'],levels:['A','A ','Á','01','unused']};
  const preview = await service.revision({...key,columnId,change,apply:false});
  assert.equal(preview.validation.columns[0].unusedLevelCount,1);
  assert.equal(preview.validation.columns[0].counts.invalid,3);
  assert.equal(registry.get(dataset.id).version,1);
  const applied = await service.revision({...key,columnId,change,apply:true});
  assert.equal(applied.dataset.version,2);
  assert.deepEqual(applied.dataset.columns[0].levels,change.levels);
  assert.deepEqual(applied.dataset.rows, dataset.rows);
  await assert.rejects(service.revision({...key,columnId,change,apply:true}),{code:'VERSION_CONFLICT'});
  const newer = {...key, version:2, columnId, apply:true};
  await assert.rejects(service.revision({...newer, change:{levels:['A','A']}}),{code:'DUPLICATE_ID'});
  await assert.rejects(service.revision({...newer, change:{levels:['']}}),{code:'INVALID_LEVELS'});
  assert.equal(registry.get(dataset.id).version,2);
});

test('censoring follows stable row identities and exact historical reads through edits and deletion', async () => {
  const [{DatasetRegistry}, , , {createValidationService}, {createDataAccess}] = await modules;
  const {dataset,registry,service,key} = fixture(DatasetRegistry,createValidationService,
    [{name:'Lab result',type:'number',validationPolicy:{nonDetectTokens:['ND']}}],
    [['<0.1'], [0], ['ND'], [1], ['0.2']]);
  const columnId = dataset.columns[0].id;
  const inspect = async version => (await service.inspect({...key,version,columnId,states:['censored']})).observations;
  const original = (await inspect(1))[0];
  assert.equal(original.value,'<0.1');
  assert.equal(original.rowId,dataset.rows[0].id);
  const access = createDataAccess(registry);
  const projection = access.projectNumeric({...key,columnIds:[columnId],invalidPolicy:'exclude'});
  assert.deepEqual([...projection.columns[0].values],[0,1]);
  assert.deepEqual(projection.exclusions.censoredRowIds,[dataset.rows[0].id]);
  assert.deepEqual(projection.exclusions.unresolvedRowIds,[dataset.rows[2].id]);
  const next = await registry.reviseCell(dataset.id,1,0,0,0.04);
  assert.deepEqual(await inspect(2),[]);
  await registry.reviseCell(dataset.id,2,1,0,'≥20');
  assert.equal((await inspect(3))[0].rowId,next.rows[1].id);
  assert.deepEqual(await inspect(1),[original]);
  registry.delete(dataset.id,{expectedVersion:3});
  await assert.rejects(inspect(1),{code:'UNKNOWN_DATASET'});
});

test('seeded classifications reconcile, cache is pinned, and cancelled revisions are atomic', async () => {
  const [{DatasetRegistry}, , , {createValidationService}] = await modules;
  const values = [null,'','test','<0.001','>-2',0,-0,3,'1,234','NA','ND','1.2','124A',1000,4.5];
  let seed = 4356;
  const rows = Array.from({length:12000}, () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return [values[seed % values.length]];
  });
  const {dataset,registry,service,key} = fixture(DatasetRegistry,createValidationService,
    [{name:'Sensor',type:'number',validationPolicy:{missingTokens:['NA'],nonDetectTokens:['ND']}}], rows);
  const columnId = dataset.columns[0].id;
  const first = await service.summary(key);
  assert.equal(Object.values(first.counts).reduce((a,b)=>a+b,0),rows.length);
  assert.deepEqual((await service.summary(key)).columns,first.columns);
  const controller = new AbortController();
  await assert.rejects(service.revision({...key,columnId,change:{type:'text'},apply:true},
    {signal:controller.signal,onProgress:()=>controller.abort()}),{code:'ABORTED'});
  assert.equal(registry.get(dataset.id).version,1);
  assert.deepEqual(registry.get(dataset.id).rows.map(row=>row.values),rows);
  await assert.rejects(service.inspect({...key,columnId,limit:41}),{code:'INVALID_VALIDATION_REQUEST'});
  await assert.rejects(service.summary({...key,policy:JSON.parse('{"__proto__":{}}')}),{code:'INVALID_VALIDATION_POLICY'});
  await assert.rejects(service.summary({...key,datasetId:'unspecified'}),{code:'UNKNOWN_DATASET'});
});

test('dataset defaults, column overrides, and threshold cache signatures remain distinct', async () => {
  const [{DatasetRegistry}, , , {createValidationService}] = await modules;
  const registry = new DatasetRegistry();
  const d = registry.register({name:'Synthetic invoices',source:{kind:'sample'},
    columns:[{name:'Amount',type:'number'},{name:'Region',type:'text',validationPolicy:{missingTokens:[]}}],
    rows:[['1,234','NA'],['ND','EMEA'],['NA','NA']],
    validationPolicy:{numericLocale:'eu',missingTokens:['NA'],nonDetectTokens:['ND'],detectionLimit:0.02}});
  const service = createValidationService(registry);
  const key = {datasetId:d.id,version:1};
  const exact = await service.summary(key);
  assert.deepEqual(exact.columns[0].counts,{valid:1,missing:1,invalid:0,censored:1,unresolved:0});
  assert.equal(exact.columns[1].counts.missing,0);
  assert.deepEqual(exact.columns[1].inference.observedLevels,[{label:'NA',truncated:false},{label:'EMEA',truncated:false}]);
  const inspect = await service.inspect({...key,columnId:d.columns[0].id,states:['censored']});
  assert.equal(inspect.observations[0].censoring.upperBound,0.02);
  await service.summary({...key,policy:{detectionLimit:-0}});
  const changed = await service.summary({...key,policy:{detectionLimit:0}});
  assert.equal(changed.cached,false);
  assert.ok(Object.is(changed.columns[0].policy.detectionLimit,0));
});

test('physical type survives duplication and projection honors explicit invalid and blank policies', async () => {
  const [{DatasetRegistry}, , , {createValidationService}, {createDataAccess}] = await modules;
  const {dataset,registry,service,key} = fixture(DatasetRegistry,createValidationService,
    [{name:'Day',type:'date'},{name:'Amount',type:'number'}], [[20000,1],[null,2]]);
  const revised = await service.revision({...key,columnId:dataset.columns[0].id,change:{type:'number'},apply:true});
  const duplicate = registry.duplicate(dataset.id,'Derived dates');
  assert.equal((await service.summary({datasetId:duplicate.id,version:1})).columns[0].reasons.TEMPORAL_NOT_NUMERIC,1);
  assert.equal(revised.validation.columns[0].counts.invalid,1);
  assert.throws(()=>createDataAccess(registry).projectNumeric({datasetId:duplicate.id,version:1,columnIds:[duplicate.columns[0].id]}),
    {code:'INVALID_ANALYSIS_VALUE'});
  const paired = registry.register({name:'Paired',source:{kind:'sample'},columns:[{name:'A',type:'number'},{name:'B',type:'number'}],
    rows:[[null,''],[1,2]]});
  assert.throws(()=>createDataAccess(registry).projectNumeric({datasetId:paired.id,version:1,columnIds:paired.columns.map(c=>c.id)}),
    {code:'BLANK_ANALYSIS_VALUE'});
});

test('operator-like category labels remain levels while import reports retained and late censor bounds', async () => {
  const [, , {createObservationValidator: validate}] = await modules;
  const category=validate({type:'text',levels:['<10','>20']});
  assert.equal(category('<10').state,'valid');
  assert.equal(category('<11').reason,'INVALID_LEVEL');
  const {createTyping} = await import('../pyplot/core/ingest/typing.mjs');
  const mixed=createTyping({columns:[{name:'Assay',type:'mixed'}]});
  for(let i=1;i<=60;i++) mixed.row(['0.02'],i);
  assert.deepEqual(mixed.row(['≤0.01'],61),['≤0.01']);
  assert.equal(mixed.report().columns[0].censored,1);
  const numeric=createTyping({columns:[{name:'Assay',type:'number'}]});
  numeric.row(['≤0.01'],61);
  assert.match(numeric.report().examples[0].reason,/Select mixed storage/);
});

test('typed intake rejects unsafe lexical precision while preserving legitimate signed zero', async () => {
  const {createTyping} = await import('../pyplot/core/ingest/typing.mjs');
  const typing = createTyping({columns:[{name:'Measurement',type:'number'},{name:'Elapsed',type:'duration',temporal:{durationUnit:'s'}}]});
  assert.deepEqual(typing.row(['-0e-512','0'],1),[-0,0]);
  assert.deepEqual(typing.row(['1e-512','1e-512'],2),[undefined,undefined]);
  assert.deepEqual(typing.row(['00025','0'],3),[undefined,0]);
  assert.deepEqual(typing.row(['9007199254740992','0'],4),[undefined,0]);
  assert.equal(typing.invalidCount,4);
});

test('registration retry identity preserves signed detection thresholds independently of JSON', async () => {
  const [{createDataset,matchesRegistration}] = await modules;
  const base = {name:'Assay',source:{kind:'sample'},columns:[{name:'Result',type:'number',
    validationPolicy:{nonDetectTokens:['ND'],detectionLimit:-0}}],rows:[['ND']],
    validationPolicy:{nonDetectTokens:['ND'],detectionLimit:-0}};
  const snapshot = createDataset(base);
  assert.equal(matchesRegistration(snapshot,base),true);
  assert.equal(matchesRegistration(snapshot,{...base,validationPolicy:{nonDetectTokens:['ND'],detectionLimit:0}}),false);
  assert.equal(matchesRegistration(snapshot,{...base,columns:[{...base.columns[0],validationPolicy:{nonDetectTokens:['ND'],detectionLimit:0}}]}),false);
});
