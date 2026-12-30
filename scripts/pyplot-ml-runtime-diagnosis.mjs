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
const [which,mode]=process.argv[2].split('-'),[name,args]=CASES[which],server=await serve('/tmp/site'),browser=await openWebKit(server.origin+'/pyplot/');
if(mode==='old')await browser.evaluate("(Object.defineProperty(navigator,'userAgent',{get:()=>'Chrome/1'}),1)");
const trace=()=>{try{const pid=execSync('pgrep -f WPEWebProcess | tail -1').toString().trim();return execSync(`gdb -p ${pid} -batch -ex 'thread apply all bt 25' 2>/dev/null | grep -E '^(Thread|#)' | cut -c1-230 | head -400`,{maxBuffer:1e8}).toString();}catch(error){return 'no trace '+error.message;}};
for(let n=0;n<(mode==='old'?25:40);n++){let traced=false;
 const begin=Date.now(),tick=setInterval(()=>{if(Date.now()-begin>32000){console.log('  waiting',Date.now()-begin,ps());if(!traced){traced=true;browser.evaluate("navigator.locks.query().then(all=>JSON.stringify(all))").then(text=>console.log('LOCKS '+text),()=>{});setTimeout(()=>console.log('TRACE\n'+trace()),1500);}}},5000);
 try{const value=await run(browser,name,args,{timeout:150000});console.log(n,Date.now()-begin,'ms',value.next?.status??value.status,value.workerGoneMs??'',ps());}
 catch(error){console.log(n,'CRASH after',Date.now()-begin,'ms',error.message.slice(0,200),ps());clearInterval(tick);break;}
 clearInterval(tick);
}
process.exit();
