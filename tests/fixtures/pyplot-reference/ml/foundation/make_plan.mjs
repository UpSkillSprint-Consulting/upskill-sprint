// Writes the row numbers of the split that the planner makes for the stored rows. make_reference.py then adds the answers.
import {readFile,writeFile} from 'node:fs/promises';
import {addWorkerOperation,createWorkerService} from '../../../../../pyplot/core/worker-service.mjs';
import {createMLDataService} from '../../../../../pyplot/core/ml/integration/data-service.mjs';
import {buildWorksheet,configFor,enterWorksheet,rulesFor} from './worksheet.mjs';
const fixture=JSON.parse(await readFile(new URL('../runtime/ridge-probe.json',import.meta.url)));
addWorkerOperation('mlData',createMLDataService);
const ask=createWorkerService(),sheet=await enterWorksheet(async(...args)=>ask(...args),buildWorksheet(fixture).input),config=configFor(fixture,sheet),rules=rulesFor(sheet.id);
const {confirm}=await ask('mlData',{action:'check',config,rules}),{split}=await ask('mlData',{action:'prepare',config,rules,confirm});
await writeFile(new URL('planned-split.json',import.meta.url),JSON.stringify({note:'The split comes from make_plan.mjs and the answers from make_reference.py.',split:{train:[...split.holdout.train],test:[...split.holdout.test],folds:split.folds.map(fold=>({train:[...fold.train],check:[...fold.check]}))}})+'\n');
console.log(split.holdout.train.length,split.holdout.test.length);
