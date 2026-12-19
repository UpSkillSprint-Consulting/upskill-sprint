import {DataError} from './data-error.mjs';
import {getPalette,listPalettes} from './theme-catalog.mjs';
import {checkFields} from './validation-policy.mjs';

const code='INVALID_RESULT_CONFIGURATION';
export const CORRELATION_DEFAULTS=Object.freeze({
  showR:true,showP:false,adjust:'raw',pMax:null,minAbsR:null,direction:'both',
  triangle:'full',diagonal:true,digits:2,cellSize:54,labelAngle:45,paletteId:'',
  negativeColor:'',neutralColor:'',positiveColor:'',
});

export function normalizeCorrelationFormat(input){
  checkFields(input,Object.keys(CORRELATION_DEFAULTS),code);
  const settings={...CORRELATION_DEFAULTS,...input};
  const {showR,showP,adjust,pMax,minAbsR,direction,triangle,diagonal,digits,cellSize,labelAngle,paletteId}=settings;
  const bounded=value=>value===null||Number.isFinite(value)&&value>=0&&value<=1;
  if([showR,showP,diagonal].some(value=>typeof value!=='boolean')||
     !['raw','bh'].includes(adjust)||!bounded(pMax)||!bounded(minAbsR)||
     !['both','positive','negative'].includes(direction)||!['full','lower','upper'].includes(triangle)||
     !Number.isInteger(digits)||digits<1||digits>4||!Number.isInteger(cellSize)||cellSize<36||cellSize>100||
     ![0,45,90].includes(labelAngle)||typeof paletteId!=='string'||paletteId&&getPalette(paletteId)?.kind!=='diverging'||
     ['negativeColor','neutralColor','positiveColor'].some(key=>typeof settings[key]!=='string'||settings[key]&&!/^#[0-9a-f]{6}$/i.test(settings[key])))
    throw new DataError(code,'Use p-value and |r| thresholds from 0 to 1 and valid heatmap display settings.');
  const overrides=Object.fromEntries(Object.entries(settings).filter(([key,value])=>value!==CORRELATION_DEFAULTS[key]));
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
  for(const key of ['pMax','minAbsR'])Object.assign(controls[key],{min:0,max:1,step:'any',placeholder:'Off'});
  Object.assign(controls.digits,{min:1,max:4,step:1,required:true});
  Object.assign(controls.cellSize,{min:36,max:100,step:1,required:true});
  for(const key of ['negativeColor','neutralColor','positiveColor'])
    Object.assign(controls[key],{pattern:'#[a-fA-F0-9]{6}',maxLength:7,placeholder:'Use diverging palette'});
  return {
    load(active,overrides){
      panel.hidden=!active;
      const settings={...CORRELATION_DEFAULTS,...overrides};
      for(const [key,control] of Object.entries(controls)){
        control.disabled=!active;
        if(control.type==='checkbox')control.checked=settings[key];else control.value=settings[key]??'';
      }
    },
    capture(){
      const input=Object.fromEntries(Object.entries(controls).map(([key,control])=>{
        if(control.type==='checkbox')return [key,control.checked];
        if(control.type==='number')return [key,control.value===''?null:control.valueAsNumber];
        return [key,key==='labelAngle'?Number(control.value):control.value];
      }));
      return normalizeCorrelationFormat(input);
    },
  };
}
