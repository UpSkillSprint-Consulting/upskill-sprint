import {fitComparisonCandidates} from './distribution-fit-candidates.mjs';
import {DataError} from './data-error.mjs';
import {GUIDE_DASHES} from './scatter-guides.mjs';
import {checkFields} from './validation-policy.mjs';

const code='INVALID_RESULT_CONFIGURATION';
export const DISTRIBUTION_STYLE_FIELDS={
  step:{label:'Empirical steps',width:[.5,12],dash:true},
  marker:{label:'Probability markers',size:[1,12],opacity:[0,1]},
  fit:{label:'Fitted lines',width:[.5,12],dash:true},
  band:{label:'Confidence bands',opacity:[0,1]},
};

export function normalizeDistributionFormat(input){
  checkFields(input,['view','probabilityView','probabilityBand',...Object.keys(DISTRIBUTION_STYLE_FIELDS)],code);
  const invalid=()=>{throw new DataError(code,'Choose valid distribution plot styles and group layout.');};
  const output={};
  for(const [key,choices] of [['probabilityView',['probability','qq','pp']],['probabilityBand',['auto','fitted','reference','none']]]){
    if(input[key]===undefined)continue;
    if(!choices.includes(input[key]))invalid();
    output[key]=input[key];
  }
  for(const [key,{label,...fields}] of Object.entries(DISTRIBUTION_STYLE_FIELDS)){
    if(!Object.hasOwn(input,key))continue;
    const style=input[key];
    checkFields(style,['color',...Object.keys(fields)],code);
    for(const [name,value] of Object.entries(style)){
      if(name==='color'){
        if(typeof value!=='string'||!/^#[0-9a-f]{6}$/i.test(value))invalid();
      }else if(name==='dash'){
        if(!GUIDE_DASHES.includes(value)&&value!=='solid')invalid();
      }else if(!Number.isFinite(value)||value<fields[name][0]||value>fields[name][1])invalid();
    }
    if(Object.keys(style).length)output[key]={...style};
  }
  if(Object.hasOwn(input,'view')){
    const {view}=input;
    checkFields(view,['layout','groupKey','candidateMode','previewFits'],code);
    const {layout,groupKey,candidateMode,previewFits}=view;
    if(!['overlay','panels','single'].includes(layout)||
       (layout==='single'?(typeof groupKey!=='string'||!groupKey.trim()||groupKey.length>4096):groupKey!==undefined))invalid();
    output.view=layout==='single'?{layout,groupKey}:{layout};
    if(candidateMode!==undefined){
      if(!['top','discrete','selected','all'].includes(candidateMode))invalid();
      output.view.candidateMode=candidateMode;
    }
    if(previewFits!==undefined){
      if(!Array.isArray(previewFits)||previewFits.length>10)invalid();
      const groups=new Set();
      output.view.previewFits=Array.from(previewFits,entry=>{
        checkFields(entry,['groupKey','id'],code);
        if(typeof entry.groupKey!=='string'||!entry.groupKey.trim()||entry.groupKey.length>4096||
           groups.has(entry.groupKey)||!fitComparisonCandidates.includes(entry.id))invalid();
        groups.add(entry.groupKey);return {groupKey:entry.groupKey,id:entry.id};
      });
    }
  }
  return Object.keys(output).length?output:null;
}
