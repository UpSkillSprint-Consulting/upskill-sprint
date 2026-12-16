import assert from 'node:assert/strict';

export async function checkDenseScatter(page, { benchmark = false } = {}) {
  const cases = await page.evaluate(async ({ benchmark }) => {
    const { renderScatter } = await import('/pyplot/core/plotly-renderer.mjs');
    const { addMarginalHistograms } = await import('/pyplot/core/marginal-histograms.mjs');
    const layout=()=>({width:1000,height:600,xaxis:{},yaxis:{}});
    const addMarginals=axes=>addMarginalHistograms(axes,{
      top:{bins:[{lower:0,upper:10,count:20}]},right:{bins:[{lower:-1,upper:0,count:20}]},
    },['#2b539e','#007c60','#684ba8']);
    const results = [];
    for (const count of [128, 10_000, 100_000]) {
      if (!benchmark && count === 10_000) continue;
      const plot = document.createElement('div');
      document.body.append(plot);
      const x = Array.from({ length: count }, (_, index) => index);
      const y = x.map(index => Math.sin(index / 17));
      const repetitions = benchmark ? 4 : 1;
      for (let trial = 0; trial < repetitions; trial++) {
        const started = performance.now();
        const axes=layout();
        const extraTraces=count===100_000?addMarginals(axes):[];
        const renderer = await renderScatter(plot, { x, y, mode: 'markers', marker: { size: 3 } },
          axes, { staticPlot: true, displayModeBar: false }, {extraTraces});
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const trace = plot._fullData[0];
        const result = {
          count, variant: trace.type, ms: performance.now() - started,
          exact: x.length === trace.x.length && y.length === trace.y.length &&
            x.every((value, index) => value === trace.x[index] && y[index] === trace.y[index]),
          svgPoints: plot.querySelectorAll('.scatterlayer .point').length,
          canvas: Boolean(plot.querySelector('.gl-canvas-context')),
          ...(extraTraces.length?{marginals:plot.querySelectorAll('.scatterlayer .js-fill').length}:{}),
        };
        renderer.purge(plot);
        result.disposed = !plot.querySelector('.main-svg, canvas');
        if (!benchmark || trial > 0) results.push(result);
      }
      plot.remove();
    }
    const { renderScatter: renderFallback } = await import('/pyplot/core/plotly-renderer.mjs?fallback');
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
      return kind === 'webgl' ? null : getContext.call(this, kind, ...args);
    };
    const plot = document.createElement('div');
    document.body.append(plot);
    try {
      const x = Array.from({ length: 10_000 }, (_, index) => index);
      const y = x.map(index => -index);
      const axes=layout();
      const renderer = await renderFallback(plot, { x, y, mode: 'markers' },
        axes, { staticPlot: true, displayModeBar: false }, {extraTraces:addMarginals(axes)});
      const trace = plot._fullData[0];
      const result = { fallback: trace.type, svgPoints: plot.querySelectorAll('.scatterlayer .point').length,
        marginals:plot.querySelectorAll('.scatterlayer .js-fill').length,
        exact: x.length === trace.x.length && y.length === trace.y.length &&
          x.every((value, index) => value === trace.x[index] && y[index] === trace.y[index]) };
      renderer.purge(plot);
      return { results, fallback: { ...result, disposed: !plot.querySelector('.main-svg, canvas') } };
    } finally {
      HTMLCanvasElement.prototype.getContext = getContext;
      plot.remove();
    }
  }, { benchmark });

  assert.deepEqual(cases.fallback, { fallback: 'scatter', svgPoints: 10_000, marginals:2, exact: true, disposed: true });
  for (const result of cases.results) {
    assert.equal(result.exact, true);
    assert.equal(result.disposed, true);
    if(result.count===100_000)assert.equal(result.marginals,2);
    if (result.variant === 'scattergl') assert.equal(result.canvas, true);
    else assert.equal(result.svgPoints, result.count);
    if (process.env.PYPLOT_REQUIRE_DENSE_WEBGL === '1' && result.count >= 10_000) {
      assert.equal(result.variant, 'scattergl');
    }
  }
  return cases;
}
