import {MAX_BOX_GROUPS} from './boxplot.mjs';
import {DataError} from './data-error.mjs';
import {GUIDE_DASHES} from './scatter-guides.mjs';
import {checkFields} from './validation-policy.mjs';

const code='INVALID_RESULT_CONFIGURATION';
const invalid=message=>{throw new DataError(code,message);};
const finiteBetween=(value,min,max)=>Number.isFinite(value)&&value>=min&&value<=max;

export function normalizeDensityFormat(input){
  checkFields(input,['range','groups'],code);
  const {range,groups=[]}=input;
  if(range!==undefined&&(!Array.isArray(range)||range.length!==2||!Number.isFinite(range[0])||
     !Number.isFinite(range[1])||range[0]>=range[1]))invalid('Enter a finite X minimum and a larger X maximum.');
  if(!Array.isArray(groups)||groups.length>MAX_BOX_GROUPS)invalid('Choose valid Density Plot group styles.');
  const keys=new Set();
  const styles=Array.from(groups,entry=>{
    checkFields(entry,['key','color','width','dash','fillOpacity','rug'],code);
    const {key,color,width,dash,fillOpacity,rug}=entry;
    if(typeof key!=='string'||!key.trim()||key.length>4096||keys.has(key)||
       color!==undefined&&(typeof color!=='string'||!/^#[0-9a-f]{6}$/i.test(color))||
       width!==undefined&&!finiteBetween(width,.5,12)||dash!==undefined&&!GUIDE_DASHES.includes(dash)||
       fillOpacity!==undefined&&!finiteBetween(fillOpacity,.05,1)||rug!==undefined&&typeof rug!=='boolean')
      invalid('Choose a hex group color, a valid line style, and values within the listed limits.');
    keys.add(key);
    return {key,...(color?{color}:{}),...(width===undefined?{}:{width}),...(dash?{dash}:{}),
      ...(fillOpacity===undefined?{}:{fillOpacity}),...(rug?{rug:true}:{})};
  }).filter(style=>Object.keys(style).length>1);
  return range||styles.length?{...(range?{range:[...range]}:{}),...(styles.length?{groups:styles}:{})}:null;
}
