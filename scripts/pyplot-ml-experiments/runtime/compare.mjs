// Compares recorded browser results with ordinary Python. The benchmark and the repository test both use this,
// so a stored "difference" is never taken on trust.
export const TOLERANCE={
 /** Largest allowed relative difference in a score such as R² or log loss. */
 metric:1e-6,
 /** Largest allowed difference in one prediction, relative to its size or to 1, whichever is larger. */
 prediction:1e-6,
 /** The same, for one SHAP value. */
 explanation:1e-6,
 /** Largest allowed gap between a prediction and the sum of its SHAP values and base value. */
 additivity:1e-6
};
const numbers=(list,label)=>{if(!Array.isArray(list)||!list.length||!list.every(Number.isFinite))throw Error(label+' are missing or not numbers');return list;};
export function metricDifference(expected,actual){
 const keys=Object.keys(expected);
 if(!keys.length||keys.join()!==Object.keys(actual??{}).join())throw Error('The two results hold different scores');
 numbers(Object.values(expected),'Expected scores');numbers(Object.values(actual),'Scores');
 return Math.max(...keys.map(key=>Math.abs(actual[key]-expected[key])/Math.max(1e-12,Math.abs(expected[key]))));
}
export function listDifference(expected,actual,label='Values'){
 if(numbers(expected,label).length!==numbers(actual,label).length)throw Error(label+' have different lengths');
 return Math.max(...expected.map((value,index)=>Math.abs(actual[index]-value)/Math.max(1,Math.abs(value))));
}
/** Every comparison for one case. Throws if anything is missing or outside its limit. */
export function compareCase(id,expected,actual){
 const result={metric:metricDifference(expected.metrics,actual.metrics)},limits={metric:TOLERANCE.metric};
 if(expected.predictions){result.prediction=listDifference(expected.predictions,actual.predictions,'Predictions');limits.prediction=TOLERANCE.prediction;}
 if(expected.firstRow){
  result.explanation=Math.max(listDifference(expected.firstRow,actual.firstRow,'Explanation values'),listDifference([expected.baseValue],[actual.baseValue],'Base values'));limits.explanation=TOLERANCE.explanation;
  if(!Number.isFinite(actual.additivityError))throw Error(id+': no additivity error was recorded');
  result.additivity=actual.additivityError;limits.additivity=TOLERANCE.additivity;
  if(actual.shape.join()!==actual.inputShape.join())throw Error(id+': the explanation has a different shape from the input');
  if(!actual.namesMatch||actual.firstRow.length!==actual.inputShape[1])throw Error(id+': the explanation does not line up with the column names');
 }
 for(const [key,limit] of Object.entries(limits))if(!(result[key]<=limit))throw Error(`${id}: ${key} difference ${result[key]} is over the limit of ${limit}`);
 return result;
}
