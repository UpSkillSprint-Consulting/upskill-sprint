import {DataError} from './data-error.mjs';
import {checkFields} from './validation-policy.mjs';

export const CAPABILITY_VISIBILITY={
  bars:'Histogram bars',overall:'Overall fit',potential:'Within or Between/Within fit',
  lsl:'Lower specification line',usl:'Upper specification line',target:'Target line',
  scenarioGuides:'What-if limits and target',
  tails:'Shade out-of-spec tails',process:'Process data',indices:'Capability indices',
  performance:'Defect performance',comparison:'Comparison table',pGauge:'Ppk gauge',
  cGauge:'Cpk gauge',zGauge:'Z.Bench gauge',targetTest:'Mean versus target',confidence:'Confidence intervals',
  fittedConfidence:'Fitted index confidence intervals',
  fitDetails:'Distribution fit ranking',stability:'Process stability (run chart)',probability:'Selected-fit probability plot',
  probabilityBand:'95% probability confidence band',
};
const colorLabels={barColor:'Bar color',overallColor:'Overall fit color',potentialColor:'Within fit color',specColor:'Approved specification color',
  targetColor:'Approved target color',scenarioColor:'What-if specification color',scenarioTargetColor:'What-if target color'};
const strokes={overall:'Overall fit',potential:'Within fit',spec:'Approved guides',scenario:'What-if guides'};
const dashes=[['solid','Solid'],['dash','Dashed'],['dot','Dotted'],['dash-dot','Dash-dot']];
export function capabilityStroke(settings,key){
  const width=settings[key+'Width']??settings.lineWidth;
  const dash={dash:'6 4',dot:'1 4','dash-dot':'6 3 1 3'}[settings[key+'Dash']];
  return {'stroke-width':width,...(dash?{'stroke-dasharray':dash}:{})};
}
export const CAPABILITY_DEFAULTS=Object.freeze({layout:'report',bins:0,scale:'count',lineWidth:2,benchmark:1.33,
  comparisonAxes:'shared',overallWidth:null,potentialWidth:null,specWidth:1.5,scenarioWidth:1.5,
  overallDash:'solid',potentialDash:'dash',specDash:'dash',scenarioDash:'dot',barOpacity:.55,tailOpacity:.22,
  defectUnits:'ppm',probabilityBandType:'auto',probabilityView:'qq',
  ...Object.fromEntries(Object.keys(colorLabels).map(key=>[key,''])),
  ...Object.fromEntries(Object.keys(CAPABILITY_VISIBILITY).map(key=>[key,!['tails','targetTest','confidence','scenarioGuides','stability','probability'].includes(key)]))});
const code='INVALID_RESULT_CONFIGURATION';

export function normalizeCapabilityFormat(input){
  checkFields(input,Object.keys(CAPABILITY_DEFAULTS),code);
  const settings={...CAPABILITY_DEFAULTS,...input};
  if(!['report','dashboard'].includes(settings.layout)||!['count','percent','density'].includes(settings.scale)||
    !['shared','independent'].includes(settings.comparisonAxes)||
    !['auto','fitted','reference'].includes(settings.probabilityBandType)||!['qq','pp','probability'].includes(settings.probabilityView)||!['ppm','percent'].includes(settings.defectUnits)||
    Object.keys(strokes).some(key=>{
      const width=settings[key+'Width'];
      return (width!==null||key==='spec'||key==='scenario')&&(!Number.isFinite(width)||width<.5||width>8)||
        !dashes.some(([dash])=>dash===settings[key+'Dash']);
    })||[settings.barOpacity,settings.tailOpacity].some(value=>!Number.isFinite(value)||value<0||value>1)||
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
  const position=document.createComment('Capability report and styling');
  summary.textContent='Capability report and styling';panel.append(summary);form.append(position);
  const input=(label,key,type,choices)=>field(label,'capability-'+key,type,choices,panel);
  const controls={
    layout:input('Report layout','layout','',[['report','Capability Report'],['dashboard','Capability Dashboard']]),
    comparisonAxes:input('Prior vs. Current axes and bins','comparisonAxes','',[['shared','Shared (default)'],['independent','Independent']]),
    bins:Object.assign(input('Histogram bins (0 for Auto)','bins','number'),{min:0,max:80,step:1}),
    scale:input('Capability histogram scale','scale','',[['count','Count'],['percent','Percentage'],['density','Probability density']]),
    defectUnits:input('Defect performance units','defectUnits','',[['ppm','Parts per million (PPM)'],['percent','Percentage']]),
    benchmark:Object.assign(input('Capability gauge benchmark','benchmark','number'),{min:.01,max:9,step:'any'}),
  };
  const scaleHelp=document.createElement('small');
  scaleHelp.id='pp-capability-scale-help';
  scaleHelp.textContent='Use Percentage or Probability density to compare periods with different sample sizes.';
  controls.scale.setAttribute('aria-describedby',scaleHelp.id);
  controls.scale.parentElement.after(scaleHelp);
  let inheritedLineWidth=CAPABILITY_DEFAULTS.lineWidth;
  for(const [key,label] of Object.entries(strokes)){
    controls[key+'Width']=Object.assign(input(label+' width',key+'Width','number'),{min:.5,max:8,step:.1});
    controls[key+'Dash']=input(label+' dash',key+'Dash','',dashes);
  }
  for(const [key,label] of [['barOpacity','Bar opacity'],['tailOpacity','Tail shading opacity']])
    controls[key]=Object.assign(input(label,key,'number'),{min:0,max:1,step:.01});
  for(const [key,label] of Object.entries(colorLabels))
    controls[key]=Object.assign(input(label,key,'text'),{pattern:'#[a-fA-F0-9]{6}',placeholder:'Use theme'});
  for(const [key,label] of Object.entries(CAPABILITY_VISIBILITY))controls[key]=input('Show '+label,key,'checkbox');
  controls.probabilityView=input('Capability probability view','probabilityView','',[
    ['qq','Q–Q plot'],['pp','P–P plot'],['probability','Probability plot (distribution scale)']]);
  controls.probabilityBandType=input('Capability probability band type','probabilityBandType','',[
    ['auto','Auto (fitted percentiles)'],
    ['fitted','Fitted percentiles'],
    ['reference','Reference for observed points'],
  ]);
  return {
    load(active,overrides){
      if(!active){panel.remove();return;}
      if(!panel.parentElement)position.after(panel);
      const settings={...CAPABILITY_DEFAULTS,...overrides};
      inheritedLineWidth=settings.lineWidth;
      for(const [key,control] of Object.entries(controls)){
        if(control.type==='checkbox')control.checked=settings[key];
        else control.value=settings[key]??settings.lineWidth;
      }
    },
    capture(){
      const values=Object.fromEntries(Object.entries(controls).map(([key,control])=>
        [key,control.type==='checkbox'?control.checked:control.type==='number'?control.valueAsNumber:control.value]));
      for(const key of ['overallWidth','potentialWidth'])if(values[key]===inheritedLineWidth)values[key]=null;
      return normalizeCapabilityFormat({...values,lineWidth:inheritedLineWidth});
    },
  };
}
