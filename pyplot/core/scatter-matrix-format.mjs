import {DataError} from './data-error.mjs';
import {checkFields} from './validation-policy.mjs';
import {SCATTER_SYMBOLS} from './scatter-design.mjs';

export const MATRIX_PANEL_TYPES=[
  ['points','Scatter points'],['correlation','Correlation statistics'],['fit','Scatter and linear fit'],
  ['density','2D density bins'],['none','Hide'],
];
export const MATRIX_DIAGONAL_TYPES=[
  ['density','Density curve'],['histogram','Histogram'],['both','Histogram and density'],
  ['normal','Histogram with normal fit'],
  ['box','Box Plot'],['violin','Violin Plot'],['box-violin','Box Plot + Violin'],
  ['ecdf','ECDF'],['rug','Rug Plot'],
  ['box-histogram','Box Plot + Histogram'],['box-density','Box Plot + Density'],['box-ecdf','Box Plot + ECDF'],
  ['box-normal','Box Plot + Histogram with normal fit'],
  ['violin-histogram','Violin + Histogram'],['density-rug','Density + Rug'],
  ['label','Variable name'],['none','Hide'],
];

export const MATRIX_DEFAULTS=Object.freeze({
  upper:'correlation',lower:'points',diagonal:'density',cellSize:160,bins:16,smoothing:1,
  histogramScale:'count',significance:'stars',correlationScope:'pooled',showR:true,showN:false,decimals:3,ticks:true,
  marker:'circle',markerSize:4,opacity:.72,densityFill:false,fitScope:'pooled',intervals:'none',
  fitColor:'',showEquation:false,showR2:false,includeFitBands:true,
});
const error='INVALID_RESULT_CONFIGURATION';
const hex=value=>typeof value==='string'&&/^#[a-f\d]{6}$/i.test(value);
const within=(value,min,max)=>Number.isFinite(value)&&value>=min&&value<=max;
const validKey=key=>typeof key==='string'&&key.trim()&&key.length<=4096;
const invalid=()=>{throw new DataError(error,'Enter valid Scatter Matrix display settings and increasing variable ranges.');};

export function normalizeScatterMatrixFormat(input){
  checkFields(input,[...Object.keys(MATRIX_DEFAULTS),'colors','axes'],error);
  const settings={...MATRIX_DEFAULTS,...input};
  const {upper,lower,diagonal,cellSize,bins,smoothing,histogramScale,significance,correlationScope,showR,showN,decimals,ticks,marker,
    markerSize,opacity,densityFill,fitScope,intervals,fitColor,showEquation,showR2,includeFitBands,colors=[],axes=[]}=settings;
  if(!MATRIX_PANEL_TYPES.some(([value])=>value===upper)||!MATRIX_PANEL_TYPES.some(([value])=>value===lower)||
     !MATRIX_DIAGONAL_TYPES.some(([value])=>value===diagonal)||upper==='none'&&lower==='none'&&diagonal==='none'||
     !Number.isInteger(cellSize)||!within(cellSize,100,260)||![8,16,32,64].includes(bins)||!within(smoothing,.25,4)||
     !['count','percent'].includes(histogramScale)||!['none','stars','p','q'].includes(significance)||!Number.isInteger(decimals)||
     !within(decimals,1,5)||!SCATTER_SYMBOLS.includes(marker)||!within(markerSize,2,12)||!within(opacity,.1,1)||
     !['pooled','group','both'].includes(correlationScope)||!['pooled','group'].includes(fitScope)||!['none','confidence','prediction','both'].includes(intervals)||
     fitColor!==''&&!hex(fitColor)||[showR,showN,ticks,densityFill,showEquation,showR2,includeFitBands].some(value=>typeof value!=='boolean'))invalid();
  if(!Array.isArray(colors)||colors.length>12||!Array.isArray(axes)||axes.length>12)invalid();
  const colorKeys=new Set(),axisKeys=new Set();
  for(const entry of colors){
    checkFields(entry,['key','color'],error);
    if(!validKey(entry.key)||colorKeys.has(entry.key)||!hex(entry.color))invalid();
    colorKeys.add(entry.key);
  }
  for(const entry of axes){
    checkFields(entry,['id','min','max','reference'],error);
    if(!validKey(entry.id)||axisKeys.has(entry.id))invalid();
    const {min,max,reference}=entry;
    if(!(min===null&&max===null||Number.isFinite(min)&&Number.isFinite(max)&&max>min)||
       reference!==null&&!Number.isFinite(reference))invalid();
    axisKeys.add(entry.id);
  }
  const overrides=Object.fromEntries(Object.keys(MATRIX_DEFAULTS).filter(key=>settings[key]!==MATRIX_DEFAULTS[key])
    .map(key=>[key,settings[key]]));
  if(colors.length)overrides.colors=colors.map(entry=>({...entry}));
  if(axes.length)overrides.axes=axes.map(entry=>({...entry}));
  return Object.keys(overrides).length?overrides:null;
}

export function createScatterMatrixOptions(document,field,form){
  const panel=document.createElement('details'),heading=document.createElement('summary');
  heading.textContent='Scatter Matrix panels and style';panel.append(heading);
  const anchor=document.createComment('Scatter Matrix options');form.append(anchor);
  const select=(label,key,options)=>field(label,'matrix-'+key,'',options,panel);
  const number=(label,key,min,max,step)=>Object.assign(field(label,'matrix-'+key,'number',null,panel),{min,max,step});
  const check=(label,key)=>field(label,'matrix-'+key,'checkbox',null,panel);
  const layout=select('Matrix layout preset','preset',[
    ['', 'Choose a layout'],['summary','Relationship summary'],['curves','Grouped points and density'],
    ['histograms','Grouped points and histograms'],['normal','Grouped histograms with normal fit'],
    ['fits','Fits and correlations'],['compact','Lower triangle only'],
  ]);
  const controls={
    upper:select('Upper triangle','upper',MATRIX_PANEL_TYPES),lower:select('Lower triangle','lower',MATRIX_PANEL_TYPES),
    diagonal:select('Diagonal','diagonal',MATRIX_DIAGONAL_TYPES),
    cellSize:number('Panel size (px)','cell-size',100,260,1),
    bins:select('Histogram bins','bins',[8,16,32,64].map(value=>[String(value),String(value)])),
    smoothing:number('Density smoothing','smoothing',.25,4,.05),
    histogramScale:select('Histogram scale','histogram-scale',[['count','Count'],['percent','Percent within group']]),
    densityFill:check('Fill density curves','density-fill'),ticks:check('Show outer tick values','ticks'),
    marker:select('Marker shape','marker',SCATTER_SYMBOLS.map(value=>[value,value.replaceAll('-',' ')])),
    markerSize:number('Marker size','marker-size',2,12,.5),opacity:number('Marker opacity','opacity',.1,1,.01),
    showR:check('Show Pearson r','r'),showN:check('Show eligible pair count','n'),
    decimals:number('Correlation decimals','decimals',1,5,1),
    correlationScope:select('Correlation labels','correlation-scope',[
      ['pooled','Pooled'],['group','Per group'],['both','Pooled and per group'],
    ]),
    significance:select('Correlation significance','significance',[
      ['none','Hide'],['stars','Stars (raw p)'],['p','Two-sided p-value'],['q','Adjusted q-value'],
    ]),
    fitScope:select('Fit scope','fit-scope',[['pooled','All observations'],['group','Fit each group']]),
    intervals:select('Fit intervals','intervals',[
      ['none','None'],['confidence','95% confidence'],['prediction','95% prediction'],['both','Both 95% bands'],
    ]),
    includeFitBands:check('Include fit bands in auto range','fit-auto-range'),
    fitColor:Object.assign(field('Fit line color','matrix-fit-color','text',null,panel),{pattern:'#[a-fA-F0-9]{6}',placeholder:'Use group or theme color'}),
    showEquation:check('Show regression equation','equation'),showR2:check('Show R²','r-squared'),
  };
  const colors=document.createElement('fieldset'),axes=document.createElement('fieldset');
  const title=label=>{const element=document.createElement('legend');element.textContent=label;return element;};
  panel.append(colors,axes);
  const presets={
    summary:['correlation','points','density'],curves:['points','points','density'],
    histograms:['points','points','histogram'],normal:['points','points','normal'],fits:['correlation','fit','both'],compact:['none','points','histogram'],
  };
  layout.addEventListener('change',()=>{
    if(!layout.value)return;
    [controls.upper.value,controls.lower.value,controls.diagonal.value]=presets[layout.value];
    controls.densityFill.checked=layout.value==='curves'||layout.value==='fits';
  });
  const numeric=new Set(['cellSize','bins','smoothing','markerSize','opacity','decimals']);
  let axisFields=[],colorFields=[];
  return {
    load(active,overrides,data){
      if(!active){
        panel.remove();colorFields=[];axisFields=[];
        return;
      }
      if(!panel.isConnected)anchor.after(panel);
      layout.value='';
      const settings={...MATRIX_DEFAULTS,...overrides};
      for(const [key,control] of Object.entries(controls)){
        if(control.type==='checkbox')control.checked=settings[key];else control.value=settings[key];
      }
      colors.replaceChildren(title('Group colors'));
      axes.replaceChildren(title('Variable ranges and reference lines'));
      colorFields=[];axisFields=[];
      const groups=data?.result.groups??[];
      colors.hidden=groups.length===0;
      for(const {label,key} of groups){
        const control=field(label+' color','matrix-color-'+colorFields.length,'text',null,colors);
        Object.assign(control,{pattern:'#[a-fA-F0-9]{6}',placeholder:'Use theme palette'});
        control.value=settings.colors?.find(entry=>entry.key===key)?.color??'';
        colorFields.push({key,control});
      }
      for(const {id,label} of data?.result.variables??[]){
        const saved=settings.axes?.find(entry=>entry.id===id);
        const range=document.createElement('fieldset');range.append(title(label));axes.append(range);
        const inputs=Object.fromEntries([['min','Minimum'],['max','Maximum'],['reference','Reference value']].map(([key,name])=>{
          const input=field(name,'matrix-'+axisFields.length+'-'+key,'number',null,range);
          input.step='any';input.value=saved?.[key]??'';return [key,input];
        }));
        axisFields.push({id,...inputs});
      }
    },
    capture(){
      const values=Object.fromEntries(Object.entries(controls).map(([key,control])=>[key,control.type==='checkbox'?
        control.checked:numeric.has(key)?control.value===''?NaN:Number(control.value):control.value]));
      const colors=colorFields.flatMap(({key,control})=>control.value?[{key,color:control.value}]:[]);
      const value=control=>control.value===''?null:control.valueAsNumber;
      const axes=axisFields.map(({id,min,max,reference})=>({id,min:value(min),max:value(max),reference:value(reference)}))
        .filter(({min,max,reference})=>min!==null||max!==null||reference!==null);
      return normalizeScatterMatrixFormat({...values,colors,axes});
    },
  };
}
