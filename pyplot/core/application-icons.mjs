// Path commands use the shared 24×24 coordinate system.
// The limit and centerline styles remain distinct in monochrome.
const paths = new Map([
  ['graph', [
    ['axes', 'M3 3v18h18'],
    ['bars', 'M6 18v-4h3v4z M11 18v-8h3v8z M16 18V6h3v12z'],
  ]],
  ['scatterplot', [
    ['axes', 'M3 3v18h18'],
    ['points', 'M6 16h.1 M8 10h.1 M11 15h.1 M14 8h.1 M17 12h.1 M20 5h.1'],
  ]],
  ['scatter-3d', [['axes','M3 17l9 5 9-5V7l-9-5-9 5v10l9-5 9 5 M12 2v20'],['points','M7 11h.1 M15 8h.1 M16 15h.1']]],
  ['marginal-plot', [
    ['axes', 'M3 7v14h14'],
    ['points', 'M6 17h.1 M9 13h.1 M11 16h.1 M15 10h.1'],
    ['marginals', 'M4 5h3V3h3v2h3V2h3v3 M19 8h2v4h-2v4h3v3h-3'],
  ]],
  ['residual360', [['axes','M2 3v7h8 M14 3v7h8 M2 14v8h8 M14 14v8h8'],['points','M4 8h.1 M6 6h.1 M8 4h.1 M16 5h.1 M18 8h.1 M21 6h.1'],['fit','M4 20v-2m2 2v-4m2 4v-2 M15 20l2-4 2 3 2-4']]],
  ['scatter-bubble-fusion', [['axes','M3 3v18h18'],['bubbles','M8 14a2 2 0 1 0 0 4 2 2 0 1 0 0-4 M16 4a4 4 0 1 0 0 8 4 4 0 1 0 0-8 M17 16h.1']]],
  ['scatter-trio', [
    ['axes', 'M2 3v7h8 M14 3v7h8 M8 14v8h9'],
    ['points', 'M4 8h.1 M6 6h.1 M8 5h.1 M16 8h.1 M18 6h.1 M20 5h.1 M10 20h.1 M13 17h.1 M15 16h.1'],
    ['fit', 'M15 8l6-4 M9 20l7-5'],
  ]],
  ['histogram', [
    ['axes', 'M3 4v17h18'],
    ['bars', 'M5 20v-5h4v5 M9 20V9h4v11 M13 20V6h4v14 M17 20v-9h4v9'],
  ]],
  ['pareto', [['axes','M3 3v18h18'],['bars','M6 13h3v5H6z M11 15h3v3h-3z M16 16h3v2h-3z'],['line','M6 10l5-4 5-2h3']]],
  ['time-series', [['axes','M3 3v18h18'],['trend','M5 16l4-6 4 3 5-7 3 2'],['ticks','M8 21v-2m5 2v-2m5 2v-2']]],
  ['bar-chart', [['axes','M3 3v18h18'],['bars','M6 5h12v3H6z M6 10h8v3H6z M6 15h15v3H6z']]],
  ['tornado', [['axes','M12 3v18'],['bars','M3 4h9v3H3z M12 4h9v3h-9z M6 10h6v3H6z M12 10h6v3h-6z M9 16h3v3H9z M12 16h2v3h-2z']]],
  ['one-way-anova', [['axes','M3 3v18h18'],['boxes','M5 12h3v5H5z M10.5 7h3v6h-3z M16 9h3v5h-3z'],['means','M5 14.5h3 M10.5 10h3 M16 11.5h3']]],
  ['two-way-anova', [['axes','M3 3v18h18'],['first','M6 16l6-3 7-7'],['second','M6 8l6 3 7 5']]],
  ['one-sample-t', [['axes','M3 3v18h18'],['box','M9 8h7v7H9z M9 11h7 M12.5 5v3m0 7v3'],['target','M5 13h2m2 0h2m2 0h2m2 0h2m2 0h1']]],
  ['two-sample-t', [['axes','M3 3v18h18'],['boxes','M6 11h4v6H6z M8 8v3m0 6v2 M15 6h4v6h-4z M17 4v2m0 6v3'],['difference','M8 14l9-5']]],
  ['paired-t', [['axes','M3 3v18h18'],['points','M8 8h.1M8 12h.1M8 16h.1M18 5h.1M18 9h.1M18 13h.1'],['pairs','M8 8l10-3M8 12l10-3M8 16l10-3']]],
  ['boxviolin', [['axes','M2 3v18h20'],['box','M4 9h6v7H4z M4 12h6 M7 5v4m0 7v3'],['violin','M16 4c-1 3-4 5-4 8s3 5 4 7c1-2 4-4 4-7s-3-5-4-8z']]],
  ['box-histogram', [['box','M7 3h10v5H7z M12 3v5 M3 5.5h4m10 0h4M3 4v3m18-3v3'],['bars','M3 21v-5h5v5m0 0V11h8v10m0 0v-7h5v7M2 21h20']]],
  ['raincloud', [['cloud','M3 10c2 0 4-6 8-6 4 0 5 5 9 6H3z'],['box','M8 13h8v4H8z M3 15h5m8 0h5m-9-2v4'],['points','M6 20h.1m4 1h.1m4-1h.1m4 1h.1']]],
  ['violin', [['axes','M3 3v18h18'],['violin','M13 3c-1 4-6 5-6 9s5 5 6 8c1-3 6-4 6-8s-5-5-6-9z M13 8v8']]],
  ['generalized-scatter-matrix', [['matrix','M3 3h18v18H3z M12 3v18 M3 12h18'],['bars','M5 10V7h2v3z M8 10V5h2v5z'],['box','M14 7h5 M15 5h3v4h-3z'],['points','M5 19h.1 M7 17h.1 M9 15h.1'],['curve','M14 19q2-8 5 0']]],
  ['scatter-matrix', [['matrix','M3 3h18v18H3z M12 3v18 M3 12h18'],['points','M5 8h.1 M8 5h.1 M15 6h.1 M18 9h.1 M6 17h.1 M9 14h.1 M15 18h.1 M18 15h.1']]],
  ['correlation-heatmap', [['matrix','M3 3h18v18H3z M9 3v18 M15 3v18 M3 9h18 M3 15h18'],['diagonal','M5 7l2-2 M11 13l2-2 M17 19l2-2']]],
  ['correlation-bubble-matrix', [['matrix','M3 3h18v18H3z M3 12h18 M12 3v18'],['bubbles','M9 7.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0 M19 7.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0 M8 16.5h-1 M19 16.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0']]],
  ['density', [['axes','M3 3v18h18'],['curve','M5 18c3 0 3-10 6-10 2 0 3 5 5 5s2-4 4-4']]],
  ['ecdf', [['axes','M3 3v18h18'],['steps','M5 18h4v-4h4v-5h4V5h4']]],
  ['probability', [['axes','M3 3v18h18'],['line','M5 18L20 4'],['points','M7 15h.1 M11 13h.1 M15 8h.1 M18 6h.1']]],
  ['probability-distributions', [['axes','M3 3v18h18'],['line','M5 18C9 18 8 7 13 7s4 11 8 11'],['steps','M16 17v3m2-2v2']]],
  ['distribution-fit-comparison', [['grid','M3 3h18v18H3z M12 3v18 M3 12h18'],['fit','M5 10l5-5 M14 19l5-5'],['points','M8 7h.1 M16 17h.1']]],
  ['ecdf-probability', [['axes','M2 4v16h9 M13 4v16h9'],['steps','M3 17h3v-4h2V8h3'],['line','M14 17l7-10'],['points','M16 15h.1 M18 11h.1 M20 10h.1']]],
  ['boxplot', [['axes','M3 3v18h18'],['box','M9 8h8v8H9z M9 12h8 M13 8V4 M10 4h6 M13 16v3 M10 19h6']]],
  ['stat', [['sigma', 'M19 5H6l6 7-6 7h13']]],
  ['doe', [
    ['cube', 'M4 8l6-5h10v10l-6 7H4zm0 0h10l6-5 M14 8v12 M4 20l6-7h10 M10 3v10'],
    ['vertices', 'M4 8h.1 M10 3h.1 M20 3h.1 M20 13h.1 M14 8h.1 M14 20h.1 M4 20h.1 M10 13h.1'],
  ]],
  ['control', [
    ['limit', 'M2 4h20'], ['limit', 'M2 20h20'],
    ['centerline', 'M2 12h20'],
    ['observations', 'M3 16l4-6 5 4 4-7 5 3'],
    ['points', 'M3 16h.1 M7 10h.1 M12 14h.1 M16 7h.1 M21 10h.1'],
  ]],
  ['capability', [
    ['axis', 'M2 19h20'],
    ['curve', 'M3 17c4 0 4-11 9-11s5 11 9 11'],
    ['limit', 'M5 5v14'], ['limit', 'M19 5v14'],
  ]],
  ['regression', [
    ['axes', 'M3 3v18h18'],
    ['fit', 'M6 18 20 5'],
    ['points', 'M7 15h.1 M10 17h.1 M11 10h.1 M15 12h.1 M17 6h.1 M20 8h.1'],
  ]],
  ['quantile-regression', [
    ['axes', 'M3 3v18h18'],
    ['fits', 'M6 18l14-7M6 15l14-7M6 12l14-7'],
  ]],
  ['new', [['document', 'M13 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9zm0 0v6h6'], ['plus', 'M8 15h8m-4-4v8']]],
  ['open', [['folder', 'M3 17V6h6l3 3h8v3M3 19l3-7h15l-2 7z']]],
  ['save', [['disk', 'M4 3h13l4 4v14H3V4z M8 3v6h8V3 M7 21v-8h10v8']]],
  ['import', [['spreadsheet', 'M12 4h7v16H5v-5 M12 10h7 M12 15h7 M12 15v5'], ['arrow', 'M2 9h9M8 6l3 3-3 3']]],
  ['quick-import', [
    ['document', 'M5 20V4a1 1 0 0 1 1-1h8l5 5v3M14 3v5h5M5 20a1 1 0 0 0 1 1h4'],
    ['lightning', 'M16 10l-5 6h4l-1 6 7-8h-5l1-4z'],
  ]],
  ['paste', [
    ['board', 'M9 4H6a1 1 0 0 0-1 1v15a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1h-3 M9 3h6v4H9z'],
    ['cells', 'M8 11h8v6H8z M8 14h8 M12 11v6'],
  ]],
  ['format', [
    ['tracks', 'M3 6h11 M18 6h3 M3 12h3 M10 12h11 M3 18h9 M16 18h5'],
    ['handles', 'M14 4h4v4h-4z M6 10h4v4h-4z M12 16h4v4h-4z'],
  ]],
  ['print', [['printer', 'M7 7V3h10v4 M7 17H4V8h16v9h-3 M7 14h10v7H7z M7 11h1']]],
  ['undo', [['arrow', 'M8 5l-5 5 5 5 M3 10h11a5 5 0 1 1 0 10h-3']]],
  ['redo', [['arrow', 'M16 5l5 5-5 5 M21 10H10a5 5 0 1 0 0 10h3']]],
  ['help', [['circle', 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z'], ['question', 'M9 9a3 3 0 1 1 5 2c-1 1-2 1-2 3m0 3h.1']]],
]);

export const APPLICATION_ICON_IDS = Object.freeze([...paths.keys()]);

// Icons supplement the caller's visible control label.
export function createApplicationIcon(document, id) {
  const drawing = paths.get(id);
  if (!drawing) throw new RangeError('Unknown PyPlot application icon');
  const namespace = 'http://www.w3.org/2000/svg';
  const icon = document.createElementNS(namespace, 'svg');
  for (const [name, value] of Object.entries({
    class: 'pp-app-icon', viewBox: '0 0 24 24', width: '18', height: '18', fill: 'none',
    stroke: 'currentColor', 'stroke-width': '1.75', 'stroke-linecap': 'round',
    'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false',
    'data-icon': id,
  })) icon.setAttribute(name, value);
  for (const [part, commands] of drawing) {
    const path = document.createElementNS(namespace, 'path');
    path.setAttribute('data-part', part);
    path.setAttribute('d', commands);
    if (part === 'centerline') path.setAttribute('stroke-dasharray', '1 2.5');
    if (part === 'limit') path.setAttribute('stroke-dasharray', '3 2');
    if (part === 'vertices' || part === 'points') path.setAttribute('stroke-width', '2.75');
    icon.append(path);
  }
  return icon;
}
