const {test}=require('node:test');
const assert=require('node:assert/strict');

test('theme exchange round trips renderer settings and contains no account data',async()=>{
 const {encodeTheme,decodeTheme}=await import('../pyplot/core/theme-exchange.mjs');
 const output=encodeTheme({name:'Lab colors',presetId:'qat-professional',overrides:{fontSize:17,plotColor:'#abc123'},
  owner:'private-account',source:'private-source'});
 assert.deepEqual(decodeTheme(output),{format:'pyplot-theme',schemaVersion:1,name:'Lab colors',
  presetId:'qat-professional',overrides:{fontSize:17,plotColor:'#abc123'}});
 assert.doesNotMatch(output,/private/);
});

test('theme import rejects unsupported schema, data, unknown fields and unsafe formatting',async()=>{
 const {decodeTheme,MAX_THEME_FILE_BYTES}=await import('../pyplot/core/theme-exchange.mjs');
 const valid={format:'pyplot-theme',schemaVersion:1,name:'Example',presetId:'qat-professional',overrides:{}};
 for(const invalid of [
  {...valid,schemaVersion:2},{...valid,presetId:'unknown'}, {...valid,owner:'other'},
  {...valid,overrides:{textColor:'url(https://example.invalid)'}},
  {...valid,overrides:{rawRows:[[42]]}},
  {...valid,name:'with\u0000control'},
  {...valid,overrides:[]},
 ])assert.throws(()=>decodeTheme(JSON.stringify(invalid)));
 assert.throws(()=>decodeTheme(' '.repeat(MAX_THEME_FILE_BYTES+1)));
});
