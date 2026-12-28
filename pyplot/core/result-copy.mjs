// Turns a result's conclusion, tables and notes into text for the clipboard: a formatted copy for Word and email,
// and tab-separated rows for a spreadsheet.
const SKIP='[role=status],[data-pp-copy=skip],button,select,input,textarea,form,fieldset,svg,canvas,script,style,.js-plotly-plot,.modebar,[data-pp-chart-frame],.pp-chart-size-options';
const HEADINGS='h2,h3,h4,h5,h6,summary,legend';
const clean=value=>value.replace(/\s+/gu,' ').trim();
const escape=value=>value.replace(/[&<>"]/g,mark=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[mark]);
const minus=value=>/^\u2212[\d.]/u.test(value)?'-'+value.slice(1):value;
const NUMBER=/^-?(\d+|\d{1,3}(,\d{3})+)?(\.\d+)?(e[+-]?\d+)?%?$/i;
const isNumber=value=>/\d/.test(value)&&NUMBER.test(value);
// Some reports are drawn as pictures. The drawing gives its text and tables here, so they can be copied too.
const drawings=new WeakMap();
export const describeDrawing=(node,blocks)=>{drawings.set(node,blocks);};

function textOf(node){
 if(node.nodeType===3)return node.textContent;
 if(node.nodeType!==1||node.hidden||node.matches(SKIP))return '';
 return [...node.childNodes].map(textOf).join('');
}

/** Reads the shown report in order: {type:'heading'|'text'|'item'|'table', ...}. Closed sections are included, controls are not. */
export function reportBlocks(root){
 const blocks=[],text=node=>clean(textOf(node));
 const add=(type,value)=>{if(value&&!(type!=='item'&&blocks.at(-1)?.text===value))blocks.push({type,text:value});};
 (function walk(node){
  for(const child of node.children){
   if(!child.hidden&&drawings.has(child)){blocks.push(...drawings.get(child));continue;}
   if(child.hidden||child.matches(SKIP))continue;
   if(child.matches('table')){
    const caption=child.caption?text(child.caption):'';
    const rows=[...child.rows].filter(row=>!row.hidden).map(row=>({head:row.parentElement.tagName==='THEAD',
     cells:[...row.cells].filter(cell=>!cell.hidden).flatMap(cell=>[minus(text(cell)),...Array(Math.max(0,cell.colSpan-1)).fill('')])}));
    if(rows.length)blocks.push({type:'table',caption,rows});
   }else if(child.matches('dl')){
    const rows=[];
    for(const part of child.querySelectorAll('dt,dd')){
     if(part.tagName==='DT')rows.push({head:false,cells:[text(part)]});
     else if(rows.length)rows.at(-1).cells.push(minus(text(part)));
    }
    if(rows.length)blocks.push({type:'table',caption:'',rows});
   }else if(child.matches(HEADINGS))add('heading',text(child));
   else if(child.matches('p'))add('text',text(child));
   else if(child.matches('li'))add('item',text(child));
   else walk(child);
  }
 })(root);
 // A heading with nothing under it says nothing once its controls are left out.
 return blocks.filter((block,index)=>block.type!=='heading'||blocks[index+1]&&blocks[index+1].type!=='heading');
}

export function resultClipboard(title,source,blocks){
 // A spreadsheet reads a leading = + - @ as a formula, and "1-2" as a date.
 const plainCell=value=>/^[=+@]|^-(?![\d.]+( \([\w ]+\))?$)/.test(value)&&!isNumber(value)?"'"+value:value;
 const plain=[title,...(source?[source]:[])];
 const html=['<p><b>'+escape(title)+'</b>'+(source?'<br>'+escape(source):'')+'</p>'];
 const border='border:1px solid #b8c2cc;padding:3px 8px;';
 let list=false;
 for(const block of blocks){
  if(list&&block.type!=='item'){html.push('</ul>');list=false;}
  if(block.type==='table'){
   plain.push('',...(block.caption?[block.caption]:[]),...block.rows.map(({cells})=>cells.map(plainCell).join('\t')));
   if(block.caption)html.push('<p><b>'+escape(block.caption)+'</b></p>');
   html.push('<table style="border-collapse:collapse">'+block.rows.map(({head,cells})=>'<tr>'+cells.map(value=>{
    const number=isNumber(value),tag=head?'th':'td';
    return '<'+tag+' style="'+border+'text-align:'+(number?'right':'left')+(number?'':';mso-number-format:\'\\@\'')+'">'+escape(value)+'</'+tag+'>';
   }).join('')+'</tr>').join('')+'</table>');
  }else if(block.type==='item'){
   if(!list){html.push('<ul>');list=true;}
   plain.push('- '+block.text);html.push('<li>'+escape(block.text)+'</li>');
  }else{
   plain.push('',block.text);
   html.push('<p>'+(block.type==='heading'?'<b>'+escape(block.text)+'</b>':escape(block.text))+'</p>');
  }
 }
 if(list)html.push('</ul>');
 return {text:plain.join('\n')+'\n',html:html.join('')};
}

/** Copies {text,html}. Call it inside the click: WebKit refuses a ClipboardItem made later. `allowed` can still stop it. */
export async function copyToClipboard(browser,copy,allowed=Promise.resolve()){
 const {clipboard}=browser.navigator;
 if(browser.ClipboardItem&&clipboard?.write){
  const part=(type,value)=>{const blob=allowed.then(()=>new browser.Blob([value],{type}));void blob.catch(()=>{});return blob;};
  await clipboard.write([new browser.ClipboardItem({'text/html':part('text/html',copy.html),'text/plain':part('text/plain',copy.text)})]);
 }else{
  await allowed;
  await clipboard.writeText(copy.text);
 }
}
