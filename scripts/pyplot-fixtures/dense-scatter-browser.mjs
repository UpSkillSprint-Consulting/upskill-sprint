import assert from 'node:assert/strict';

export async function checkDenseScatter(page, { benchmark = false } = {}) {
  const cases = await page.evaluate(async ({ benchmark }) => {
    const { renderScatter } = await import('/pyplot/core/plotly-renderer.mjs');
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
        const renderer = await renderScatter(plot, { x, y, mode: 'markers', marker: { size: 3 } },
          { width: 1000, height: 600 }, { staticPlot: true, displayModeBar: false });
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const trace = plot._fullData[0];
        const result = {
          count, variant: trace.type, ms: performance.now() - started,
          exact: x.length === trace.x.length && y.length === trace.y.length &&
            x.every((value, index) => value === trace.x[index] && y[index] === trace.y[index]),
          svgPoints: plot.querySelectorAll('.scatterlayer .point').length,
          canvas: Boolean(plot.querySelector('.gl-canvas-context')),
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
      const renderer = await renderFallback(plot, { x, y, mode: 'markers' },
        { width: 1000, height: 600 }, { staticPlot: true, displayModeBar: false });
      const trace = plot._fullData[0];
      const result = { fallback: trace.type, svgPoints: plot.querySelectorAll('.scatterlayer .point').length,
        exact: x.length === trace.x.length && y.length === trace.y.length &&
          x.every((value, index) => value === trace.x[index] && y[index] === trace.y[index]) };
      renderer.purge(plot);
      return { results, fallback: { ...result, disposed: !plot.querySelector('.main-svg, canvas') } };
    } finally {
      HTMLCanvasElement.prototype.getContext = getContext;
      plot.remove();
    }
  }, { benchmark });

  assert.deepEqual(cases.fallback, { fallback: 'scatter', svgPoints: 10_000, exact: true, disposed: true });
  for (const result of cases.results) {
    assert.equal(result.exact, true);
    assert.equal(result.disposed, true);
    if (result.variant === 'scattergl') assert.equal(result.canvas, true);
    else assert.equal(result.svgPoints, result.count);
    if (process.env.PYPLOT_REQUIRE_DENSE_WEBGL === '1' && result.count >= 10_000) {
      assert.equal(result.variant, 'scattergl');
    }
  }
  return cases;
}
