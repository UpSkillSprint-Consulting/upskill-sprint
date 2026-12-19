import {scatterSampleIndex} from './scatter-design.mjs';
import {formatScatterX} from './scatter-axes.mjs';
import {hoverRows} from './scatter-hover.mjs';

function pointAt(indices,count,represented,row){
 let first=0,last=count;
 while(first<last){
  const middle=Math.floor((first+last)/2);
  const sample=scatterSampleIndex(middle,count,represented);
  const source=scatterSampleIndex(sample,represented,indices.length);
  const index=indices[source];
  if(index===row)return {source,sample};
  if(index<row)first=middle+1;else last=middle;
 }
 return null;
}

export function createScatterPointInspector(document,scatter,limit){
 const element=(tag,text='')=>{const node=document.createElement(tag);node.textContent=text;return node;};
 const panel=element('details');panel.className='pp-point-inspector';
 panel.append(element('summary','Inspect a plotted point'));
 const form=element('form'),label=element('label','Source row '),input=element('input'),button=element('button','Inspect point');
 Object.assign(input,{type:'number',min:1,required:true,step:1});
 const status=element('p'),body=element('div');status.setAttribute('role','status');
 label.append(input);form.append(label,button);
 panel.append(form,status,body);
 form.addEventListener('submit',event=>{
  event.preventDefault();body.replaceChildren();
  const row=input.valueAsNumber;
  if(!Number.isSafeInteger(row)||row<1){status.textContent='Enter a positive worksheet row number.';return;}
  for(const [series,secondary] of [[scatter,false],[scatter.secondary,true]]){
   if(!series?.hover)continue;
   const {alignment:{x,y,sourceIndices},hover}=series;
   const represented=hover.fields[0]?.values.length??sourceIndices.length;
   const point=pointAt(sourceIndices,Math.min(represented,limit),represented,row-1);
   if(!point)continue;
   const {source,sample}=point,format=value=>hover.digits===null?formatScatterX(value):value.toFixed(hover.digits);
   const fields=hover.fields.map(field=>[field.name,field.values[sample]]);
   const list=element('dl');
   for(const [name,value] of hoverRows(hover,{x:scatter.dateType?formatScatterX(x[source],scatter.dateType):format(x[source]),
    y:format(y[source]),sourceRow:String(row),secondary,fields})){
    const pair=element('div');pair.append(element('dt',name),element('dd',value));list.append(pair);
   }
   if(scatter.secondary)body.append(element('h4',secondary?'Secondary axis point':'Primary axis point'));
   body.append(list);
  }
  status.textContent=body.childElementCount?'Point information for source row '+row+'.':'Source row '+row+' has no displayed point.';
 });
 return panel;
}
