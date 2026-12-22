import {DISTRIBUTION_FIT_COMPARISON} from './distribution-plot-kinds.mjs';
import {DISTRIBUTIONS,distributionDefinition} from './distribution-fit.mjs';
import {FIT_TESTS} from './distribution-diagnostics.mjs';

export function createDistributionSetupControls({field,form,method}){
  const comparison=method===DISTRIBUTION_FIT_COMPARISON;
  const choices=method==='ecdf'?[['none','No fitted distribution']]:[];
  choices.push(['auto','Compare distributions (AICc)'],...DISTRIBUTIONS.map(({id,label})=>[id,label]));
  const distribution=field('Distribution','',choices);
  distribution.value=method==='ecdf'?'none':comparison?'auto':'normal';
  const candidates=field('Distributions to compare','',DISTRIBUTIONS.map(({id,label})=>[id,label]));
  candidates.multiple=true;candidates.size=6;
  for(const option of candidates.options)option.selected=true;
  const source=field('Parameter source','',[['fit','Fit from measurements'],['known','Use known parameters']]);
  const parameters=Object.fromEntries(['location','shape','scale','threshold'].map(key=>{
    const input=field(key[0].toUpperCase()+key.slice(1),'number');
    input.step='any';return [key,input];
  }));
  const ecdfFit=method!=='probability'&&!comparison?field('Show fitted CDF','checkbox'):null;
  const probabilityFit=method!=='ecdf'?field('Show fitted probability line','checkbox'):null;
  if(ecdfFit)ecdfFit.checked=true;
  if(probabilityFit)probabilityFit.checked=true;
  const units=field('Probability labels','',[['percent','Percent'],['proportion','Proportion']]);
  const confidence=field('Show empirical confidence bands','checkbox');
  const level=field('Confidence level (%)','number');
  Object.assign(level,{min:80,max:99.9,step:'any',value:95});
  const percentile=field('Percentile guide (%)','number'),lookup=field('Look up probability at measurement','number');
  Object.assign(percentile,{min:.001,max:99.999,step:'any',placeholder:'Optional'});
  Object.assign(lookup,{step:'any',placeholder:'Optional'});
  const lower=field('Lower specification limit','number'),upper=field('Upper specification limit','number');
  for(const limit of [lower,upper])Object.assign(limit,{step:'any',placeholder:'Optional'});
  const diagnostics=field('Run fitted goodness-of-fit test','checkbox');
  const fitTest=field('Goodness-of-fit test','',Object.entries(FIT_TESTS));
  const diagnosticLevel=field('Fitted percentile interval confidence (%)','number');
  Object.assign(diagnosticLevel,{min:80,max:95,step:'any',value:95});
  const comparisonTests=comparison?field('Goodness-of-fit p-values','',[
    ['top','Top four fits in each class'],['all','All ranked fits (slower)'],['off','Off'],
  ]):null;
  const diagnosticNote=form.ownerDocument.createElement('p');
  diagnostics.parentElement.after(diagnosticNote);
  function toggle(input,visible,required=false){
    input.parentElement.hidden=!visible;input.disabled=!visible;input.required=visible&&required;
  }
  function update(){
    const model=distributionDefinition(distribution.value),historical=model&&source.value==='known';
    toggle(distribution,!comparison);
    toggle(source,Boolean(model));
    toggle(candidates,!comparison&&distribution.value==='auto',true);
    for(const [key,input] of Object.entries(parameters))toggle(input,Boolean(historical&&model.parameters.includes(key)),true);
    parameters.location.setAttribute('aria-label',model?.family==='lognormal'?'Location (log scale)':'Location');
    parameters.scale.setAttribute('aria-label',model?.family==='lognormal'?'Scale (log scale)':'Scale');
    parameters.location.parentElement.firstChild.textContent=model?.family==='lognormal'?'Location (log scale) ':'Location ';
    parameters.scale.parentElement.firstChild.textContent=model?.family==='lognormal'?'Scale (log scale) ':'Scale ';
    if(ecdfFit)toggle(ecdfFit,distribution.value!=='none');
    toggle(confidence,!comparison);
    toggle(level,!comparison&&confidence.checked,true);
    toggle(diagnostics,Boolean(model));
    toggle(fitTest,Boolean(model&&diagnostics.checked));
    toggle(diagnosticLevel,Boolean(model&&!historical&&diagnostics.checked&&percentile.value!==''));
    diagnosticNote.hidden=!model&&distribution.value!=='auto';
    diagnosticNote.textContent=comparison?
      'All candidates are evaluated. Probability panels can show shaded 95% fitted or reference bands. P-values use simulation and refitting where available.':
      distribution.value==='auto'?'Select one distribution to run a calibrated goodness-of-fit test.':
      'Uses parametric simulation. Enter a percentile guide to also estimate a fitted percentile interval when fitting from measurements.';
  }
  form.addEventListener('change',update);
  percentile.addEventListener('input',update);
  update();
  return {
    update,
    load(options){
      distribution.value=options.distribution;
      for(const option of candidates.options)option.selected=options.comparisonCandidates?.includes(option.value)??true;
      source.value=options.historical?'known':'fit';
      for(const [key,input] of Object.entries(parameters))input.value=options.historical?.[key]??'';
      if(ecdfFit)ecdfFit.checked=options.ecdfFit;
      if(probabilityFit)probabilityFit.checked=options.probabilityFit;
      units.value=options.percent?'percent':'proportion';
      confidence.checked=Boolean(options.confidence);level.value=options.confidence?100*options.confidence:95;
      percentile.value=options.percentile??'';lookup.value=options.lookup??'';
      lower.value=options.specLimits?.lower??'';upper.value=options.specLimits?.upper??'';
      diagnostics.checked=Boolean(options.diagnostics);diagnosticLevel.value=100*(options.diagnostics?.level??.95);
      fitTest.value=options.diagnostics?.test??'ad';
      if(comparisonTests)comparisonTests.value=options.comparisonTests??'top';
      update();
    },
    capture(){
      const selected=[...candidates.selectedOptions].map(option=>option.value);
      const specLimits=Object.fromEntries([['lower',lower],['upper',upper]].filter(([,input])=>input.value!=='').map(([key,input])=>[key,input.valueAsNumber]));
      return {distribution:distribution.value,
        ...(!candidates.disabled&&selected.length!==DISTRIBUTIONS.length?{comparisonCandidates:selected}:{}),ecdfFit:ecdfFit?.checked??true,probabilityFit:probabilityFit?.checked??true,
        ...(!source.disabled&&source.value==='known'?
          {historical:Object.fromEntries(Object.entries(parameters).filter(([,input])=>!input.disabled).map(([key,input])=>[key,input.valueAsNumber]))}:{}),
        percent:units.value==='percent',confidence:comparison ? .95 : confidence.checked?level.valueAsNumber/100:0,
        ...(comparisonTests?{comparisonTests:comparisonTests.value}:{}),
        percentile:percentile.value===''?null:percentile.valueAsNumber,lookup:lookup.value===''?null:lookup.valueAsNumber,
        ...(Object.keys(specLimits).length?{specLimits}:{}),
        ...(!diagnostics.disabled&&diagnostics.checked?{diagnostics:{test:fitTest.value,level:diagnosticLevel.disabled ? .95 : diagnosticLevel.valueAsNumber/100}}:{})};
    },
  };
}

