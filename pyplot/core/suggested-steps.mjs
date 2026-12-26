// Suggests what to do with a worksheet that has just been opened: at most four graphs or analyses, each with its columns.
export const SUGGESTION_COLUMNS=8;
const NUMBERED=/(^|[\s_.#-])(ids?|no|nos|num|number|nbr|code|key|index|serial|row|zip|year|month|week|day|hour)[.#]?$/i;
const isMeasurementType=({type})=>type==='number',isGroupType=({type})=>type==='text'||type==='boolean';

/** The columns worth counting, so a wide worksheet stays quick. */
export const suggestionColumns=columns=>[
 ...columns.filter(column=>isMeasurementType(column)&&!NUMBERED.test(column.name.trim())).slice(0,SUGGESTION_COLUMNS),
 ...columns.filter(isGroupType).slice(0,SUGGESTION_COLUMNS),
];

/** counts maps a column ID to its distinct values: {items:[{value,count}],more}. */
export function suggestSteps(columns,counts){
 const listed=suggestionColumns(columns).filter(({id})=>counts.has(id));
 const measurements=listed.filter(column=>{
  if(!isMeasurementType(column))return false;
  const {items,more}=counts.get(column.id),values=items.map(({value})=>value),total=items.reduce((sum,{count})=>sum+count,0);
  if(values.length<2)return false;
  const whole=values.every(Number.isInteger);
  // Whole numbers that run on without repeating are heat, sample or row numbers.
  if(whole&&values.length>=10&&total===values.length&&Math.max(...values)-Math.min(...values)<2*values.length)return false;
  // A few whole numbers are counts or codes, not a measurement.
  return more||!whole||values.length>10||values.length>total/2;
 }).sort((a,b)=>isWhole(a)-isWhole(b));
 function isWhole({id}){return counts.get(id).items.every(({value})=>Number.isInteger(value));}
 const levels=({id})=>counts.get(id).more?Infinity:counts.get(id).items.length;
 const groups=listed.filter(isGroupType).sort((a,b)=>(a.type==='boolean')-(b.type==='boolean'));
 const factor=groups.find(column=>levels(column)>=2&&levels(column)<=10&&counts.get(column.id).items.every(({count})=>count>1));
 const [first,second]=measurements,steps=[];
 if(first){
  steps.push({id:'graph.histogram',title:'Histogram',reason:'See how '+first.name+' is spread',columnIds:[first.id]},
   {id:'stat.control',title:'I-MR Chart',reason:'Check whether '+first.name+' is stable, in worksheet order',columnIds:[first.id]});
  if(factor)steps.push(levels(factor)===2?
   {id:'stat.two-sample-t',title:'2-Sample t',reason:'Compare '+first.name+' between the two groups in '+factor.name,columnIds:[first.id,factor.id]}:
   {id:'stat.one-way-anova',title:'One-Way ANOVA',reason:'Compare '+first.name+' across the '+levels(factor)+' groups in '+factor.name,columnIds:[first.id,factor.id]});
  if(second)steps.push({id:'graph.create',title:'Scatterplot',reason:'See whether '+first.name+' and '+second.name+' move together',columnIds:[first.id,second.id]});
 }
 const category=groups.find(column=>levels(column)>=2&&levels(column)<=50&&counts.get(column.id).items.some(({count})=>count>1));
 if(category&&steps.length<4)steps.push({id:'graph.pareto',title:'Pareto Chart',reason:'Rank the values in '+category.name+' by how often they occur',columnIds:[category.id]});
 return steps;
}
