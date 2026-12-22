const assert=require('node:assert/strict');
const {test}=require('node:test');

test('QR10 applies shared theme and mark styling without changing data, guides or fit intervals',async()=>{
 const {normalizeQuantileAppearance,quantileAppearanceStyle}=await import('../pyplot/core/quantile-dashboard-appearance.mjs');
 const {getTheme,getPalette}=await import('../pyplot/core/theme-catalog.mjs');
 const graph={presetId:'qat-professional',overrides:{fontSize:16}};
 const traces=[
  {mode:'lines+markers',x:[.1,.9],y:[1,2],line:{dash:'dot'},marker:{opacity:.7}},
  {mode:'lines',x:[.1,.9],y:[0,1],line:{width:0},fill:'tonexty'},
 ];
 const before=structuredClone(traces);
 const appearance={presetId:'dark-analytics',paletteId:'tableau-inspired',fontSize:18,lineWidth:4,markerSize:10,grid:false,legend:false};
 assert.deepEqual(normalizeQuantileAppearance(appearance),appearance);
 const styled=quantileAppearanceStyle(graph,appearance,traces);
 assert.equal(styled.layout.paper_bgcolor,getTheme('dark-analytics').colors.paper);
 assert.deepEqual(styled.layout.colorway,getPalette('tableau-inspired').colors);
 assert.equal(styled.layout.font.size,18);
 assert.equal(styled.layout.xaxis.showgrid,false);
 assert.equal(styled.layout.showlegend,false);
 assert.deepEqual(styled.traces[0].line,{dash:'dot',width:4});
 assert.deepEqual(styled.traces[0].marker,{opacity:.7,size:10});
 assert.equal(styled.traces[1].line.width,0);
 assert.deepEqual(styled.traces[0].x,traces[0].x);
 assert.deepEqual(styled.traces[0].y,traces[0].y);
 assert.deepEqual(traces,before);
 assert.equal(quantileAppearanceStyle(graph,undefined,traces).layout.font.size,16);
 assert.equal(normalizeQuantileAppearance({}),undefined);
 assert.throws(()=>normalizeQuantileAppearance({presetId:'missing'}),{code:'INVALID_QUANTILE_APPEARANCE'});
 assert.throws(()=>normalizeQuantileAppearance({markerSize:80}),{code:'INVALID_QUANTILE_APPEARANCE'});
});
