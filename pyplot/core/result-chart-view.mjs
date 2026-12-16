import {createPlotlyThemeTemplate} from './plotly-theme-adapter.mjs';
import {loadPlotly} from './plotly-renderer.mjs';

const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export function resultSeries(data){
  const histogram=data?.result?.histogram;
  if(histogram)return histogram.bins.length?[{name:'Histogram',points:histogram.bins.map(bin=>({
    label:String(bin.lower)+' to '+String(bin.upper),count:bin.count,
  }))}]:[];
  const series=[];
  for(const column of data?.columns??[]){
    const profile=column.profile, histogram=profile?.histogram?.bins;
    const points=histogram?.length ? histogram.map(bin=>({label:String(bin.lower)+' to '+String(bin.upper),count:bin.count})) :
      profile?.frequencies?.map(row=>({label:String(row.value)+(row.truncated?' …':''),count:row.count}));
    if(points?.length)series.push({name:column.name,points});
  }
  return series;
}

export function createResultChartView({document,host,loadRenderer=()=>loadPlotly(document)}){
  let dispose=()=>{};
  return Object.freeze({
    clear(){dispose();},
    show(series,options,onError){
      dispose();
      if(!series.length)return;
      const plot=document.createElement('div');
      plot.className='pp-result-plot';
      plot.setAttribute('aria-hidden','true');
      plot.inert=true;
      host.append(plot);
      let active=true,renderer,observer,finished=false;
      dispose=()=>{
        if(!active)return;
        active=false;observer?.disconnect();plot.remove();
        if(finished)renderer?.purge(plot);
      };
      void Promise.resolve().then(loadRenderer).then(async loaded=>{
        if(!active)return;
        renderer=loaded;
        const template=createPlotlyThemeTemplate(options.presetId,options.overrides);
        const traces=series.map(({name,points},index)=>({
          type:'bar',name:escape(name),x:points.map(point=>escape(point.label)),
          y:points.map(point=>point.count),marker:{color:template.layout.colorway[index%template.layout.colorway.length],
            line:{width:options.overrides.lineWidth??0}},
        }));
        let width=plot.clientWidth,height=plot.clientHeight;
        await renderer.react(plot,traces,{template,width,height,barmode:'group',
          title:{text:escape(options.title)},showlegend:options.legend,
          margin:{l:56,r:22,b:62,t:options.title?48:16},
          xaxis:{title:{text:escape(options.horizontalLabel)},showgrid:options.grid,automargin:true,type:'category',fixedrange:true},
          yaxis:{title:{text:escape(options.verticalLabel||'Count')},showgrid:options.grid,automargin:true,fixedrange:true}},
          {staticPlot:true,displayModeBar:false});
        finished=true;
        if(!active){renderer.purge(plot);return;}
        const ResizeObserver=document.defaultView.ResizeObserver;
        if(ResizeObserver&&renderer.relayout){
          observer=new ResizeObserver(()=>{
            const nextWidth=plot.clientWidth,nextHeight=plot.clientHeight;
            if(!active||!nextWidth||!nextHeight||(nextWidth===width&&nextHeight===height))return;
            width=nextWidth;height=nextHeight;
            Promise.resolve(renderer.relayout(plot,{width,height})).catch(()=>{});
          });
          observer.observe(plot);
        }
      }).catch(()=>{
        renderer?.purge(plot);finished=false;plot.remove();
        if(active)onError();
      });
    },
  });
}
