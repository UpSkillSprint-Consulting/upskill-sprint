// The start screen suggests steps that fit the worksheet.
const assert=require('node:assert/strict');
const {test}=require('node:test');
const module_=import('../pyplot/core/suggested-steps.mjs');
const count=values=>{const found=new Map();for(const value of values)found.set(value,(found.get(value)??0)+1);return {items:[...found].map(([value,count])=>({value,count})),more:false};};
async function steps(sheet){
 const {suggestSteps,suggestionColumns}=await module_;
 const columns=Object.entries(sheet).map(([name,values])=>({id:name,name,type:typeof values[0]==='number'?'number':typeof values[0]==='boolean'?'boolean':'text'}));
 const counts=new Map(suggestionColumns(columns).map(({id})=>[id,count(sheet[id])]));
 return suggestSteps(columns,counts).map(({id,columnIds})=>id+': '+columnIds.join(', '));
}
const rows=Array.from({length:24},(_,i)=>i),decimals=rows.map(i=>10+i/7),more=rows.map(i=>200-i/3);

test('a measurement with groups gets its spread, stability, comparison and relation',async()=>{
 assert.deepEqual(await steps({Line:rows.map(i=>'AB'[i%2]),Diameter:decimals,Hardness:more}),
  ['graph.histogram: Diameter','stat.control: Diameter','stat.two-sample-t: Diameter, Line','graph.create: Diameter, Hardness']);
 assert.deepEqual(await steps({Shift:rows.map(i=>'ABC'[i%3]),Diameter:decimals}),
  ['graph.histogram: Diameter','stat.control: Diameter','stat.one-way-anova: Diameter, Shift','graph.pareto: Shift']);
});

test('identifiers, codes and constants are not measurements',async()=>{
 assert.deepEqual(await steps({'heat_no':decimals,'Sample ID':decimals,Heat:rows.map(i=>510000+i),Constant:rows.map(()=>5),Defects:rows.map(i=>i%4)}),[]);
 assert.deepEqual((await steps({Heat:rows.map(i=>510000+i),Yield:rows.map(i=>400+7*i),Carbon:rows.map(i=>.1+i/100)}))[0],'graph.histogram: Carbon','decimals come before whole numbers');
});

test('a text column with many or single values is not a group to compare',async()=>{
 const names=rows.map(i=>'Pipe '+i);
 assert.deepEqual(await steps({Name:names,Diameter:decimals}),['graph.histogram: Diameter','stat.control: Diameter']);
 assert.deepEqual(await steps({Reason:rows.map(i=>'Reason '+i%6)}),['graph.pareto: Reason']);
 assert.deepEqual(await steps({Passed:rows.map(i=>i%5>0),Shift:rows.map(i=>'AB'[i%2]),Diameter:decimals}).then(list=>list[2]),'stat.two-sample-t: Diameter, Shift');
});

test('every suggestion is a command that exists',async()=>{
 const {APPLICATION_COMMANDS}=await import('../pyplot/core/application-commands.mjs');
 for(const id of ['graph.histogram','stat.control','stat.two-sample-t','stat.one-way-anova','graph.create','graph.pareto'])
  assert.ok(APPLICATION_COMMANDS.some(command=>command.id===id&&command.icon),id);
});
