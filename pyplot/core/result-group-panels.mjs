import {histogramAppearanceFor} from './histogram-appearance.mjs';
import {histogramFit} from './histogram-group-fit.mjs';
import {createResultChartView} from './result-chart-view.mjs';
import {sizeChartGrid} from './chart-sizing.mjs';

export function createGroupPanelView({document,host,selectGroup,openGroup}){
 const charts=[];
 let grid,stopSizing;
 const panels=new Map();
 return {
  show(series,graph,view,onError,ranges={},onReady){
   const scatter=Boolean(series[0]?.alignment);
   if(!scatter&&view.sharedAxis){
    const highest=Math.max(0,...series.flatMap(group=>{
     const {layers}=histogramAppearanceFor(group,graph);
     return [...(layers==='fit'?[]:group.points.map(point=>point.count)),
      ...(layers==='bars'?[]:histogramFit(group,group.points,group.histogram?.scale)?.values??[])];
    }));
    ranges={y:[0,highest>0?highest*1.08:1]};
   }
   const visible=view.mode==='single'?series.filter(item=>item.key===view.selected):series;
   grid=document.createElement('div');
   grid.className='pp-histogram-panel-grid'+(scatter?' pp-scatter-panel-grid':'');
   grid.style.setProperty('--pp-histogram-columns',String(view.mode==='single'?1:view.columns));
   if(graph.title){
    const title=document.createElement('h4');
    title.className='pp-histogram-grid-title';
    title.textContent=graph.title;
    grid.append(title);
   }
   host.append(grid);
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
     if(view.mode==='grid'&&!event.target.closest('button,input,select,a,label'))openGroup(group.key);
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
    charts.push(chart);
    chart.show([group],{...graph,title:group.title??'',legend:false},onError,view.mode==='single'?onReady:undefined,view.sharedAxis?ranges:group.ranges??{});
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
  image(format){return charts[0]?.image(format);},
  focus(key){panels.get(key)?.select.focus({preventScroll:true});},
  clear(){
   stopSizing?.();stopSizing=null;
   for(const chart of charts.splice(0))chart.clear();
   panels.clear();grid?.remove();grid=null;
  },
 };
}
