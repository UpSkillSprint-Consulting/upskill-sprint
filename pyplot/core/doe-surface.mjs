import {DataError} from './data-error.mjs';

export const surfaceFamily=family=>['central-composite','box-behnken','axial-augmentation','response-surface'].includes(family);
export const surfaceMode=family=>surfaceFamily(family)?'response-surface':family;
const fail=message=>{throw new DataError('INVALID_DOE_DESIGN',message);};
const signs=[-1,1];
export const surfaceAlpha=(mode,alpha,corners)=>{
 if(mode==='face')return 1;
 if(mode==='rotatable')return corners**.25;
 if(mode==='manual'&&Number.isFinite(alpha)&&alpha>=1&&alpha<=4)return alpha;
 fail('Choose face-centered, rotatable, or a custom alpha from 1 through 4.');
};
export const surfaceValue=(levels,code)=>{
 if(typeof levels[0]!=='number')return code<0?levels[0]:levels[1];
 if(Math.abs(code)===1)return levels[Number(code===1)];
 return levels[0]/2+levels[1]/2+code*(levels[1]/2-levels[0]/2);
};
export const surfaceCode=(levels,value)=>{
 if(typeof levels[0]!=='number')return value===levels[0]?-1:value===levels[1]?1:null;
 if(typeof value!=='number'||!Number.isFinite(value))return null;
 if(value===levels[0])return -1;
 if(value===levels[1])return 1;
 const code=(value-(levels[0]/2+levels[1]/2))/(levels[1]/2-levels[0]/2);
 return Number.isFinite(code)&&Math.abs(code)<=1e4?code:null;
};

export function surfacePoints(recipe,{axialOnly=false}={}){
 const numeric=recipe.factors.flatMap(({type},i)=>type==='continuous'?[i]:[]);
 const category=recipe.factors.findIndex(factor=>factor.type==='categorical'),both=category<0?[0]:signs;
 const points=[],blank=()=>recipe.factors.map(()=>0),box=recipe.family==='box-behnken';
 const c=recipe.inscribed?1/recipe.alpha:1,a=recipe.inscribed?1:recipe.alpha;
 const add=(kind,codes,axial)=>{for(const level of both){
  const point=[...codes];if(category>=0)point[category]=level;
  points.push({kind,codes:point,axial});
 }};
 if(!axialOnly){
  if(box)for(const [j,p] of numeric.entries())for(const q of numeric.slice(j+1))for(const x of signs)for(const y of signs){
   const codes=blank();codes[p]=x;codes[q]=y;add('Edge',codes,false);
  }
  else for(let mask=0;mask<1<<numeric.length;mask++){
   const codes=blank();numeric.forEach((i,j)=>{codes[i]=mask&(1<<j)?c:-c;});add('Corner',codes,false);
  }
  for(let i=0;i<recipe.centersPerBlock;i++)add('Center',blank(),false);
 }
 if(!box){
  for(const i of numeric)for(const sign of signs){
   const codes=blank();codes[i]=sign*a;add('Axial',codes,true);
  }
  for(let i=0;i<recipe.axialCenters;i++)add('Center',blank(),true);
 }
 return points;
}

function insideGeometry(recipe,codes,factors){
 const sorted=codes.filter((_,i)=>typeof factors[i].levels[0]==='number').map(Math.abs).sort((a,b)=>b-a);
 if(recipe?.family==='box-behnken')return sorted[0]<=1+1e-9&&sorted.reduce((sum,value)=>sum+value,0)<=2+1e-9;
 if(!recipe||recipe.generators?.length||recipe.base?.generators?.length)return true;
 const cube=recipe.inscribed?1/recipe.alpha:1,alpha=recipe.inscribed?1:recipe.alpha;
 let budget=1/cube,score=0;
 for(const value of sorted){
  const weight=Math.min(budget,1/alpha);score+=value*weight;budget-=weight;
 }
 return score<=1+1e-9;
}

export function surfacePredictionSupport(rows,factors,recipe){
 const category=factors.findIndex(({levels})=>typeof levels[0]==='string');
 const byLevel=new Map();
 for(const row of rows){
  const key=row.codes[category]??0,bounds=byLevel.get(key)??row.codes.map(()=>[Infinity,-Infinity]);
  row.codes.forEach((value,i)=>{bounds[i][0]=Math.min(bounds[i][0],value);bounds[i][1]=Math.max(bounds[i][1],value);});
  byLevel.set(key,bounds);
 }
 return {
  bounds:codes=>byLevel.get(codes[category]??0),
  contains(codes){
   const bounds=byLevel.get(codes[category]??0);
   return Boolean(bounds&&codes.every((value,i)=>value>=bounds[i][0]-1e-9&&value<=bounds[i][1]+1e-9)&&insideGeometry(recipe,codes,factors));
  },
 };
}

export function surfaceGrid(view,factors,rows,support,evaluate){
 const {axes:[xi,yi],held}=view;
 const codes=factors.map(({levels},i)=>i===xi||i===yi?0:surfaceCode(levels,held[i]));
 const bounds=support.bounds(codes);
 if(!bounds)return null;
 const steps=31;
 const ticks=([low,high])=>Array.from({length:steps},(_,i)=>low+(high-low)*i/(steps-1));
 const x=ticks(bounds[xi]),y=ticks(bounds[yi]);
 const z=y.map(yy=>x.map(xx=>{
  const point=[...codes];point[xi]=xx;point[yi]=yy;
  return support.contains(point)?evaluate(point):null;
 }));
 let minimum=null,maximum=null;
 for(const [i,line] of z.entries())for(const [j,value] of line.entries()){
  if(!Number.isFinite(value))continue;
  if(!minimum||value<minimum.value)minimum={i,j,value};
  if(!maximum||value>maximum.value)maximum={i,j,value};
 }
 const observations=rows.filter(row=>row.codes.every((value,i)=>i===xi||i===yi||Math.abs(value-codes[i])<1e-8))
  .map(row=>({row:row.row,x:row.settings[xi],y:row.settings[yi],z:row.observed??row.value}));
 const axis=(values,index)=>values.map(value=>surfaceValue(factors[index].levels,value));
 const physicalX=axis(x,xi),physicalY=axis(y,yi);
 const extrema=minimum?[minimum,maximum].map(({i,j,value})=>({x:physicalX[j],y:physicalY[i],value})):[];
 return {x:physicalX,y:physicalY,z,observations,range:extrema.length?extrema.map(({value})=>value):null,extrema};
}
