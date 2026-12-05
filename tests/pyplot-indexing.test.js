const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
test('administrator preview is excluded from search indexes and generated sitemap',async()=>{
 const {excludedPrefixes,sitemapEntry}=await import('../scripts/build-sitemap.mjs');
 const html=fs.readFileSync(path.join(root,'pyplot/index.html'),'utf8');
 assert.ok(excludedPrefixes.includes('pyplot/'));
 assert.equal(sitemapEntry('pyplot/index.html',html),null);
 const config=fs.readFileSync(path.join(root,'netlify.toml'),'utf8');
 for(const route of ['/pyplot','/pyplot/*']){
  const block=config.split('[[headers]]').find(x=>x.includes('for = "'+route+'"'));
  assert.ok(block&&block.includes('X-Robots-Tag = "noindex, nofollow"'),route);
 }
});
