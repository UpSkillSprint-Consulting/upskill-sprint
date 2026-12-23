import {DataError} from './data-error.mjs';
import {getPalette,listPalettes} from './theme-catalog.mjs';
import {checkFields} from './validation-policy.mjs';

const code='INVALID_RESULT_CONFIGURATION';
export const CORRELATION_DEFAULTS=Object.freeze({
  showR:true,showP:false,adjust:'raw',pMax:null,minAbsR:null,direction:'both',
  triangle:'full',diagonal:true,digits:2,cellSize:54,labelAngle:45,paletteId:'',
  negativeColor:'',neutralColor:'',positiveColor:'',
});
export const CORRELATION_BUBBLE_DEFAULTS=Object.freeze({...CORRELATION_DEFAULTS,showR:false,labelAngle:'auto',
  bubbleSize:85,bubbleOpacity:.9,filteredBubbles:'hide',showSizeLegend:true,cohort:'pooled'});

export function normalizeCorrelationFormat(input,bubble=false){
  const defaults=bubble?CORRELATION_BUBBLE_DEFAULTS:CORRELATION_DEFAULTS;
  checkFields(input,Object.keys(defaults),code);
  const settings={...defaults,...input};
  const {showR,showP,adjust,pMax,minAbsR,direction,triangle,diagonal,digits,cellSize,labelAngle,paletteId}=settings;
  const bounded=value=>value===null||Number.isFinite(value)&&value>=0&&value<=1;
  if([showR,showP,diagonal].some(value=>typeof value!=='boolean')||
     !['raw','bh'].includes(adjust)||!bounded(pMax)||!bounded(minAbsR)||
     !['both','positive','negative'].includes(direction)||!['full','lower','upper'].includes(triangle)||
     !Number.isInteger(digits)||digits<1||digits>4||!Number.isInteger(cellSize)||cellSize<36||cellSize>100||
     ![0,45,90,...(bubble?['auto']:[])].includes(labelAngle)||typeof paletteId!=='string'||paletteId&&getPalette(paletteId)?.kind!=='diverging'||
     ['negativeColor','neutralColor','positiveColor'].some(key=>typeof settings[key]!=='string'||settings[key]&&!/^#[0-9a-f]{6}$/i.test(settings[key])))
    throw new DataError(code,'Use p-value and |r| thresholds from 0 to 1 and valid matrix display settings.');
  if(bubble&&(!Number.isInteger(settings.bubbleSize)||settings.bubbleSize<15||settings.bubbleSize>95||
     !Number.isFinite(settings.bubbleOpacity)||settings.bubbleOpacity<.1||settings.bubbleOpacity>1||
     !['hide','fade'].includes(settings.filteredBubbles)||typeof settings.showSizeLegend!=='boolean'||
     typeof settings.cohort!=='string'||!/^(pooled|comparison|[a-f0-9]{64})$/.test(settings.cohort)))
    throw new DataError(code,'Choose a bubble size from 15% to 95% of a cell and opacity from 0.1 to 1.');
  const overrides=Object.fromEntries(Object.entries(settings).filter(([key,value])=>value!==defaults[key]));
  return Object.keys(overrides).length?overrides:null;
}

export function correlationFilterReasons(cell,options){
  const reasons=[];
  const adjusted=options.adjust==='bh',p=adjusted?cell.q:cell.p;
  const measure=adjusted?'q':'p';
  if(options.pMax!==null){
    if(p===null)reasons.push(measure+' is unavailable');
    else if(p>options.pMax)reasons.push(measure+' '+p+' exceeds '+options.pMax);
    else if(options.pMax===0&&Math.abs(cell.r)<1)reasons.push(measure+' is positive and the cutoff is 0');
  }
  if(options.minAbsR!==null&&Math.abs(cell.r)<options.minAbsR)
    reasons.push('|r| '+Math.abs(cell.r)+' is below '+options.minAbsR);
  if(options.direction==='positive'&&cell.r<=0)reasons.push('r is zero or negative');
  if(options.direction==='negative'&&cell.r>=0)reasons.push('r is zero or positive');
  return reasons;
}

export function correlationCellState(cell,row,column,options){
  if(row===column&&!options.diagonal||options.triangle==='lower'&&column>row||
     options.triangle==='upper'&&column<row)return 'hidden';
  if(cell.r===null)return 'unavailable';
  return row!==column&&correlationFilterReasons(cell,options).length?'filtered':'visible';
}

export function correlationCohorts(result,view){
  const pooled={key:'pooled',label:'Pooled',matrix:result.matrix,sourceRows:result.sourceRows,testedPairs:result.testedPairs};
  const cohorts=result.cohorts??[];
  if(view==='comparison'){
    const periods=cohorts.filter(({key})=>key==='current'||key==='prior');
    if(periods.length===2)return periods;
  }
  return [cohorts.find(({key})=>key===view)??pooled];
}

export const correlationPairKey=(i,j,cohort)=>cohort+':'+Math.max(i,j)+':'+Math.min(i,j);
export function createCorrelationOptionsView(document,field,form){
  const panel=document.createElement('details'),summary=document.createElement('summary');
  summary.textContent='Heatmap display and filters';panel.append(summary);form.append(panel);
  const help=document.createElement('p');
  help.textContent='Blank thresholds show every available pair. When both filters are set, pairs must meet both thresholds.';
  help.className='pp-note';panel.append(help);
  const input=(label,key,type,choices=null)=>field(label,'correlation-'+key,type,choices,panel);
  const controls={
    showR:input('Show correlation coefficients','r','checkbox'),
    showP:input('Show p-values in matrix','p','checkbox'),
    adjust:input('Significance measure','adjust','',[['raw','Raw two-sided p'],['bh','Benjamini–Hochberg adjusted p (q)']]),
    pMax:input('Maximum p-value or q-value','pmax','number'),
    minAbsR:input('Minimum absolute correlation |r|','rmin','number'),
    direction:input('Correlation direction','direction','',[['both','Both signs'],['positive','Positive only'],['negative','Negative only']]),
    triangle:input('Matrix layout','triangle','',[['full','Full matrix'],['lower','Lower triangle'],['upper','Upper triangle']]),
    diagonal:input('Show diagonal','diagonal','checkbox'),
    digits:input('Coefficient decimals','digits','number'),
    cellSize:input('Cell size (px)','cellSize','number'),
    labelAngle:input('Column label angle','labelAngle','',[['0','Horizontal'],['45','45°'],['90','Vertical']]),
    paletteId:input('Diverging palette','palette','',[['','Use theme'],...listPalettes('diverging').map(({id,name})=>[id,name])]),
    negativeColor:input('Negative correlation color','negative','text'),
    neutralColor:input('Zero correlation color','neutral','text'),
    positiveColor:input('Positive correlation color','positive','text'),
  };
  const bubbleControls={
    bubbleSize:input('Maximum bubble diameter (% of cell)','bubble-size','number'),
    bubbleOpacity:input('Bubble opacity','bubble-opacity','number'),
    filteredBubbles:input('Filtered bubbles','filtered-bubbles','',[['hide','Hide'],['fade','Fade']]),
    showSizeLegend:input('Show bubble size legend','size-legend','checkbox'),
  };
  Object.assign(bubbleControls.bubbleSize,{min:15,max:95,step:1,required:true});
  Object.assign(bubbleControls.bubbleOpacity,{min:.1,max:1,step:'any',required:true});
  const autoAngle=new document.defaultView.Option('Auto','auto');
  let bubble=false,cohort='pooled';
  for(const key of ['pMax','minAbsR'])Object.assign(controls[key],{min:0,max:1,step:'any',placeholder:'Off'});
  Object.assign(controls.digits,{min:1,max:4,step:1,required:true});
  Object.assign(controls.cellSize,{min:36,max:100,step:1,required:true});
  for(const key of ['negativeColor','neutralColor','positiveColor'])
    Object.assign(controls[key],{pattern:'#[a-fA-F0-9]{6}',maxLength:7,placeholder:'Use diverging palette'});
  return {
    load(active,overrides,bubblePlot=false){
      bubble=bubblePlot;
      cohort=overrides?.cohort??'pooled';
      panel.hidden=!active;
      summary.textContent=bubble?'Bubble matrix display and filters':'Heatmap display and filters';
      if(bubble&&!autoAngle.parentNode)controls.labelAngle.prepend(autoAngle);
      if(!bubble)autoAngle.remove();
      const settings={...(bubble?CORRELATION_BUBBLE_DEFAULTS:CORRELATION_DEFAULTS),...overrides};
      for(const [key,control] of Object.entries(controls)){
        control.disabled=!active;
        if(control.type==='checkbox')control.checked=settings[key];else control.value=settings[key]??'';
      }
      for(const [key,control] of Object.entries(bubbleControls)){
        control.parentElement.hidden=!bubble;
        control.disabled=!active||!bubble;
        if(control.type==='checkbox')control.checked=settings[key]===true;else control.value=settings[key]??'';
      }
    },
    capture(){
      const input=Object.fromEntries(Object.entries(bubble?{...controls,...bubbleControls}:controls).map(([key,control])=>{
        if(control.type==='checkbox')return [key,control.checked];
        if(control.type==='number')return [key,control.value===''?null:control.valueAsNumber];
        return [key,key==='labelAngle'&&control.value!=='auto'?Number(control.value):control.value];
      }));
      if(bubble)input.cohort=cohort;
      return normalizeCorrelationFormat(input,bubble);
    },
  };
}
