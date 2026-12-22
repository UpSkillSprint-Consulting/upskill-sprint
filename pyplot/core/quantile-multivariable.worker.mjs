import {fitMultivariableQuantiles} from './quantile-multivariable-adapter.mjs';
import {fitQuantileBootstrap} from './quantile-bootstrap.mjs';

self.addEventListener('message',async({data})=>{
 try{
  const result=data?.inference?await fitQuantileBootstrap(data.input,data.inference,{
   onProgress:progress=>self.postMessage({progress}),
  }):await fitMultivariableQuantiles(data,{checkpoint:()=>self.postMessage({running:true})});
  self.postMessage({result});
 }catch(error){
  self.postMessage({error:{code:error.code??'QUANTILE_SOLVER_ERROR',
   message:error.code?error.message:'The multivariable quantile solver failed.'}});
 }
},{once:true});
