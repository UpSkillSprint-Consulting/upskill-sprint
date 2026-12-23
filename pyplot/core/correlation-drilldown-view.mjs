export function createCorrelationDrillDown(document,host,{readPair,loadRenderer,template,jumpToRow}){
  const el=(tag,text)=>{const node=document.createElement(tag);if(text)node.textContent=text;return node;};
  const section=el('section'),title=el('h4'),plot=el('div'),message=el('p');
  const row=el('select'),label=el('label','Source row '),jump=el('button','Go to worksheet row'),close=el('button','Close pair scatterplot');
  row.setAttribute('aria-label','Source row');
  message.setAttribute('role','status');
  jump.type=close.type='button';
  label.append(row);
  section.className='pp-correlation-drilldown';
  section.append(title,close,message,plot,label,jump);
  section.hidden=true;
  host.append(section);
  let task,renderer,pairSource;
  function clear(){
    task?.abort();task=null;
    if(renderer&&plot.firstElementChild)renderer.purge(plot.firstElementChild);
    plot.replaceChildren();
    label.hidden=jump.hidden=true;
  }
  close.addEventListener('click',()=>{clear();section.hidden=true;});
  jump.addEventListener('click',()=>jumpToRow?.(pairSource,Number(row.value)));
  async function show(pair){
    clear();
    const controller=new AbortController();task=controller;
    section.hidden=false;
    title.textContent='Pair scatterplot';
    section.scrollIntoView({block:'nearest'});
    message.textContent='Reading the eligible rows from the pinned worksheet…';
    try{
      const data=await readPair(pair,controller.signal);
      if(task!==controller)return;
      const {xLabel,yLabel,n,cohort,points}=data;
      pairSource=pair.j;
      title.textContent=yLabel+' vs. '+xLabel+' · '+cohort;
      message.textContent=n+' eligible worksheet rows.'+(points.length<n?' Showing '+points.length+' sampled observations.':'');
      if(!points.length)return;
      const library=await loadRenderer();
      if(task!==controller)return;
      renderer=library;
      // Render each request in its own surface so a rapid new selection cannot revive a stale scatterplot.
      const surface=el('div');
      plot.replaceChildren(surface);
      const escape=text=>String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
      await renderer.newPlot(surface,[{
        type:'scatter',mode:'markers',x:points.map(point=>point.x),y:points.map(point=>point.y),
        customdata:points.map(point=>point.row),hovertemplate:'%{x}, %{y}<br>Worksheet row %{customdata}<extra></extra>',
      }],{template,height:330,margin:{l:56,r:20,t:20,b:66},xaxis:{title:{text:escape(xLabel)}},yaxis:{title:{text:escape(yLabel)}}},
      {displaylogo:false,responsive:true});
      if(task!==controller){renderer.purge(surface);return;}
      row.replaceChildren(...points.map(point=>new document.defaultView.Option(String(point.row),String(point.row))));
      surface.on('plotly_click',event=>{
        const selected=event.points?.[0]?.customdata;
        if(Number.isInteger(selected))row.value=String(selected);
      });
      label.hidden=jump.hidden=!jumpToRow;
    }catch(error){
      if(task===controller)message.textContent=error.message;
    }
  }
  return {show,dispose(){clear();section.remove();}};
}
