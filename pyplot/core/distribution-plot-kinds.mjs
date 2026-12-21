export const DISTRIBUTION_FIT_COMPARISON='distribution-fit-comparison';
export const DISTRIBUTION_PLOTS=Object.freeze({
  ecdf:'ECDF Plot',
  probability:'Probability Plot',
  [DISTRIBUTION_FIT_COMPARISON]:'Distribution Fit Comparison',
  'ecdf-probability':'ECDF + Probability Plot',
});
export const isDistributionPlot=kind=>Object.hasOwn(DISTRIBUTION_PLOTS,kind);
