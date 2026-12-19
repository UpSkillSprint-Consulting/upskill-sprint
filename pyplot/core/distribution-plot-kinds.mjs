export const DISTRIBUTION_PLOTS=Object.freeze({
  ecdf:'ECDF Plot',
  probability:'Probability Plot',
  'ecdf-probability':'ECDF + Probability Plot',
});
export const isDistributionPlot=kind=>Object.hasOwn(DISTRIBUTION_PLOTS,kind);
