import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chromium,webkit} from 'playwright';
import {benchmarkRevision} from './pyplot-benchmark-revision.mjs';

const root = process.cwd();
const output = resolve(process.env.PYPLOT_VALIDATION_OUT ?? 'artifacts/pyplot-benchmarks/validation.json');
const fixture = '/scripts/pyplot-fixtures/validation-benchmark.worker.mjs';
const shapes = [[10000,10], [50000,20], [100000,20], [500000,10], [2500,2000]];
const report = {revision:benchmarkRevision(), memory:'Linux sampled whole-browser process-tree PSS', engines:[]};
const server = createServer(async (request,response) => {
  const path = new URL(request.url,'http://localhost').pathname;
  if (path === '/') {
    response.setHeader('Content-Type','text/html');
    response.end('<!doctype html><title>PyPlot validation benchmark</title>');
    return;
  }
  if (path !== fixture && !/^\/pyplot\/core\/(?:ingest\/)?[a-z0-9-]+\.mjs$/.test(path)) {
    response.writeHead(404).end();
    return;
  }
  try {
    const source = await readFile(resolve(root,'.'+path));
    response.setHeader('Content-Type','text/javascript');
    response.end(source);
  } catch { response.writeHead(404).end(); }
});
await new Promise(done => server.listen(0,'127.0.0.1',done));

async function processTreePss(rootPid) {
  if (process.platform !== 'linux') return null;
  const entries = await Promise.all((await readdir('/proc')).filter(id => /^\d+$/.test(id)).map(async id => {
    try {
      const stat = await readFile('/proc/' + id + '/stat','utf8');
      return [Number(id),Number(stat.slice(stat.lastIndexOf(')')+2).split(' ')[1])];
    } catch { return null; }
  }));
  const seen = new Set([rootPid]);
  for (let size; size !== seen.size;) {
    size = seen.size;
    for (const entry of entries) if (entry && seen.has(entry[1])) seen.add(entry[0]);
  }
  let bytes = 0;
  for (const id of seen) {
    try {
      const kib = /^Pss:\s+(\d+) kB/m.exec(await readFile('/proc/' + id + '/smaps_rollup','utf8'));
      if (kib) bytes += Number(kib[1]) * 1024;
    } catch { /* The process may exit during sampling. */ }
  }
  return bytes || null;
}

try {
  for (const engine of [chromium,webkit]) {
    const boundary = await engine.launchServer({headless:true});
    try {
      const browser = await engine.connect(boundary.wsEndpoint());
      const cases = [];
      report.engines.push({name:engine.name(),version:browser.version(),cases});
      for (const [shape,[rows,columns]] of shapes.entries()) {
        const page = await browser.newPage();
        await page.goto('http://127.0.0.1:' + server.address().port);
        await page.evaluate(async ({fixture,shape}) => {
          const {DatasetWorkerClient} = await import('/pyplot/core/worker-client.mjs');
          const client = new DatasetWorkerClient({workerFactory:() => new Worker(fixture,{type:'module'})});
          const data = await client.request('seed',{shape});
          window.validationBench = {client,data};
        },{fixture,shape});
        await page.requestGC();
        const pid = boundary.process().pid, before = await processTreePss(pid);
        let peak = before, sampling, sampleCount = before === null ? 0 : 1;
        const sample = setInterval(() => {
          if (sampling) return;
          sampling = processTreePss(pid).then(bytes => {
            if (bytes !== null) { peak = Math.max(peak ?? 0,bytes); sampleCount++; }
          }).finally(() => { sampling = null; });
        },50);
        let results;
        try {
          results = await page.evaluate(async () => {
            const {client,data} = window.validationBench;
            const pin = {datasetId:data.id,version:1}, columnId = data.columns[0].id;
            const timed = async call => {
              const start = performance.now();
              return {data:await call(),ms:performance.now()-start};
            };
            const request = (op,args,options) => client.request(op,{...pin,...args},options);
            let last = performance.now(), maxGap = 0;
            const timer = setInterval(() => {const now=performance.now();maxGap=Math.max(maxGap,now-last);last=now;},10);
            try {
              const trials = [];
              for (const numericLocale of ['strict','en','eu']) {
                const policy = {numericLocale,missingTokens:['NA'],nonDetectTokens:['ND'],detectionLimit:0.01};
                const infer = await timed(() => request('validationSummary',{inferenceOnly:true,policy}));
                const full = await timed(() => request('validationSummary',{policy}));
                const cached = await timed(() => request('validationSummary',{policy}));
                const single = await timed(() => request('validationSummary',{columnIds:[columnId],policy}));
                const inspect = await timed(() => request('validationInspect',{columnId,policy}));
                const revision = await timed(() => request('validationRevision',{columnId,change:{type:'number',validationPolicy:policy},apply:false}));
                const cells = Object.values(full.data.counts).reduce((sum,count)=>sum+count,0);
                if (cells !== data.rowCount*data.columnCount || infer.data.complete || !cached.data.cached ||
                    single.data.cellsEvaluated !== data.rowCount || inspect.data.observations.length>40 ||
                    revision.data.validation.columns[0].declaredType!=='number') throw Error('Unexpected validation results');
                trials.push({inferenceMs:infer.ms,fullMs:full.ms,cachedMs:cached.ms,singleMs:single.ms,
                  inspectMs:inspect.ms,revisionMs:revision.ms,responseBytes:new TextEncoder().encode(JSON.stringify(full.data)).byteLength});
              }
              const controller = new AbortController();
              let cancellationStart = performance.now();
              const code = await request('validationSummary',{policy:{blankIsMissing:false}},{
                signal:controller.signal,onProgress:()=>{cancellationStart=performance.now();controller.abort();}
              }).then(()=>null,error=>error.code);
              return {trials,maxGap,cancelMs:performance.now()-cancellationStart,code};
            } finally { clearInterval(timer); }
          });
        } finally { clearInterval(sample); await sampling; }
        await page.evaluate(async () => {
          const {client,data} = window.validationBench;
          await client.request('delete',{id:data.id,version:1});
          const reply = await client.request('list');
          if (reply.datasets.length) throw Error('Dataset retained after deletion');
        });
        await page.requestGC();
        const afterDelete = await processTreePss(pid);
        await page.evaluate(() => window.validationBench.client.close());
        await page.close();
        const entry = {rows,columns,...results,before,peak,afterDelete,sampleCount};
        cases.push(entry);
        console.log(engine.name(),JSON.stringify(entry));
        assert.equal(results.code,'ABORTED');
        assert.ok(results.cancelMs<1000 && results.maxGap<1000,'responsive cancellation and main thread');
        for (const trial of results.trials) {
          assert.ok(trial.fullMs<15000 && trial.inferenceMs<5000 && trial.singleMs<5000 &&
            trial.revisionMs<5000 && trial.inspectMs<5000 && trial.cachedMs<1000,'bounded task times');
          assert.ok(trial.responseBytes<8*1024*1024,'bounded summary encoding');
        }
      }
      await browser.close();
    } finally { await boundary.close(); }
  }
} finally {
  await mkdir(resolve(output,'..'),{recursive:true});
  await writeFile(output,JSON.stringify(report,null,2));
  await new Promise(done => server.close(done));
}
