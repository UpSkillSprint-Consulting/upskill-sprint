import {defaultTimeAxis,formatScatterX,parseScatterTimeBound} from './scatter-axes.mjs';
import {isScatterDate} from './scatter-design.mjs';
import {parseIsoTime} from './temporal.mjs';

export function createScatterAxesView(document,field,axes,x,y,equal){
 const second=field('Secondary Y measurement','secondaryY','',[],axes);
 const panel=document.createElement('details'),summary=document.createElement('summary');
 summary.textContent='Time axis';panel.append(summary);
 const weekends=field('Hide weekends','timeWeekends','checkbox',null,panel);
 const startHour=field('Hide hours from (UTC)','timeHoursStart','time',null,panel);
 const endHour=field('Hide hours until (UTC)','timeHoursEnd','time',null,panel);
 const dates=field('Dates to hide (YYYY-MM-DD, comma-separated)','timeDates','text',null,panel);
 dates.maxLength=560;
 const slider=field('Show range slider','timeSlider','checkbox',null,panel);
 const start=field('Visible range start (UTC)','timeStart','text',null,panel);
 const end=field('Visible range end (UTC)','timeEnd','text',null,panel);
 start.placeholder=end.placeholder='YYYY-MM-DD or ISO datetime';
 let horizontal=[],numeric=[],visible=false;
 const timeColumn=()=>horizontal.find(column=>column.id===x.value&&isScatterDate(column));
 const dateX=()=>Boolean(timeColumn());
 function sync(){
  const temporal=visible&&dateX();
  panel.hidden=!temporal;
  for(const field of [weekends,startHour,endHour,dates,slider,start,end])field.disabled=!temporal;
  const hours=temporal&&timeColumn().type==='datetime';
  for(const field of [startHour,endHour])field.parentElement.hidden=field.disabled=!hours;
  equal.disabled=temporal;
  const value=second.value,Option=document.defaultView.Option;
  const available=numeric.filter(column=>column.id!==x.value&&column.id!==y.value);
  second.replaceChildren(new Option('None',''),...available.map(column=>new Option(
   column.name+(column.unit?' ('+column.unit+')':''),column.id)));
  second.value=available.some(column=>column.id===value)?value:'';
  second.parentElement.hidden=!visible;
  second.disabled=!visible;
 }
 x.addEventListener('change',sync);y.addEventListener('change',sync);
 const clock=hour=>{
  const minutes=Math.round(hour*60);
  return String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');
 };
 return {
  panel,
  load(scatter,data,options,settings){
   visible=scatter;
   horizontal=data?.xColumns??[];numeric=data?.columns??[];
   sync();second.value=options?.secondaryYColumnId??'';
   const config=settings??defaultTimeAxis();
   weekends.checked=config.weekends;
   slider.checked=config.slider;
   dates.value=config.dates.join(', ');
   startHour.value=config.offHours?clock(config.offHours[0]):'';
   endHour.value=config.offHours?clock(config.offHours[1]):'';
   start.value=config.range?formatScatterX(config.range[0],'datetime'):'';
   end.value=config.range?formatScatterX(config.range[1],'datetime'):'';
  },
  requestOptions(){
   return {...(dateX()?{dateX:true}:{}),...(second.value?{secondaryYColumnId:second.value}:{})};
  },
  formatting(){
   if(!dateX())return {};
   let offHours=null;
   if(!startHour.disabled&&(startHour.value||endHour.value)){
    try{offHours=[parseIsoTime(startHour.value)/3600000,parseIsoTime(endHour.value)/3600000];}
    catch{throw new Error('Enter both UTC times for the hidden hours.');}
   }
   return {timeAxis:{weekends:weekends.checked,offHours,dates:dates.value.split(',').map(date=>date.trim()).filter(Boolean),
    slider:slider.checked,range:start.value||end.value?[parseScatterTimeBound(start.value),parseScatterTimeBound(end.value)]:null}};
  },
 };
}
