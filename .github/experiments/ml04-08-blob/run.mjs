import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { writeFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium, firefox, webkit } from 'playwright';

const url = 'http://127.0.0.1:8765';
const server = spawn(process.execPath, ['ML04-08_Blob_POC.mjs'], { stdio: 'inherit', env: { ...process.env, PORT:'8765' } });
const ready = async () => {
  for (let i = 0; i < 50; i++) {
    if (server.exitCode !== null) throw new Error('PoC server exited early');
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {}
    await sleep(200);
  }
  throw new Error('PoC server did not start');
};
const expected = [
  ['strict-valid','IMPORT_BLOCKED',1,[],null],
  ['scoped-valid','OK',1,['verified'],42],
  ['scoped-tamper','ASSET_INVALID',1,[],null],
  ['scoped-swap','OK',1,['verified'],42],
  ['legacy-swap','OK',2,['UNVERIFIED'],-1],
];
const records = [];
try {
  await ready();
  for (const [name, engine] of Object.entries({ chromium, firefox, webkit })) {
    let browser;
    const rec = {engine:name, passed:false, console:[]};
    try {
      browser = await engine.launch({headless:true,timeout:30000});
      rec.version = browser.version();
      const ctx = await browser.newContext({bypassCSP:false});
      const page = await ctx.newPage();
      page.on('console', msg => rec.console.push({type:msg.type(),text:msg.text()}));
      page.on('pageerror', err => rec.console.push({type:'pageerror',text:err.message}));
      page.on('requestfailed', req => rec.console.push({type:'requestfailed',text:req.url()+' '+req.failure()?.errorText}));
      const response = await page.goto(url, {waitUntil:'load',timeout:15000});
      if (!response || response.status() !== 200) throw new Error('PoC document did not load');
      await page.waitForFunction(() => (document.querySelector('#json')?.textContent || '').startsWith('{'), undefined, {timeout:65000});
      const json = JSON.parse(await page.locator('#json').textContent());
      rec.browser=json.browser; rec.secure=json.secure; rec.results=json.results;
      rec.checks=expected.map(([id,status,reads,markers,value])=>{
        const r=json.results.find(x=>x.id===id);
        return {id,pass:!!r&&r.pass===true&&r.status===status&&r.reads===reads&&JSON.stringify(r.markers)===JSON.stringify(markers)&&r.value===value&&r.wasm===true&&r.secure===true};
      });
      rec.passed=json.secure===true&&json.results.length===expected.length&&rec.checks.every(x=>x.pass);
      await ctx.close();
    } catch (error) {
      rec.error=String(error.stack || error);
    } finally {
      if (browser) await browser.close().catch(()=>{});
      records.push(rec);
      console.log('POC_RESULT '+JSON.stringify(rec));
    }
  }
  await writeFile('results.json',JSON.stringify(records,null,2)+'\n');
  console.log('Browser summary: '+records.filter(r=>r.passed).length+'/'+records.length+' passed; inspect individual cases and console diagnostics.');
  if (records.length!==3 || records.some(r=>!r.passed)) process.exitCode=1;
} finally {
  server.kill('SIGTERM');
  if (server.exitCode === null && server.signalCode === null) {
    await Promise.race([once(server,'exit'), sleep(2000)]);
  }
}
