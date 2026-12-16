import {DataError} from './data-error.mjs';
import {checkFields} from './validation-policy.mjs';
import {DEFAULT_THEME_ID,getTheme} from './theme-catalog.mjs';
import {validateOverrides} from './saved-themes.mjs';
import {REFERENCE_HISTOGRAM,normalizeHistogramRequest,normalizeHistogramSnapshot} from './reference-histogram.mjs';

export const RESULT_WORKSPACE_VERSION=1;
export const SNAPSHOT_RESULT_WORKSPACE_VERSION=2;
export const MAX_RESULTS=12;
export const defaultGraphOptions=()=>({title:'',horizontalLabel:'',verticalLabel:'',grid:true,legend:false,
  presetId:DEFAULT_THEME_ID,overrides:{}});
const invalid=()=>{throw new DataError('INVALID_RESULT_CONFIGURATION','Saved results or workspace layout cannot be restored.');};
const fields=(input,keys)=>checkFields(input,keys,'INVALID_RESULT_CONFIGURATION');
const id=value=>typeof value==='string'&&/^[a-z0-9-]{1,64}$/i.test(value);
const integer=(value,min,max)=>Number.isInteger(value)&&value>=min&&value<=max;

export function normalizeGraphOptions(input) {
  fields(input,['title','horizontalLabel','verticalLabel','grid','legend','presetId','overrides']);
  const {title,horizontalLabel,verticalLabel,grid,legend,presetId,overrides}=input;
  if([title,horizontalLabel,verticalLabel].some(value=>typeof value!=='string'||value.length>120||/[<>]/.test(value))||
     typeof grid!=='boolean'||typeof legend!=='boolean'||!getTheme(presetId))invalid();
  fields(overrides,['plotColor','textColor','fontSize','lineWidth','markerSize','paletteId']);
  const validated=validateOverrides(overrides);
  if(Object.keys(overrides).length!==Object.keys(validated).length)invalid();
  return {title,horizontalLabel,verticalLabel,grid,legend,presetId,overrides:validated};
}

export function resultSource(result) {
  return result.kind===REFERENCE_HISTOGRAM?result.request.source:result.request;
}

export function normalizeResultWorkspace(input,validateRequest=()=>{},validateHistogram=()=>{}) {
  fields(input,['schemaVersion','documents','open','active','layout']);
  if(![RESULT_WORKSPACE_VERSION,SNAPSHOT_RESULT_WORKSPACE_VERSION].includes(input.schemaVersion)||
     !Array.isArray(input.documents)||input.documents.length>MAX_RESULTS||
     !Array.isArray(input.open)||input.open.length>MAX_RESULTS)invalid();
  const seen=new Set();
  const documents=Array.from(input.documents,document=>{
    const histogram=input.schemaVersion===SNAPSHOT_RESULT_WORKSPACE_VERSION&&document?.kind===REFERENCE_HISTOGRAM;
    fields(document,['id','title','kind','request','policy','graph',...(histogram?['snapshot']:[])]);
    if(!id(document.id)||seen.has(document.id)||typeof document.title!=='string'||!document.title.trim()||
       document.title.length>120||(!histogram&&document.kind!=='profile')||!['frozen','manual','live'].includes(document.policy))invalid();
    seen.add(document.id);
    if(histogram){
      const request=normalizeHistogramRequest(document.request);
      const snapshot=normalizeHistogramSnapshot(document.snapshot,request);
      validateHistogram(request,snapshot);
      return {...document,request,snapshot,graph:normalizeGraphOptions(document.graph)};
    }
    validateRequest(document.request);
    return {...structuredClone(document),graph:normalizeGraphOptions(document.graph)};
  });
  const open=Array.from(input.open);
  if(open.some(key=>!seen.has(key))||new Set(open).size!==open.length||
     (input.active!==null&&!open.includes(input.active)))invalid();
  const layout=input.layout;
  fields(layout,['navigator','results','navigatorCollapsed','worksheetCollapsed','inspector']);
  if(!integer(layout.navigator,14,38)||!integer(layout.results,30,74)||
     (layout.inspector!==undefined&&!integer(layout.inspector,200,380))||typeof layout.navigatorCollapsed!=='boolean'||typeof layout.worksheetCollapsed!=='boolean')invalid();
  return {schemaVersion:input.schemaVersion,documents,open,active:input.active,layout:{...layout}};
}
