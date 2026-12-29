import {DataError} from './data-error.mjs';

export const MIXTURE='doe-mixture';
export const MIXTURE_NAME='Mixture Analysis';
export const MIXTURE_DRAFT='doe-mixture-design';
export const MIXTURE_FAMILIES=[['simplex-centroid','Simplex centroid'],['simplex-lattice','Simplex lattice'],['extreme-vertices','Extreme vertices']];
export const MIXTURE_UNITS=[['proportion','Proportions'],['percent','Percent'],['amount','Component amounts'],['pseudo','Lower-bound pseudocomponents']];
export const MIXTURE_NAMES=['Run ID','Standard order','Run order','Block','Point type','Replicate','Total mixture amount'];
export const MIXTURE_LIMIT=4096;
export const MIXTURE_EPS=1e-9;
const refuse=message=>{throw new DataError('INVALID_DOE_DESIGN',message);};
const integer=(value,low,high)=>Number.isInteger(value)&&value>=low&&value<=high;
const numeric=value=>typeof value==='number'&&Number.isFinite(value);
const label=value=>typeof value==='string'&&value.trim().length>0&&value.trim().length<=80;
const sum=values=>values.reduce((total,value)=>total+value,0);
const dot=(a,b)=>sum(a.map((value,i)=>value*b[i]));
const close=(a,b)=>Math.abs(a-b)<=MIXTURE_EPS;
const samePoint=(a,b)=>a.every((value,i)=>close(value,b[i]));
const tiny=value=>Math.abs(value)<1e-13?0:value;

export function normalizeMixtureRegion({components,constraints=[]}){
 if(!Array.isArray(components)||!integer(components.length,2,6))
  refuse('Choose two through six mixture components.');
 const names=new Set();
 const clean=components.map(component=>{
  const {name,low=0,high=1}=component??{};
  if(!label(name)||names.has(name.trim().toLowerCase())||!numeric(low)||!numeric(high)||low<0||high>1||low>=high)
   refuse('Give each component a unique name and bounds with 0 ≤ lower < upper ≤ 1.');
  names.add(name.trim().toLowerCase());
  return {name:name.trim(),low,high};
 });
 if(sum(clean.map(({low})=>low))>=1-MIXTURE_EPS||sum(clean.map(({high})=>high))<=1+MIXTURE_EPS)
  refuse('The bounds must admit a region with positive volume and component proportions that sum to 1.');
 if(!Array.isArray(constraints)||constraints.length>8)refuse('Enter at most eight linear inequalities.');
 const inequalities=constraints.map(entry=>{
  const {weights,max}=entry??{};
  if(!Array.isArray(weights)||weights.length!==clean.length||!weights.every(numeric)||!numeric(max))
   refuse('Each linear inequality needs one finite coefficient per component and a finite upper bound.');
  const scale=Math.max(...weights.map(Math.abs));
  if(!scale||!Number.isFinite(max/scale))refuse('Each inequality needs a nonzero coefficient and a supported upper bound.');
  return {weights:[...weights],max};
 });
 return {components:clean,constraints:inequalities};
}

export function feasibleMixture(region,point){
 if(!Array.isArray(point)||point.length!==region.components.length||!point.every(numeric)||!close(sum(point),1))return false;
 if(point.some((value,i)=>value<region.components[i].low-MIXTURE_EPS||value>region.components[i].high+MIXTURE_EPS))return false;
 return region.constraints.every(({weights,max})=>{
  const scale=Math.max(...weights.map(Math.abs));
  return dot(weights.map(weight=>weight/scale),point)<=max/scale+MIXTURE_EPS;
 });
}

export function fromMixtureProportions(point,region,units,total){
 const lows=region.components.map(item=>item.low),remainder=1-sum(lows);
 return units==='pseudo'?point.map((value,i)=>tiny((value-lows[i])/remainder)):
  point.map(value=>value*(units==='percent'?100:units==='amount'?total:1));
}

export function toMixtureProportions(values,region,units,total){
 if(!Array.isArray(values)||values.length!==region.components.length||!values.every(numeric)||!numeric(total)||!(total>0))
  refuse('Enter finite component values and a positive total.');
 const lows=region.components.map(item=>item.low),remainder=1-sum(lows);
 const point=units==='pseudo'?values.map((value,i)=>lows[i]+remainder*value):
  values.map(value=>value/(units==='percent'?100:units==='amount'?total:1));
 if(!feasibleMixture(region,point))refuse('The blend must have the declared total and satisfy all component bounds and constraints.');
 return point;
}

function choose(count,size,visit,start=0,chosen=[]){
 if(!size){visit(chosen);return;}
 for(let i=start;i<=count-size;i++)choose(count,size-1,visit,i+1,[...chosen,i]);
}

function intersection(equations){
 const matrix=equations.map(({weights,max})=>[...weights,max]),n=matrix.length;
 for(let i=0;i<n;i++){
  let pivot=i;
  for(let j=i+1;j<n;j++)if(Math.abs(matrix[j][i])>Math.abs(matrix[pivot][i]))pivot=j;
  if(Math.abs(matrix[pivot][i])<1e-10)return null;
  [matrix[i],matrix[pivot]]=[matrix[pivot],matrix[i]];
  const value=matrix[i][i];for(let j=i;j<=n;j++)matrix[i][j]/=value;
  for(let r=0;r<n;r++)if(r!==i){
   const factor=matrix[r][i];for(let j=i;j<=n;j++)matrix[r][j]-=factor*matrix[i][j];
  }
 }
 return matrix.map(row=>tiny(row[n]));
}

export function mixtureVertices(region){
 const q=region.components.length,ones=Array(q).fill(1);
 const planes=region.components.flatMap(({low,high},i)=>[-1,1].map(sign=>
  ({weights:ones.map((_,j)=>i===j?sign:0),max:sign<0?-low:high})));
 for(const {weights,max} of region.constraints){
  const scale=Math.max(...weights.map(Math.abs));
  planes.push({weights:weights.map(value=>value/scale),max:max/scale});
 }
 const vertices=[];
 choose(planes.length,q-1,indices=>{
  const point=intersection([{weights:ones,max:1},...indices.map(i=>planes[i])]);
  if(point&&feasibleMixture(region,point)&&!vertices.some(other=>samePoint(other,point))){
   if(vertices.length>=256)refuse('The constrained region has more than 256 vertices. Simplify the constraints.');
   vertices.push(point);
  }
 });
 if(vertices.length<q)refuse('The constraints leave no full-dimensional mixture region.');
 // Test affine dimension independently of the number of distinct vertices.
 const origin=vertices[0].slice(0,-1),basis=[];
 for(const vertex of vertices.slice(1)){
  let direction=vertex.slice(0,-1).map((value,i)=>value-origin[i]);
  for(const axis of basis){const projection=dot(direction,axis);direction=direction.map((value,i)=>value-projection*axis[i]);}
  const length=Math.hypot(...direction);
  if(length>1e-9)basis.push(direction.map(value=>value/length));
 }
 if(basis.length<q-1)refuse('The constraints leave no full-dimensional mixture region.');
 return {vertices,planes};
}

function mixtureEdges(vertices,planes){
 const active=vertices.map(point=>planes.reduce((mask,plane,i)=>
  close(dot(plane.weights,point),plane.max)?mask|(1<<i):mask,0));
 const faceSizes=new Map(),edges=[];
 choose(vertices.length,2,([first,second])=>{
  // The common tight constraints define the smallest face containing the pair.
  // A face of a bounded polytope is an edge exactly when it has two vertices.
  const shared=active[first]&active[second];
  if(!faceSizes.has(shared))faceSizes.set(shared,active.filter(mask=>(mask&shared)===shared).length);
  if(faceSizes.get(shared)===2)edges.push([vertices[first],vertices[second]]);
 });
 return edges;
}

function mixtureCandidates(recipe){
 const {family,components,degree,augment}=recipe,q=components.length;
 const candidates=[];
 const add=(point,kind)=>{
  if(candidates.length>=MIXTURE_LIMIT)refuse('The mixture design exceeds the run limit.');
  candidates.push({point,kind});
 };
 let vertices,center;
 const lower=components.map(({low})=>low),remaining=1-sum(lower);
 const translate=point=>point.map((value,i)=>lower[i]+remaining*value);
 const average=points=>points[0].map((_,i)=>sum(points.map(point=>point[i]))/points.length);
 if(family==='extreme-vertices'){
  const geometry=mixtureVertices(recipe);
  vertices=geometry.vertices;
  for(const vertex of vertices)add(vertex,'Extreme vertex');
  if(degree===2&&recipe.boundaryBlends!=='face-centroids'){
   for(const edge of mixtureEdges(vertices,geometry.planes))add(average(edge),recipe.boundaryBlends==='edge-midpoint-center'?'Region centroid':'Edge midpoint');
  }else if(degree===2){
   // Replay schedules recorded with the original face-centroid rule.
   for(const plane of geometry.planes){
    const face=vertices.filter(point=>close(dot(plane.weights,point),plane.max));
    if(face.length<2||face.length===vertices.length)continue;
    const point=average(face);
    if(!candidates.some(candidate=>samePoint(candidate.point,point)))add(point,'Face centroid');
   }
  }
  center=average(vertices);
  if(recipe.regionCentroid&&!candidates.some(candidate=>samePoint(candidate.point,center)))add(center,'Region centroid');
 }else{
  center=translate(components.map(()=>1/q));
  vertices=components.map((_,i)=>translate(components.map((_,j)=>Number(i===j))));
  if(family==='simplex-centroid'){
   for(let size=1;size<=q;size++)choose(q,size,subset=>add(translate(components.map((_,i)=>subset.includes(i)?1/size:0)),
    size===1?'Vertex':size===q?'Centroid':'Blend'));
  }else{
   function lattice(left,parts){
    if(parts.length===q-1){
     const point=[...parts,left];
     add(translate(point.map(value=>value/degree)),point.includes(degree)?'Vertex':'Lattice blend');
     return;
    }
    for(let level=0;level<=left;level++)lattice(left-level,[...parts,level]);
   }
   lattice(degree,[]);
  }
 }
 if(augment){
  const interior=vertices.map(vertex=>average([vertex,center]));
  if(family!=='extreme-vertices')interior.unshift(center);
  for(const point of interior){
   if(!candidates.some(candidate=>samePoint(candidate.point,point)))add(point,'Interior blend');
  }
 }
 return candidates;
}

function liftedLevels(values,{min=1,max=4,positive=false}={}){
 if(!Array.isArray(values)||!integer(values.length,min,max)||!values.every(value=>numeric(value)&&Math.abs(value)<=1e10&&(!positive||value>=1e-9))||
    values.some((value,i)=>i>0&&value<=values[i-1]+1e-10))
  refuse(positive?'Enter distinct positive mixture totals in increasing order.':'Enter distinct numeric process settings in increasing order.');
 return [...values];
}

export function normalizeMixtureDesign(input,missingBoundaryBlends){
 if(input?.version!==9||!MIXTURE_FAMILIES.some(([family])=>family===input.family)||!label(input.name)||!label(input.response)||
    !MIXTURE_UNITS.some(([units])=>units===input.units)||!integer(input.replicates,1,12)||!integer(input.seed,0,0xffffffff)||
    typeof input.randomize!=='boolean'||!['one','replicate'].includes(input.blocks)||typeof input.augment!=='boolean')
  refuse('Check the mixture family, name, response, units, replication and run order.');
 const region=normalizeMixtureRegion(input),degree=input.family==='simplex-centroid'?1:input.degree;
 // Existing saved extreme-vertices recipes already include the centroid.
 const regionCentroid=input.regionCentroid===undefined?input.family==='extreme-vertices':input.regionCentroid;
 if(typeof regionCentroid!=='boolean'||regionCentroid&&input.family!=='extreme-vertices')
  refuse('The region centroid applies to extreme-vertices designs.');
 if(!integer(degree,1,input.family==='extreme-vertices'?2:10))refuse('Choose a supported mixture design degree.');
 const edgeDesign=input.family==='extreme-vertices'&&degree===2;
 const twoComponents=region.components.length===2;
 const {boundaryBlends=missingBoundaryBlends??(twoComponents?'edge-midpoint-center':'edge-midpoints')}=input;
 if(edgeDesign&&!['edge-midpoints','face-centroids',...(twoComponents?['edge-midpoint-center']:[])].includes(boundaryBlends)||
    !edgeDesign&&input.boundaryBlends!==undefined)refuse('Choose a supported degree-two boundary blend rule.');
 if(input.family!=='extreme-vertices'&&(region.constraints.length||region.components.some(({high})=>high!==1)))
  refuse('Use extreme vertices for upper bounds or linear constraints. Simplex designs accept lower bounds.');
 const names=new Set(MIXTURE_NAMES.map(name=>name.toLowerCase()));
 const unique=value=>{
  if(!label(value)||names.has(value.trim().toLowerCase()))refuse('Use distinct component, process and response names outside the reserved schedule names.');
  names.add(value.trim().toLowerCase());return value.trim();
 };
 const {process=[],totals}=input;
 if(!Array.isArray(process)||process.length>2)refuse('Choose at most two process variables.');
 const factors=process.map(item=>{
  const name=unique(item?.name),levels=item?.levels;
  if(Array.isArray(levels)&&levels.length===2&&levels.every(label)&&levels[0].trim()!==levels[1].trim())
   return {name,levels:levels.map(value=>value.trim())};
  return {name,levels:liftedLevels(levels,{min:2,max:3})};
 });
 const recipe={version:9,family:input.family,name:input.name.trim(),response:unique(input.response),
  components:Object.freeze(region.components.map(component=>Object.freeze({...component,name:unique(component.name)}))),
  constraints:Object.freeze(region.constraints.map(({weights,max})=>Object.freeze({weights:Object.freeze(weights),max}))),
  totals:Object.freeze(liftedLevels(totals,{positive:true})),
  process:Object.freeze(factors.map(({name,levels})=>Object.freeze({name,levels:Object.freeze(levels)}))),units:input.units,degree,
  augment:input.augment,...(input.family==='extreme-vertices'?{regionCentroid}:{}),...(edgeDesign?{boundaryBlends}:{}),
  replicates:input.replicates,blocks:input.blocks,randomize:input.randomize,seed:input.seed};
 return Object.freeze(recipe);
}

export function mixtureSchedule(input){
 const recipe=normalizeMixtureDesign(input),base=mixtureCandidates(recipe);
 const combinations=recipe.process.reduce((rows,factor)=>rows.flatMap(row=>factor.levels.map(value=>[...row,value])),[[]]);
 const count=base.length*combinations.length*recipe.totals.length*recipe.replicates;
 if(count>MIXTURE_LIMIT)refuse('This design would contain '+count+' runs. Reduce the degree, levels or replication.');
 const blocks=Array.from({length:recipe.blocks==='one'?1:recipe.replicates},()=>[]);
 let standard=0,state=recipe.seed;
 for(let replicate=1;replicate<=recipe.replicates;replicate++)for(const point of base)for(const total of recipe.totals)for(const factors of combinations){
  const block=recipe.blocks==='one'?1:replicate,index=++standard;
  blocks[block-1].push({id:'R'+index,standard:index,block,replicate,kind:point.kind,point:point.point,total,factors,
   settings:fromMixtureProportions(point.point,recipe,recipe.units,total)});
 }
 if(recipe.randomize)for(const rows of blocks)for(let i=rows.length-1;i>0;i--){
  state=(Math.imul(state,1664525)+1013904223)>>>0;
  const j=Math.floor(state/4294967296*(i+1));[rows[i],rows[j]]=[rows[j],rows[i]];
 }
 return {recipe,runs:blocks.flat().map((row,i)=>({...row,order:i+1}))};
}

export const mixtureRunCells=run=>[run.id,run.standard,run.order,run.block,run.kind,run.replicate,run.total,...run.settings,...run.factors];
export function mixtureWorksheet(input){
 const {recipe,runs}=mixtureSchedule(input);
 return {name:recipe.name,source:{kind:'manual',doe:recipe},columns:[
  ...MIXTURE_NAMES.map((name,i)=>({name,type:i===0||i===4?'text':i===6?'number':'integer',...(i===0?{roles:['identifier']}:{})})),
  ...recipe.components.map(({name})=>({name,type:'number',roles:['predictor']})),
  ...recipe.process.map(({name,levels})=>({name,type:typeof levels[0]==='string'?'text':'number',roles:['predictor']})),
  {name:recipe.response,type:'number',roles:['response']},
 ],rows:runs.map(run=>[...mixtureRunCells(run),null])};
}
