import {createResultChartView} from './result-chart-view.mjs';

export function createHistogramPanelView({document,host,selectGroup}){
 const charts=[];
 let grid;
 const panels=new Map();
 return {
  show(series,graph,view,onError){
   const highest=Math.max(0,...series.flatMap(group=>group.points.map(point=>point.count)));
   const yRange=view.sharedAxis?[0,highest>0?highest*1.08:1]:null;
   const visible=view.mode==='single'?series.filter(item=>item.key===view.selected):series;
   grid=document.createElement('div');
   grid.className='pp-histogram-panel-grid';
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
    panel.addEventListener('click',event=>{if(!event.target.closest('button'))selectGroup(group.key,true);});
    panels.set(group.key,{panel,select,badge});
    heading.append(select,badge);panel.append(heading);grid.append(panel);
    if(!group.included){
     const note=document.createElement('p');
     note.textContent='No eligible measurements in this group.';panel.append(note);
     continue;
    }
    const chart=createResultChartView({document,host:panel});
    charts.push(chart);
    chart.show([group],{...graph,title:group.title??'',legend:false},onError,undefined,yRange);
   }
  },
  select(key){
   for(const [id,{panel,select,badge}] of panels){
    const selected=id===key;
    panel.dataset.selected=String(selected);
    select.setAttribute('aria-pressed',String(selected));
    badge.hidden=!selected;
   }
  },
  focus(key){panels.get(key)?.select.focus({preventScroll:true});},
  clear(){
   for(const chart of charts.splice(0))chart.clear();
   panels.clear();grid?.remove();grid=null;
  },
 };
}
