// The chart and the numbers of Distribution Shadowing. Both are made from the same solution, so they always agree.
import {direction,modelMoments,shiftModel,shadowBins,shadowPlaces,tailsOf} from './distribution-shadow.mjs';
import {probabilityQuantile} from './probability-distributions.mjs';

const text=value=>String(value).replace(/[&<>]/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;'})[char]);
const rgba=(hex,opacity)=>'rgba('+[1,3,5].map(offset=>Number.parseInt(hex.slice(offset,offset+2),16)).join(',')+','+opacity+')';
/** A share as a percentage that never shows a small tail as zero. */
export function percent(share,places=2){
 if(!Number.isFinite(share))return '—';
 const value=100*share,least=10**-places;
 return value>0&&value<least/2?'<'+least:String(Number(value.toFixed(places)));
}
/** The same with fixed decimals, for a column of numbers. */
export const percentCell=share=>{const shown=percent(share);return /^\d/.test(shown)?Number(shown).toFixed(2):shown;};
export const amount=(value,places)=>Number.isFinite(value)?value.toFixed(places):'Unavailable';
export const signed=(value,places)=>Number.isFinite(value)?(Number(value.toFixed(places))>0?'+':'')+Number(value.toFixed(places)).toFixed(places).replace('-','−'):'Unavailable';

/** `sample` is {points,n}. `solution` is null when no shift reaches the target. */
export function shadowSummary({model,sample,lower,upper,solution}){
 const {mean,sd}=modelMoments(model),{points,n}=sample,places=shadowPlaces(sd,2);
 let below=0,above=0,total=0;
 for(const x of points){total+=x;if(lower!==null&&x<lower)below++;if(upper!==null&&x>upper)above++;}
 const average=total/n,deviation=n>1?Math.sqrt(points.reduce((sum,x)=>sum+(x-average)**2,0)/(n-1)):NaN;
 const original=tailsOf(model,lower,upper),shadow=solution?.tails;
 const data={below:below/n,above:above/n,total:(below+above)/n,yield:1-(below+above)/n};
 const share=(key,limit)=>[data,original,shadow].map(item=>limit===null||!item?null:item[key]);
 const value=(name,items)=>({name,kind:'value',items}),part=(name,key,limit)=>({name,kind:'share',items:share(key,limit)});
 return {places,mean,sd,shift:solution?.shift??null,original,data,shadow:shadow??null,rows:[
  value('Mean',[average,mean,solution?mean+solution.shift:null]),
  value('Standard deviation',[deviation,sd,solution?sd:null]),
  part('Below LSL (%)','below',lower),part('Above USL (%)','above',upper),
  part('Total nonconformance (%)','total'),part('Process yield (%)','yield'),
 ]};
}

export function shadowFigure({model,sample,lower,upper,solution,name,look,colors,range,width,xaxis,yaxis}){
 const moved=solution?shiftModel(model,solution.shift):null,summary=shadowSummary({model,sample,lower,upper,solution}),{places,mean}=summary;
 const curves=[model,...(moved&&look.showShadow?[moved]:[])],{points}=sample;
 const ends=curves.flatMap(curve=>[Math.max(curve.low,probabilityQuantile(curve,.001)),Math.min(curve.high,probabilityQuantile(curve,.999))]);
 // A long tail must not squeeze the data into a corner. It may take as much room again as the data and the limits do.
 const kept=[points[0],points.at(-1),lower,upper].filter(x=>x!==null),span=Math.max(...kept)-Math.min(...kept)||1;
 let from=Math.max(Math.min(...ends),Math.min(...kept)-span),to=Math.min(Math.max(...ends),Math.max(...kept)+span);
 from=Math.min(from,...kept);to=Math.max(to,...kept);
 const pad=(to-from)*.03;from=range?.[0]??from-pad;to=range?.[1]??to+pad;
 if(!(from<to))throw new RangeError('Chart X minimum must be less than the maximum.');
 const line=curve=>{
  const marks=[lower,upper,curve.low,curve.high].filter(x=>x!==null&&Number.isFinite(x)&&x>=from&&x<=to);
  const x=[...new Set([...Array.from({length:501},(_,i)=>from+(to-from)*i/500),...marks])].sort((a,b)=>a-b);
  return {x,y:x.map(value=>{const y=curve.pdf(value);return Number.isFinite(y)?y:null;})};
 };
 const traces=[],hover='Value: %{x}<br>Probability density: %{y:.4~g}<extra>%{fullData.name}</extra>';
 if(look.showHistogram){
  const bins=shadowBins(points,look.bins);
  if(bins.length)traces.push({type:'bar',name:'Histogram',x:bins.map(bin=>(bin.lower+bin.upper)/2),y:bins.map(bin=>bin.density),width:bins.map(bin=>bin.upper-bin.lower),
   customdata:bins.map(bin=>[amount(bin.lower,places)+' to '+amount(bin.upper,places),bin.count]),hovertemplate:'%{customdata[0]}<br>Count: %{customdata[1]}<extra>Histogram</extra>',
   marker:{color:rgba(colors.histogram,.38),line:{color:rgba(colors.histogram,.75),width:1}}});
 }
 const original=line(model),shadow=moved&&look.showShadow?line(moved):null;
 const peak=Math.max(...[...(look.showOriginal?original.y:[]),...(shadow?.y??[]),...(traces[0]?.y??[])].filter(Number.isFinite),0)||1;
 if(shadow)traces.push({type:'scatter',mode:'lines',...shadow,fill:'tozeroy',fillcolor:rgba(colors.shadow,look.opacity),line:{width:0},showlegend:false,hoverinfo:'skip'});
 // The rejected part belongs to the curve that shows what is expected: the shadow, or the fit when there is none.
 const rejected=shadow??original;let first=true;
 for(const [limit,outside] of [[lower,x=>x<=lower],[upper,x=>x>=upper]]){
  if(limit===null)continue;
  const at=rejected.x.map((x,i)=>[x,rejected.y[i]]).filter(([x])=>outside(x));
  if(at.length<2)continue;
  traces.push({type:'scatter',mode:'lines',x:at.map(([x])=>x),y:at.map(([,y])=>y),fill:'tozeroy',fillcolor:rgba(colors.rejected,.45),line:{width:0},
   name:'Nonconforming',legendgroup:'nonconforming',showlegend:first,hoverinfo:'skip'});first=false;
 }
 const down=(x,label,color)=>({type:'scatter',mode:'lines',x:[x,x],y:[0,peak],name:label+' '+amount(x,places),line:{color,width:1.5,dash:'dot'},hovertemplate:label+': '+amount(x,places)+'<extra></extra>'});
 if(look.showOriginal){
  traces.push({type:'scatter',mode:'lines',...original,name:'Original fit ('+text(model.label)+')',line:{color:colors.original,width:look.originalWidth},hovertemplate:hover});
  if(Number.isFinite(mean))traces.push(down(mean,'Original mean',colors.original));
 }
 if(shadow){
  traces.push({type:'scatter',mode:'lines',...shadow,name:'Distribution shadow',line:{color:colors.shadow,width:look.width,dash:look.dash},hovertemplate:hover});
  if(Number.isFinite(mean))traces.push(down(mean+solution.shift,'Shifted mean',colors.shadow));
 }
 const shapes=[],annotations=[],narrow=width<520;
 for(const [limit,label,key,side] of [[lower,'LSL','below','right'],[upper,'USL','above','left']]){
  if(limit===null||limit<from||limit>to)continue;
  shapes.push({type:'line',xref:'x',yref:'y domain',x0:limit,x1:limit,y0:0,y1:1,line:{color:colors.limit,width:1.5,dash:'dash'}});
  // The two labels lean away from each other. One close to the side of the chart turns inwards.
  const place=(limit-from)/(to-from),room=(narrow?95:150)/width,anchor=side==='right'?(place<room?'left':'right'):(place>1-room?'right':'left');
  annotations.push({xref:'x',yref:'y domain',x:limit,y:1,yanchor:'bottom',xanchor:anchor,showarrow:false,align:anchor,font:{color:colors.limit},
   text:'<b>'+label+' '+text(String(Number(limit.toPrecision(12))))+'</b><br>Data '+percent(summary.data[key])+'%'+(narrow?'<br>':' · ')+(shadow?'Shadow ':'Fit ')+percent((shadow?summary.shadow:summary.original)[key])+'%'});
 }
 if(shadow&&look.showOriginal&&Number.isFinite(mean)&&Math.abs(solution.shift)>(to-from)*.004)
  annotations.push({xref:'x',yref:'y',axref:'x',ayref:'y',x:mean+solution.shift,ax:mean,y:peak*1.05,ay:peak*1.05,text:'',showarrow:true,arrowhead:2,arrowwidth:1.5,arrowcolor:colors.shadow});
 return {traces,summary,layout:{shapes,annotations,xaxis:{...xaxis,title:{text:text(name)},range:[from,to]},
  yaxis:{...yaxis,title:{text:'Probability density'},range:yaxis.range??[0,peak*1.1]}}};
}

/** The answer in one sentence, or why there is none. */
export function shadowMessage({summary,model,solution,solutions,minimum,tail,target,lower,upper}){
 const {places,mean}=summary,goal=percent(target,4)+'%',where={lower:'below the LSL',upper:'above the USL',combined:'outside the limits'}[tail];
 if(!solution)return 'No shift puts '+goal+' '+where+'. The smallest total this spread allows is '+percent(minimum.share,4)+'%'+
  (Number.isFinite(minimum.mean)?', with the mean at '+amount(minimum.mean,places):'')+'. Raise the target, widen the limits or reduce the variation.';
 const {shift,tails}=solution,how=Number(shift.toFixed(places))===0?'The process is already there':'Move the '+(Number.isFinite(mean)?'mean from '+amount(mean,places)+' to '+amount(mean+shift,places):'distribution')+' ('+signed(shift,places)+', '+direction(shift).toLowerCase()+')';
 return how+' for '+goal+' '+where+'. Expected: '+percent(tails.total)+'% nonconforming in total and '+percent(tails.yield)+'% yield.'+
  (solutions.length>1?' '+solutions.length+' shifts reach this target.':'')+
  (tail==='combined'&&(lower===null||upper===null)?' With one limit, the total is that one tail.':'')+
  (Number.isFinite(mean)?'':' '+model.label+' has no finite mean with these parameters, so only the shift is given.')+
  (Number.isFinite(model.low)&&model.low>=0&&model.low+shift<0?' The shifted curve starts below zero, so check that such values are possible.':'');
}
