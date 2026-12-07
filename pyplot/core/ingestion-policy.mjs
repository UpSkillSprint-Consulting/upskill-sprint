import {DataError,DEFAULT_LIMITS} from './dataset.mjs';
// Proposed engineering ceilings, NOT owner approval or an activation flag.
// Encoded bytes are not heap bytes. The wider mixed workload reached 842 MiB
// sampled absolute browser PSS. Keep public import disabled pending parser tests.
const MiB=1048576;
export const DELIMITERS=Object.freeze([',',';','\t','|']);
export const TEXT_ENCODINGS=Object.freeze(['utf-8','utf-16le','utf-16be','windows-1252']);
export const MAX_CLIPBOARD_UNITS=10000000;
export const INGESTION_CEILINGS=Object.freeze({
 maxSourceBytes:50*MiB,maxExpandedBytes:200*MiB,maxEntries:10000,maxEntryRatio:100,ratioMinBytes:MiB,
 columns:DEFAULT_LIMITS.columns,rows:DEFAULT_LIMITS.rows,cells:DEFAULT_LIMITS.cells,
 stringUnits:DEFAULT_LIMITS.stringUnits,metadataUnits:DEFAULT_LIMITS.metadataUnits,
 bytes:80*MiB,batchBytes:MiB,idleMs:30000,maxMs:300000,jsonDepth:64
});
const fail=()=>{throw new DataError('DATASET_LIMIT','Ingestion resource policy exceeded or invalid');};
function cap(value,maximum){if(value===undefined)return maximum;if(!Number.isSafeInteger(value)||value<1||value>maximum)fail();return value;}
export function constrainIngestion(options={}){
 if(!options||typeof options!=='object'||Array.isArray(options))fail();
 const p=INGESTION_CEILINGS,limits={};
 if(options.limits!==undefined&&(!options.limits||typeof options.limits!=='object'||Array.isArray(options.limits)))fail();
 for(const k of ['rows','cells','stringUnits','metadataUnits','bytes','batchBytes'])limits[k]=cap(options.limits?.[k],p[k]);
 if(limits.batchBytes>limits.bytes)limits.batchBytes=limits.bytes;
 const width=cap(options.width,p.columns);
 if(options.width===undefined||width>limits.cells)fail();
 const maxSourceBytes=cap(options.maxSourceBytes,p.maxSourceBytes),idleMs=cap(options.idleMs,p.idleMs),maxMs=cap(options.maxMs,p.maxMs);
 if(maxMs<idleMs||!(options.blob instanceof Blob)||options.blob.size<1||options.blob.size>maxSourceBytes)fail();
 return {...options,width,maxSourceBytes,idleMs,maxMs,limits:Object.freeze(limits)};
}
export function constrainArchive(options={}){
 if(!options||typeof options!=='object'||Array.isArray(options))fail();
 const p=INGESTION_CEILINGS,out={};
 for(const k of ['maxSourceBytes','maxExpandedBytes','maxEntries','maxEntryRatio'])out[k]=cap(options[k],p[k]);
 // Larger ratio threshold would weaken the policy; smaller is allowed.
 out.ratioMinBytes=cap(options.ratioMinBytes,p.ratioMinBytes);
 return Object.freeze({...out,signal:options.signal});
}
