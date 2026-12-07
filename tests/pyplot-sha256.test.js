// Incremental SHA-256 matches WebCrypto across block boundaries and split points.
const test=require('node:test');const assert=require('node:assert/strict');
const mod=import('../pyplot/core/sha256.mjs');
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
test('incremental SHA-256 equals WebCrypto for boundary lengths and random split points',async()=>{
 const {createSha256}=await mod;
 for(const n of [0,1,3,55,56,57,63,64,65,119,120,127,128,1000,65537,300001]){
  const data=new Uint8Array(n);for(let i=0;i<n;i+=65536)data.set(crypto.getRandomValues(new Uint8Array(Math.min(65536,n-i))),i);
  const h=createSha256();let o=0;while(o<n){const k=Math.min(n-o,1+((o*2654435761)>>>0)%300);h.update(data.subarray(o,o+k));o+=k;}
  assert.equal(h.hex(),hex(await crypto.subtle.digest('SHA-256',data)),'length '+n);
 }
 const h=createSha256();h.update(new TextEncoder().encode('abc'));assert.equal(h.hex(),'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
 assert.throws(()=>h.hex());assert.throws(()=>createSha256().update('x'));
});
test('streamed blob fingerprint and verification match WebCrypto and honour cancellation',async()=>{
 const {fingerprintBlob,verifySourceBlob}=await import('../pyplot/core/source-verification.mjs');
 const data=new Uint8Array(3*1048576+17);for(let i=0;i<data.length;i+=65536)data.set(crypto.getRandomValues(new Uint8Array(Math.min(65536,data.length-i))),i);
 const blob=new Blob([data]),ref=hex(await crypto.subtle.digest('SHA-256',data));
 const f=await fingerprintBlob(blob,{maxBytes:4*1048576});assert.deepEqual({...f},{size:data.length,sha256:ref});
 assert.equal((await verifySourceBlob(blob,f,{maxBytes:4*1048576})).sha256,ref);
 await assert.rejects(verifySourceBlob(blob,{size:data.length,sha256:'0'.repeat(64)},{maxBytes:4*1048576}),e=>e.code==='INVALID_SOURCE_LOCATION');
 const c=new AbortController();c.abort();await assert.rejects(fingerprintBlob(blob,{maxBytes:4*1048576,signal:c.signal}),e=>e.code==='ABORTED');
});
