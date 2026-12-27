const test=require('node:test'),assert=require('node:assert/strict');
const {JSDOM}=require('jsdom');
const load=async()=>({...await import('../pyplot/core/page-colors.mjs'),...await import('../pyplot/core/plotly-theme-adapter.mjs'),
 ...await import('../pyplot/core/theme-catalog.mjs'),...await import('../pyplot/core/light-picture.mjs')});
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));

test('the standard theme follows a dark page live, and chosen themes and colors stay',async()=>{
 const m=await load(),{document}=new JSDOM('<html><body></body></html>').window;
 const paper=(...args)=>m.createPlotlyThemeTemplate(...args).layout.paper_bgcolor;
 const light=paper();let changes=0;
 const stop=m.watchPageColors(document,()=>{changes++;});
 try{
  assert.equal(paper(),light);
  document.documentElement.dataset.theme='dark';await tick();
  assert.equal(changes,1);
  assert.equal(paper(),m.DARK_STANDARD_THEME.colors.paper);
  assert.equal(paper('minitab-classic'),m.getTheme('minitab-classic').colors.paper);
  assert.equal(paper(m.DEFAULT_THEME_ID,{plotColor:'#ffffff'}),light,'a light plot color keeps the dark text that goes with it');
  document.documentElement.lang='fr';document.documentElement.classList.add('other');await tick();
  assert.equal(changes,1);
  document.documentElement.dataset.theme='light';await tick();
  assert.equal(changes,2);assert.equal(paper(),light);
 }finally{document.documentElement.dataset.theme='light';await tick();stop();}
});

test('files, copies and prints use the light standard theme, which is never saved',async()=>{
 const m=await load(),{document}=new JSDOM('<html data-theme="dark"><body></body></html>').window;
 const light=m.getTheme(m.DEFAULT_THEME_ID).colors;
 const stop=m.watchPageColors(document,()=>{});
 try{
  const graph={presetId:m.DEFAULT_THEME_ID,overrides:{},title:'Kept'},picture=m.lightGraph(graph);
  assert.equal(graph.presetId,m.DEFAULT_THEME_ID);assert.equal(picture.title,'Kept');
  assert.equal(m.createPlotlyThemeTemplate(picture.presetId).layout.paper_bgcolor,light.paper);
  const chosen={presetId:'dark-analytics',overrides:{}};
  assert.equal(m.lightGraph(chosen),chosen,'a dark theme picked on purpose exports as picked');
  assert.equal(m.inLightColors(()=>m.createPlotlyThemeTemplate().layout.paper_bgcolor),light.paper);
  assert.equal(m.createPlotlyThemeTemplate().layout.paper_bgcolor,m.DARK_STANDARD_THEME.colors.paper);
  assert.equal(m.getTheme(m.LIGHT_STANDARD_ID),null);
  assert.ok(m.listThemes().every(theme=>theme!==m.DARK_STANDARD_THEME));
 }finally{document.documentElement.dataset.theme='light';await tick();stop();}
 assert.equal(m.lightGraph({presetId:m.DEFAULT_THEME_ID,overrides:{}}).presetId,m.DEFAULT_THEME_ID);
});

test('built-in line colors brighten on dark charts only',async()=>{
 const m=await load(),dark=m.DARK_STANDARD_THEME.colors.plot;
 assert.equal(m.markColor('#a54b49','#ffffff'),'#a54b49');
 assert.notEqual(m.markColor('#a54b49',dark),'#a54b49');
 assert.equal(m.markColor('#f5a35f',dark),'#f5a35f');
});

test('an exported picture takes zoom, 3D view and hidden series from the chart on screen',async()=>{
 const {shownView}=await load(),camera={eye:{x:1,y:2,z:3}};
 assert.deepEqual(shownView({data:[{visible:'legendonly'},{}],layout:{xaxis:{range:[2,4],autorange:false},yaxis:{range:[0,9],autorange:true},scene:{camera},title:{text:'A'}}}),
  {layout:{'xaxis.range':[2,4],'xaxis.autorange':false,'scene.camera':camera},visible:['legendonly',true]});
});
