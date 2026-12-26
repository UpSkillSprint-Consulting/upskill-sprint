import {groupLetters} from './anova-comparisons.mjs';
import {studentizedRange} from './anova-distributions.mjs';
import {BOX_PLOT,boxPlotColumns,computeBoxPlot,normalizeBoxPlotOptions} from './boxplot.mjs';
import {DataError} from './data-error.mjs';
import {amount,leveneTest,list,summarizeResiduals} from './one-way-anova.mjs';
import {studentCritical,studentTail} from './scatter-fit-intervals.mjs';
import {twoWayAnova} from './two-way-anova-model.mjs';
import {checkTestOptions,chooseMarks,moments,pText,testDecimals} from './two-sample-t.mjs';
import {checkFields} from './validation-policy.mjs';

export const TWO_WAY_ANOVA='two-way-anova';
export const TWO_WAY_ANOVA_NAME='Two-Way ANOVA';
export const TWO_WAY_DESIGNS=Object.freeze([['with','With replication (repeated values per combination)'],['without','Without replication (1 value per combination)']]);
export const TWO_WAY_METHODS=Object.freeze([
 ['tukey','Tukey'],['fisher','Fisher (individual error rate)'],['bonferroni','Bonferroni'],['sidak','Sidak'],['none','None'],
]);
export const TWO_WAY_TERMS=Object.freeze([['first','Levels of the first factor'],['second','Levels of the second factor'],['interaction','Combinations of both factors']]);
export const TWO_WAY_LINES=Object.freeze([['second','Second factor'],['first','First factor']]);
export const TWO_WAY_GRAPHS=Object.freeze([
 ['interaction','Interaction plot'],['effects','Main effects plot'],['differences','Interval plot for differences of means'],['points','Individual value plot'],['box','Boxplot'],
 ['probability','Normal probability plot of residuals'],['residuals','Histogram of residuals'],['fits','Residuals versus fits'],['order','Residuals versus order'],
]);
export const TWO_WAY_DEFAULT_GRAPHS=Object.freeze(['interaction','effects','differences']);
export const MAX_TWO_WAY_LEVELS=10;
/** More combinations than this would give hundreds of pairs. */
export const MAX_COMPARED_COMBINATIONS=20;
const MAX_POINTS=3000;

const code='INVALID_STATISTICAL_REQUEST';
const invalid=(message,errorCode=code)=>{throw new DataError(errorCode,message);};
const has=(choices,value)=>choices.some(([key])=>key===value);
export const methodName=key=>({tukey:'Tukey',fisher:'Fisher',bonferroni:'Bonferroni',sidak:'Sidak'})[key];
const boxRequest=request=>{
 const {columnIds,categoryColumnId,subgroupColumnId}=request.options;
 return {...request,method:BOX_PLOT,options:normalizeBoxPlotOptions({layout:'category',columnIds,categoryColumnId,subgroupColumnId,points:'hidden'},request.source.columnId)};
};
const chosen=(choices,values)=>choices.map(([key])=>key).filter(key=>values.includes(key));

export function normalizeTwoWayAnovaOptions(input,columnId){
 checkFields(input,['columnIds','categoryColumnId','subgroupColumnId','replication','interaction','confidence','comparison','compare','errorRate','lines','graphs'],code);
 const {columnIds=[columnId],categoryColumnId,subgroupColumnId,replication=true,interaction=replication,confidence=95,comparison='tukey',compare=['first','second'],errorRate=5,lines='second',graphs=TWO_WAY_DEFAULT_GRAPHS}=input;
 if(typeof interaction!=='boolean'||typeof replication!=='boolean'||!has(TWO_WAY_METHODS,comparison)||!has(TWO_WAY_LINES,lines))invalid('Choose valid Two-Way ANOVA settings.');
 if(!categoryColumnId||!subgroupColumnId||categoryColumnId===subgroupColumnId)invalid('Choose two different factors.');
 if(interaction&&!replication)invalid('Without replication, the interaction cannot be in the model.');
 if(!replication&&graphs?.includes?.('box'))invalid('A boxplot needs repeated values. Choose another graph, or use “With replication”.');
 checkTestOptions({confidence,difference:0});
 if(!Number.isFinite(errorRate)||errorRate<.001||errorRate>50)invalid('Enter an error rate from 0.001 to 50.');
 if(!Array.isArray(graphs)||!graphs.length||graphs.some(graph=>!has(TWO_WAY_GRAPHS,graph)))invalid('Choose at least one graph.');
 if(!Array.isArray(compare)||compare.some(term=>!has(TWO_WAY_TERMS,term)))invalid('Choose valid terms to compare.');
 if(comparison!=='none'&&!compare.length)invalid('Choose what to compare, or set the comparison method to None.');
 if(comparison!=='none'&&!interaction&&compare.includes('interaction'))invalid('To compare combinations, include the interaction in the model.');
 if(comparison==='none'&&graphs.every(graph=>graph==='differences'))invalid('Choose a comparison method, or another graph.');
 const options={columnIds:[...columnIds],categoryColumnId,subgroupColumnId,replication,interaction,confidence,comparison,...(comparison==='none'?{}:{compare:chosen(TWO_WAY_TERMS,compare),errorRate}),lines,graphs:chosen(TWO_WAY_GRAPHS,graphs)};
 boxRequest({options,source:{columnId}});
 return options;
}
export const twoWayAnovaColumns=(dataset,request)=>boxPlotColumns(dataset,boxRequest(request));

/** Differences between every pair of fitted means of one term. */
export function comparePairs(means,difference,{comparison,errorRate},error){
 const alpha=errorRate/100,level=1-alpha,count=means.length,pairs=[],total=count*(count-1)/2;
 const range=comparison==='tukey'||comparison==='fisher'?studentizedRange(count,error.df):null;
 const single=comparison==='bonferroni'?1-alpha/total:comparison==='sidak'?level**(1/total):level;
 const critical=comparison==='tukey'?range.critical(level)/Math.SQRT2:studentCritical(error.df,single);
 const adjust={tukey:t=>range.tail(Math.abs(t)*Math.SQRT2),fisher:t=>studentTail(t,error.df),bonferroni:t=>Math.min(1,total*studentTail(t,error.df)),sidak:t=>-Math.expm1(total*Math.log1p(-studentTail(t,error.df)))}[comparison];
 for(let from=0;from<count;from++)for(let to=from+1;to<count;to++){
  const {estimate,se}=difference(from,to),t=estimate/se,p=adjust(t);
  pairs.push({from,to,estimate,se,t,p,interval:[estimate-critical*se,estimate+critical*se],significant:p<alpha-1e-12,effect:estimate/Math.sqrt(error.ms)});
 }
 const order=means.map((_,index)=>index).sort((a,b)=>means[b].mean-means[a].mean||a-b),apart=new Set(pairs.filter(pair=>pair.significant).map(({from,to})=>from+':'+to));
 const letters=groupLetters(order,(a,b)=>apart.has(Math.min(a,b)+':'+Math.max(a,b)));
 return {pairs,order,letters:means.map((_,index)=>letters.get(index)),individual:comparison==='tukey'?1-studentTail(critical,error.df):single,
  simultaneous:comparison==='fisher'?range.cdf(critical*Math.SQRT2):level};
}

function conclude(result,{confidence}){
 const {table,factors,cells,comparisons,measurementLabel,unit}=result,alpha=1-confidence/100-1e-12,[first,second]=factors.map(factor=>factor.label),units=unit?' '+unit:'';
 const joint=table.find(({term})=>term==='ab'),dependent=joint?.p<alpha,significant=table.some(({p})=>p<alpha),decimals=testDecimals({se:Math.min(...cells.map(cell=>cell.se))});
 const mains=table.filter(({term})=>term!=='ab').map((row,index)=>({...row,label:[first,second][index]})),yes=mains.filter(({p})=>p<alpha),no=mains.filter(({p})=>!(p<alpha));
 const named=rows=>list(rows.map(({label,p})=>label+' ('+pText(p)+')'));
 let text=dependent?'The effect of '+first+' on '+measurementLabel+' depends on '+second+' (interaction '+pText(joint.p)+'). Read the interaction plot first, because the average effect of either factor alone can mislead.':
  joint?'No clear interaction between '+first+' and '+second+' ('+pText(joint.p)+').':'';
 if(!dependent)text+=(text?' ':'')+(yes.length?'There is evidence that mean '+measurementLabel+' differs between levels of '+named(yes)+'.':'')+(yes.length&&no.length?' ':'')+(no.length?'Not enough evidence of an effect of '+named(no)+'.':'');
 const pairs=comparisons.filter(({term})=>term!=='interaction'||dependent);
 if(!dependent)for(const {factor,pairs:all,method} of pairs){
  const found=all.filter(pair=>pair.significant);
  if(factor===undefined||!found.length||factors[factor].levels.length<3)continue;
  const top=found.reduce((a,b)=>Math.abs(b.estimate)>Math.abs(a.estimate)?b:a),levels=factors[factor].levels,[high,low]=top.estimate>0?[top.to,top.from]:[top.from,top.to];
  text+=' '+methodName(method)+': '+found.length+' of '+all.length+' pairs of '+factors[factor].label+' differ, most of all '+levels[high].label+' over '+levels[low].label+' (by '+amount(Math.abs(top.estimate),decimals)+units+').';
 }
 if(significant){
  const [best,worst]=[...cells].sort((a,b)=>b.fit-a.fit).filter((_,index,all)=>index===0||index===all.length-1);
  text+=' Highest fitted mean: '+best.label+' ('+amount(best.fit,decimals)+units+'). Lowest: '+worst.label+' ('+amount(worst.fit,decimals)+units+').';
 }
 return {significant,text};
}

function checks({cells,comparisons,lackOfFit,additivity,table},residuals,levene,unusual,missing,{replication,interaction,comparison,confidence}){
 const items=[],add=(name,ok,message)=>items.push({name,ok,message}),total=cells.reduce((sum,{n})=>sum+n,0),alpha=1-confidence/100;
 if(missing.length)add('Empty combinations',false,'No values for '+list(missing.slice(0,5))+(missing.length>5?' and '+(missing.length-5)+' more':'')+'. Their means are not shown.');
 if(!interaction&&lackOfFit)add('Interaction',lackOfFit.p>=.05,lackOfFit.p<.05?'The factors seem to interact (lack of fit '+pText(lackOfFit.p)+'). Select “Include the interaction”.':'No sign that the model needs the interaction (lack of fit '+pText(lackOfFit.p)+').');
 else if(additivity)add('Interaction',additivity.p>=.05,additivity.p<.05?'The factors seem to interact (Tukey’s test for nonadditivity, '+pText(additivity.p)+'). Collect repeats, then use “With replication” to test this fully.':'No sign that the factors interact (Tukey’s test for nonadditivity, '+pText(additivity.p)+'). This test finds only simple patterns, so look at the interaction plot too.');
 else if(!interaction)add('Interaction',false,'It could not be tested with these values. The result relies on the factors not affecting each other.');
 const joint=table.find(({term})=>term==='ab');
 if(joint?.p<alpha&&comparisons.length&&!comparisons.some(({term})=>term==='interaction'))add('Comparisons',false,'The factors interact, so averages over the other factor can mislead. Under Comparisons, select “Combinations of both factors”.');
 const {normality}=residuals;
 add('Normality',Boolean(normality)&&normality.p>=.05,!normality?'There are too few values to check this.':normality.p<.05?'The residuals do not look normal ('+pText(normality.p)+'). Look at the normal probability plot'+(total<40?', and treat the p-values with caution.':'. With '+total+' values the tests still work well unless the skew is severe.'):
  'The residuals show no clear departure from normal ('+pText(normality.p)+').'+(total<20?' Small samples rarely show one.':''));
 add('Equal variances',Boolean(levene)&&levene.p>=.05,!levene?(replication?'There are too few values in each combination to check this.':'This cannot be checked with 1 value per combination.'):levene.p<.05?'The spreads differ between combinations (Levene’s test, '+pText(levene.p)+'). Treat p-values near '+Number(alpha.toPrecision(3))+' with caution.':'No clear difference in spread (Levene’s test, '+pText(levene.p)+').');
 add('Unusual values',!unusual.rows.length,unusual.rows.length?unusual.rows.length+(unusual.rows.length>1?' values sit':' value sits')+' more than '+unusual.limit+' standard errors from '+(unusual.rows.length>1?'their':'its')+' fitted mean ('+(unusual.rows.length>1?'rows ':'row ')+unusual.rows.slice(0,8).join(', ')+(unusual.rows.length>8?', …':'')+'). Check for errors before you rely on the result.':
  'No value is more than '+unusual.limit+' standard errors from its fitted mean.');
 const counts=new Set(cells.map(cell=>cell.n)),balanced=counts.size===1&&!missing.length;
 add('Balance',true,balanced?'Every combination has '+cells[0].n+(cells[0].n>1?' values.':' value.'):'The combinations have different counts. Fitted means give every combination the same weight, so they can differ from plain averages.');
 if(comparison==='fisher'){
  const worst=comparisons.reduce((a,b)=>b.simultaneous<a.simultaneous?b:a);
  if(worst.pairs.length>1)add('Several comparisons',false,'Fisher does not adjust for making '+worst.pairs.length+' comparisons of '+worst.label+'. The chance of at least one false alarm can reach '+Math.round(100*(1-worst.simultaneous))+'%. Tukey keeps it at the error rate you set.');
 }
 return items;
}

const byName=new Intl.Collator('en',{numeric:true,sensitivity:'base'});
export async function computeTwoWayAnova(dataset,request,{signal,onProgress}={}){
 const {options}=request,columns=twoWayAnovaColumns(dataset,request);
 let records;
 const data=await computeBoxPlot(dataset,boxRequest(request),{signal,onProgress,groupLimit:MAX_TWO_WAY_LEVELS,subgroupLimit:MAX_TWO_WAY_LEVELS},undefined,async input=>{records=[...input.records.values()].filter(record=>record.values.length);});
 const labels=[columns.category.column.name,columns.subgroup.column.name];
 const levels=['primary','secondary'].map(side=>[...new Map(records.map(record=>[record[side].key,record[side]])).values()].sort((a,b)=>byName.compare(a.label,b.label)));
 levels.forEach((found,index)=>{if(found.length<2)invalid('“'+labels[index]+'” needs at least 2 levels with values. Levels found: '+(found[0]?.label??'none')+'.','STATISTICAL_INSUFFICIENT_DATA');});
 const [first,second]=levels,place=record=>[first.findIndex(level=>level.key===record.primary.key),second.findIndex(level=>level.key===record.secondary.key)];
 records.sort((x,y)=>{const [a,b]=place(x),[c,d]=place(y);return a-c||b-d;});
 const missing=first.flatMap((one,a)=>second.filter((_,b)=>!records.some(record=>{const [x,y]=place(record);return x===a&&y===b;})).map(two=>one.label+' · '+two.label));
 const repeated=records.filter(record=>record.values.length>1);
 if(!options.replication&&repeated.length)invalid('Without replication, each combination can have only 1 value. '+repeated.length+(repeated.length>1?' combinations have':' combination has')+' more, such as '+repeated[0].primary.label+' · '+repeated[0].secondary.label+' ('+repeated[0].values.length+' values). Choose “With replication”.');
 if(options.replication&&!repeated.length)invalid('Every combination has only 1 value. Choose “Without replication”, or collect repeats.','STATISTICAL_INSUFFICIENT_DATA');
 if(missing.length&&options.interaction)invalid('To include the interaction, every combination needs values. None for '+list(missing.slice(0,5))+(missing.length>5?' and '+(missing.length-5)+' more':'')+'. Clear “Include the interaction”, or filter those levels out.','STATISTICAL_INSUFFICIENT_DATA');
 if(options.compare?.includes('interaction')&&records.length>MAX_COMPARED_COMBINATIONS)invalid('Comparing '+records.length+' combinations would give '+records.length*(records.length-1)/2+' pairs. Compare the levels of each factor instead, or filter to '+MAX_COMPARED_COMBINATIONS+' combinations or fewer.');
 const each=Math.max(20,Math.floor(MAX_POINTS/records.length));
 let cells=records.map(record=>{
  const [a,b]=place(record),{box}=data.result.boxes.find(item=>item.primary.key===record.primary.key&&item.secondary.key===record.secondary.key);
  return {key:record.primary.key+'/'+record.secondary.key,a,b,label:record.primary.label+' · '+record.secondary.label,...moments(record.values),box,marks:chooseMarks(record,box,Math.min(500,each))};
 });
 const model=twoWayAnova(cells,[first.length,second.length],options),{error,table,lackOfFit,additivity}=model,critical=studentCritical(error.df,options.confidence/100);
 const spanned=({mean,se})=>({mean,se,interval:[mean-critical*se,mean+critical*se]});
 const joint=model.means('ab');
 cells=cells.map((cell,index)=>{const {mean,se,interval}=spanned(joint[index]);return {...cell,fit:mean,se,interval};});
 const factors=levels.map((found,index)=>{
  const fitted=model.means(index?'b':'a');
  return {label:labels[index],levels:found.map(({key,label},at)=>{
   const own=cells.filter(cell=>cell[index?'b':'a']===at),n=own.reduce((sum,cell)=>sum+cell.n,0);
   return {key,label,n,average:own.reduce((sum,cell)=>sum+cell.n*cell.mean,0)/n,...spanned(fitted[at])};
  })};
 });
 if(signal?.aborted)invalid('Two-Way ANOVA cancelled.','ABORTED');
 const comparisons=(options.compare??[]).map(term=>{
  const joint=term==='interaction',index=term==='second'?1:0,means=joint?cells.map(cell=>({label:cell.label,n:cell.n,mean:cell.fit})):factors[index].levels;
  return {term,method:options.comparison,label:joint?labels.join('*'):labels[index],...(joint?{}:{factor:index}),names:means.map(mean=>mean.label),
   ...comparePairs(means,(from,to)=>model.difference(joint?'ab':index?'b':'a',from,to),options,error)};
 });
 const spread=model.fits.map(({leverage})=>Math.sqrt(error.ms*Math.max(0,1-leverage))),all=records.flatMap(({values,rows},sample)=>values.map((value,index)=>({residual:value-cells[sample].fit,sample,row:rows[index]+1})));
 // As in Minitab, 2 standard errors flags a value. Large worksheets would always have some, so they use 3.
 const limit=all.length>100?3:2,unusual={limit,rows:all.filter(({residual,sample})=>spread[sample]>1e-12*Math.sqrt(error.ms)&&Math.abs(residual)/spread[sample]>limit).map(item=>item.row).sort((a,b)=>a-b)};
 const residuals=summarizeResiduals(all,null),levene=leveneTest(records.map(record=>record.values));
 const {unit,measurementLabel}=data.result,result={cells,factors,table,error,lackOfFit,additivity,model:model.model,total:model.total,fit:model.fit,centre:cells.reduce((sum,cell)=>sum+cell.fit,0)/cells.length,
  comparisons,levene,residuals,unit,measurementLabel};
 return {schemaVersion:1,request,provenance:{selection:request.selection,unit},observations:data.observations,warnings:[],
  result:{...result,conclusion:conclude(result,options),checks:checks(result,residuals,levene,unusual,missing,options)}};
}
