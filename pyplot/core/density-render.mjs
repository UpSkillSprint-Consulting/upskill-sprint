import {DENSITY_RUG_LIMIT} from './density-kernel.mjs';

const displayNumber=new Intl.NumberFormat(undefined,{maximumSignificantDigits:6});
const exponentialNumber=new Intl.NumberFormat(undefined,{notation:'scientific',maximumSignificantDigits:6});
const bandwidthText=(bandwidth,unit)=>bandwidth===null?'Unavailable':
  (bandwidth<.001||bandwidth>=1e6?exponentialNumber:displayNumber).format(bandwidth)+(unit?' '+unit:'');
const rgba=(hex,opacity)=>'rgba('+[1,3,5].map(index=>parseInt(hex.slice(index,index+2),16)).join(',')+','+opacity+')';

export function densityPlotNote(data,formatting){
  const {groups,unit}=data.result;
  const missing=groups.filter(group=>!group.curve).map(group=>group.label);
  const bandwidths=groups.filter(group=>group.curve).map(({label,bandwidth})=>label+' '+bandwidthText(bandwidth,unit));
  const rugs=new Set(formatting?.groups?.filter(group=>group.rug).map(group=>group.key));
  return [
    bandwidths.length?'Effective bandwidth by group: '+bandwidths.join('; ')+'.':'',
    missing.length?'Density unavailable for '+missing.join(', ')+'. A curve requires varying measurements and a finite density scale.':'',
    groups.some(group=>rugs.has(group.key)&&group.n>DENSITY_RUG_LIMIT)?
      'Rug marks show up to '+DENSITY_RUG_LIMIT+' observations per group. Density uses all eligible observations.':'',
  ].filter(Boolean).join(' ');
}

export function densityPlotFigure(data,template,escape,formatting={}){
  const {groups,unit,measurementLabel}=data.result;
  const palette=template.layout.colorway;
  const styles=new Map(formatting.groups?.map(style=>[style.key,style]));
  const traces=[],rugs=[];
  for(const [index,{key,label,n,curve,bandwidth,rug}] of groups.entries()){
    const style=styles.get(key)??{},color=style.color??palette[index%palette.length];
    const name=escape(label),legendgroup='density-'+index;
    if(curve)traces.push({
      type:'scatter',mode:'lines',name,legendgroup,
      x:curve.map(([value])=>value),y:curve.map(([,density])=>density),
      line:{color,width:style.width??template.data.scatter[0].line.width,dash:style.dash??'solid',simplify:false},
      ...(style.fillOpacity!==undefined?{fill:'tozeroy',fillcolor:rgba(color,style.fillOpacity)}:{}),
      hovertemplate:'%{x:.6~g}<br>Density: %{y:.6~g}<br>Bandwidth: '+escape(bandwidthText(bandwidth,unit))+'<br>n = '+n+'<extra>'+name+'</extra>',
    });
    if(style.rug&&rug.length)rugs.push({
      type:'scatter',mode:'markers',name,legendgroup,showlegend:!curve,
      x:rug,y:rug.map(()=>0),cliponaxis:false,
      marker:{color,symbol:'line-ns-open',size:8,line:{color,width:1}},
      hovertemplate:'Observation: %{x:.6~g}<extra>'+name+'</extra>',
    });
  }
  const measurement=measurementLabel??'Measurement';
  return {traces:[...traces,...rugs],axes:{
    x:{type:'linear',...(formatting.range?{range:formatting.range}:{})},y:{type:'linear',rangemode:'tozero'}},
    labels:{x:unit?measurement+' ('+unit+')':measurement,y:'Probability density'}};
}

export function renderDensitySummary(document,data,host){
  const node=(tag,text)=>{
    const item=document.createElement(tag);
    item.textContent=text??'';
    return item;
  };
  const table=node('table'),heading=node('tr'),head=node('thead'),body=node('tbody');
  for(const label of ['Group','Measurements','Effective bandwidth','Density curve']){
    const cell=node('th',label);cell.scope='col';heading.append(cell);
  }
  head.append(heading);
  for(const {label,n,curve,bandwidth} of data.result.groups){
    const row=node('tr'),name=node('th',label);name.scope='row';
    row.append(name,node('td',String(n)),node('td',bandwidthText(bandwidth,data.result.unit)),node('td',curve?'Available':'Unavailable'));
    body.append(row);
  }
  table.append(node('caption','Density Plot groups'),head,body);
  host.append(node('p','Gaussian kernel density estimate. Smoothing multiplier '+data.request.options.smoothing+'.'),table);
}

export function densityCurveCsv(data){
  const parts=['group,unit,observations,bandwidth,x,density\r\n'];
  const text=value=>{
    const safe=/^\s*[=+@-]|^[\t\r\n]/.test(value)?"'"+value:value;
    return '"'+safe.replaceAll('"','""')+'"';
  };
  const unit=text(data.result.unit??'');
  for(const {label,n,bandwidth,curve} of data.result.groups){
    if(!curve)continue;
    const prefix=[text(label),unit,n,bandwidth].join(',')+',';
    parts.push(curve.map(([x,y])=>prefix+x+','+y+'\r\n').join(''));
  }
  return parts;
}
