// Copy results: a report becomes formatted HTML and tab-separated text.
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {JSDOM}=require('jsdom');
const module_=import('../pyplot/core/result-copy.mjs');
const page=html=>{const {document}=new JSDOM('<div id="root">'+html+'</div>').window;return document.getElementById('root');};

test('the conclusion, tables, definitions and notes keep their order, without controls or hints',async()=>{
 const {reportBlocks,resultClipboard}=await module_;
 const root=page('<p>There is evidence.</p><p hidden>Hidden</p><p role="status">Select a point</p><label>Charts <select><option>One</option></select></label>'+
  '<table><caption>Test</caption><thead><tr><th>Difference</th><th>P-Value</th></tr></thead><tbody><tr><td>\u22123.4</td><td>&lt; 0.001</td></tr></tbody></table>'+
  '<details><summary>Limits</summary><table><tr><td>UCL</td><td>5</td></tr></table></details><details><summary>Chart size</summary><input></details>'+
  '<h4>Method</h4><dl><dt>Difference</dt><dd>A &amp; B</dd></dl><ul><li><strong>Normality:</strong> fine</li></ul><div data-pp-copy="skip"><p>Drag a box</p></div>');
 const blocks=reportBlocks(root),{text,html}=resultClipboard('2-Sample t','Source: a.csv, version 1',blocks);
 assert.equal(text,'2-Sample t\nSource: a.csv, version 1\n\nThere is evidence.\n\nTest\nDifference\tP-Value\n-3.4\t< 0.001\n\nLimits\n\nUCL\t5\n\nMethod\n\nDifference\tA & B\n- Normality: fine\n');
 const copy=page(html);
 assert.equal(copy.querySelectorAll('table').length,3);
 assert.equal(copy.querySelector('table').rows[1].cells[0].textContent,'-3.4');
 assert.equal(copy.querySelector('table').rows[1].cells[0].style.textAlign,'right');
 assert.equal(copy.querySelector('li').textContent,'Normality: fine');
 assert.doesNotMatch(html,/Drag|Select|Hidden|Chart size/);
});

test('worksheet text cannot become a formula, a date or markup when pasted',async()=>{
 const {resultClipboard}=await module_;
 const cells=['=HYPERLINK("x")','+cmd','-2+3','@a','<img src=x onerror=1>','1-2','-0.07 (small)','-5.5%','1,234'];
 const {text,html}=resultClipboard('T','',[{type:'table',caption:'',rows:[{head:false,cells}]}]);
 assert.equal(text.split('\n').at(-2),['\'=HYPERLINK("x")',"'+cmd","'-2+3","'@a",'<img src=x onerror=1>','1-2','-0.07 (small)','-5.5%','1,234'].join('\t'));
 const copy=page(html);
 assert.equal(copy.querySelector('img'),null);
 const asText=[...copy.querySelectorAll('td')].map(cell=>/mso-number-format/.test(cell.getAttribute('style')));
 assert.deepEqual(asText,[true,true,true,true,true,true,true,false,false]);
});

test('a drawn report gives its tables',async()=>{
 const {reportBlocks,describeDrawing}=await module_;
 const root=page('<div data-pp-chart-frame><svg></svg></div>'),table={type:'table',caption:'Capability indices',rows:[{head:false,cells:['Cpk','1.2']}]};
 assert.deepEqual(reportBlocks(root),[]);
 describeDrawing(root.firstElementChild,[table]);
 assert.deepEqual(reportBlocks(root),[table]);
});
