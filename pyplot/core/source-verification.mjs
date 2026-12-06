import {DataError} from './dataset.mjs';
// Worker-only primitive; caller provides an explicit reviewed byte ceiling.
// WebCrypto whole-buffer hashing is bounded, not incremental. Never call on UI.
export async function verifySourceBlob(blob,expected,{maxBytes,signal}={}){
 const fail=(code,message)=>{throw new DataError(code,message);};
 const abort=()=>{if(signal?.aborted)fail('ABORTED','Source verification cancelled');};
 abort();
 if(!(blob instanceof Blob)||!Number.isSafeInteger(maxBytes)||maxBytes<1||!expected||!Number.isSafeInteger(expected.size)||expected.size<0||typeof expected.sha256!=='string'||!/^[a-f0-9]{64}$/.test(expected.sha256))fail('INVALID_SOURCE_LOCATION','Invalid source verification input');
 if(blob.size!==expected.size||blob.size>maxBytes)fail('DATASET_LIMIT','Source size mismatch or limit exceeded');
 const buffer=await blob.arrayBuffer();abort();
 if(buffer.byteLength!==expected.size)fail('INVALID_SOURCE_LOCATION','Source size changed');
 const hash=await globalThis.crypto.subtle.digest('SHA-256',buffer);abort();
 const sha256=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
 if(sha256!==expected.sha256)fail('INVALID_SOURCE_LOCATION','Source fingerprint mismatch');
 return Object.freeze({size:buffer.byteLength,sha256});
}

// Establish a content fingerprint inside the worker (never on the UI thread).
export async function fingerprintBlob(blob,{maxBytes,signal}={}){
 if(signal?.aborted)throw new DataError('ABORTED','Source fingerprint cancelled');
 if(!(blob instanceof Blob)||!Number.isSafeInteger(maxBytes)||maxBytes<1)throw new DataError('INVALID_SOURCE_LOCATION','Invalid source');
 if(blob.size<1||blob.size>maxBytes)throw new DataError('DATASET_LIMIT','Source is empty or exceeds the size limit');
 const buffer=await blob.arrayBuffer();
 if(signal?.aborted)throw new DataError('ABORTED','Source fingerprint cancelled');
 if(buffer.byteLength!==blob.size)throw new DataError('INVALID_SOURCE_LOCATION','Source size changed');
 const hash=await globalThis.crypto.subtle.digest('SHA-256',buffer);
 if(signal?.aborted)throw new DataError('ABORTED','Source fingerprint cancelled');
 return Object.freeze({size:buffer.byteLength,sha256:Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')});
}
