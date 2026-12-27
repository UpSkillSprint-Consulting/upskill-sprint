const assert=require('node:assert/strict');
const {test}=require('node:test');
const {JSDOM}=require('jsdom');

test('the sidebar opens nested settings and searches the visible controls without changing their form',async t=>{
 const {addSettingsSidebar}=await import('../pyplot/core/settings-sidebar.mjs');
 const {window}=new JSDOM(`<main><form>
  <details><summary>Statistics</summary>
   <fieldset><legend>Trendlines</legend><label>Fit method
    <select><option value="linear">Linear regression</option></select>
   </label><label hidden>Span <input type="number"></label></fieldset>
  </details>
 </form></main>`);
 t.after(()=>window.close());
 const document=window.document,container=document.querySelector('main'),form=document.querySelector('form');
 const control=form.querySelector('select'),details=form.querySelector('details');
 addSettingsSidebar({document,container,content:form});
 const find=label=>[...container.querySelectorAll('nav button')].find(button=>button.title===label);
 assert.ok(find('Statistics'));
 assert.equal(container.querySelectorAll('nav button[tabindex="0"]').length,1);
 const statistics=find('Statistics');
 statistics.focus();
 statistics.dispatchEvent(new window.KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));
 assert.equal(document.activeElement,find('Trendlines'));
 assert.equal(document.activeElement.tabIndex,0);
 find('Trendlines').click();
 assert.equal(details.open,true);
 const direct=find('Fit method');
 assert.equal(direct.dataset.depth,'2');
 direct.click();
 assert.equal(document.activeElement,control);
 assert.equal(control.value,'linear');
 assert.equal(control.form,form);
 const search=container.querySelector('[type=search]');
 function query(value){search.value=value;search.dispatchEvent(new window.Event('input',{bubbles:true}));}
 query('span');
 assert.match(container.querySelector('nav').textContent,/No matching settings/);
 const span=form.querySelector('input');
 span.parentElement.hidden=false;
 await new Promise(resolve=>setImmediate(resolve));
 assert.ok(find('Statistics › Trendlines › Span'));
 find('Statistics › Trendlines › Span').click();
 assert.equal(search.value,'');
 assert.equal(document.activeElement,span);
 assert.equal(span.form,form);
});

test('a tool sidebar appears when an initially empty settings surface gains controls',async t=>{
 const {addSettingsSidebar}=await import('../pyplot/core/settings-sidebar.mjs');
 const {window}=new JSDOM('<main><section></section></main>');
 t.after(()=>window.close());
 const document=window.document,container=document.querySelector('main'),content=document.querySelector('section');
 addSettingsSidebar({document,container,content});
 assert.equal(container.querySelector('nav').hidden,true);
 content.innerHTML='<label>Range <input></label>';
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(container.querySelector('nav').hidden,false);
 assert.equal(container.querySelector('[type=search]').hidden,false);
});
