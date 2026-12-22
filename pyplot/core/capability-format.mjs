import {DataError} from './data-error.mjs';
import {checkFields} from './validation-policy.mjs';

export const CAPABILITY_VISIBILITY={
  bars:'Histogram bars',overall:'Overall fit',potential:'Within or Between/Within fit',
  lsl:'Lower specification line',usl:'Upper specification line',target:'Target line',
  scenarioGuides:'What-if limits and target',
  tails:'Shade out-of-spec tails',process:'Process data',indices:'Capability indices',
  performance:'Defect performance',comparison:'Comparison table',pGauge:'Ppk gauge',
  cGauge:'Cpk gauge',zGauge:'Z.Bench gauge',targetTest:'Mean versus target',confidence:'95% confidence intervals',
  fitDetails:'Distribution fit ranking',
};
const colorLabels={barColor:'Bar color',overallColor:'Overall fit color',potentialColor:'Within fit color',specColor:'Specification color',targetColor:'Target color'};
export const CAPABILITY_DEFAULTS=Object.freeze({layout:'report',bins:0,scale:'count',lineWidth:2,benchmark:1.33,
  ...Object.fromEntries(Object.keys(colorLabels).map(key=>[key,''])),
  ...Object.fromEntries(Object.keys(CAPABILITY_VISIBILITY).map(key=>[key,!['tails','targetTest','confidence','scenarioGuides'].includes(key)]))});
const code='INVALID_RESULT_CONFIGURATION';

export function normalizeCapabilityFormat(input){
  checkFields(input,Object.keys(CAPABILITY_DEFAULTS),code);
  const settings={...CAPABILITY_DEFAULTS,...input};
  if(!['report','dashboard'].includes(settings.layout)||!['count','percent','density'].includes(settings.scale)||
    !Number.isInteger(settings.bins)||settings.bins<0||settings.bins>80||
    !Number.isFinite(settings.lineWidth)||settings.lineWidth<.5||settings.lineWidth>8||
    !Number.isFinite(settings.benchmark)||settings.benchmark<=0||settings.benchmark>9||
    Object.keys(CAPABILITY_VISIBILITY).some(key=>typeof settings[key]!=='boolean')||
    Object.keys(colorLabels).some(key=>settings[key]!==''&&!/^#[a-f0-9]{6}$/i.test(settings[key])))
    throw new DataError(code,'Enter valid Capability Analysis display settings.');
  const overrides=Object.fromEntries(Object.entries(settings).filter(([key,value])=>value!==CAPABILITY_DEFAULTS[key]));
  return Object.keys(overrides).length?overrides:null;
}

export function createCapabilityOptions(document,field,form){
  const panel=document.createElement('details'),summary=document.createElement('summary');
  summary.textContent='Capability report and styling';panel.append(summary);form.append(panel);
  const input=(label,key,type,choices)=>field(label,'capability-'+key,type,choices,panel);
  const controls={
    layout:input('Report layout','layout','',[['report','Capability Report'],['dashboard','Capability Dashboard']]),
    bins:Object.assign(input('Histogram bins (0 for Auto)','bins','number'),{min:0,max:80,step:1}),
    scale:input('Histogram scale','scale','',[['count','Count'],['percent','Percentage'],['density','Probability density']]),
    lineWidth:Object.assign(input('Fit line width','lineWidth','number'),{min:.5,max:8,step:.1}),
    benchmark:Object.assign(input('Capability gauge benchmark','benchmark','number'),{min:.01,max:9,step:'any'}),
  };
  for(const [key,label] of Object.entries(colorLabels))
    controls[key]=Object.assign(input(label,key,'text'),{pattern:'#[a-fA-F0-9]{6}',placeholder:'Use theme'});
  for(const [key,label] of Object.entries(CAPABILITY_VISIBILITY))controls[key]=input('Show '+label,key,'checkbox');
  return {
    load(active,overrides){
      panel.hidden=!active;
      const settings={...CAPABILITY_DEFAULTS,...overrides};
      for(const [key,control] of Object.entries(controls)){
        control.disabled=!active;
        if(control.type==='checkbox')control.checked=settings[key];else control.value=settings[key];
      }
    },
    capture(){
      return normalizeCapabilityFormat(Object.fromEntries(Object.entries(controls).map(([key,control])=>
        [key,control.type==='checkbox'?control.checked:control.type==='number'?control.valueAsNumber:control.value])));
    },
  };
}
