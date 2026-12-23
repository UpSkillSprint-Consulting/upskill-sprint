export const quantileContinuousTerms=(columnId,degree)=>Array.from({length:degree},(_,i)=>({
 kind:'continuous',columnId,degree:i+1,
}));

export const quantileFactorTerms=(columnId,levels,reference)=>levels.filter(level=>level!==reference)
 .map(level=>({kind:'indicator',columnId,level}));

// Both the design matrix and the saved-model reader use this coefficient order.
export function* quantileTermLayout(byColumn,intercept,interactions){
 if(intercept)yield {term:{kind:'intercept'}};
 for(const columns of byColumn.values())for(const column of columns)yield column;
 for(const [first,second] of interactions)for(const left of byColumn.get(first))for(const right of byColumn.get(second)){
  yield {term:{kind:'interaction',left:left.term,right:right.term},left,right};
 }
}
