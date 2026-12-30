// TEMPORARY. Finds out why a page in Playwright's WebKit crashes after ML workers have been ended and replaced. Not part of ML04.
import {execSync} from 'node:child_process';
import {readFile,writeFile} from 'node:fs/promises';
import {openWebKit,run} from './pyplot-ml-experiments/runtime/browsers.mjs';
import {buildRuntime} from './build-pyplot-ml-runtime.mjs';
await writeFile(new URL('diagnosis-lib.mjs',import.meta.url),(await readFile(new URL('pyplot-ml-runtime-browser.mjs',import.meta.url),'utf8')).replace('async function serve(site)','export async function serve(site)'));
const {serve}=await import('./diagnosis-lib.mjs');
const CASES={replace:['newSession',{fault:'long',how:'session'}],clear:['newSession',{fault:'long',how:'project'}],stop:['forcedStop',{fault:'long'}],plain:['parity',{}],recycle:['recycle',{}],polite:['politeStop',{}],memory:['memory',{}],crash:['crash',{}],wrong:['wrongAnswers',{}],late:['lateStop',{}]};
const ps=()=>{try{return execSync("ps -eo pid,rss,vsz,nlwp,comm --sort=-rss | grep -iE 'webkit|wpe|minibrowser|pw_run' | head -5").toString().trim().replace(/\s*\n\s*/g,' | ');}catch{return 'none';}};
await buildRuntime({site:'/tmp/site'});
const [name,args]=CASES[process.argv[2]],server=await serve('/tmp/site'),browser=await openWebKit(server.origin+'/pyplot/');
for(let n=0;n<40;n++){
 const begin=Date.now(),tick=setInterval(()=>{if(Date.now()-begin>30000)console.log('  waiting',Date.now()-begin,ps());},5000);
 try{const value=await run(browser,name,args,{timeout:150000});console.log(n,Date.now()-begin,'ms',value.next?.status??value.status,value.workerGoneMs??'',ps());}
 catch(error){console.log(n,'CRASH after',Date.now()-begin,'ms',error.message.slice(0,200),ps());clearInterval(tick);break;}
 clearInterval(tick);
}
process.exit();
