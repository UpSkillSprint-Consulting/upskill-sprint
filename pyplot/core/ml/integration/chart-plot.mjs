// Draws the numbers of one chart with PyPlot's own drawing library, themes and dashboard formatting, and always gives them as a table too.
import {loadPlotly} from '../../plotly-renderer.mjs';
import {quantileAppearanceStyle,quantilePanelAxis} from '../../quantile-dashboard-appearance.mjs';
import {builder,shown} from './dom.mjs';

const HEIGHT=380,TABLE_ROWS=200;
/** The drawing library reads a little markup in labels. Names come from worksheets, so they are shown as they are. */
const plain=value=>typeof value==='string'?value.replace(/&/g,'&amp;').replace(/</g,'&lt;'):value;
/** What is handed to the drawing library: {traces, layout, notes}. A theme changes colours, fonts and lines, never a number. */
export function chartFigure(chart,{title,graph,appearance=null,panel=null}){
 const trace=({name,type,x,y})=>({name:plain(name),x:x.map(plain),y:[...y],...(type==='bars'?{type:'bar'}:{type:'scatter',mode:type==='line'?'lines':'markers',connectgaps:false})});
 const data=chart.series.filter(item=>item.role==='data').map(trace),{layout:theme,traces}=quantileAppearanceStyle(graph,appearance??undefined,data,panel??undefined);
 // A guide keeps the text colour of the theme and a dashed line, so no palette can make it look like data.
 const guides=chart.series.filter(item=>item.role==='reference').map(item=>({...trace(item),line:{color:theme.font.color,width:1.5,dash:'dash'},marker:{color:theme.font.color}}));
 const every=[...traces,...guides],notes=[...chart.notes],axes={};
 for(const key of ['x','y']){
  const {layout,note}=quantilePanelAxis({...theme[key+'axis'],...(chart[key].type==='category'?{type:'category'}:{}),title:{text:chart[key].title}},every,key,panel??{});
  layout.title={text:plain(layout.title.text)};axes[key+'axis']={...layout,automargin:true};if(note)notes.push(note);
 }
 const missing=chart.series.reduce((sum,item)=>sum+item.y.filter(value=>value===null).length,0);
 if(missing)notes.push(`${missing} ${missing===1?'value':'values'} could not be worked out, and ${missing===1?'is':'are'} left out of the drawing. The table names ${missing===1?'it':'them'}`);
 // The legend goes above the drawing, so a long name does not squeeze it on a narrow screen.
 const showlegend=theme.showlegend??every.length>1,lines=!showlegend?0:every.reduce((sum,item)=>sum+item.name.length+6,0)>36?Math.min(every.length,6):1;
 return {traces:every,notes,layout:{...theme,...axes,title:{...theme.title,text:plain(panel?.title??title),yref:'container',y:.97,yanchor:'top'},showlegend,legend:{...theme.legend,orientation:'h',x:0,y:1.02,yanchor:'bottom'},
  autosize:true,height:HEIGHT+lines*24,margin:{l:64,r:24,t:52+lines*24,b:56}}};
}
/** Adds one chart to `parent`. Returns {redraw(options), clear()}. */
export function addChart(document,parent,chart,options){
 const {add,disclosure,table}=builder(document),plot=add(parent,'div'),notes=add(parent,'ul'),status=add(parent,'p'),{details,body}=disclosure(parent,'Chart data');
 plot.setAttribute('role','img');status.setAttribute('role','status');status.hidden=true;
 const rows=chart.series.flatMap(({name,x,y})=>x.map((value,index)=>[name,shown(value),y[index]===null?'Not available':shown(y[index])]));
 // Built only when it is opened: a chart can have thousands of points.
 details.addEventListener('toggle',()=>{if(details.open&&!body.childElementCount)table(body,rows.length>TABLE_ROWS?`The first ${TABLE_ROWS} of ${rows.length} values`:'All values',['Series',chart.x.title,chart.y.title],rows.slice(0,TABLE_ROWS));});
 let library=null,ticket=0;
 function redraw(next){
  options=next;const mine=++ticket,figure=chartFigure(chart,options);plot.style.height=figure.layout.height+'px';
  plot.setAttribute('aria-label',`${options.panel?.title??options.title}. ${rows.length} values. The same numbers are in the table below`);
  notes.replaceChildren();for(const text of figure.notes)add(notes,'li',text);notes.hidden=!figure.notes.length;
  void loadPlotly(document).then(loaded=>{if(mine!==ticket)return;library=loaded;return loaded.react(plot,figure.traces,figure.layout,{displaylogo:false,responsive:true});})
   .then(()=>{if(mine===ticket)status.hidden=true;})
   .catch(()=>{if(mine!==ticket)return;plot.hidden=true;status.hidden=false;status.textContent='The chart could not be drawn. The numbers are in the table below.';});
 }
 redraw(options);
 return {redraw,clear(){ticket++;library?.purge(plot);}};
}
