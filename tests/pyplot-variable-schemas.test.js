const test=require('node:test');
const assert=require('node:assert/strict');

const modulePromise=import('../pyplot/core/variable-schemas.mjs');
const column=(type,roles=[],extra={})=>({id:'column1',type,roles,...extra});

test('analysis schemas map immutable role declarations, cardinality and recognized pairing modes',async()=>{
 const {getSchema,getRole,listSchemas,listRoles,MAX_ROLE_COLUMNS}=await modulePromise;
 const schemas=listSchemas();
 assert.equal(schemas.length,11);
 assert.equal(new Set(schemas.map(({id})=>id)).size,schemas.length);
 assert.equal(new Set(listRoles().map(({id})=>id)).size,32);
 for(const summary of schemas){
  const schema=getSchema(summary.id);
  assert.equal(schema.version,summary.version);
  assert.equal(Object.isFrozen(schema),true);
  assert.equal(Object.isFrozen(schema.roles),true);
  assert.ok(schema.pairingModes.length);
  assert.equal(new Set(schema.roles.map(({id})=>id)).size,schema.roles.length);
  for(const role of schema.roles){
   assert.ok(getRole(role.id));
   assert.equal(Object.isFrozen(role.acceptedTypes),true);
   assert.ok(role.min>=0&&role.max>=role.min&&role.max<=MAX_ROLE_COLUMNS);
   assert.equal(role.required,schema.requiredRoles.includes(role.id));
  }
  for(const ids of [...schema.conflicts,...schema.requireOneOf,...schema.crossRole.map(rule=>rule.roles)]){
   assert.ok(ids.every(id=>schema.roles.some(role=>role.id===id)));
  }
 }
 assert.equal(getSchema('scatter').roles.find(x=>x.id==='x').required,true);
 assert.deepEqual(getSchema('histogram').pairingModes,['none']);
 assert.deepEqual(getSchema('correlation').pairingModes,['symmetric']);
 assert.deepEqual(getSchema('regression').requireOneOf,[['continuousPredictor','categoricalPredictor']]);
 assert.equal(getSchema('sequence').roles.find(x=>x.id==='time').label,'Observation time');
 assert.equal(getSchema('__proto__'),null);
 assert.equal(getRole('constructor'),null);
});

test('role compatibility preserves stored numerical, category, identifier and temporal distinctions',async()=>{
 const {compatibility,measurementLevel}=await modulePromise;
 assert.equal(compatibility('weight',column('text')).compatible,false);
 assert.equal(compatibility('weight',column('number',['identifier'])).code,'ROLE_IDENTIFIER_MEASUREMENT');
 assert.equal(compatibility('size',column('number')).evaluation,'data-required');
 assert.equal(compatibility('frequency',column('number')).checks.includes('nonnegative-integer'),true);
 assert.equal(compatibility('defectiveCount',column('integer')).checks.includes('nonnegative-integer'),true);
 assert.equal(compatibility('sampleSize',column('number')).checks.includes('positive-integer'),true);
 assert.equal(compatibility('defectCount',column('integer')).compatible,true);
 assert.equal(compatibility('exposure',column('number')).checks.includes('positive'),true);
 assert.equal(compatibility('label',column('text',['identifier'])).compatible,true);
 assert.equal(compatibility('categoricalPredictor',column('number')).compatible,false);
 assert.equal(compatibility('categoricalPredictor',column('number',['nominal'])).compatible,true);
 assert.equal(compatibility('colour',column('number'),{colourMode:'ordered'}).compatible,false);
 assert.equal(compatibility('colour',column('number',['ordinal']),{colourMode:'ordered'}).compatible,true);
 assert.equal(compatibility('colour',column('number',['nominal']),{colourMode:'continuous'}).compatible,false);
 assert.equal(compatibility('colour',column('text'),{colourMode:'categorical'}).compatible,true);
 assert.equal(compatibility('time',column('datetime')).checks.includes('duplicate-time'),true);
 assert.equal(compatibility('time',column('text')).compatible,false);
 assert.equal(compatibility('eventSpacing',column('duration')).compatible,true);
 assert.equal(compatibility('eventSpacing',column('datetime')).compatible,false);
 assert.equal(measurementLevel(column('number')), 'numeric');
 assert.equal(measurementLevel(column('number',[],{measurementLevel:'ratio'})), 'ratio');
 assert.equal(measurementLevel(column('integer',[],{levels:[0,1]})), 'nominal');
 assert.equal(measurementLevel(column('datetime')), 'temporal');
});

test('compatibility separates blocking errors, category warnings and pending observation checks',async()=>{
 const {compatibility}=await modulePromise;
 const tooMany=compatibility('symbol',column('text',[],{levels:Array.from({length:21},(_,i)=>'Label '+i)}));
 assert.equal(tooMany.status,'warning');
 assert.equal(tooMany.compatible,true);
 assert.equal(tooMany.code,'ROLE_MANY_LEVELS');
 assert.notEqual(tooMany.suggestedAction,null);
 const unknown=compatibility('tooltip',column('mixed'));
 assert.equal(unknown.status,'warning');
 assert.equal(unknown.evaluation,'not-evaluated');
 const missing=compatibility('tooltip',null);
 assert.equal(missing.compatible,false);
 assert.equal(missing.evaluation,'not-evaluated');
 const size=compatibility('size',column('number'));
 assert.equal(size.status,'allowed');
 assert.equal(size.evaluation,'data-required');
});
