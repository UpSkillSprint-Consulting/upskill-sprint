import {fitMultivariableQuantiles} from './quantile-multivariable-adapter.mjs';

self.addEventListener('message',async({data})=>{
 try{
  const result=await fitMultivariableQuantiles(data,{checkpoint:()=>self.postMessage({running:true})});
  self.postMessage({result});
 }catch(error){
  self.postMessage({error:{code:error.code??'QUANTILE_SOLVER_ERROR',
   message:error.code?error.message:'The multivariable quantile solver failed.'}});
 }
},{once:true});
