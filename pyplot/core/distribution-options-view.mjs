import {DISTRIBUTION_STYLE_FIELDS} from './distribution-format.mjs';
import {GUIDE_DASHES} from './scatter-guides.mjs';

const dashChoices=[['','Use default'],...Array.from(new Set(['solid',...GUIDE_DASHES]),dash=>[dash,dash])];

export function createDistributionOptionsView(document,field,form){
  const panel=document.createElement('details'),summary=document.createElement('summary');
  summary.textContent='Distribution plot styles';panel.append(summary);form.append(panel);
  const probabilityView=field('Probability panel view','distribution-probability-view','',[
    ['probability','Probability plot'],['qq','Q–Q plot'],['pp','P–P plot'],
  ],panel);
  const probabilityBand=field('Probability panel 95% band','distribution-probability-band','',[
    ['auto','Auto (fitted percentiles)'],['fitted','Fitted percentiles'],['reference','Reference for observed points'],['none','Hide band'],
  ],panel);
  const sections=Object.entries(DISTRIBUTION_STYLE_FIELDS).map(([key,{label,...properties}])=>{
    const group=document.createElement('fieldset'),legend=document.createElement('legend');
    legend.textContent=label;group.append(legend);panel.append(group);
    const color=field(label+' color','distribution-'+key+'-color','text',null,group);
    Object.assign(color,{pattern:'#[a-fA-F0-9]{6}',maxLength:7,placeholder:'Use group color'});
    const inputs={color};
    for(const [name,range] of Object.entries(properties)){
      const input=range===true?
        field(label+' line style','distribution-'+key+'-dash','',dashChoices,group):
        field(label+' '+name,'distribution-'+key+'-'+name,'number',null,group);
      if(Array.isArray(range))Object.assign(input,{min:range[0],max:range[1],step:'any',placeholder:'Use default'});
      inputs[name]=input;
    }
    return {key,group,inputs};
  });
  return {
    load(method,format){
      panel.hidden=!method;
      for(const [input,value] of [[probabilityView,format?.probabilityView??'probability'],[probabilityBand,format?.probabilityBand??'auto']]){
        input.disabled=!method||method==='ecdf';
        input.parentElement.hidden=input.disabled;
        input.value=value;
      }
      for(const {key,group,inputs} of sections){
        const active=Boolean(method)&&(key!=='step'||method!=='probability')&&(key!=='marker'||method!=='ecdf');
        group.hidden=!active;group.disabled=!active;
        for(const [name,input] of Object.entries(inputs))input.value=format?.[key]?.[name]??'';
      }
    },
    capture(view){
      const output=view?{view}:{};
      if(!probabilityView.disabled&&probabilityView.value!=='probability')output.probabilityView=probabilityView.value;
      if(!probabilityBand.disabled&&probabilityBand.value!=='auto')output.probabilityBand=probabilityBand.value;
      for(const {key,group,inputs} of sections){
        if(group.disabled)continue;
        const entries=Object.entries(inputs).filter(([,input])=>input.value!==''||input.validity.badInput);
        if(entries.length)output[key]=Object.fromEntries(entries.map(([name,input])=>
          [name,input.type==='number'?input.valueAsNumber:input.value]));
      }
      return Object.keys(output).length?output:null;
    },
  };
}
