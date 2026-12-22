import {numericTicks} from './adaptive-chart-format.mjs';
import {DESCRIPTIVE_FIELDS} from './descriptive-statistics.mjs';

const SVG='http://www.w3.org/2000/svg';
const WIDTH=660, LEFT=82, RIGHT=633, TOP=16;
const axisNumber=new Intl.NumberFormat('en-US',{maximumSignificantDigits:6,useGrouping:false});
const metricNames=new Map(DESCRIPTIVE_FIELDS);

export const descriptiveVariableLabel=row=>row.variable+(row.unit?' ('+row.unit+')':'');
export const descriptiveHeaders=data=>['Variable',...data.levels,...data.metrics.map(key=>metricNames.get(key))];

export function descriptiveTableGroups(rows){
  // The worker supplies measurements in user selection order. Bring the rows
  // for each observed subgroup together without changing their statistics.
  const subgroups=new Map();
  for(const row of rows){
    const key=JSON.stringify(row.labels);
    if(!subgroups.has(key))subgroups.set(key,[]);
    subgroups.get(key).push(row);
  }
  const ordered=[...subgroups.values()].flat();
  const spans=ordered.map(({labels})=>labels.map(()=>1));
  for(let row=ordered.length-2;row>=0;row--){
    // Once a parent changes, its descendants start a new block too.
    const current=ordered[row].labels,next=ordered[row+1].labels;
    for(let level=0;level<current.length&&current[level]===next[level];level++){
      spans[row][level]=spans[row+1][level]+1;
      spans[row+1][level]=0;
    }
  }
  return {rows:ordered,spans};
}

function csvCell(value){
  if(typeof value==='number')return Object.is(value,-0)?'-0':String(value);
  const text=String(value??'');
  const safe=/^\s*[=+@-]|^[\t\r\n]/.test(text)?"'"+text:text;
  return '"'+safe.replaceAll('"','""')+'"';
}

export function descriptiveSummaryCsv(data){
  const csvMetric=entry=>{
    if(entry?.values)return entry.values.map(value=>Object.is(value,-0)?'-0':String(value)).join(' | ')+
      (entry.truncated?' …':'')+' (frequency '+entry.count+')';
    return typeof entry==='number'?entry:entry?.value;
  };
  const rows=data.rows.map(row=>[descriptiveVariableLabel(row),...row.labels,...data.metrics.map(key=>csvMetric(row.metrics[key]))]);
  return [descriptiveHeaders(data),...rows].map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n';
}

function fraction(value,min,max){
  if(min===max)return .5;
  return Number.isFinite(max-min)?(value-min)/(max-min):(value/2-min/2)/(max/2-min/2);
}

function drawPlot(document,{label,domain,counts,edges,countMax,box}){
  const isHistogram=Boolean(counts),baseline=isHistogram?166:68,height=baseline+53;
  function svg(tag,attributes={},text){
    const node=document.createElementNS(SVG,tag);
    for(const [name,value] of Object.entries(attributes))node.setAttribute(name,String(value));
    if(text!==undefined)node.textContent=text;
    return node;
  }
  const chart=svg('svg',{viewBox:`0 0 ${WIDTH} ${height}`,role:'img',class:'pp-desc-svg',
    'aria-label':(isHistogram?'Histogram for ':'Box plot for ')+label});
  const line=(x1,y1,x2,y2,style='pp-desc-axis')=>svg('line',{x1,y1,x2,y2,class:style});
  const text=(x,y,value,anchor='middle',extra={})=>svg('text',{x,y,'text-anchor':anchor,...extra},value);
  const [min,max]=domain;
  const x=value=>LEFT+(RIGHT-LEFT)*fraction(value,min,max);
  const ticks=min===max?[min]:numericTicks(min,max,RIGHT-LEFT);
  const concise=ticks.map(value=>axisNumber.format(value));
  const xTickLabels=new Set(concise).size===concise.length?concise:ticks.map(value=>String(value));
  chart.append(line(LEFT,baseline,RIGHT,baseline));
  for(const [index,value] of ticks.entries()){
    const at=x(value);
    chart.append(line(at,baseline,at,baseline+5),text(at,baseline+20,xTickLabels[index]));
  }
  chart.append(text((LEFT+RIGHT)/2,height-6,label));
  if(isHistogram){
    const y=count=>baseline-(baseline-TOP)*count/countMax;
    const countTicks=numericTicks(0,countMax,baseline-TOP,Math.max(1,Math.ceil(countMax/4)),true);
    for(const count of countTicks){
      const at=y(count);
      chart.append(line(LEFT-5,at,LEFT,at),text(LEFT-10,at+4,count,'end'));
      if(count>0)chart.append(line(LEFT,at,RIGHT,at,'pp-desc-grid'));
    }
    chart.append(line(LEFT,TOP,LEFT,baseline),
      text(20,(TOP+baseline)/2,'Frequency (count)','middle',{transform:`rotate(-90 20 ${(TOP+baseline)/2})`}));
    for(const [index,count] of counts.entries()){
      if(!count)continue;
      const low=edges[index],high=edges[index+1];
      const start=min===max?x(low)-12:x(low),end=min===max?x(high)+12:x(high);
      const bar=svg('rect',{x:start,y:y(count),width:Math.max(0,end-start),height:baseline-y(count),class:'pp-desc-bar'});
      bar.append(svg('title',{},axisNumber.format(low)+' to '+axisNumber.format(high)+' · count '+count));
      chart.append(bar);
    }
  }else{
    const middle=37,low=x(box.lowerWhisker),high=x(box.upperWhisker),q1=x(box.q1),q3=x(box.q3),median=x(box.median);
    chart.append(line(low,middle,high,middle),line(low,middle-8,low,middle+8),line(high,middle-8,high,middle+8),
      svg('rect',{x:q1,y:middle-12,width:q3-q1,height:24,class:'pp-desc-quartiles'}),
      line(median,middle-12,median,middle+12,'pp-desc-median'));
  }
  return chart;
}

export function buildDescriptivePlot(document,row,scale,kind){
  const histogram=kind==='histogram';
  return drawPlot(document,{label:descriptiveVariableLabel(row),domain:scale.domain,
    ...(histogram?{counts:row.histogram,edges:scale.edges,countMax:scale.countMax}:{box:row.box})});
}
