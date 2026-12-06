// XS probe 07: isolate the WORKER_FAILURE seen in p06 case D (typing error path).
const ROOT=process.env.REV??'/home/claude/wt/rev-2de5c07';
const {makeStack,CORE}=await import(ROOT+'/tests/helpers/pyplot-ingestion-stack.mjs');
const {previewFromDiscovery}=await import(CORE+'import-wizard-live.mjs');
const {planConfigurationMapping}=await import(CORE+'configuration-mapping.mjs');
const key=()=>'k_'+crypto.randomUUID().replace(/-/g,'');
for(const header of ['v','SECRET_TOKEN_9f8e','ABC_DEF','abc_def','a_b']){
 const {api}=await makeStack();
 const blob=new Blob([header+'\nabc\n']);
 let stage='discover';
 try{
  const d=await api.discoverSource({blob,source:{kind:'csv'},format:'csv',options:{}});
  const {preview}=previewFromDiscovery(Object.values(d.discovery.previews)[0]);
  const source={version:1,kind:'csv',id:'src-'+crypto.randomUUID().replace(/-/g,''),format:'csv',fingerprint:{size:d.fingerprint.size,lastModified:0,sha256:d.fingerprint.sha256}};
  const configuration={version:1,name:'P',hasHeaders:true,columns:[{id:'c0',name:header,type:'number',roles:[]}]};
  stage='plan';try{planConfigurationMapping(configuration,preview);}catch(e){console.log(header,'plan threw',e.constructor.name,e.code,e.message);}
  stage='validate';const rep=await api.validateSource({blob,source,format:'csv',options:{},configuration,preview}).catch(e=>({err:e.code+': '+e.message}));
  stage='import';await api.importSource({blob,source,format:'csv',options:{},configuration,preview,registrationKey:key()});
  console.log(header,'imported?!');
 }catch(e){console.log(JSON.stringify({header,stage,code:e.code,msg:e.message}));}
}
process.exit(0);
