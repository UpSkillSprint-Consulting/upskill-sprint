// Writes project files with the code from before ML results existed (commit 4896b735). They are never written again: the point is that
// today's code opens them and saves them back to exactly the same bytes. Usage: node make_old_projects.mjs OUTPUT
import {writeFile} from 'node:fs/promises';
import {createWorkerService} from '../../../../../pyplot/core/worker-service.mjs';
import {defaultPlotFormatting} from '../../../../../pyplot/core/plot-formatting.mjs';

const graph={title:'Measurements',horizontalLabel:'Interval',verticalLabel:'Count',grid:true,legend:false,presetId:'ocean-analytics',overrides:{plotColor:'#f0f1f2',fontSize:18}};
const layout={navigator:23,results:58,navigatorCollapsed:true,worksheetCollapsed:false},work=createWorkerService(),columns=[{name:'Heat',type:'text'},{name:'Diameter',type:'number',unit:'mm'},{name:'Length',type:'number'}];
const sheet=work('register',{input:{name:'Pipe',source:{kind:'sample'},columns,rows:Array.from({length:40},(_,row)=>['H'+(row>>2),row===7?null:10+row/8,row===9?-0:row*row%31])}}),[heat,diameter,length]=sheet.columns.map(column=>column.id);
work('manageDatasets',{action:'rename',pin:{id:sheet.id,version:1},name:'Pipe, renamed'});
const profile={id:'result-1',title:'Diameter',kind:'profile',request:{datasetId:sheet.id,version:1,kind:'column',columnIds:[diameter],bins:4},policy:'manual',graph};
const request={schemaVersion:1,method:'histogram',methodVersion:1,source:{datasetId:sheet.id,version:1,datasetSchemaVersion:sheet.schemaVersion,columnId:diameter},options:{bins:4}},snapshot=await work('statisticalComputation',request);
const histogram={id:'hist-1',title:'Histogram',kind:'reference-histogram',request:snapshot.request,policy:'live',graph:{...graph,formatting:defaultPlotFormatting(true)},snapshot};
const explorer={datasetPin:{datasetId:sheet.id,version:1},query:{filter:{columnId:heat,state:'valid'},sort:{columnId:length,direction:'desc'}},columnOffset:1};
const results=(schemaVersion,documents)=>({schemaVersion,documents,open:documents.map(item=>item.id),active:documents[0]?.id??null,layout});
const cases={'without results':{explorer},'results version 1':{explorer,results:results(1,[profile])},'results version 3':{results:results(3,[histogram,profile])},'empty results':{results:results(1,[])},'results version 79':{results:results(79,[profile])}};
const files={};
for(const [name,configuration] of Object.entries(cases)){
 const {blob,fingerprint}=await work('workspacePersistence',{action:'capture',confirmed:true,configuration});
 files[name]={fingerprint,file:Buffer.from(await blob.arrayBuffer()).toString('base64')};
}
await writeFile(process.argv[2],JSON.stringify({note:'Made by make_old_projects.mjs with the code at commit 4896b735, before ML results existed. Do not make them again.',files})+'\n');
