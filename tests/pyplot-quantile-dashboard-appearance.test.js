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

test('QR10 panel overrides preserve the shared style and guard incompatible scales',async()=>{
 const {quantileAppearanceStyle,quantilePanelAxis}=await import('../pyplot/core/quantile-dashboard-appearance.mjs');
 const graph={presetId:'qat-professional',overrides:{}};
 const traces=[{mode:'lines+markers',x:[1,10],y:[-1,1]},
  {mode:'lines',x:[1,10],y:[0,2],fill:'tonexty',fillcolor:'rgba(1, 2, 3, 0.2)',line:{width:0}}];
 const shared={grid:false,lineWidth:2};
 const panel={grid:true,xLabel:'Diameter',xScale:'log',xMin:1,xMax:100,lineColor:'#abcdef',bandOpacity:0};
 const styled=quantileAppearanceStyle(graph,shared,traces,panel);
 assert.equal(styled.layout.xaxis.showgrid,true);
 assert.equal(quantileAppearanceStyle(graph,shared,traces).layout.xaxis.showgrid,false);
 assert.deepEqual(styled.traces[0].line,{width:2,color:'#abcdef'});
 assert.equal(styled.traces[1].fillcolor,'rgba(1, 2, 3, 0)');
 assert.equal(styled.traces[1].line.width,0);
 const axis={title:{text:'Value'}};
 const adjusted=quantilePanelAxis(axis,traces,'x',panel);
 assert.deepEqual(adjusted.layout.range,[0,2]);
 assert.equal(adjusted.layout.title.text,'Diameter');
 assert.equal(adjusted.linked,false);
 const partial=quantilePanelAxis(axis,traces,'x',{xMin:1,xScale:'reversed'});
 assert.deepEqual(partial.layout.range,[null,1]);
 assert.equal(partial.layout.autorange,'max reversed');
 assert.match(quantilePanelAxis(axis,traces,'y',{yScale:'log'}).note,/positive/);
 assert.match(quantilePanelAxis(axis,[{x:['Day','Night']}],'x',panel).note,/categorical/);
});

test('QR10 linked axes and marks preserve worksheet identity across repeated predictions',async()=>{
 const {linkedQuantileRange,linkedWorksheetPoints}=await import('../pyplot/core/quantile-dashboard-linking.mjs');
 assert.deepEqual(linkedQuantileRange({'xaxis.range[0]':.2,'xaxis.range[1]':.8}),[.2,.8]);
 assert.equal(linkedQuantileRange({'xaxis.autorange':true}),null);
 assert.equal(linkedQuantileRange({'yaxis.range':[.2,.8]}),undefined);
 assert.equal(linkedQuantileRange({'xaxis.range':[.8,.2]}),undefined);
 const customdata=[['id-a',4],['id-b',4],['id-a',4]];
 assert.deepEqual(linkedWorksheetPoints({customdata,meta:{worksheetRows:true}},'id-a'),[0,2]);
 assert.equal(linkedWorksheetPoints({customdata},'id-a'),null);
});

test('Quantile360 applies saved theme colors, typography, palette, and marks at both appearance scopes',async()=>{
 const {normalizeQuantileAppearance,quantileAppearanceStyle}=await import('../pyplot/core/quantile-dashboard-appearance.mjs');
 const {getTheme,getPalette}=await import('../pyplot/core/theme-catalog.mjs');
 const customTheme={name:'Pressure Review',presetId:'dark-analytics',
  overrides:{plotColor:'#132539',textColor:'#e7f2ff',fontSize:30,lineWidth:3.5,markerSize:19,paletteId:'tableau-inspired'}};
 const graph={presetId:'qat-professional',overrides:{}};
 const traces=[{mode:'lines+markers',line:{dash:'dot'},marker:{opacity:.7}}];
 assert.deepEqual(normalizeQuantileAppearance({customTheme}),{customTheme});
 const themed=quantileAppearanceStyle(graph,{customTheme},traces);
 assert.equal(themed.layout.paper_bgcolor,getTheme(customTheme.presetId).colors.paper);
 assert.equal(themed.layout.plot_bgcolor,customTheme.overrides.plotColor);
 assert.equal(themed.layout.font.color,customTheme.overrides.textColor);
 assert.equal(themed.layout.font.size,30);
 assert.deepEqual(themed.layout.colorway,getPalette('tableau-inspired').colors);
 assert.deepEqual(themed.traces[0].line,{dash:'dot',width:3.5});
 assert.deepEqual(themed.traces[0].marker,{opacity:.7,size:19});
 const individual=quantileAppearanceStyle(graph,{fontSize:16},traces,{customTheme,grid:false});
 assert.equal(individual.layout.font.size,30);
 assert.equal(individual.layout.xaxis.showgrid,false);
 const builtIn=quantileAppearanceStyle(graph,{customTheme},traces,{presetId:'qat-professional'});
 assert.equal(builtIn.layout.plot_bgcolor,getTheme('qat-professional').colors.plot);
 assert.throws(()=>normalizeQuantileAppearance({customTheme,presetId:'qat-professional'}),{code:'INVALID_QUANTILE_APPEARANCE'});
 assert.throws(()=>normalizeQuantileAppearance({customTheme:{...customTheme,overrides:{fontSize:40}}}),
  {code:'INVALID_QUANTILE_APPEARANCE'});
});
