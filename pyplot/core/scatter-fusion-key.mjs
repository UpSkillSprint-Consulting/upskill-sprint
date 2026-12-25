import {adaptiveFormat,legendPosition,showChartLegend} from './adaptive-chart-format.mjs';
import {bubbleDiameter,formatBubbleSize,fusionAggregate,fusionHasBubbles,niceSizeValues} from './scatter-fusion.mjs';

const GAP=6;
// Values far above the data would draw circles larger than the chart can use.
const MAX_GROWTH=1.5;

function circle(xanchor,yanchor,x,y,radius,color){
 return {type:'circle',xref:'paper',yref:'paper',xsizemode:'pixel',ysizemode:'pixel',xanchor,yanchor,
  x0:x-radius,x1:x+radius,y0:y-radius,y1:y+radius,fillcolor:color,opacity:.75,line:{color,width:1}};
}
const text=(x,y,xshift,yshift,label,extra={})=>({xref:'paper',yref:'paper',x,y,xshift,yshift,
 xanchor:'left',yanchor:'middle',align:'left',showarrow:false,text:label,...extra});

function besideChart(items,title,{font,color,width,height,margin,offset}){
 const available=height-margin.t-8,line=font*1.4;
 let y=offset+line+GAP,used=y;
 const shown=[];
 for(const item of items){
  const room=Math.max(item.size,line);
  if(used+room>available)break;
  shown.push({...item,y:used+room/2});used+=room+GAP;
 }
 const largest=Math.max(0,...shown.map(item=>item.size)),left=16;
 const labels=Math.max(0,...shown.map(item=>item.width));
 const right=Math.ceil(Math.max(left+largest+8+labels,left+title.width)+8);
 const plotWidth=width-margin.l-right;
 return {count:shown.length,fits:shown.length===items.length&&plotWidth>=300,cramped:plotWidth<240,margin:{...margin,r:Math.max(margin.r,right)},
  shapes:shown.map(item=>circle(1,1,left+largest/2,-item.y,item.size/2,color)),
  annotations:[text(1,1,left,-(offset+line/2),title.text),
   ...shown.map(item=>text(1,1,left+largest+8,-item.y,item.label))]};
}

function acrossChart(items,title,{font,color,width,height,margin,below}){
 const available=width-margin.l-margin.r,line=font*1.4;
 const rows=[{x:title.width+16,height:line,items:[]}];
 for(const item of items){
  const need=item.size+GAP+item.width;
  let row=rows.at(-1);
  if(row.x+need>available&&(row.items.length||rows.length===1&&row.x>0)){row={x:0,height:line,items:[]};rows.push(row);}
  row.items.push({...item,x:row.x});row.x+=need+16;row.height=Math.max(row.height,item.size);
 }
 const kept=[];
 let total=8;
 for(const row of rows){
  if(total+row.height+GAP>height*.3)break;
  kept.push(row);total+=row.height+GAP;
 }
 const anchor=below?0:1,start=below?-margin.b:total;
 const shapes=[],annotations=[];
 let top=start;
 for(const [index,row] of kept.entries()){
  const y=top-row.height/2;
  if(!index)annotations.push(text(0,anchor,0,y,title.text));
  for(const item of row.items){
   shapes.push(circle(0,anchor,item.x+item.size/2,y,item.size/2,color));
   annotations.push(text(0,anchor,item.x+item.size+GAP,y,item.label));
  }
  top-=row.height+GAP;
 }
 const count=shapes.length;
 return {count,fits:count===items.length,margin:{...margin,[below?'b':'t']:margin[below?'b':'t']+Math.ceil(total)},shapes,annotations,above:!below};
}

/**
 * The bubble size key. A Plotly legend draws every symbol at 16 px or less, so the key is drawn
 * with pixel-sized circles that match the bubbles in the chart.
 */
export function fusionSizeKey(scatter,options,template,escape,{width,height,margin,legendCount,secondary=false}){
 const {settings,sizes}=scatter.fusion??{};
 if(!sizes||!fusionHasBubbles(settings)||settings.sizeKey?.visible===false||adaptiveFormat(options).legend==='hide')return null;
 const key=settings.sizeKey??{},font=template.layout.font.size??12,color=template.layout.font.color;
 const measure=label=>Math.ceil([...label].length*font*.6);
 const all=key.values??niceSizeValues(sizes.max,key.count);
 const values=all.filter(value=>bubbleDiameter(value,sizes,settings)<=settings.maxSize*MAX_GROWTH);
 const items=values.map(value=>{
  const label=formatBubbleSize(value,key);
  return {size:bubbleDiameter(value,sizes,settings),label:escape(label),width:measure(label)};
 });
 const heading=key.title||sizes.label,title={text:escape(heading),width:measure(heading)};
 const legend=showChartLegend(options,legendCount)?legendPosition(options,width,legendCount):null;
 // Plotly legend rows are the text height, at least 16 px, plus 3 px.
 const offset=legend==='right'?legendCount*(Math.max(16,font*1.3)+3)+(options.legendTitle?font*1.2*1.3+6:0)+16:0;
 const space={font,color,width,height,margin,offset,below:legend==='top'};
 // A second Y axis or a color scale already uses the right side.
 const taken=secondary||fusionAggregate(settings);
 const beside=taken?null:besideChart(items,title,space);
 const across=()=>acrossChart(items,title,space);
 let placed;
 if(key.position==='right'&&beside)placed=beside;
 else if(key.position==='top'||!beside)placed=across();
 else if(beside.fits)placed=beside;
 else{const other=across();placed=beside.cramped||other.count>=beside.count?other:beside;}
 const missing=all.length-values.length,cut=items.length-placed.count;
 return {...placed,note:[
  missing?missing+' size key '+(missing===1?'value is':'values are')+' too far above the largest '+sizes.label+' to draw.':'',
  cut?'Make the chart larger to show '+cut+' more size key '+(cut===1?'value.':'values.'):'',
 ].filter(Boolean).join(' ')};
}

/** Adds the key to a layout. `base` holds the margin, shapes and annotations without a key. */
export function applyFusionSizeKey(layout,base,key,height){
 layout.margin=key?.margin??base.margin;
 layout.shapes=[...base.shapes,...(key?.shapes??[])];
 layout.annotations=[...base.annotations,...(key?.annotations??[])];
 // Plotly centers a title in the top margin, where the key now is.
 if(layout.title?.text)layout.title={text:layout.title.text,...(key?.above?{y:1-24/height,yanchor:'middle'}:{})};
}
