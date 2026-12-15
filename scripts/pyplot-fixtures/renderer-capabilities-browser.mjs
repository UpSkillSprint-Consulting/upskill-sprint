import assert from 'node:assert/strict';
import { PLOTLY_CAPABILITIES } from '../../pyplot/core/plotly-renderer.mjs';

const assets = Object.fromEntries(Object.entries(PLOTLY_CAPABILITIES)
  .map(([id, entry]) => [id, '/vendor/' + entry.asset.split('/').at(-1)]));

async function withPage(browser, origin, label, run, { workspace = false } = {}) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 920 } });
  const requests = [];
  let timer;
  if (process.env.PP_DEBUG) console.log('Renderer case:', label);
  await page.route('**/*', route => new URL(route.request().url()).origin === origin
    ? route.continue() : route.abort());
  page.on('request', request => {
    const url = new URL(request.url());
    if (Object.values(assets).includes(url.pathname)) requests.push(url.pathname);
  });
  try {
    if (workspace) {
      await page.addInitScript(() => {
        const user = { id: 'synthetic-renderer-admin' };
        window.UpskillAuth = {
          getUser: () => user, isConfigured: () => true, onChange: listener => listener(user),
          getClient: () => ({ rpc: async () => ({ data: 'administrator' }) }),
        };
      });
      await page.goto(origin + '/pyplot/');
    } else {
      await page.route(origin + '/pyplot/renderer-fixture', route =>
        route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Renderer fixture</title>' }));
      await page.goto(origin + '/pyplot/renderer-fixture');
    }
    return await Promise.race([
      run(page, requests),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Renderer case timed out: ' + label)), 45_000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
    await page.close();
  }
}

function assertBundle(id, result) {
  const bundle = PLOTLY_CAPABILITIES[id];
  assert.equal(result.version, bundle.version);
  assert.deepEqual(result.traces, bundle.bundledTraces);
}

export async function checkRendererCapabilities(browser, origin) {
  const basic = await withPage(browser, origin, 'cold workspace and Basic exports', async (page, requests) => {
    await page.locator('#pyplot-member').waitFor();
    await page.locator('.pp-shell-welcome').waitFor();
    assert.deepEqual(requests, [], 'Empty workspace must defer both Plotly bundles');
    await page.locator('.pp-shell-menubar summary').filter({ hasText: /^Tools$/ }).click();
    await page.getByRole('link', { name: 'Theme gallery', exact: true }).click();
    await page.locator('#pp-theme-preview-plot .main-svg').first().waitFor();
    assert.deepEqual(requests, [assets.basic], 'The first SVG chart should only fetch Basic');
    const result = await page.evaluate(async () => {
      const { loadPlotly } = await import('/pyplot/core/plotly-renderer.mjs');
      const renderer = await loadPlotly(document);
      const plot = document.body.appendChild(document.createElement('div'));
      try {
        await renderer.react(plot, [
          { type: 'scatter', mode: 'lines+markers', x: [0,1], y: [1,0] },
          { type: 'bar', x: [0,1], y: [2,3] },
        ], { width: 360, height: 260 }, { staticPlot: true });
        const rendered = plot._fullData.map(trace => trace.type);
        const svg = await renderer.toImage(plot, { format: 'svg', width: 360, height: 260 });
        const png = await renderer.toImage(plot, { format: 'png', width: 360, height: 260 });
        const svgContents = decodeURIComponent(svg);
        renderer.purge(plot);
        return {
          version: renderer.version, traces: Object.keys(renderer.PlotSchema.get().traces).sort(), rendered,
          svg: svg.startsWith('data:image/svg+xml,') && svgContents.includes('<svg') && !svgContents.includes('<image'),
          png: png.startsWith('data:image/png;base64,iVBORw0KGgo'),
          disposed: !plot.querySelector('.main-svg, canvas'),
        };
      } finally { plot.remove(); }
    });
    assertBundle('basic', result);
    assert.deepEqual(result.rendered.sort(), PLOTLY_CAPABILITIES.basic.qualifiedTraces);
    assert.ok(result.svg && result.png && result.disposed, 'SVG and PNG exports and purge must succeed');
    assert.deepEqual(requests, [assets.basic], 'Later SVG charts must reuse the bundle');
    return result;
  }, { workspace: true });

  const webgl = await withPage(browser, origin, 'GL2D traces and exports', async (page, requests) => {
    await page.evaluate(() => import('/pyplot/core/plotly-renderer.mjs'));
    assert.deepEqual(requests, [], 'Importing the renderer module must not fetch a Plotly bundle');
    const result = await page.evaluate(async () => {
      const { loadPlotly, renderScatter } = await import('/pyplot/core/plotly-renderer.mjs');
      const plot = document.body.appendChild(document.createElement('div'));
      const x = Array.from({length:10_000}, (_,index)=>index);
      const y = x.map(value=>-value);
      let renderer;
      try {
        renderer = await renderScatter(plot, {x,y,mode:'markers'}, {width:360,height:260}, {staticPlot:true});
        const trace = plot._fullData[0];
        const rendered = trace.type;
        const exact = trace.x.length===x.length && trace.y.length===y.length &&
          x.every((value,index)=>value===trace.x[index] && y[index]===trace.y[index]);
        const bundle = await loadPlotly(document,{webgl:true});
        let svg = null, png = null;
        if (rendered === 'scattergl') {
          const image = await renderer.toImage(plot,{format:'svg',width:360,height:260});
          svg = image.startsWith('data:image/svg+xml,') && decodeURIComponent(image).includes('<image');
          png = (await renderer.toImage(plot,{format:'png',width:360,height:260})).startsWith('data:image/png;base64,iVBORw0KGgo');
        }
        renderer.purge(plot);
        return {version:bundle.version,traces:Object.keys(bundle.PlotSchema.get().traces).sort(),
          rendered,exact,svg,png,disposed:!plot.querySelector('.main-svg, canvas')};
      } finally { plot.remove(); }
    });
    assertBundle('webgl', result);
    assert.ok(result.exact && result.disposed);
    if (result.rendered === 'scattergl') {
      assert.ok(result.svg && result.png, 'WebGL must export PNG and embed raster data in SVG');
      assert.deepEqual(requests, [assets.webgl], 'A dense WebGL chart should only fetch GL2D');
    } else {
      assert.equal(result.rendered, 'scatter');
      assert.notEqual(process.env.PYPLOT_REQUIRE_DENSE_WEBGL, '1', 'This runner requires a working WebGL path');
      assert.equal(requests.filter(path => path === assets.webgl).length, 1);
    }
    return result;
  });

  await withPage(browser, origin, 'SVG fallback after a denied WebGL probe', async (page, requests) => {
    const type = await page.evaluate(async () => {
      const {renderScatter}=await import('/pyplot/core/plotly-renderer.mjs');
      const native=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function (kind,...args) {
        if(kind==='webgl')throw new Error('WebGL probe denied');
        return native.call(this,kind,...args);
      };
      const plot=document.body.appendChild(document.createElement('div'));
      try {
        const x=Array.from({length:10_000},(_,i)=>i);
        const renderer=await renderScatter(plot,{x,y:x,mode:'markers'},{width:360,height:260},{staticPlot:true});
        const type=plot._fullData[0].type;
        renderer.purge(plot);
        return type;
      } finally {
        HTMLCanvasElement.prototype.getContext=native;
        plot.remove();
      }
    });
    assert.equal(type, 'scatter');
    assert.deepEqual(requests, [assets.basic], 'Denied WebGL probe must use SVG only');
  });

  await withPage(browser, origin, 'SVG fallback and a shared GL2D retry', async (page, requests) => {
    await page.route(origin + assets.webgl, route => route.abort(), { times: 1 });
    const result = await page.evaluate(async () => {
      const {loadPlotly,renderScatter}=await import('/pyplot/core/plotly-renderer.mjs');
      const native=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function (kind,...args) {
        return kind==='webgl'?{getExtension:()=>null}:native.call(this,kind,...args);
      };
      const plot=document.body.appendChild(document.createElement('div'));
      try {
        const x=Array.from({length:10_000},(_,i)=>i);
        const fallback=await renderScatter(plot,{x,y:x,mode:'markers'},{width:360,height:260},{staticPlot:true});
        const type=plot._fullData[0].type;
        fallback.purge(plot);
        HTMLCanvasElement.prototype.getContext=native;
        const [first,second]=await Promise.all([loadPlotly(document,{webgl:true}),loadPlotly(document,{webgl:true})]);
        const basic=await loadPlotly(document);
        return {type,shared:first===second,basicRetained:basic===fallback&&basic!==first,
          traces:Object.keys(first.PlotSchema.get().traces).sort()};
      } finally {
        HTMLCanvasElement.prototype.getContext=native;
        plot.remove();
      }
    });
    assert.equal(result.type, 'scatter');
    assert.equal(result.shared, true);
    assert.equal(result.basicRetained, true);
    assert.deepEqual(result.traces, PLOTLY_CAPABILITIES.webgl.bundledTraces);
    assert.deepEqual(requests, [assets.webgl, assets.basic, assets.webgl], 'Failed GL2D load must allow one shared retry');
  });
  return { basic, webgl };
}
