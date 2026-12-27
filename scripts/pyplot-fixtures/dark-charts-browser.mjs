import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {DARK_STANDARD_THEME,DEFAULT_THEME_ID,getTheme} from '../../pyplot/core/theme-catalog.mjs';

/** The open chart follows the page when it turns dark. Its files stay light, and making one leaves the chart as it was. */
export async function checkDarkCharts(page,panel){
 const paper=()=>page.evaluate(()=>document.querySelector('#pp-result-document .js-plotly-plot')?._fullLayout?.paper_bgcolor);
 const turn=async(theme,color)=>{
  await page.evaluate(value=>{document.documentElement.dataset.theme=value;},theme);
  await page.waitForFunction(value=>document.querySelector('#pp-result-document .js-plotly-plot')?._fullLayout?.paper_bgcolor?.toLowerCase()===value,color.toLowerCase());
 };
 const light=getTheme(DEFAULT_THEME_ID).colors.paper,dark=DARK_STANDARD_THEME.colors.paper;
 await turn('dark',dark);
 const zoomed=await page.evaluate(async()=>{
  const plot=document.querySelector('#pp-result-document .js-plotly-plot'),[low,high]=plot._fullLayout.xaxis.range;
  const range=[low+(high-low)/4,high-(high-low)/4];
  await window.Plotly.relayout(plot,{'xaxis.range':range});plot.dataset.kept='yes';
  return range;
 });
 const menu=panel.locator('summary').filter({hasText:/^Export chart/});
 if(!await menu.evaluate(node=>node.parentElement.open))await menu.click();
 const format=panel.getByLabel('Export format',{exact:true}),before=await format.inputValue();
 await format.selectOption('svg');
 const [file]=await Promise.all([page.waitForEvent('download'),panel.getByRole('button',{name:'Download',exact:true}).click()]);
 const svg=await readFile(await file.path(),'utf8');
 const rgb=color=>'rgb('+[1,3,5].map(at=>parseInt(color.slice(at,at+2),16)).join(', ')+')';
 assert.ok(svg.includes(rgb(light)),'the file has the light background');
 assert.ok(!svg.includes(rgb(dark)),'the file has no dark background');
 const after=await page.evaluate(()=>{
  const plots=document.querySelectorAll('#pp-result-document .js-plotly-plot');
  return {count:plots.length,kept:plots[0].dataset.kept,range:[...plots[0]._fullLayout.xaxis.range],copies:document.querySelectorAll('[data-pp-light-copy]').length};
 });
 assert.deepEqual(after,{count:1,kept:'yes',range:zoomed,copies:0},'the chart on screen keeps its zoom');
 assert.equal((await paper()).toLowerCase(),dark.toLowerCase());
 await format.selectOption(before);await menu.click();
 await turn('light',light);
}
