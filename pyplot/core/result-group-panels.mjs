import {histogramAppearanceFor} from './histogram-appearance.mjs';
import {histogramAxes,histogramFit,histogramFitExtent} from './histogram-group-fit.mjs';
import {createResultChartView} from './result-chart-view.mjs';
import {sizeChartGrid} from './chart-sizing.mjs';
import {adaptiveFormat} from './adaptive-chart-format.mjs';
import {groupChartSvg,renderSvgImage} from './chart-image-export.mjs';

export function createGroupPanelView({document,host,selectGroup,openGroup}){
 const charts=[];
 let grid,stopSizing;
 const panels=new Map();
 return {
  show(series,graph,view,onError,ranges={},onReady,interactions={}){
   const scatter=Boolean(series[0]?.alignment);
   if(!scatter&&view.sharedAxis){
    const fits=[];
    let highestBar=0;
    const window=histogramAxes(graph.formatting,ranges,Boolean(series[0]?.boxHistogram)).measurement.range;
    for(const group of series){
      const {layers}=histogramAppearanceFor(group,graph);
      if(layers!=='fit')for(const point of group.points)highestBar=Math.max(highestBar,point.count);
      const fit=layers==='bars'?null:histogramFit(group,group.points,group.histogram?.scale,window);
      if(fit)fits.push(fit);
    }
    const fitExtent=histogramFitExtent(fits);
    const highest=Math.max(highestBar,fitExtent?.[1]??0);
    const padded=highest*1.08;
    ranges={...ranges,y:[0,highest>0?(Number.isFinite(padded)?padded:highest):1],fitExtent};
   }
   const visible=view.mode==='single'?series.filter(item=>item.key===view.selected):series;
   grid=document.createElement('div');
   grid.className='pp-histogram-panel-grid'+(scatter?' pp-scatter-panel-grid':'');
   const {panelColumns,panelGap,panelMinWidth}=adaptiveFormat(graph);
   grid.style.setProperty('--pp-histogram-columns',String(view.mode==='single'?1:panelColumns??view.columns));
   if(panelGap!==undefined)grid.style.setProperty('--pp-panel-gap',panelGap+'px');
   if(panelMinWidth!==undefined)grid.style.setProperty('--pp-panel-minimum',panelMinWidth+'px');
   if(graph.title){
    const title=document.createElement('h4');
    title.className='pp-histogram-grid-title';
    title.textContent=graph.title;
    grid.append(title);
   }
   host.append(grid);
   let remaining=visible.filter(group=>group.included).length;
   const ready=()=>{if(--remaining===0)onReady?.();};
   for(const group of visible){
    const panel=document.createElement('section'),heading=document.createElement('h4');
    const select=document.createElement('button'),badge=document.createElement('span');
    const selected=group.key===view.selected;
    panel.className='pp-histogram-panel';
    panel.dataset.selected=String(selected);
    select.type='button';select.textContent=group.label;
    select.setAttribute('aria-pressed',String(selected));
    badge.className='pp-histogram-selected';badge.textContent='Selected';badge.hidden=!selected;
    badge.setAttribute('aria-hidden','true');
    select.addEventListener('click',()=>selectGroup(group.key,true));
    panel.addEventListener('click',event=>{
     if(view.mode==='grid'&&!event.target.closest('button,input,select,a,label'+(group.fusion?',.js-plotly-plot,.pp-point-selection,details':'')))openGroup(group.key);
    });
    panels.set(group.key,{panel,select,badge});
    heading.append(select,badge);
    if(view.mode==='grid'){
     const open=document.createElement('button');
     open.type='button';open.textContent='Open';open.setAttribute('aria-label','Open '+group.label+' in Single group');
     open.addEventListener('click',()=>openGroup(group.key));heading.append(open);
    }
    panel.append(heading);grid.append(panel);
    if(!group.included){
     const note=document.createElement('p');
     note.textContent='No eligible measurements in this group.';panel.append(note);
     continue;
    }
    const unavailable=scatter?group.fits?.find(fit=>!fit.ok)?.reason:
      group.fit?.method==='normal'&&!group.normal?'Normal fit requires at least two distinct measurements.':null;
    if(unavailable){
     const note=document.createElement('p');note.className='pp-note';note.textContent=unavailable;panel.append(note);
    }
    const chart=createResultChartView({document,host:panel});
    charts.push({chart,panel});
    chart.show([group],{...graph,title:group.title??'',legend:false},onError,ready,{...(view.sharedAxis?ranges:group.ranges??{}),...interactions});
   }
   stopSizing=sizeChartGrid(grid);
  },
  select(key){
   for(const [id,{panel,select,badge}] of panels){
    const selected=id===key;
    panel.dataset.selected=String(selected);
    select.setAttribute('aria-pressed',String(selected));
    badge.hidden=!selected;
   }
  },
  fusionRows(selected){return charts.flatMap(({chart})=>chart.fusionRows(selected));},
  get active(){return Boolean(grid);},
  async image(format){
   const current=grid;
   if(charts.length===1)return charts[0].chart.image(format);
   if(!charts.length)throw new Error('Wait for the panels to finish rendering.');
   const entries=[...charts],urls=await Promise.all(entries.map(({chart})=>chart.image('svg')));
   if(current!==grid)throw new Error('The plotted result changed.');
   const {url,width,height}=groupChartSvg(document,current,entries.map(entry=>entry.panel),urls);
   return renderSvgImage(document,url,format,width,height,'white');
  },
  focus(key){panels.get(key)?.select.focus({preventScroll:true});},
  clear(){
   stopSizing?.();stopSizing=null;
   for(const {chart} of charts.splice(0))chart.clear();
   panels.clear();grid?.remove();grid=null;
  },
 };
}
