const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {JSDOM}=require('jsdom');
const css=name=>fs.readFileSync(path.join(__dirname,'../pyplot',name),'utf8');

test('a tab list owns only its tabs, and close buttons stay outside it',async()=>{
 const {createTabOwner}=await import('../pyplot/core/tab-owner.mjs');
 const {document}=new JSDOM('<div id="strip"><span><button role="tab" id="a"></button><button>×</button></span><span><button role="tab" id="b"></button><button>×</button></span></div>').window;
 const strip=document.getElementById('strip'),owner=createTabOwner(document,'Worksheets');
 strip.prepend(owner.root);
 owner.own([...strip.querySelectorAll('[role=tab]')]);
 assert.equal(owner.root.getAttribute('role'),'tablist');
 assert.equal(owner.root.getAttribute('aria-label'),'Worksheets');
 assert.equal(owner.root.getAttribute('aria-owns'),'a b');
 assert.equal(owner.root.querySelector('button'),null);
 owner.own([]);
 assert.equal(owner.root.hasAttribute('aria-owns'),false);
});

test('shared click targets are at least 24px, and larger for touch',()=>{
 const app=css('application.css');
 assert.match(app,/:where\(\.pp-app\) :where\(button, select, summary\) \{ min-block-size: 24px; \}/);
 assert.match(app,/@media \(pointer: coarse\) \{\s*:where\(\.pp-app\) :where\(button, select\) \{ min-block-size: 32px; \}/);
 assert.match(css('shell.css'),/#pe-head \.pp-sheet-open \{[^}]*block-size: 24px; min-block-size: 0;/);
});

test('a setup field reached with Tab scrolls clear of the Create bar',()=>{
 assert.match(css('shell.css'),/\.pp-tool-window-body:has\(\.pp-plot-setup-footer\) \{ scroll-padding-block-end: 110px; \}/);
});
