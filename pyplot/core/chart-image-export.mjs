import {legendEntries as orderLegendEntries} from './adaptive-chart-format.mjs';

const ns='http://www.w3.org/2000/svg';
const legendSelector='.legend,.colorbar,[data-chart-legend]';
const maxPixels=24_000_000;

export function hasImageOptions(settings){
 return Object.keys(settings).some(key=>key.startsWith('export'));
}

export function imageDimensions(width,height,settings,raster){
 const w=settings.exportWidth,h=settings.exportHeight,scale=raster?settings.exportScale??1:1;
 const result={width:Math.round((w??(h?h*width/height:width))*scale),
  height:Math.round((h??(w?w*height/width:height))*scale)};
 if(result.width<1||result.height<1||result.width>8192||result.height>8192||result.width*result.height>maxPixels)
  throw new Error('Choose smaller export dimensions or a lower resolution.');
 return result;
}

function svgElement(document,name,attributes){
 const element=document.createElementNS(ns,name);
 for(const [key,value] of Object.entries(attributes))element.setAttribute(key,String(value));
 return element;
}

export function svgDataUrl(document,svg){
 return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new document.defaultView.XMLSerializer().serializeToString(svg));
}

export function addSvgSeriesKey(document,svg,entries){
 const description=svgElement(document,'metadata',{'data-chart-series':''});
 description.textContent=JSON.stringify(entries);svg.append(description);
}

export function chartLegendEntries(host){
 const entries=new Map();
 for(const plot of host.querySelectorAll('.js-plotly-plot')){
  for(const trace of plot.data??[]){
   if(trace.showlegend===false||!trace.name||!trace.x?.length)continue;
   const color=trace.marker?.color??trace.line?.color??'#35648a';
   const name=trace.name.replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&');
   if(!entries.has(name))entries.set(name,typeof color==='string'?color:'#35648a');
  }
 }
 for(const node of host.querySelectorAll('[data-chart-series]')){
  for(const [name,color] of JSON.parse(node.textContent))if(!entries.has(name))entries.set(name,color);
 }
 return [...entries];
}

async function parseChart(document,url){
 const view=document.defaultView;
 const raw=await view.fetch(url).then(response=>response.text());
 const svg=new view.DOMParser().parseFromString(raw,'image/svg+xml').documentElement;
 if(svg.namespaceURI!==ns||svg.localName!=='svg')throw new Error('This renderer could not produce a scalable chart image.');
 return svg;
}

async function editLayers(document,svg,settings,{keepColorScale=false}={}){
 if(settings.exportLegend==='hide')svg.querySelectorAll(keepColorScale?'.legend,[data-chart-legend]':legendSelector).forEach(node=>node.remove());
 if(settings.exportBackground){
  const fill=settings.exportBackground==='transparent'?'none':'#ffffff';
  svg.style.background='none';
  for(const node of svg.querySelectorAll(':scope > rect:first-child,.bglayer rect.bg,rect[data-chart-paper]')){
   node.removeAttribute('style');node.setAttribute('fill',fill);
  }
 }
 // Composite plots embed each renderer's own SVG.
 for(const image of svg.querySelectorAll('image')){
  const url=image.getAttribute('href');
  if(!url?.startsWith('data:image/svg+xml'))continue;
  const child=await parseChart(document,url);
  await editLayers(document,child,settings,{keepColorScale});
  image.setAttribute('href',svgDataUrl(document,child));
 }
}

function dimensions(svg){
 const [, ,viewWidth,viewHeight]=svg.getAttribute('viewBox')?.trim().split(/[ ,]+/u).map(Number)??[];
 return {width:parseFloat(svg.getAttribute('width'))||viewWidth||640,
  height:parseFloat(svg.getAttribute('height'))||viewHeight||400};
}

export function renderSvgImage(document,source,format,width,height,background){
 if(format==='svg')return Promise.resolve(source);
 const canvas=document.createElement('canvas');
 canvas.width=width;canvas.height=height;
 const context=canvas.getContext('2d');
 if(!context)throw new Error('The image canvas is unavailable.');
 return new Promise((resolve,reject)=>{
  const image=new document.defaultView.Image();
  image.onerror=()=>reject(new Error('The browser could not render the chart image.'));
  image.onload=()=>{
   try{
    if(format==='jpeg'||background==='white'){context.fillStyle='#ffffff';context.fillRect(0,0,width,height);}
    context.drawImage(image,0,0,width,height);
    const url=canvas.toDataURL(format==='jpeg'?'image/jpeg':'image/png');
    if(url==='data:,')throw new Error('Choose smaller export dimensions or a lower resolution.');
    resolve(url);
   }catch(error){reject(error);}
  };
  image.src=source;
 });
}

export async function customizeChartImage(document,source,format,settings,summary=[],entries=[],{keepColorScale=false,legendTitle}={}){
 const chart=await parseChart(document,source);
 if(settings.exportLegend||settings.exportBackground)await editLayers(document,chart,settings);
 const {width,height}=dimensions(chart),logicalWidth=Math.max(width,summary.length?600:0);
 const maxChars=Math.max(50,Math.floor((logicalWidth-36)/7));
 const lines=summary.flatMap(line=>{
  const text=String(line).replace(/\s+/gu,' ').trim();
  return text.match(new RegExp('.{1,'+maxChars+'}(?:\\s|$)|.{1,'+maxChars+'}','gu'))??[];
 });
 const displayed=lines.slice(0,100);
 if(lines.length>100)displayed.push('Additional rows are available in the data export.');
 const legendEntries=settings.exportLegend==='include'?orderLegendEntries(entries,([label])=>label,settings.legendOrder):[];
 if(legendEntries.length)await editLayers(document,chart,{exportLegend:'hide'},{keepColorScale});
 const legendColumns=Math.max(1,Math.floor(logicalWidth/165));
 const legendTitleHeight=legendEntries.length&&legendTitle?20:0;
 const legendHeight=legendEntries.length?18+legendTitleHeight+Math.ceil(legendEntries.length/legendColumns)*20:0;
 const logicalHeight=height+legendHeight+(displayed.length?44+displayed.length*19:0);
 const output=imageDimensions(logicalWidth,logicalHeight,settings,format!=='svg');
 const svg=svgElement(document,'svg',{...output,viewBox:'0 0 '+logicalWidth+' '+logicalHeight});
 if(settings.exportBackground==='white')svg.append(svgElement(document,'rect',{width:logicalWidth,height:logicalHeight,fill:'#ffffff'}));
 const fitted=document.importNode(chart,true);
 fitted.setAttribute('width',width);fitted.setAttribute('height',height);
 fitted.setAttribute('x',(logicalWidth-width)/2);svg.append(fitted);
 if(legendEntries.length){
  const key=svgElement(document,'g',{'data-chart-legend':''});svg.append(key);
  if(legendTitleHeight){
   const heading=svgElement(document,'text',{x:18,y:height+17,fill:'#17263d','font-family':'sans-serif','font-size':12,'font-weight':'bold'});
   heading.textContent=legendTitle;
   key.append(heading);
  }
  for(const [index,[label,color]] of legendEntries.entries()){
   const x=18+(index%legendColumns)*((logicalWidth-36)/legendColumns),y=height+17+legendTitleHeight+Math.floor(index/legendColumns)*20;
   const marker=svgElement(document,'rect',{x,y:y-9,width:12,height:12,fill:color});
   const title=svgElement(document,'text',{x:x+18,y,fill:'#17263d','font-family':'sans-serif','font-size':12});
   const limit=Math.max(10,Math.floor(((logicalWidth-36)/legendColumns-24)/7));
   title.textContent=label.length>limit?label.slice(0,limit-1)+'…':label;
   key.append(marker,title);
  }
 }
 if(displayed.length){
  const append=(text,y,heading=false)=>{
   const node=svgElement(document,'text',{x:18,y,fill:'#17263d','font-family':'sans-serif','font-size':heading?16:12,
    'font-weight':heading?'bold':'normal'});
   node.textContent=text;svg.append(node);
  };
  append('Data summary',height+legendHeight+26,true);
  displayed.forEach((text,i)=>append(text,height+legendHeight+47+i*19));
 }
 return renderSvgImage(document,svgDataUrl(document,svg),format,output.width,output.height,settings.exportBackground);
}

export function groupChartSvg(document,grid,panels,urls){
 const region=grid.getBoundingClientRect();
 const width=Math.ceil(region.width),height=Math.ceil(region.height);
 const svg=svgElement(document,'svg',{width,height,viewBox:'0 0 '+width+' '+height});
 for(const [index,panel] of panels.entries()){
  const rect=panel.getBoundingClientRect();
  const title=svgElement(document,'text',{x:rect.left-region.left+8,y:rect.top-region.top+18,'font-size':14,'font-family':'sans-serif'});
  title.textContent=panel.querySelector('h4 button')?.textContent??'';svg.append(title);
  const frame=panel.querySelector('[data-pp-chart-frame]');
  const bounds=frame?.getBoundingClientRect()??rect;
  svg.append(svgElement(document,'image',{href:urls[index],x:bounds.left-region.left,y:bounds.top-region.top,
   width:bounds.width,height:bounds.height}));
 }
 return {url:svgDataUrl(document,svg),width,height};
}
