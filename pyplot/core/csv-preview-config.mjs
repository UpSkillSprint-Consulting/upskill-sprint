// Only immutable deploy URLs on the private staging site can run this pilot.
export const CSV_PREVIEW_PROJECT='https://xueafdbavcbnkwcfwinp.supabase.co';
export const PREVIEW_IMPORT_SOURCE_POLICY=Object.freeze({
 kinds:Object.freeze(['csv','tsv','excel','json']),
 maxSourceBytes:5*1024*1024
});

export function isCsvPreview(location){
 if(!location)return false;
 return /^https:\/\/[0-9a-f]{24}--upskillsprint-stagging\.netlify\.app$/.test(location.origin);
}
