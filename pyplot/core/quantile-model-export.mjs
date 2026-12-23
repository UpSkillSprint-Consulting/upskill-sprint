import {normalizeQuantileDashboard} from './quantile-dashboard-options.mjs';
import {MULTIVARIABLE_QUANTILE_ADAPTER} from './quantile-multivariable-adapter.mjs';

export function quantileFittedModelJson(data,graph,dashboard){
 const {request,observations,result}=data;
 const {columns,terms,metadata,numericDomain,fit,inference,validation}=result;
 const {selectedRowId,reportRow,...view}=normalizeQuantileDashboard(dashboard);
 return JSON.stringify({
  schemaVersion:1,
  kind:'quantile-fitted-model',
  source:request.source,
  recipe:{
   schemaVersion:request.schemaVersion,
   method:request.method,
   methodVersion:request.methodVersion,
   ...(request.selection?{selection:request.selection}:{}),
   options:request.options,
  },
  engine:{
   adapter:fit.adapter,
   solverVersion:fit.solver,
   packageVersion:MULTIVARIABLE_QUANTILE_ADAPTER.packageVersion,
   solverRevision:MULTIVARIABLE_QUANTILE_ADAPTER.solverRevision,
  },
  observations,
  model:{columns,terms,metadata,numericDomain,quantiles:fit.models},
  ...(inference?{inference}:{}),
  ...(validation?{validation:{kind:validation.kind,foldCount:validation.folds.length,pooled:validation.pooled}}:{}),
  presentation:{graph,dashboard:view},
 },null,2)+'\n';
}
