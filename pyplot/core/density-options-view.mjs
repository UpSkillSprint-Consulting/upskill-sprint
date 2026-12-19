import {normalizeDensityFormat} from './density-format.mjs';
import {GUIDE_DASHES} from './scatter-guides.mjs';

export function createDensityOptionsView(document,field,form,axes){
  const element=(tag,text)=>{const node=document.createElement(tag);if(text)node.textContent=text;return node;};
  const range=element('fieldset');
  range.append(element('legend','Density X-axis range'));axes.append(range);
  const min=field('Density X minimum','density-min','number',null,range);
  const max=field('Density X maximum','density-max','number',null,range);
  min.step=max.step='any';
  min.placeholder=max.placeholder='Automatic';
  const panel=element('details'),rows=element('div');
  panel.append(element('summary','Density curves by group'),rows);form.append(panel);
  let groupFields=[];

  function load(active,formatting,groups=[],distribution=false){
    range.firstElementChild.textContent=distribution?'Measurement axis range':'Density X-axis range';
    panel.firstElementChild.textContent=distribution?'Distribution plot group styles':'Density curves by group';
    panel.hidden=range.hidden=!active;
    min.disabled=max.disabled=!active;
    min.value=formatting?.range?.[0]??'';max.value=formatting?.range?.[1]??'';
    rows.replaceChildren();
    const saved=new Map(formatting?.groups?.map(style=>[style.key,style]));
    groupFields=active?groups.map(({key,label},index)=>{
      const group=element('fieldset'),style=saved.get(key);
      group.append(element('legend',label));rows.append(group);
      const prefix='density-group-'+index+'-';
      const control=(label,name,type,choices=null)=>field(label,prefix+name,type,choices,group);
      const color=control('Curve color','color','text'),width=control('Line width','width','number');
      const dash=control('Line style','dash','',[['','Use theme'],...GUIDE_DASHES.map(value=>[value,value])]);
      const fill=control('Fill under curve','fill','checkbox');
      const opacity=control('Fill opacity','opacity','number');
      const rug=control('Show rug marks','rug','checkbox');
      Object.assign(color,{pattern:'#[a-fA-F0-9]{6}',maxLength:7,placeholder:'Use series palette',value:style?.color??''});
      Object.assign(width,{min:.5,max:12,step:'any',placeholder:'Use chart width',value:style?.width??''});
      dash.value=style?.dash??'';
      fill.parentElement.hidden=rug.parentElement.hidden=distribution;
      fill.checked=!distribution&&style?.fillOpacity!==undefined;
      Object.assign(opacity,{min:.05,max:1,step:'any',required:true,value:style?.fillOpacity??.18});
      rug.checked=!distribution&&(style?.rug??false);
      const update=()=>{opacity.parentElement.hidden=opacity.disabled=!fill.checked;};
      fill.addEventListener('change',update);update();
      return {key,color,width,dash,fill,opacity,rug};
    }):[];
  }

  function capture(){
    const hasRange=min.value!==''||max.value!==''||min.validity.badInput||max.validity.badInput;
    return normalizeDensityFormat({
      ...(hasRange?{range:[min.valueAsNumber,max.valueAsNumber]}:{}),
      groups:groupFields.map(({key,color,width,dash,fill,opacity,rug})=>({key,
        ...(color.value?{color:color.value}:{}),...(width.value?{width:width.valueAsNumber}:{}),
        ...(dash.value?{dash:dash.value}:{}),...(fill.checked?{fillOpacity:opacity.valueAsNumber}:{}),...(rug.checked?{rug:true}:{})})),
    });
  }
  return {load,capture};
}
