// Runs the browser checks in WebKit for GitHub. Playwright's WebKit now and then crashes, or breaks its own compiled code, while Python starts.
// A check that failed for exactly that reason is repeated once, in a new browser, with a warning on the run. Anything else fails at once.
// This hides nothing from the product: ML jobs are refused in WebKit. See the README in tests/fixtures/pyplot-reference/ml/runtime/.
import {spawn} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {FILE_CHECKS} from './pyplot-ml-runtime-browser.mjs';

/** What the browser itself says when it breaks. None of these texts come from this project. */
const FAULTS=[/Target crashed/,/Target page, context or browser has been closed/,/Python could not start: (access to a null reference|Unreachable code should not be executed) \(evaluating/];
export const MOST_REPEATED=3;
/** The checks to repeat, or null if the run must fail: a failure of another kind, too many of them, or a log that is not complete. */
export function repeatable(log){
 const parts=log.split(/^(?=webkit: [\w-]+ (?:passed|FAILED))/m).filter(part=>/^webkit: [\w-]+ FAILED/.test(part)),ended=/^Failed: (.+)$/m.exec(log);
 if(!ended||!parts.length||parts.length>MOST_REPEATED)return null;
 const names=parts.map(part=>/^webkit: ([\w-]+)/.exec(part)[1]);
 if(ended[1].split(', ').join()!==names.map(name=>'webkit '+name).join()||!parts.every(part=>FAULTS.some(fault=>fault.test(part))))return null;
 return [...new Set(names.map(name=>name in FILE_CHECKS?'files':name))];
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const run=(...args)=>new Promise(resolve=>{
  const child=spawn(process.execPath,['scripts/pyplot-ml-runtime-browser.mjs','--engine','webkit',...args],{stdio:['ignore','pipe','pipe']});let log='';
  for(const stream of [child.stdout,child.stderr])stream.on('data',data=>{log+=data;process.stdout.write(data);});
  child.on('close',code=>resolve({code,log}));
 });
 const first=await run(...process.argv.slice(2)),names=first.code?repeatable(first.log):null;
 if(names)console.log(`::warning title=WebKit broke and was tried again::${names.join(', ')} failed because of a fault inside the browser. Repeating once`);
 process.exitCode=names?(await run('--only',names.join())).code:first.code;
}
