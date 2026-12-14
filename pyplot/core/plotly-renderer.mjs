const bundles = {
  basic: new URL('../../vendor/plotly-basic-3.3.1.min.js', import.meta.url),
  webgl: new URL('../../vendor/plotly-gl2d-3.3.1.min.js', import.meta.url),
};
const requests = new WeakMap();

export function loadPlotly(document, { webgl = false } = {}) {
  const variant = webgl ? 'webgl' : 'basic';
  let cache = requests.get(document);
  if (!cache) {
    cache = new Map();
    requests.set(document, cache);
  }
  if (!cache.has(variant)) {
    const request = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      const fail = () => {
        script.remove();
        reject(new Error('Plotly could not be loaded'));
      };
      script.src = bundles[variant].href;
      script.onload = () => {
        const renderer = document.defaultView.Plotly;
        if (renderer?.react && renderer?.purge) resolve(renderer);
        else fail();
      };
      script.onerror = fail;
      document.head.append(script);
    }).catch(error => {
      cache.delete(variant);
      throw error;
    });
    cache.set(variant, request);
  }
  return cache.get(variant);
}

const webglSupport = new WeakMap();
function supportsWebGL(document) {
  if (!webglSupport.has(document)) {
    const context = document.createElement('canvas').getContext('webgl');
    webglSupport.set(document, Boolean(context));
    context?.getExtension('WEBGL_lose_context')?.loseContext();
  }
  return webglSupport.get(document);
}

// Dense marker charts need a raster renderer. Keep the exact pairs and fall
// back to SVG when WebGL is unavailable. The caller owns the plot lifetime.
export async function renderScatter(plot, trace, layout, config) {
  const document = plot.ownerDocument;
  if (trace.mode === 'markers' && trace.x.length >= 10_000 && supportsWebGL(document)) {
    let renderer;
    try {
      renderer = await loadPlotly(document, { webgl: true });
      await renderer.react(plot, [{ ...trace, type: 'scattergl' }], layout, config);
      return renderer;
    } catch {
      renderer?.purge(plot);
    }
  }
  const renderer = await loadPlotly(document);
  try {
    await renderer.react(plot, [{ ...trace, type: 'scatter' }], layout, config);
    return renderer;
  } catch (error) {
    renderer.purge(plot);
    throw error;
  }
}
