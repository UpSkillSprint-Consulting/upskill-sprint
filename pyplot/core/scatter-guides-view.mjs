import {GUIDE_DASHES,MAX_SCATTER_GUIDES} from './scatter-guides.mjs';

export function createScatterGuidesView(document){
  const node=(tag,text)=>{const item=document.createElement(tag);item.textContent=text;return item;};
  const panel=node('details',''),rows=node('div','');
  panel.className='pp-scatter-guides';
  const addLine=button('Add reference line',()=>add({kind:'line',axis:'y',label:'',color:null,width:2,dash:'dash'},true));
  const addBand=button('Add target band',()=>add({kind:'band',axis:'y',label:'',color:null,opacity:.2},true));
  panel.append(node('summary','Reference lines and target bands'),rows,addLine,addBand);
  const entries=[];

  function button(text,action){
    const item=node('button',text);item.type='button';item.addEventListener('click',action);return item;
  }
  function update(){
    addLine.disabled=addBand.disabled=entries.length>=MAX_SCATTER_GUIDES;
    entries.forEach((entry,index)=>{entry.legend.textContent=(entry.kind==='band'?'Target band ':'Reference line ')+(index+1);});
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
      input.value=guide[key]??'';
      label.append(input);fieldset.append(label);inputs[key]=input;
    }
    const coordinate={type:'number',step:'any',required:true};
    field('axis','Axis ',{options:[['x','X (vertical guide)'],['y','Y (horizontal guide)']]});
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
    fieldset.append(button('Remove guide',()=>{
      const index=entries.indexOf(entry);
      entries.splice(index,1);fieldset.remove();update();
      (entries[index]?.inputs.axis??entries.at(-1)?.inputs.axis??addLine).focus();
    }));
    rows.append(fieldset);entries.push(entry);update();
    if(focus)(inputs.value??inputs.from).focus();
  }
  return {
    panel,
    load(scatter,formatting){
      panel.hidden=!scatter;
      entries.length=0;rows.replaceChildren();
      if(scatter){
        for(const guide of formatting.guides??[])add(guide);
        if(formatting.referenceLine)add({...formatting.referenceLine,kind:'line',axis:'y',color:null,width:2,dash:'dash'});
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
