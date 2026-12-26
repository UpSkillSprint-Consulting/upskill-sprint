const families=[
 ['medianRuns','Runs about the median','Clustering','Mixtures'],
 ['directionRuns','Runs up or down','Trends','Oscillation'],
];

export const runPointColumns=[
 ['Measurement','text'],['Stream','text'],['Stage','text'],['Subgroup','text'],['Position','number'],['Stamp','text'],
 ['Subgroup size','number'],['Subgroup statistic','text'],['Plotted value','number'],['Median center line','number'],['Worksheet rows','text'],
];
export const runSummaryColumns=[
 ['Measurement','text'],['Stream','text'],['Stage','text'],['Stage start row','number'],['Median','number'],
 ['Run family','text'],['Observed runs','number'],['Expected runs','number'],['Longest run','number'],
 ['Pattern','text'],['Approximate p-value','number'],['Significance level','number'],['Evidence','text'],
];

const evidence=(p,alpha,degenerate)=>p===null?'Unavailable':degenerate?'No variation':p<=alpha?'Detected':'No evidence';

export function* runChartRows(data,report){
 const {statistic,alpha}=data.request.options;
 for(const panel of data.result.panels)for(const stage of panel.stages){
  if(report){
   for(const [key,family,low,high] of families){
    const {observed,expected,longest,lower,upper,degenerate}=stage.randomness[key];
    for(const [name,p] of [[low,lower],[high,upper]])
     yield [panel.measurement,panel.group,stage.label,stage.startRow,stage.i.center,
      family,observed,expected,longest,name,p,alpha,evidence(p,alpha,degenerate)];
   }
  }else for(const point of stage.points){
   yield [panel.measurement,panel.group,stage.label,point.subgroup,point.position,point.stamp,
    point.n,statistic,point.value,stage.i.center,[...new Set(point.members.map(member=>member.row))].join(' ')];
  }
 }
}

export function renderRunChartReport(document,panel,options,selectRun){
 const node=(tag,text)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;return el;};
 const report=node('section');
 report.setAttribute('aria-label','Randomness tests');
 report.append(node('h4','Randomness tests'),node('p','Significance level '+options.alpha+'. Each test compares the observed sequence with a random sequence.'));
 for(const [index,stage] of panel.stages.entries()){
  const section=node('details');
  section.open=panel.stages.length===1;
  section.append(node('summary',stage.label+' · row '+stage.startRow));
  const stats=node('table'),heading=stats.createTHead().insertRow(),body=stats.createTBody();
  for(const header of ['Test','Observed runs','Expected runs','Longest run','Approx. p-value','Evidence'])
   heading.append(node('th',header));
  const random=stage.randomness;
  for(const [key,family,low,high] of families){
   const {observed,expected,longest,lower,upper,degenerate}=random[key];
   for(const [name,p] of [[low,lower],[high,upper]]){
    const row=body.insertRow();
    [name,observed,expected===null?'Unavailable':expected.toFixed(2),longest,p===null?'Unavailable':p<.001?'<0.001':p.toFixed(3),
     p===null?'Insufficient observations':evidence(p,options.alpha,degenerate)].forEach(value=>row.append(node('td',value)));
   }
   const positions=random.observedPositions,runs=random[key].runs;
   const name=family+' · '+stage.label+' · row '+stage.startRow;
   const inspect=id=>{
    const run=runs[id];
    if(run)selectRun(index,positions.slice(run.start,run.end+1));
   };
   if(runs.length>100){
    const input=node('input'),button=node('button','Inspect run');
    Object.assign(input,{type:'number',min:1,max:runs.length,step:1,value:1});
    input.setAttribute('aria-label',name);
    button.type='button';
    button.addEventListener('click',()=>{if(input.reportValidity())inspect(input.valueAsNumber-1);});
    const label=node('label',family+' (run 1–'+runs.length+') ');
    label.append(input);section.append(label,button);
    continue;
   }
   const select=node('select');
   select.setAttribute('aria-label',name);
   select.append(new document.defaultView.Option('Select a run to inspect',''));
   for(const [id,{type,start,end}] of runs.entries()){
    const label=type+' · '+positions[start]+(end===start?'':'–'+positions[end]);
    select.append(new document.defaultView.Option(label,id));
   }
   select.disabled=!runs.length;
   select.addEventListener('change',()=>{
    if(select.value==='')return;
    inspect(Number(select.value));
   });
   const label=node('label',family+' ');
   label.append(select);
   section.append(label);
  }
  section.append(stats);
  if(random.ties)section.append(node('p',random.ties+' equal adjacent values count in the down direction.'));
  if(random.missing)section.append(node('p',random.missing+' missing '+(random.missing===1?'subgroup':'subgroups')+
   ' excluded from the sample size.'+(random.interiorGaps?' Interior gaps count in the down direction.':'')));
  if(random.medianRuns.degenerate)section.append(node('p','All plotted values are on the median. The median-side test has no variation.'));
  report.append(section);
 }
 return report;
}
