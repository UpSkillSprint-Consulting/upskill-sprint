# Phase 2B.06 renderer capability matrix

PyPlot uses two vendored Plotly.js 3.3.1 bundles. The [renderer capability register](../../pyplot/core/plotly-renderer.mjs) identifies the exact assets, their bundled trace types, and the trace and image paths qualified for PyPlot. The browser fixture reads the schema from each actual bundle and compares it to the register.

| Vendored bundle | Trace types registered by Plotly | Qualified use and first load | Image behavior verified |
| --- | --- | --- | --- |
| [Basic](../../vendor/plotly-basic-3.3.1.min.js) | `bar`, `pie`, `scatter` | SVG `bar` for profile results, SVG `scatter` for theme previews and marker rendering. Fetch on the first SVG chart. | PNG raster and SVG vector output for the tested bar and scatter figure. |
| [GL2D](../../vendor/plotly-gl2d-3.3.1.min.js) | `parcoords`, `scatter`, `scattergl`, `splom` | `scattergl` for marker-only scatterplots at 10,000 or more points when the WebGL probe succeeds. Fetch only on that path. | PNG raster. SVG includes the WebGL plot as embedded raster content. |

The other registered traces are inventory entries. Future chart tools need their own trace, rendering, accessibility and export checks before exposure. PyPlot’s statistical histogram uses computed bins displayed as SVG bars. Its current gallery print path uses the existing synthetic preview. The image checks exercise the renderer API directly.

## Loading and fallback

The empty workspace and renderer module import defer both bundles. The loader keeps one promise per document and bundle, so concurrent consumers share an in-flight download and later charts reuse the renderer. Each load checks the pinned Plotly version. A failed request is cleared for retry.

A dense scatter uses the same X/Y values on either rendering path. An unavailable or denied WebGL context takes the SVG path. If GL2D fails to load or render, PyPlot uses Basic and keeps the original pairs. Successful plots and their renderers are disposed by the view’s existing lifetime controls. Profile results retain the accessible data table.

## Focused verification

The [renderer browser fixture](../../scripts/pyplot-fixtures/renderer-capabilities-browser.mjs) observes actual requests from the empty workspace through the first theme chart. It checks trace registration, bundle reuse, SVG and PNG output, disposal, dense chart fidelity, a denied WebGL probe, and a failed GL2D download followed by a shared retry. Chromium and Playwright WebKit use the same loopback assets and synthetic administrator. The shell browser suite runs the fixture in CI.

To run only this fixture, set `PYPLOT_RENDERER_ONLY=1` and run `node scripts/pyplot-shell-browser.mjs` with the repository’s Playwright browsers installed. Set `PYPLOT_REQUIRE_DENSE_WEBGL=1` to require successful WebGL rendering on the test host. A runner without WebGL can still qualify the SVG fallback and the bundled trace inventory.
