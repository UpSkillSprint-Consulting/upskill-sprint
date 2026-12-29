// One small interface over both engines: Chromium through Playwright, WebKit through Playwright or WebKitGTK's own driver.
import {spawn} from 'node:child_process';
import {readdir,readFile} from 'node:fs/promises';
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));

export async function openChromium(url){
 const {chromium}=await import('playwright');
 const channel=process.env.PYPLOT_CHROMIUM_CHANNEL;
 const browser=await chromium.launch(channel?{channel}:{});
 const page=await browser.newPage();await page.goto(url);await page.waitForFunction(()=>document.title==='ready');
 return {engine:'chromium',build:browser.version(),driver:'playwright',processName:'renderer',
  evaluate:source=>page.evaluate(source),close:()=>browser.close()};
}
async function openWebKitGtk(url){
 const port=20000+Math.floor(Math.random()*20000);
 const driver=spawn('WebKitWebDriver',['--port='+port],{stdio:'ignore',env:{...process.env,WEBKIT_DISABLE_COMPOSITING_MODE:'1'}});
 const failed=new Promise((_,reject)=>driver.once('error',reject));failed.catch(()=>{});
 const call=async(path,body,method='POST')=>{
  const response=await fetch('http://127.0.0.1:'+port+path,{method,...(method==='POST'?{body:JSON.stringify(body??{})}:{})});
  const {value}=await response.json();if(value?.error)throw Error(value.error+': '+value.message);return value;
 };
 try{
  await Promise.race([failed,wait(1000)]);
  const session=await call('/session',{capabilities:{alwaysMatch:{'webkitgtk:browserOptions':{
   binary:process.env.PYPLOT_WEBKIT_BROWSER??'/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser',args:['--automation']}}}});
  const base='/session/'+session.sessionId,evaluate=source=>call(base+'/execute/sync',{script:'return '+source,args:[]});
  await call(base+'/url',{url});
  for(let tries=0;await evaluate('document.title')!=='ready';tries++){if(tries>100)throw Error('The WebKit test page did not load.');await wait(100);}
  return {engine:'webkit',build:session.capabilities.browserVersion,driver:'webkitgtk',processName:'WebKitWebProcess',evaluate,
   async close(){await call(base,null,'DELETE').catch(()=>{});driver.kill();}};
 }catch(error){driver.kill();throw error;}
}
export async function openWebKit(url){
 if(process.env.PYPLOT_WEBKIT_DRIVER==='playwright'){
  const {webkit}=await import('playwright'),browser=await webkit.launch(),page=await browser.newPage();
  await page.goto(url);await page.waitForFunction(()=>document.title==='ready');
  return {engine:'webkit',build:browser.version(),driver:'playwright',processName:'WebKitWebProcess',evaluate:source=>page.evaluate(source),close:()=>browser.close()};
 }
 return openWebKitGtk(url);
}
export async function run(browser,name,args={},{timeout=600000}={}){
 const id=await browser.evaluate(`spike.begin(${JSON.stringify(name)},${JSON.stringify(args)})`),deadline=Date.now()+timeout;
 for(let pause=20;Date.now()<deadline;pause=Math.min(500,pause*1.5)){
  const result=JSON.parse(await browser.evaluate(`spike.poll(${id})`));
  if(result){if(result.code)throw Object.assign(Error(name+': '+result.code+' '+result.message),{code:result.code});return result.value;}
  await wait(pause);
 }
 throw Error(name+' did not finish in '+timeout+' ms');
}
/** Memory and processor time of the largest page process, from Linux. Null on other systems. */
export async function pageProcess(browser){
 let found=null;
 for(const entry of await readdir('/proc').catch(()=>[])){
  if(!/^\d+$/.test(entry))continue;
  const command=await readFile('/proc/'+entry+'/cmdline','utf8').catch(()=>'');
  if(!command.includes(browser.processName))continue;
  const status=await readFile('/proc/'+entry+'/status','utf8').catch(()=>''),stat=await readFile('/proc/'+entry+'/stat','utf8').catch(()=>'');
  const bytes=name=>Number(new RegExp(name+':\\s+(\\d+)').exec(status)?.[1]??0)*1024,times=stat.slice(stat.lastIndexOf(')')+2).split(' ');
  const item={residentBytes:bytes('VmRSS'),peakBytes:bytes('VmHWM'),cpuTicks:Number(times[11]??0)+Number(times[12]??0)};
  if(!found||item.peakBytes>found.peakBytes)found=item;
 }
 return found;
}
export const peakPageMemory=async browser=>(await pageProcess(browser))?.peakBytes??null;
/** Share of one processor core the page uses over the next `ms`. Linux counts 100 ticks a second. */
export async function processorShare(browser,ms=1000){
 const before=await pageProcess(browser),start=Date.now();if(!before)return null;
 await wait(ms);
 return Math.round(((await pageProcess(browser)).cpuTicks-before.cpuTicks)/((Date.now()-start)/1000))/100;
}
/** Milliseconds until the page falls idle, or null where it cannot be measured. A browser may let a stopped worker run on briefly. */
export async function timeUntilIdle(browser,limit=15000){
 const start=Date.now();
 while(Date.now()-start<limit){
  const share=await processorShare(browser,250);if(share===null)return null;
  if(share<.2)return Date.now()-start;
 }
 throw Error(browser.engine+': the stopped worker was still running after '+limit+' ms');
}
