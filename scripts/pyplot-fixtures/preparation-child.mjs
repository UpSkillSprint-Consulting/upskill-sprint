// CI-only synthetic child. Never served by the production site.
self.onmessage=({data:m})=>{
 if(m?.protocol!==1)return;
 if(m.kind==='cancel'){self.postMessage({protocol:1,kind:'result',ok:true,value:{late:true}});return;}
 if(m.kind!=='prepare')return;
 const {mode,buffer}=m.payload;
 if(mode==='crash')throw Error('Synthetic preparation crash');
 if(mode==='stall'){while(true){}}
 self.postMessage({protocol:1,kind:'progress',sequence:1,completed:1,total:1});
 if(mode==='cancel'||mode==='hold')return;
 const value=mode==='invalid'?{rows:[[{}]]}:{rows:[[new Uint8Array(buffer)[0]]]};
 self.postMessage({protocol:1,kind:'result',ok:true,value});
};
