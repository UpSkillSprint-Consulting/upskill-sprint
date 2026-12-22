export const QUANTILE_TRANSFORMS=Object.freeze({identity:value=>value,log:Math.log,sqrt:Math.sqrt});

// Project one row in the fitted model's coordinate system.
export function encodeQuantilePredictors(terms,metadata,read){
 const projected=new Map();
 for(const [id,coding] of Object.entries(metadata)){
  const value=read(id);
  if(coding.levels){
   if(!coding.levels.includes(value))return {reason:'Unseen categorical level',columnId:id};
   projected.set(id,value);
  }else{
   const transformed=Number.isFinite(value)?QUANTILE_TRANSFORMS[coding.transform](value):NaN;
   const basis=coding.standardize?(transformed/coding.magnitude-coding.center)/coding.scale:transformed;
   if(!Number.isFinite(basis))return {reason:'Outside the fitted transformation domain',columnId:id};
   projected.set(id,basis);
  }
 }
 const evaluate=term=>term.kind==='intercept'?1:term.kind==='interaction'?evaluate(term.left)*evaluate(term.right):
  term.kind==='indicator'?Number(projected.get(term.columnId)===term.level):projected.get(term.columnId)**term.degree;
 const values=terms.map(evaluate);
 return values.every(Number.isFinite)?{values}:{reason:'Encoded predictor exceeds numerical precision'};
}
