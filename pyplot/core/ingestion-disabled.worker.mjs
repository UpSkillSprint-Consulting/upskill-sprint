// Fail closed until a reviewed adapter is implemented and explicitly enabled.
// Never read the source, emit a successful result, or access the registry.
self.addEventListener('message',()=>{self.postMessage({protocol:1,kind:'disabled'});self.close();});
