const version = '3.3.1';
export const PLOTLY_CAPABILITIES = Object.freeze({
  basic: Object.freeze({
    asset: new URL('../../vendor/plotly-basic-3.3.1.min.js', import.meta.url).href,
    version,
    bundledTraces: Object.freeze(['bar', 'pie', 'scatter']),
    qualifiedTraces: Object.freeze(['bar', 'scatter']),
    imageFormats: Object.freeze({ png: 'raster', svg: 'vector' }),
  }),
  spatial: Object.freeze({
    asset: new URL('../../vendor/plotly-gl3d-3.3.1.min.js', import.meta.url).href,
    version,
    bundledTraces: Object.freeze(['scatter', 'scatter3d', 'surface', 'mesh3d', 'cone', 'streamtube', 'volume', 'isosurface']),
    qualifiedTraces: Object.freeze(['scatter3d', 'surface']),
    imageFormats: Object.freeze({ png: 'raster', svg: 'embedded-raster' }),
  }),
  webgl: Object.freeze({
    asset: new URL('../../vendor/plotly-gl2d-3.3.1.min.js', import.meta.url).href,
    version,
    bundledTraces: Object.freeze(['parcoords', 'scatter', 'scattergl', 'splom']),
    qualifiedTraces: Object.freeze(['scattergl']),
    imageFormats: Object.freeze({ png: 'raster', svg: 'embedded-raster' }),
  }),
});
const denseMarkerThreshold = 10_000;
const requests = new WeakMap();

export function loadPlotly(document, { webgl = false, spatial = false } = {}) {
  const variant = spatial ? 'spatial' : webgl ? 'webgl' : 'basic';
  const bundle = PLOTLY_CAPABILITIES[variant];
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
      script.src = bundle.asset;
      script.onload = () => {
        const renderer = document.defaultView.Plotly;
        if (renderer?.version === bundle.version && renderer.react && renderer.purge) resolve(renderer);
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
export function supportsWebGL(document) {
  if (!webglSupport.has(document)) {
    let context;
    try {
      context = document.createElement('canvas').getContext('webgl');
      context?.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      // A denied or broken capability probe should still allow SVG rendering.
      context = null;
    }
    webglSupport.set(document, Boolean(context));
  }
  return webglSupport.get(document);
}

// Dense marker charts need a raster renderer. Keep the exact pairs and fall
// back to SVG when WebGL is unavailable. The caller owns the plot lifetime.
export async function renderScatter(plot, trace, layout, config, {svgTrace=trace,onRendered,extraTraces=[],backgroundTraces=[],forceSvg=false}={}) {
  const document = plot.ownerDocument;
  const traces=Array.isArray(trace)?trace:[trace],svgTraces=Array.isArray(svgTrace)?svgTrace:[svgTrace];
  const total=points=>points.reduce((count,series)=>count+(series.pointCount??series.x.length),0);
  const typed=(series,type)=>{const {pointCount,...trace}=series;return {...trace,type};};
  if (!forceSvg&&traces.every(series=>series.mode==='markers'&&!series.error_x&&!series.error_y&&!series.hovertemplate&&!series.selected) &&
      total(traces) >= denseMarkerThreshold && supportsWebGL(document)) {
    let renderer;
    try {
      renderer = await loadPlotly(document, { webgl: true });
      await renderer.react(plot, [...backgroundTraces,...traces.map(series=>typed(series,'scattergl')), ...extraTraces], layout, config);
      onRendered?.(total(traces));
      return renderer;
    } catch {
      renderer?.purge(plot);
    }
  }
  const renderer = await loadPlotly(document);
  try {
    await renderer.react(plot, [...backgroundTraces,...svgTraces.map(series=>typed(series,'scatter')), ...extraTraces], layout, config);
    onRendered?.(total(svgTraces));
    return renderer;
  } catch (error) {
    renderer.purge(plot);
    throw error;
  }
}
