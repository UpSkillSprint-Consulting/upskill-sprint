const assert=require('node:assert/strict');
const {test}=require('node:test');
const {JSDOM}=require('jsdom');

test('the separator reaches its announced maximum with fractional grid widths',async t=>{
 const {addSettingsSidebar}=await import('../pyplot/core/settings-sidebar.mjs');
 const {window}=new JSDOM('<main><form><label>Width <input></label></form></main>');
 t.after(()=>window.close());
 const document=window.document,container=document.querySelector('main'),form=document.querySelector('form');
 let resized;
 window.ResizeObserver=class {constructor(callback){resized=callback;} observe(){}};
 addSettingsSidebar({document,container,content:form});
 const nav=container.querySelector('nav'),divider=container.querySelector('[role=separator]');
 let available=1145.4;
 const navWidth=()=>Math.min(parseFloat(container.style.getPropertyValue('--pp-settings-nav-width'))||371.6,available-184);
 nav.getBoundingClientRect=()=>({width:navWidth()});
 form.getBoundingClientRect=()=>({width:available-navWidth()});
 Object.defineProperty(divider,'offsetWidth',{value:14});
 const press=key=>divider.dispatchEvent(new window.KeyboardEvent('keydown',{key,cancelable:true}));
 resized();
 press('End');
 assert.equal(divider.getAttribute('aria-valuemax'),'961');
 assert.equal(divider.getAttribute('aria-valuenow'),'961');
 press('Home');
 assert.equal(divider.getAttribute('aria-valuenow'),'120');
 available=1145.6;
 resized();
 press('End');
 assert.equal(divider.getAttribute('aria-valuemax'),'962');
 assert.equal(divider.getAttribute('aria-valuenow'),'962');
});

test('the sidebar opens nested settings and searches the visible controls without changing their form',async t=>{
 const {addSettingsSidebar}=await import('../pyplot/core/settings-sidebar.mjs');
 const {window}=new JSDOM(`<main><form>
  <details><summary>Statistics</summary>
   <fieldset><legend>Trendlines</legend><label>Fit method
    <select name="method"><option value="linear">Linear regression</option></select>
   </label><label hidden>Span <input type="number"></label>
   <label style="display:none">Hidden method <input type="text"></label></fieldset>
  </details>
  <details open><summary>Axes</summary><label>Minimum <input name="minimum" type="number" required></label></details>
  <button type="submit">Apply</button>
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
 assert.equal(find('Trendlines').getAttribute('aria-current'),'location');
 assert.ok(form.querySelector('details:last-of-type').hasAttribute('data-pp-setting-excluded'));
 assert.ok(!form.querySelector('button[type=submit]').hasAttribute('data-pp-setting-excluded'));
 assert.equal(find('Fit method'),undefined);
 const search=container.querySelector('[type=search]');
 function query(value){search.value=value;search.dispatchEvent(new window.Event('input',{bubbles:true}));}
 query('Fit method');
 find('Statistics › Trendlines › Fit method').click();
 assert.equal(document.activeElement,control);
 assert.equal(control.value,'linear');
 assert.equal(control.form,form);
 assert.equal(find('Fit method'),undefined);
 assert.equal(container.querySelectorAll('nav [aria-current]').length,1);
 query('hidden method');
 assert.match(container.querySelector('nav').textContent,/No matching settings/);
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
 const minimum=form.querySelector('input[required]');
 minimum.reportValidity();
 assert.equal(document.activeElement,minimum);
 assert.equal(find('Axes').getAttribute('aria-current'),'location');
 assert.ok(details.hasAttribute('data-pp-setting-excluded'));
 assert.equal(new window.FormData(form).get('method'),'linear');
 find('All settings').click();
 assert.equal(form.querySelectorAll('[data-pp-setting-excluded]').length,0);
});

test('a tool sidebar appears when an initially empty settings surface gains controls',async t=>{
 const {addSettingsSidebar}=await import('../pyplot/core/settings-sidebar.mjs');
 const {window}=new JSDOM('<main><section></section></main>');
 t.after(()=>window.close());
 const document=window.document,container=document.querySelector('main'),content=document.querySelector('section');
 addSettingsSidebar({document,container,content});
 assert.equal(container.querySelector('nav').hidden,true);
 assert.equal(container.querySelector('[role=separator]').hidden,true);
 content.innerHTML='<label>Range <input></label>';
 await new Promise(resolve=>setImmediate(resolve));
 const nav=container.querySelector('nav');
 assert.equal(nav.hidden,false);
 assert.equal(container.querySelector('[role=separator]').hidden,false);
 assert.equal(container.querySelector('[type=search]').hidden,false);
 assert.deepEqual([...nav.querySelectorAll('button')].map(node=>node.title),['Settings']);
 assert.equal(nav.querySelector('button').closest('[data-nested]'),null);
 content.insertAdjacentHTML('beforeend','<fieldset><legend>Export</legend><label>Width <input></label></fieldset>');
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual([...nav.querySelectorAll('button')].map(node=>node.title),['All settings','Settings','Export']);
 assert.equal(nav.querySelector('[title="Settings"]').closest('[data-nested]').previousElementSibling.title,'All settings');
 nav.querySelector('[title="Export"]').click();
 content.querySelector('fieldset').hidden=true;
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual([...nav.querySelectorAll('button')].map(node=>node.title),['Settings']);
 assert.equal(nav.querySelector('[aria-current]').title,'Settings');
 assert.equal(content.querySelector('[data-pp-setting-excluded]'),null);
});
