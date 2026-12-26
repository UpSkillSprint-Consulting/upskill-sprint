import {barCsvCell} from './bar-chart-render.mjs';
import {loadPlotly} from './plotly-renderer.mjs';
import {createPlotlyThemeTemplate} from './plotly-theme-adapter.mjs';
import {scatterGuideLayout} from './scatter-guides.mjs';
import {fusionToolbar} from './scatter-fusion-render.mjs';
import {chartHeight,observeChartSize} from './chart-sizing.mjs';
import {plotlyBounds} from './chart-axis-bounds.mjs';
import {adaptiveFormat,axisTickStyle,axisUnit,plotlyLegendOptions,showChartLegend} from './adaptive-chart-format.mjs';
import {TWO_SAMPLE_T_NAME,effectSize,formatP,pText,testDecimals} from './two-sample-t.mjs';
import {normalizeTwoSampleTStyle} from './two-sample-t-style.mjs';

const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const short=(value,length=28)=>[...value].length>length?[...value].slice(0,length-1).join('')+'…':value;
const alpha=(hex,opacity)=>'rgba('+[1,3,5].map(at=>parseInt(hex.slice(at,at+2),16)).join(',')+','+opacity+')';

const decimalsFor=data=>testDecimals(data.result.test);
const numberText=(value,decimals)=>{
 if(value===null||!Number.isFinite(value))return '—';
 if(value!==0&&(Math.abs(value)>=1e9||Math.abs(value)<1e-7))return value.toExponential(3);
 const text=value.toFixed(decimals);
 return Number(text)===0?text.replace('-',''):text;
};
const percent=value=>Number(value.toPrecision(6))+'%';

function intervalText({interval:[low,high]},{confidence},decimals){
 const name=percent(confidence);
 return low===null?{name:name+' upper bound',value:numberText(high,decimals)}:high===null?{name:name+' lower bound',value:numberText(low,decimals)}:
  {name:name+' CI',value:'('+numberText(low,decimals)+', '+numberText(high,decimals)+')'};
}

export function resultLine(data,decimals=decimalsFor(data)){
 const {test,unit}=data.result,interval=intervalText(test,data.request.options,decimals);
 return 'Difference '+numberText(test.estimate,decimals)+(unit?' '+unit:'')+' · '+interval.name+' '+interval.value+' · '+pText(test.p);
}

export function twoSampleTFigure(data,graph,width,requestedHeight=graph.formatting?.chartSize?.height){
 const style=normalizeTwoSampleTStyle(graph.formatting?.twoSampleTStyle??{}),{result,request:{options}}=data;
 const {samples:groups,test,unit}=result,template=createPlotlyThemeTemplate(graph.presetId,graph.overrides),ink=template.layout.font.color;
 // Light text means a dark theme, which needs a lighter red.
 const lightInk=/^#[0-9a-f]{6}$/i.test(ink)&&[1,3,5].reduce((sum,at)=>sum+parseInt(ink.slice(at,at+2),16),0)>382;
 const adaptive=adaptiveFormat(graph),decimals=style.decimals??decimalsFor(data);
 const colors=[style.firstColor??template.layout.colorway[0],style.secondColor??template.layout.colorway[1%template.layout.colorway.length]];
 const has=name=>options.graphs.includes(name),summary=options.layout==='summary',difference=has('difference');
 const points=has('points')&&!summary,box=has('box')&&!summary;
 const beside=difference&&width>=640,showResult=style.showResult!==false;
 const title=graph.title,margin={l:64,r:beside?76:28,t:(title?44:16)+(showResult?26:6)+(width<640&&showResult?22:0),b:62};
 const height=requestedHeight?Math.max(240,requestedHeight):difference&&!beside?540:430;
 const formatting=graph.formatting,showlegend=showChartLegend(graph,1),font=template.layout.font.size;
 const layout={template,width,height,margin,hovermode:'closest',dragmode:'zoom',showlegend,legend:plotlyLegendOptions(graph,width,groups.map(group=>group.label)),
  title:{text:escape(title),y:1,yref:'container',yanchor:'top',pad:{t:14}},annotations:[],shapes:[]};
 const traces=[],mainWidth=beside?.66:1,mainFloor=difference&&!beside?.36:0;

 // The two samples
 const name=axisUnit(graph.verticalLabel||result.measurementLabel+(unit&&!adaptive.yUnit?' ('+unit+')':''),adaptive,true);
 const measurement={type:'linear',title:{text:escape(name)},showgrid:formatting?.horizontalGrid??graph.grid,zeroline:false,automargin:true};
 Object.assign(measurement,axisTickStyle(measurement,(height-margin.t-margin.b)*(1-mainFloor),adaptive,true));
 const guides=style.guides??[],reach=[];
 for(const group of groups)reach.push(...(style.showMeans===false?[]:style.showMeanInterval===false?[group.mean]:group.interval),
  ...(points?group.marks.map(mark=>mark.value):[]),...(box?[group.box.lowerWhisker,group.box.upperWhisker,...group.marks.filter(mark=>mark.outlier).map(mark=>mark.value)]:[]));
 for(const guide of guides)reach.push(...(guide.kind==='band'?[guide.from,guide.to]:[guide.value]));
 if(!reach.length)reach.push(...groups.map(group=>group.mean));
 const low=Math.min(...reach),high=Math.max(...reach),pad=(high-low||Math.abs(high)||1)*.06;
 Object.assign(measurement,plotlyBounds(formatting?.axisBounds?.value,[low-pad,high+pad]));
 layout.yaxis={...measurement,domain:[mainFloor,1],anchor:'x'};
 const labelSize=adaptive.tickFontSize??font,room=Math.max(8,Math.floor((width-margin.l-margin.r)*mainWidth/2/(labelSize*.58))-2);
 layout.xaxis={type:'linear',domain:[0,mainWidth],anchor:'y',range:[-.6,1.6],showgrid:false,zeroline:false,tickmode:'array',tickvals:[0,1],
  ticktext:groups.map(group=>escape(short(group.label,room))+(style.showSampleSize===false?'':'<br>n = '+group.n.toLocaleString('en'))),
  title:{text:escape(axisUnit(graph.horizontalLabel||result.categoryLabel,adaptive,false)),standoff:8}};
 if(adaptive.labels==='hide')Object.assign(layout.xaxis,{showticklabels:false});
 if(adaptive.tickFontSize)layout.xaxis.tickfont={size:labelSize};
 const boxWidth=(style.boxWidth??.5),spread=(style.pointSpread??.5)*.4;
 groups.forEach((group,index)=>{
  const color=colors[index],shared={legendgroup:group.key,name:escape(group.label)};
  let named=false;
  const legendOnce=()=>{const first=!named;named=true;return first;};
  if(box){
   // This Plotly build has no box trace, so draw the box, the median and the whiskers.
   const {q1,median,q3,lowerWhisker,upperWhisker}=group.box,half=boxWidth/2,cap=half*.4,left=index-half,right=index+half;
   const line={color,width:1.6},parts={type:'scatter',mode:'lines',...shared,line,hoverinfo:'skip'};
   traces.push({...parts,showlegend:legendOnce(),fill:'toself',fillcolor:alpha(color,style.boxOpacity??.18),x:[left,right,right,left,left],y:[q1,q1,q3,q3,q1]},
    {...parts,showlegend:false,connectgaps:false,x:[left,right,null,index,index,null,index-cap,index+cap,null,index,index,null,index-cap,index+cap],
     y:[median,median,null,q3,upperWhisker,null,upperWhisker,upperWhisker,null,q1,lowerWhisker,null,lowerWhisker,lowerWhisker]},
    // Points along the box that show its numbers.
    {...parts,mode:'markers',showlegend:false,marker:{color,opacity:0,size:14},hoverinfo:undefined,x:[index,index,index].map((x,at)=>x+half*(at===1?.8:.6)),y:[q3,median,q1],
     hovertemplate:'<b>'+escape(group.label)+'</b><br>Q3 '+numberText(q3,decimals)+'<br>Median '+numberText(median,decimals)+'<br>Q1 '+numberText(q1,decimals)+'<extra></extra>'});
  }
  const marks=points?group.marks:box?group.marks.filter(mark=>mark.outlier):[];
  if(marks.length)traces.push({type:'scatter',mode:'markers',...shared,showlegend:legendOnce(),
   // A fixed pattern spreads the points, so the chart looks the same every time.
   x:marks.map((_,at)=>index+(points?((at*.618034)%1-.5)*2*spread:0)),y:marks.map(mark=>mark.value),
   customdata:marks.map(mark=>[mark.row,index]),marker:{color,size:style.pointSize??6,opacity:style.pointOpacity??.6,
    symbol:marks.map(mark=>mark.outlier?'circle-open':'circle'),line:{color,width:marks.map(mark=>mark.outlier?1.6:0)}},
   hovertemplate:'<b>'+escape(group.label)+'</b><br>%{y}'+(unit?' '+escape(unit):'')+'<br>Worksheet row %{customdata[0]}<extra></extra>'});
  if(style.showMeans!==false){
   const color=style.meanColor??ink;
   traces.push({type:'scatter',mode:'markers',...shared,name:escape(group.label)+' mean',showlegend:false,x:[index],y:[group.mean],
    marker:{symbol:'diamond',size:10,color,line:{color:template.layout.plot_bgcolor??'#ffffff',width:1}},
    ...(style.showMeanInterval===false?{}:{error_y:{type:'data',symmetric:false,array:[group.interval[1]-group.mean],arrayminus:[group.mean-group.interval[0]],color,thickness:2,width:7}}),
    hovertemplate:'<b>'+escape(group.label)+'</b><br>Mean '+numberText(group.mean,decimals)+'<br>'+percent(options.confidence)+' CI ('+group.interval.map(value=>numberText(value,decimals)).join(', ')+')<extra></extra>'});
   if(style.showMeanLabels!==false)layout.annotations.push({xref:'x',yref:'y',x:index+Math.max(box?boxWidth/2:0,points?spread:0,.05)+.02,y:group.mean,xanchor:'left',showarrow:false,
    text:'<b>'+numberText(group.mean,decimals)+'</b>',font:{color}});
  }
 });
 const overlay=scatterGuideLayout(guides,ink,escape,{xAxis:'x',yAxis:'y'});
 layout.shapes.push(...overlay.shapes);layout.annotations.push(...overlay.annotations);

 // The difference between them
 if(difference){
  const color=style.meanColor??ink,[from,to]=test.interval,axisTitle='Difference in means'+(unit?' ('+unit+')':'');
  const seen=[test.estimate,from,to,...(style.showHypothesis===false?[]:[options.difference])].filter(value=>value!==null);
  const min=Math.min(...seen),max=Math.max(...seen),gap=(max-min||Math.abs(max)||1)*.18,range=[min-gap,max+gap];
  const ends=[from??range[0],to??range[1]],errors={type:'data',symmetric:false,array:[to===null?0:to-test.estimate],arrayminus:[from===null?0:test.estimate-from],color,thickness:2.5,width:9};
  const interval=intervalText(test,options,decimals);
  const axis={type:'linear',range,showgrid:formatting?.horizontalGrid??graph.grid,zeroline:false,automargin:true,title:{text:escape(axisTitle),standoff:8}};
  const flat={type:'linear',range:[-1,1],showgrid:false,zeroline:false,showticklabels:false,ticks:'',fixedrange:true};
  if(beside){
   layout.xaxis2={...flat,domain:[.76,1],anchor:'y2'};layout.yaxis2={...axis,side:'right',anchor:'x2'};
  }else{
   layout.xaxis2={...axis,domain:[0,1],anchor:'y2'};layout.yaxis2={...flat,domain:[0,.15],anchor:'x2'};
  }
  const at=(position,value)=>beside?{x:position,y:value}:{x:value,y:position};
  const line=(position,value)=>({x0:at(position[0],value[0]).x,y0:at(position[0],value[0]).y,x1:at(position[1],value[1]).x,y1:at(position[1],value[1]).y});
  const point=at(0,test.estimate);
  // An open end runs to the edge of the panel.
  if(from===null||to===null)layout.shapes.push({type:'line',xref:'x2',yref:'y2',...line([0,0],[test.estimate,from===null?ends[0]:ends[1]]),line:{color,width:2.5,dash:'dot'}});
  traces.push({type:'scatter',mode:'markers',name:'Difference',showlegend:false,xaxis:'x2',yaxis:'y2',x:[point.x],y:[point.y],marker:{symbol:'diamond',size:11,color},
   [beside?'error_y':'error_x']:errors,hovertemplate:'<b>'+escape(groups[0].label)+' − '+escape(groups[1].label)+'</b><br>'+numberText(test.estimate,decimals)+'<br>'+interval.name+' '+interval.value+'<extra></extra>'});
  if(style.showHypothesis!==false){
   const shade=style.hypothesisColor??(lightInk?'#ff9d94':'#b83227');
   layout.shapes.push({type:'line',xref:'x2',yref:'y2',...line([-1,1],[options.difference,options.difference]),line:{color:shade,width:1.8,dash:'dash'}});
   layout.annotations.push({xref:'x2',yref:'y2',...at(beside?-.95:.95,options.difference),xanchor:beside?'left':'center',yanchor:'bottom',showarrow:false,text:'H₀: '+numberText(options.difference,Number.isInteger(options.difference)?0:decimals),font:{color:shade,size:Math.max(10,font-1)}});
  }
  layout.annotations.push({xref:beside?'x2 domain':'paper',yref:beside?'paper':'y2 domain',x:.5,y:beside?0:1,xanchor:'center',yanchor:beside?'top':'bottom',yshift:beside?-8:10,showarrow:false,
   text:escape(short(groups[0].label,14))+' − '+escape(short(groups[1].label,14)),font:{size:labelSize}});
 }
 if(showResult)layout.annotations.push({xref:'paper',yref:'paper',x:0,y:1,xanchor:'left',yanchor:'bottom',yshift:8,showarrow:false,
  text:escape(width<480?resultLine(data,decimals).split(' · ').slice(1).join(' · '):resultLine(data,decimals)),font:{size:font}});
 return {traces,layout};
}

function tables(data,decimals=decimalsFor(data)){
 const {request:{options},result:{samples:[a,b],test,unit}}=data,interval=intervalText(test,options,decimals);
 const text=value=>numberText(value,decimals),null0='H₀: μ₁ − μ₂ = '+Number(options.difference.toPrecision(7));
 const sign={less:'<','two-sided':'≠',greater:'>'}[options.alternative];
 return {
  samples:{caption:'Descriptive statistics'+(unit?' ('+unit+')':''),headers:['Sample','N','Mean','StDev','SE Mean'],
   rows:[a,b].map(group=>[group.label,group.n.toLocaleString('en'),text(group.mean),numberText(group.sd,Math.min(8,decimals+1)),numberText(group.se,Math.min(8,decimals+1))])},
  result:{caption:'Test',headers:['Difference',interval.name,'T-Value','DF','P-Value','Cohen’s d'],
   rows:[[text(test.estimate),interval.value,test.t.toFixed(2),Number(test.df.toFixed(2)).toString(),formatP(test.p),test.effect.toFixed(2)+' ('+effectSize(test.effect)+')']]},
  method:[['μ₁','population mean of '+a.label],['μ₂','population mean of '+b.label],['Difference','μ₁ − μ₂'],['Null hypothesis',null0],
   ['Alternative hypothesis',null0.replace('H₀','H₁').replace(' = ',' '+sign+' ')],
   ['Equal variances',options.equalVariances?'Assumed. Pooled StDev = '+numberText(test.pooledSd,decimals):'Not assumed (Welch)']],
 };
}

export function twoSampleTCsv(data){
 const {request:{options},result:{samples:groups,test,conclusion,checks,unit}}=data,line=cells=>cells.map(barCsvCell).join(',')+'\r\n';
 return [line(['Sample','N','Mean','StDev','SE Mean','CI lower','CI upper','Unit']),
  ...groups.map(group=>line([group.label,group.n,group.mean,group.sd,group.se,...group.interval,unit??''])),'\r\n',line(['Statistic','Value']),
  ...[['Difference',test.estimate],['Hypothesized difference',options.difference],['Alternative',options.alternative],['Equal variances assumed',options.equalVariances?'Yes':'No'],
   ['Confidence level (%)',options.confidence],['Lower limit',test.interval[0]],['Upper limit',test.interval[1]],['SE of difference',test.se],['T-Value',test.t],['DF',test.df],['P-Value',test.p],
   ['Pooled StDev',test.pooledSd],['Cohen’s d',test.effect],['Conclusion',conclusion.text],...checks.map(check=>['Check: '+check.name,check.message])].map(line)];
}

export function renderTwoSampleT(document,host,data,graph,onReady,onError,onRow){
 const el=(tag,text,className)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(className)node.className=className;return node;};
 const {conclusion,checks,samples:groups}=data.result,style=graph.formatting?.twoSampleTStyle??{};
 const shown=tables(data,style.decimals??decimalsFor(data));
 const table=({caption,headers,rows})=>{
  const wrap=el('div',undefined,'pp-table-scroll'),node=el('table'),head=el('thead'),top=el('tr'),body=el('tbody');
  for(const label of headers){const th=el('th',label);th.scope='col';top.append(th);}
  for(const row of rows){const tr=el('tr');tr.append(...row.map(value=>el('td',value)));body.append(tr);}
  head.append(top);node.append(el('caption',caption),head,body);wrap.append(node);return wrap;
 };
 const frame=el('div',undefined,'pp-bar-frame pp-ttest'),plot=el('div',undefined,'pp-ttest-figure'),note=el('p');
 const verdict=el('p',conclusion.text,'pp-ttest-verdict');verdict.dataset.significant=String(conclusion.significant);
 plot.setAttribute('role','region');plot.setAttribute('aria-label',TWO_SAMPLE_T_NAME+' chart');plot.dataset.ppChartFrame='';note.hidden=true;
 const method=el('dl',undefined,'pp-ttest-method');
 for(const [term,value] of shown.method)method.append(el('dt',term),el('dd',value));
 const review=el('section',undefined,'pp-ttest-checks'),list=el('ul');
 for(const check of checks){
  const item=el('li');item.dataset.ok=String(check.ok);
  item.append(el('strong',(check.ok?'✓ ':'⚠ ')+check.name+': '),document.createTextNode(check.message));list.append(item);
 }
 review.append(el('h4','Data checks'),list,el('p','The worksheet cannot show whether values were collected independently. Confirm that yourself.'));
 const methodBox=el('section');methodBox.append(el('h4','Method'),method);
 const details=el('div',undefined,'pp-ttest-details');details.append(methodBox,review);
 const jump=el('button');jump.type='button';jump.hidden=true;
 const surface=el('div',undefined,'pp-bar-surface');surface.append(plot);
 const excluded=Object.entries(data.observations.excluded).filter(([key,count])=>count>0&&key!=='unselectedGroup');
 const limited=groups.some(group=>group.marks&&group.marks.length<group.n)&&data.request.options.graphs.includes('points');
 frame.append(verdict,note,surface,jump,table(shown.result),table(shown.samples),details);
 if(limited)frame.append(el('p','The chart draws up to 500 points per sample. The test uses every value.','pp-note'));
 if(excluded.length)frame.append(el('p','Left out · '+excluded.map(([label,count])=>({missing:'missing values',invalid:'invalid values',missingGroup:'rows without a sample ID',compatibleText:'text values'}[label]??label)+' '+count).join(' · '),'pp-note'));
 host.append(frame);
 let disposed=false,renderer,stopResize,width=0,height,pending=false,again=false,attached=false,picked;
 jump.addEventListener('click',()=>onRow?.({...data.request.source,columnId:picked.columnId},picked.row));
 async function draw(){
  if(disposed||!renderer)return;
  if(pending){again=true;return;}
  const nextHeight=chartHeight(frame),next=Math.max(300,Math.min(nextHeight?2400:1000,frame.clientWidth||800));
  if(next===width&&nextHeight===height)return;
  width=next;height=nextHeight;pending=true;
  try{
   const figure=twoSampleTFigure(data,graph,width,height??undefined);
   await renderer.react(plot,figure.traces,figure.layout,{...fusionToolbar(),displayModeBar:true,responsive:false});
   if(disposed){renderer.purge(plot);return;}
   if(!attached){
    attached=true;
    plot.on('plotly_click',event=>{
     const mark=event.points[0]?.customdata;
     if(!Array.isArray(mark)||!onRow)return;
     const {layout,columnIds}=data.request.options;
     picked={row:mark[0],columnId:columnIds[layout==='columns'?mark[1]:0]};
     jump.textContent='Go to worksheet row '+mark[0];jump.hidden=false;
    });
   }
   onReady?.();
  }catch(error){if(!disposed){note.textContent='The 2-Sample t chart could not render.';note.hidden=false;onError?.(error);}}
  finally{pending=false;if(again){again=false;void draw();}}
 }
 loadPlotly(document).then(library=>{
  if(disposed)return;
  renderer=library;void draw();
  stopResize=observeChartSize(frame,()=>void draw());
 }).catch(error=>{if(!disposed){note.textContent='The chart renderer could not load.';note.hidden=false;onError?.(error);}});
 return {
  dispose(){disposed=true;stopResize?.();if(!pending)renderer?.purge(plot);frame.remove();},
  async image(format){
   if(disposed||pending||!renderer)throw new Error('Wait for the chart to finish rendering.');
   return renderer.toImage(plot,{format,width:plot._fullLayout.width,height:plot._fullLayout.height});
  },
 };
}
