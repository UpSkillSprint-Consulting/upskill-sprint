import {sizeChartGrid} from './chart-sizing.mjs';
import {adaptiveFormat} from './adaptive-chart-format.mjs';

const panels=Object.freeze([
 {title:'Scatter',fit:false,marginals:false},
 {title:'Fitted scatter',fit:true,marginals:false},
 {title:'Fitted scatter with marginals',fit:true,marginals:true},
]);

function composeImages(document,images,format,geometry){
 const captionHeight=34;
 const width=Math.max(images[0].width,images[1].width);
 const topHeight=Math.max(images[0].height,images[1].height);
 const totalWidth=geometry?.width??width*2, height=geometry?.height??topHeight+images[2].height+2*captionHeight;
 const positions=geometry?.positions??[[0,captionHeight],[width,captionHeight],[(totalWidth-images[2].width)/2,topHeight+2*captionHeight]];
 const captions=positions.map(([x,y],i)=>[x+images[i].width/2,y-10,panels[i].title]);
 if(format==='svg'){
  const content=images.map(({src,width,height},i)=>
   '<image x="'+positions[i][0]+'" y="'+positions[i][1]+'" width="'+width+'" height="'+height+'" href="'+
   src.replaceAll('&','&amp;').replaceAll('"','&quot;')+'"/>').join('');
  const labels=captions.map(([x,y,title])=>'<text x="'+x+'" y="'+y+
   '" text-anchor="middle" font-family="sans-serif" font-weight="bold" font-size="18">'+title+'</text>').join('');
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+totalWidth+'" height="'+height+'">'+
   '<rect width="100%" height="100%" fill="white"/>'+content+labels+'</svg>';
  return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
 }
 const canvas=document.createElement('canvas');canvas.width=totalWidth;canvas.height=height;
 const context=canvas.getContext('2d');
 if(!context)throw new Error('The browser could not prepare the combined chart image.');
 context.fillStyle='white';context.fillRect(0,0,totalWidth,height);
 images.forEach((image,index)=>context.drawImage(image,...positions[index]));
 context.font='bold 18px sans-serif';context.textAlign='center';context.fillStyle='#17263d';
 for(const [x,y,title] of captions)context.fillText(title,x,y);
 const url=canvas.toDataURL('image/'+format);
 if(url==='data:,')throw new Error('The combined chart image is too large.');
 return url;
}

export function createScatterTrioView({document,host,scatter,options,ranges,onError,onReady,createChart}){
 const grid=document.createElement('div');
 grid.className='pp-scatter-trio';
 const charts=[];
 let current=true,ready=0;
 host.append(grid);
 for(const panel of panels){
  const section=document.createElement('section'),heading=document.createElement('h4');
  heading.textContent=panel.title;
  section.setAttribute('aria-label',panel.title);
  section.append(heading);grid.append(section);
  const chart=createChart(section);charts.push(chart);
  const formatting=panel.fit&&options.formatting?{...options.formatting,presentation:undefined}:options.formatting;
  chart.show([{...scatter,scatterTrio:false,pointLimit:Math.max(1,Math.floor(scatter.pointLimit/3)),
   frames:panel.fit?undefined:scatter.frames,
   fits:panel.fit?scatter.fits:undefined,
   marginals:panel.marginals?scatter.marginals:undefined,outerMarginals:panel.marginals?scatter.outerMarginals:undefined}],
   {...options,formatting},onError,()=>{if(current&&++ready===panels.length)onReady?.();},ranges);
 }
 const stopSizing=sizeChartGrid(grid,adaptiveFormat(options));
 return {
  dispose(){current=false;stopSizing();for(const chart of charts)chart.clear();grid.remove();},
  async image(format){
   const urls=await Promise.all(charts.map(chart=>chart.image(format)));
   const images=await Promise.all(urls.map(src=>new Promise((resolve,reject)=>{
    const image=new document.defaultView.Image();
    image.onload=()=>resolve(image);
    image.onerror=()=>reject(new Error('A scatterplot panel could not be exported.'));
    image.src=src;
   })));
   if(!current)throw new Error('The plotted result changed.');
   const geometry=grid.closest('.pp-chart-canvas[data-pp-sized]')?(()=>{
    const region=grid.getBoundingClientRect();
    const positions=[...grid.querySelectorAll('.pp-result-plot')].map(plot=>{
     const bounds=plot.getBoundingClientRect();return [bounds.left-region.left,bounds.top-region.top];
    });
    return {width:Math.round(region.width),height:Math.round(region.height),positions};
   })():null;
   return composeImages(document,images,format,geometry);
  },
 };
}
