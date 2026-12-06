import {DataError} from './dataset.mjs';
import {createSha256} from './sha256.mjs';
// Worker-only primitives; callers provide an explicit reviewed byte ceiling.
// Sources are hashed in 1 MiB slices with an incremental SHA-256 (PERF-04):
// memory stays constant instead of holding a full copy of the source, and
// cancellation is checked between slices. Never call on the UI thread.
const SLICE=1048576;
async function hashBlob(blob,signal,abortCode,onProgress){
 const h=createSha256();let read=0;
 for(let o=0;o<blob.size;o+=SLICE){
  if(signal?.aborted)throw new DataError('ABORTED',abortCode);
  const part=new Uint8Array(await blob.slice(o,Math.min(blob.size,o+SLICE)).arrayBuffer());
  read+=part.byteLength;h.update(part);
  try{onProgress?.(read);}catch{}
 }
 if(signal?.aborted)throw new DataError('ABORTED',abortCode);
 return {size:read,sha256:h.hex()};
}
// expected.sha256 === null establishes the fingerprint (ARC-10: the source is
// hashed once per operation, by the transport, instead of twice).
export async function verifySourceBlob(blob,expected,{maxBytes,signal,onProgress}={}){
 const fail=(code,message)=>{throw new DataError(code,message);};
 const abort=()=>{if(signal?.aborted)fail('ABORTED','Source verification cancelled');};
 abort();
 if(!(blob instanceof Blob)||!Number.isSafeInteger(maxBytes)||maxBytes<1||!expected||!Number.isSafeInteger(expected.size)||expected.size<0||(expected.sha256!==null&&(typeof expected.sha256!=='string'||!/^[a-f0-9]{64}$/.test(expected.sha256))))fail('INVALID_SOURCE_LOCATION','Invalid source verification input');
 if(blob.size!==expected.size||blob.size>maxBytes)fail('DATASET_LIMIT','Source size mismatch or limit exceeded');
 const {size,sha256}=await hashBlob(blob,signal,'Source verification cancelled',onProgress);
 if(size!==expected.size)fail('INVALID_SOURCE_LOCATION','Source size changed');
 if(expected.sha256!==null&&sha256!==expected.sha256)fail('INVALID_SOURCE_LOCATION','Source fingerprint mismatch');
 return Object.freeze({size,sha256});
}

// Establish a content fingerprint inside the worker (never on the UI thread).
export async function fingerprintBlob(blob,{maxBytes,signal}={}){
 if(signal?.aborted)throw new DataError('ABORTED','Source fingerprint cancelled');
 if(!(blob instanceof Blob)||!Number.isSafeInteger(maxBytes)||maxBytes<1)throw new DataError('INVALID_SOURCE_LOCATION','Invalid source');
 if(blob.size<1||blob.size>maxBytes)throw new DataError('DATASET_LIMIT','Source is empty or exceeds the size limit');
 const {size,sha256}=await hashBlob(blob,signal,'Source fingerprint cancelled');
 if(size!==blob.size)throw new DataError('INVALID_SOURCE_LOCATION','Source size changed');
 return Object.freeze({size,sha256});
}
