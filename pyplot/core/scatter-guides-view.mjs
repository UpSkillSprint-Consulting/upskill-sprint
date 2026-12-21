import {GUIDE_DASHES,MAX_SCATTER_GUIDES} from './scatter-guides.mjs';

export function createScatterGuidesView(document){
  const node=(tag,text)=>{const item=document.createElement(tag);item.textContent=text;return item;};
  const panel=node('details',''),rows=node('div','');
  panel.className='pp-scatter-guides';
  let histogramMetric;
  let valueAxisOnly=false,paretoAxes=false,measurementZones=false;
  const heading=node('summary','Reference lines and target bands');
  const addLine=button('Add reference line',()=>add({kind:'line',axis:histogramMetric?'x':'y',label:'',color:null,width:2,dash:'dash'},true));
  const addBand=button('Add target band',()=>add({kind:'band',axis:measurementZones?'x':'y',label:'',color:null,opacity:.2},true));
  panel.append(heading,rows,addLine,addBand);
  const entries=[];

  function button(text,action){
    const item=node('button',text);item.type='button';item.addEventListener('click',action);return item;
  }
  function update(){
    addLine.disabled=addBand.disabled=entries.length>=MAX_SCATTER_GUIDES;
    entries.forEach((entry,index)=>{entry.legend.textContent=(entry.kind==='band'?(measurementZones?'Zone ':'Target band '):'Reference line ')+(index+1);});
  }
  function add(guide,focus=false){
    const {kind}=guide;
    const fieldset=node('fieldset',''),legend=node('legend','');
    fieldset.append(legend);
    const inputs={};
    function field(key,name,settings){
      const label=node('label',name),input=node('type' in settings?'input':'select','');
      if(input.localName==='select'){
        for(const [value,text] of settings.options){
          const option=node('option',text);option.value=value;input.append(option);
        }
      }else Object.assign(input,settings);
      input.setAttribute('aria-label',name.trim());
      input.value=guide[key]??'';
      label.append(input);fieldset.append(label);inputs[key]=input;
    }
    const coordinate={type:'number',step:'any',required:true};
    const isZone=kind==='band'&&measurementZones;
    field('axis','Axis ',{options:isZone?[['x','Measurement axis']]:valueAxisOnly?[['y','Value axis']]:
      paretoAxes?[['y','Bar value axis'],['x','Cumulative share (%)']]:
      [['x','X (vertical guide)'],['y',histogramMetric?'Y (horizontal, '+histogramMetric+')':'Y (horizontal guide)']]});
    if(valueAxisOnly||isZone)inputs.axis.parentElement.hidden=true;
    if(kind==='band'){
      field('from','From ',coordinate);
      field('to','To ',coordinate);
      field('opacity','Fill opacity ',{type:'number',min:'.05',max:'.8',step:'any',required:true});
    }else{
      field('value','Position ',coordinate);
      field('width','Line width ',{type:'number',min:1,max:8,step:1,required:true});
      field('dash','Line style ',{options:GUIDE_DASHES.map(dash=>[dash,dash[0].toUpperCase()+dash.slice(1)])});
    }
    field('label','Label ',{type:'text',maxLength:80});
    field('color','Color ',{type:'text',pattern:'#[a-fA-F0-9]{6}',maxLength:7,placeholder:'Use theme'});
    const entry={kind,legend,inputs};
    fieldset.append(button(isZone?'Remove zone':histogramMetric?'Remove reference line':'Remove guide',()=>{
      const index=entries.indexOf(entry);
      entries.splice(index,1);fieldset.remove();update();
      (entries[index]?.inputs.axis??entries.at(-1)?.inputs.axis??addLine).focus();
    }));
    rows.append(fieldset);entries.push(entry);update();
    if(focus)(inputs.value??inputs.from).focus();
  }
  return {
    panel,
    load(scatter,formatting,metric,bar=false,measurement=false,pareto=false,zones=false){
      paretoAxes=pareto;
      measurementZones=zones;
      histogramMetric=metric;
      valueAxisOnly=bar||measurement;
      panel.hidden=!scatter&&!histogramMetric&&!valueAxisOnly&&!paretoAxes;
      addBand.hidden=Boolean(histogramMetric)&&!measurementZones;
      addBand.textContent=measurementZones?'Add zone':'Add target band';
      heading.textContent=measurementZones?'Reference lines and zones':histogramMetric?'Reference lines':'Reference lines and target bands';
      entries.length=0;rows.replaceChildren();
      if(!panel.hidden){
        if(bar)formatting=formatting.barStyle??{};
        if(paretoAxes)formatting=formatting.paretoStyle??{};
        for(const guide of formatting.guides??[])add(guide);
        if(bar&&formatting.reference!==undefined&&!formatting.guides?.length)
          add({value:formatting.reference,label:'',kind:'line',axis:'y',color:null,width:1,dash:'dash'});
        if(formatting.referenceLine)add({...formatting.referenceLine,kind:'line',axis:'y',color:null,width:2,dash:'dash'});
        if(histogramMetric&&formatting.histogramXReference)
          add({...formatting.histogramXReference,kind:'line',axis:'x',color:null,width:2,dash:'dash'});
      }
      update();
    },
    capture(){
      return entries.map(({kind,inputs})=>{
        const common={kind,axis:inputs.axis.value,label:inputs.label.value,color:inputs.color.value||null};
        return kind==='band'?{...common,from:inputs.from.valueAsNumber,to:inputs.to.valueAsNumber,opacity:inputs.opacity.valueAsNumber}:
          {...common,value:inputs.value.valueAsNumber,width:inputs.width.valueAsNumber,dash:inputs.dash.value};
      });
    },
  };
}
