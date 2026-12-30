// Size limits for ML Studio. "Measured" limits come from the ML02 browser runs. "Chosen" limits are safety caps without a
// measurement behind them. Raise a limit only with new browser evidence. A method can set a lower one in its capability record.
const measured=(value,evidence)=>Object.freeze({value,basis:'measured',evidence});
const chosen=(value,evidence)=>Object.freeze({value,basis:'chosen',evidence});
export const LIMIT_BASIS=Object.freeze({
 rows:measured(10000,'Largest worksheet fitted in both browsers'),
 cells:measured(300000,'10,000 rows by 30 columns sent to the worker intact'),
 encodedCells:measured(840000,'2,000 rows by 420 columns fitted after encoding'),
 explainedRows:measured(200,'Largest set explained'),
 backgroundRows:measured(100,'Linear explanation background'),
 predictors:chosen(100,'Also limited by cells'),
 levels:chosen(1000,'Different values in one category column'),
 levelCharacters:chosen(500,'Length of one category value'),
 steps:chosen(20,'Steps in one lane'),
 settings:chosen(30,'Settings of one step'),
 folds:chosen(10,'Same as the existing quantile validation'),
 candidates:chosen(100,'Combinations tried in one search'),
 classes:chosen(50,'Five classes were measured'),
 encodedFeatures:chosen(2000,'Feature names kept with a result'),
 warnings:chosen(100,'Warnings kept with a result'),
 gapDays:chosen(3650,'Days left out before each check'),
 seconds:chosen(3600,'Longest run. A run of 620 seconds was measured'),
 resultBytes:chosen(4*1024*1024,'One stored result'),
 ledgerEntries:chosen(1000,'Events in one project')
});
export const LIMITS=Object.freeze(Object.fromEntries(Object.entries(LIMIT_BASIS).map(([key,{value}])=>[key,value])));
