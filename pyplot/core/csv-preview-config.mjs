// Immutable staging drafts use an isolated Auth project. The production
// release uses the normal site Auth project on the canonical public domains.
export const CSV_PREVIEW_PROJECT='https://xueafdbavcbnkwcfwinp.supabase.co';
const PRODUCTION_IMPORT_PROJECT='https://prerurzpikodzbnezvgz.supabase.co';
export const PREVIEW_IMPORT_SOURCE_POLICY=Object.freeze({
 kinds:Object.freeze(['csv','tsv','excel','json']),
 maxSourceBytes:5*1024*1024
});

export function isCsvPreview(location){
 if(!location)return false;
 return /^https:\/\/[0-9a-f]{24}--upskillsprint-stagging\.netlify\.app$/.test(location.origin);
}

export function fileImportProject(location){
 if(isCsvPreview(location))return CSV_PREVIEW_PROJECT;
 if(location?.origin==='https://upskillsprint.com'||location?.origin==='https://www.upskillsprint.com'){
  return PRODUCTION_IMPORT_PROJECT;
 }
 return null;
}
