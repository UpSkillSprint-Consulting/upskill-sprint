import {execFileSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {chromium,webkit} from 'playwright';
import {openWorkspaceFixture} from './workspace-persistence-browser.mjs';

const [option,axePath,...extra]=process.argv.slice(2);
if(extra.length||(option&&(option!=='--axe'||!axePath)))throw new Error('Usage: node scripts/pyplot-fixtures/workspace-accessibility.mjs [--axe PATH_TO_AXE_MIN_JS]');
const axeScript=axePath?await readFile(axePath,'utf8'):null;
const root=new URL('../../',import.meta.url);
const commit=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
const dirty=Boolean(execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'}).trim());
const pageAssets=new Set(['/style.css','/site-nav.css','/pyplot/wizard.css']);
const server=createServer(async(req,res)=>{
 try{
  const {pathname}=new URL(req.url,'http://localhost');
  if(req.method!=='GET')return res.writeHead(405).end();
  if(pathname==='/'){
   const page=await readFile(new URL('pyplot/index.html',root),'utf8');
   res.setHeader('Content-Type','text/html; charset=utf-8');
   return res.end(page.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<link\b[^>]*>/gi,''));
  }
  if(!pageAssets.has(pathname)&&!/^\/pyplot\/core\/(?:ingest\/)?[a-z0-9-]+(?:\.worker)?\.mjs$/.test(pathname))
   return res.writeHead(404).end();
  const asset=await readFile(new URL('.'+pathname,root));
  res.setHeader('Content-Type',pageAssets.has(pathname)?'text/css; charset=utf-8':'text/javascript; charset=utf-8');
  res.end(asset);
 }catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const address='http://127.0.0.1:'+server.address().port;

async function scan(page,state){
 const findings=await page.evaluate(async()=>{
  const results=await window.axe.run('#pp-workspace-persistence',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});
  const compact=rule=>({id:rule.id,impact:rule.impact,targets:rule.nodes.map(node=>node.target)});
  return {axe:results.testEngine.version,violations:results.violations.map(compact),manual:results.incomplete.map(compact)};
 });
 return {state,...findings};
}

async function configureLocalContext(browser,viewport){
 const context=await browser.newContext({viewport});
 await context.route('**/*',route=>{
  const url=route.request().url();
  return url.startsWith(address+'/')||url.startsWith('blob:'+address+'/')?route.continue():route.abort();
 });
 return context;
}

try{
 if(axeScript){
  const reports=[];
  for(const engine of [chromium,webkit]){
   const browser=await engine.launch();
   try{
    for(const width of [1280,320]){
     for(const theme of ['light','dark']){
      const context=await configureLocalContext(browser,{width,height:900});
      try{
       const page=await context.newPage(),by=id=>page.locator('#wp-'+id);
       const status=msg=>page.waitForFunction(x=>document.querySelector('#pp-workspace-persistence').getAttribute('aria-busy')==='false'&&
        document.getElementById('wp-status').textContent.includes(x),msg);
       await openWorkspaceFixture(page,address,true);
       await page.evaluate(mode=>document.documentElement.dataset.theme=mode,theme);
       await page.addScriptTag({content:axeScript});
       const states=[await scan(page,'session only')];
       await by('name').fill('Synthetic accessibility workspace');
       await by('consent-check').press('Space');
       await by('enable').press('Enter');await status('Browser-local saving enabled');
       await by('save').press('Enter');await status('Workspace saved locally.');
       states.push(await scan(page,'saved workspaces'));
       await by('export').press('Enter');
       await by('dialog').waitFor();
       states.push(await scan(page,'export confirmation'));
       reports.push({engine:engine.name(),version:browser.version(),width,theme,states});
      }finally{await context.close();}
     }
    }
   }finally{await browser.close();}
  }
  console.log(JSON.stringify({commit,dirty,platform:process.platform,reports},null,2));
  if(reports.some(report=>report.states.some(state=>state.violations.length)))process.exitCode=1;
 }else{
  const browser=await chromium.launch({headless:false});
  try{
   const context=await configureLocalContext(browser,null),page=await context.newPage();
   await openWorkspaceFixture(page,address,true);
   await page.evaluate(()=>{
    const signOut=document.createElement('button');
    signOut.type='button';signOut.textContent='Sign out of synthetic workspace';
    signOut.addEventListener('click',()=>window.workspaceFixture.signOut());
    document.querySelector('#pyplot-member').append(signOut);
   });
   console.log(JSON.stringify({commit,dirty,engine:'chromium',version:browser.version(),platform:process.platform}));
   console.log('Complete the keyboard and screen-reader journey, then close the browser tab to exit.');
   if(!page.isClosed())await page.waitForEvent('close',{timeout:0});
  }finally{await browser.close();}
 }
}finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
