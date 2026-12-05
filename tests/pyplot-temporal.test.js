const {test}=require('node:test');
const assert=require('node:assert/strict');
const modules=Promise.all([import('../pyplot/core/temporal.mjs'),import('../pyplot/core/dataset.mjs')]);
test('canonical temporal classification rejects arbitrary scalars and out-of-range values',async()=>{
 const [{DAY_MS,MAX_EPOCH_MS},{classifyCell}]=await modules;
 for(const type of ['date','time','datetime','duration']){
  for(const value of [true,'not a date','2026-02-30',0.5,1e300])assert.equal(classifyCell(value,type),'invalid');
  assert.equal(classifyCell(0,type),'valid');assert.equal(classifyCell(null,type),'missing');assert.equal(classifyCell('',type),'blank');
 }
 assert.equal(classifyCell(-1,'date'),'valid');assert.equal(classifyCell(-1,'duration'),'valid');
 assert.equal(classifyCell(-1,'time'),'invalid');assert.equal(classifyCell(DAY_MS,'time'),'invalid');
 assert.equal(classifyCell(DAY_MS-1,'time'),'valid');assert.equal(classifyCell(MAX_EPOCH_MS+1,'datetime'),'invalid');
});
test('strict ISO civil date validation handles leap years and years below 100',async()=>{
 const [{parseIsoDate}]=await modules;
 assert.equal(parseIsoDate('1970-01-01'),0);assert.equal(parseIsoDate('1969-12-31'),-1);
 assert.equal(parseIsoDate('2024-03-01')-parseIsoDate('2024-02-29'),1);
 for(const x of ['1900-02-29','2026-02-30','2024-13-01','2024-00-01','2024-01-00','24-01-01'])assert.throws(()=>parseIsoDate(x),RangeError);
 assert.equal(parseIsoDate('0099-01-02')-parseIsoDate('0099-01-01'),1);
});
test('time and offset-bearing datetime never guess local DST ambiguity',async()=>{
 const [{parseIsoTime,parseIsoDatetime}]=await modules;
 assert.equal(parseIsoTime('23:59:59.999'),86399999);assert.equal(parseIsoTime('00:00:00.1'),100);
 for(const x of ['24:00','12:60','12:00:60','12:00:00.0001'])assert.throws(()=>parseIsoTime(x),RangeError);
 assert.equal(parseIsoDatetime('1970-01-01T01:00:00+01:00'),0);
 assert.equal(parseIsoDatetime('2026-11-01T01:30:00-05:00')-parseIsoDatetime('2026-11-01T01:30:00-04:00'),3600000);
 for(const x of ['2026-11-01T01:30:00','2026-03-08T02:30:00','2026-02-30T00:00:00Z','2026-01-01T00:00:00+24:00'])assert.throws(()=>parseIsoDatetime(x),RangeError);
});
test('Excel date systems preserve real dates and reject fictitious leap day',async()=>{
 const [{excelSerialToDate,parseIsoDate}]=await modules;
 assert.equal(excelSerialToDate(1,'1900'),parseIsoDate('1900-01-01'));
 assert.equal(excelSerialToDate(59,'1900'),parseIsoDate('1900-02-28'));
 assert.throws(()=>excelSerialToDate(60,'1900'),RangeError);
 assert.equal(excelSerialToDate(61,'1900'),parseIsoDate('1900-03-01'));
 assert.equal(excelSerialToDate(0,'1904'),parseIsoDate('1904-01-01'));
 assert.throws(()=>excelSerialToDate(1.5,'1900'),RangeError);
 assert.throws(()=>excelSerialToDate(1,undefined),RangeError);
});
test('temporal column metadata is immutable and survives duplicate and metadata revision',async()=>{
 const [,{DatasetRegistry,selectAnalysisData}]=await modules;
 const reg=new DatasetRegistry();
 const d=reg.register({name:'Time',source:{kind:'manual'},columns:[{name:'When',type:'datetime',temporal:{timezone:'America/Regina',precision:'second',sourceFormat:'ISO'}}],rows:[[0],[true]]});
 const c=d.columns[0];assert.equal(c.temporal.encoding,'unix-ms');assert.ok(Object.isFrozen(c.temporal));
 assert.equal(reg.duplicate(d.id,'Copy').columns[0].temporal.timezone,'America/Regina');
 const v2=reg.revise(d.id,1,{columns:[{id:c.id,name:'Timestamp'}]});
 assert.deepEqual(v2.columns[0].temporal,c.temporal);
 assert.throws(()=>selectAnalysisData(reg,{datasetId:d.id,version:1,columnIds:[c.id]}),e=>e.code==='INVALID_ANALYSIS_VALUE');
 const v3=reg.revise(d.id,2,{columns:[{id:c.id,type:'text'}]});assert.equal(v3.columns[0].temporal,undefined);
 assert.throws(()=>reg.revise(d.id,3,{columns:[{id:c.id,type:'datetime',temporal:{timezone:'not/a/zone'}}]}),e=>e.code==='INVALID_TEMPORAL_METADATA');
});
