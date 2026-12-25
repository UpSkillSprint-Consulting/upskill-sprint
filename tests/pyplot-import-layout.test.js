// First row, column choice, blank rows and text clean-up, through the real ingestion worker and registry.
const test=require('node:test');const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');const path=require('node:path');const {pathToFileURL}=require('node:url');
const H=import(pathToFileURL(path.join(__dirname,'helpers','pyplot-ingestion-stack.mjs')).href);
const flags={skipBlankRows:true,cleanText:false,matchCase:false};
async function run(source,{kind='csv',format=kind,location,options={},names,types,missing=[],...layout}){
 const {makeStack}=await H,{api,client}=await makeStack();
 const blob=new Blob([source]);
 const {fingerprint,discovery}=await api.discoverSource({blob,source:{kind},format,options:{}});
 const descriptor={version:1,kind,id:'src-1',format,fingerprint:{...fingerprint,lastModified:0}};
 const args={blob,source:descriptor,format,options,location:location?.(discovery,descriptor.id),filename:'f.'+format,
  reshape:{firstRow:1,headers:'first',columns:types.map((_,index)=>index),...flags,...layout},
  preview:{rowCount:1,columnCount:types.length,headers:names,rows:[]},
  configuration:{version:1,name:'F',hasHeaders:(layout.headers??'first')!=='none',columns:types.map((type,index)=>({id:'c'+index,name:names[index],type,roles:[],...(missing[index]?{missingTokens:missing[index]}:{})}))}};
 const report=await api.validateSource(args);
 const read=async()=>{
  const {dataset}=await api.importSource({...args,registrationKey:'k_'+'a'.repeat(20)});
  const page=await client.request('range',{datasetId:dataset.id,version:1,offset:0,limit:50});
  return page.columns.map((column,index)=>[dataset.columns[index].name,...column.values]);
 };
 return {report,read,api};
}
test('data can start below a report title, and only the chosen columns are imported',async()=>{
 const {report,read}=await run('Weekly report\nLine 2\n\nHeat,Note,Yield\nH1,x,450\nH2,y,461\n',{firstRow:3,columns:[0,2],names:['Heat','Yield'],types:['text','integer']});
 assert.equal(report.rows,2);assert.equal(report.invalid,0);
 assert.deepEqual(await read(),[['Heat','H1','H2'],['Yield',450,461]]);
});
test('blank rows are left out only when asked, and short rows can be filled',async()=>{
 const text='A,B\n1,x\n,\n2\n';
 const options={raggedRows:'pad'},names=['A','B'],types=['integer','text'];
 assert.deepEqual(await (await run(text,{options,names,types})).read(),[['A',1,2],['B','x',null]]);
 assert.deepEqual(await (await run(text,{options,names,types,skipBlankRows:false})).read(),[['A',1,null,2],['B','x',null,null]]);
 await assert.rejects(run(text,{names,types}),/expected 2/);
});
test('text clean-up removes stray characters and matches letter case to the first spelling',async()=>{
 const text='Line,Load\n"  North\u00a0 \nBay ", 12 \nnorth bay,\u200b13\nSOUTH,14\nSouth,NA\n';
 const {read}=await run(text,{names:['Line','Load'],types:['text','integer'],missing:[,['NA']],cleanText:true,matchCase:true});
 assert.deepEqual(await read(),[['Line','North Bay','North Bay','SOUTH','SOUTH'],['Load',12,13,14,null]]);
});
test('a problem is reported with its row number in the file, counting title and blank rows',async()=>{
 const {report}=await run('Title\nA\n1\n""\nbad\n',{firstRow:2,names:['A'],types:['integer']});
 assert.equal(report.rows,2);
 assert.deepEqual(report.examples.map(({row,sourceRow})=>[row,sourceRow]),[[2,5]]);
});
test('files without names, Excel sheets and JSON use the same layout step',async()=>{
 assert.deepEqual(await (await run('1,2\n3,4\n',{headers:'none',columns:[1],names:['Column 2'],types:['integer']})).read(),[['Column 2',2,4]]);
 const records='[{"X":1,"Lot":"a"},{"X":2,"Lot":"b"}]';
 assert.deepEqual(await (await run(records,{kind:'json',headers:'source',columns:[1],names:['Lot'],types:['text']})).read(),[['Lot','a','b']]);
 await assert.rejects(run(records,{kind:'json',headers:'first',columns:[0],names:['X'],types:['integer']}),/changed since the preview/);
 const workbook=readFileSync(path.join(__dirname,'fixtures/xlsx/lo-roundtrip.xlsx'));
 const location=(discovery,sourceId)=>({...discovery.locations.find(l=>l.kind==='worksheet'),version:1,sourceId});
 const all=await run(workbook,{kind:'excel',format:'xlsx',location,headers:'none',columns:[0],names:['Column 1'],types:['mixed'],skipBlankRows:false});
 const later=await run(workbook,{kind:'excel',format:'xlsx',location,headers:'none',firstRow:2,columns:[0],names:['Column 1'],types:['mixed'],skipBlankRows:false});
 assert.equal(later.report.rows,all.report.rows-1);
});
test('an invalid layout is refused before the file is read',async()=>{
 for(const layout of [{firstRow:0},{columns:[1,0]},{columns:[0,0]},{headers:'maybe'},{cleanText:1},{extra:true},{columns:[0,5]}])
  await assert.rejects(run('A,B\n1,2\n',{names:['A','B'],types:['integer','integer'],...layout}));
});
