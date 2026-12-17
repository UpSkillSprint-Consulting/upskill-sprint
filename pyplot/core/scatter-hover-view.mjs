import {formatExplorerValue} from './explorer-values.mjs';
import {formatHoverValue,hoverColumnIds,hoverColumnLabel,hoverRows,MAX_HOVER_COLUMNS} from './scatter-hover.mjs';

export function createScatterHoverView(document,field,api,xMeasurement,yMeasurement){
 const element=(tag,text='')=>{const node=document.createElement(tag);node.textContent=text;return node;};
 const panel=element('details');panel.append(element('summary','Point hover'));
 const enabled=field('Show point hover','showHover','checkbox',null,panel);
 const settings=element('div');settings.className='pp-hover-settings';panel.append(settings);
 const showX=field('Show X value','hoverX','checkbox',null,settings);
 const showY=field('Show Y value','hoverY','checkbox',null,settings);
 const showSourceRow=field('Show source row','hoverSourceRow','checkbox',null,settings);
 const digits=field('X and Y decimal places','hoverDigits','number',null,settings);
 Object.assign(digits,{min:0,max:8,step:1,placeholder:'Automatic'});
 const pick=element('fieldset'),picker=element('div');
 picker.className='pp-hover-columns';
 pick.append(element('legend','Worksheet columns'),element('p','Choose up to '+MAX_HOVER_COLUMNS+' columns.'),picker);
 const order=element('fieldset'),list=element('ol');
 order.append(element('legend','Tooltip column order'),list);
 const preview=element('section');
 const heading=element('h4','Tooltip preview'),status=element('p'),values=element('dl');
 status.setAttribute('role','status');
 preview.append(heading,status,values);
 settings.append(pick,order,preview);
 let chosen=[],columns=new Map(),checks=new Map(),data,loading,known;

 function request(){
  return {columnIds:[...chosen],digits:digits.value===''?null:digits.valueAsNumber,
   showX:showX.checked,showY:showY.checked,showSourceRow:showSourceRow.checked};
 }
 function cancelPreview(){
  loading=null;
 }
 function drawRows(sample,row){
  const state=request();
  const valueOf=(id,coordinate=false)=>{
   const entry=sample.get(id);
   if(!entry)return 'Unavailable';
   const {value,column}=entry;
   if(coordinate&&typeof value==='number'&&['number','integer'].includes(column.type)&&Number.isInteger(state.digits))
    return value.toFixed(state.digits);
   return coordinate?formatExplorerValue(value,column.type):formatHoverValue(value,column);
  };
  const rows=hoverRows(state,{x:valueOf(xMeasurement.value,true),y:valueOf(yMeasurement.value,true),sourceRow:String(row+1),
   fields:chosen.map(id=>[hoverColumnLabel(columns.get(id)).slice(0,120),valueOf(id)])});
  status.textContent='Example from source row '+(row+1)+'.';
  values.replaceChildren(...rows.map(([label,value])=>{
   const pair=element('div');
   pair.append(element('dt',label),element('dd',value));return pair;
  }));
 }
 function updatePreview(){
  if(panel.hidden||!panel.open||!enabled.checked){cancelPreview();return;}
  const requestSettings=request();
  const row=data?.result?.alignment.sourceIndices[0];
  const source=data?.request?.source;
  if(row===undefined||!source){
   cancelPreview();values.replaceChildren();status.textContent='No eligible points to preview.';return;
  }
  const {datasetId,version}=source;
  const ids=[...new Set([...chosen,...(requestSettings.showX?[xMeasurement.value]:[]),
   ...(requestSettings.showY?[yMeasurement.value]:[])])].filter(id=>columns.has(id)).sort();
  if(!ids.length){
   cancelPreview();
   if(requestSettings.showSourceRow)drawRows(new Map(),row);
   else {values.replaceChildren();status.textContent='Choose information to show.';}
   return;
  }
  const key=JSON.stringify([datasetId,version,row,ids]);
  if(known?.key===key){cancelPreview();drawRows(known.sample,row);return;}
  if(loading?.key===key)return;
  cancelPreview();
  const pending={key};
  loading=pending;values.replaceChildren();status.textContent='Loading tooltip preview…';
  void api.range({datasetId,version,offset:row,limit:1,columnIds:ids}).then(result=>{
   if(loading!==pending)return;
   if(result.datasetId!==datasetId||result.version!==version||result.offset!==row||result.rowIds.length!==1)throw new Error('The source row is unavailable.');
   const sample=new Map(result.columns.map(({column,values})=>[column.id,{column,value:values[0]}]));
   loading=null;known={key,sample};drawRows(sample,row);
  }).catch(()=>{
   if(loading!==pending)return;
   loading=null;status.textContent='Tooltip preview is unavailable.';
  });
 }
 function move(index,delta,direction){
  const next=index+delta;
  if(next<0||next>=chosen.length)return;
  [chosen[index],chosen[next]]=[chosen[next],chosen[index]];
  renderOrder();
  list.children[next]?.querySelector('[data-direction="'+direction+'"]')?.focus();
  updatePreview();
 }
 function moveButton(label,index,delta,direction){
  const button=element('button','Move '+direction);
  button.type='button';button.dataset.direction=direction;
  button.setAttribute('aria-label','Move '+label+' '+direction);
  button.setAttribute('aria-disabled',String(index+delta<0||index+delta>=chosen.length));
  button.addEventListener('click',()=>move(index,delta,direction));
  return button;
 }
 function renderOrder(){
  order.hidden=!chosen.length;
  list.replaceChildren(...chosen.map((id,index)=>{
   const label=hoverColumnLabel(columns.get(id)),row=element('li');
   row.append(element('span',label),moveButton(label,index,-1,'up'),moveButton(label,index,1,'down'));
   return row;
  }));
  for(const [id,check] of checks){
   check.checked=chosen.includes(id);
   check.disabled=!check.checked&&chosen.length>=MAX_HOVER_COLUMNS;
  }
 }
 function buildPicker(){
  checks=new Map();
  picker.replaceChildren(...[...columns].map(([id,column])=>{
   const label=element('label'),check=element('input');
   check.type='checkbox';checks.set(id,check);
   label.append(check,element('span',hoverColumnLabel(column)));
   check.addEventListener('change',()=>{
    if(check.checked&&chosen.length<MAX_HOVER_COLUMNS)chosen.push(id);
    else if(!check.checked)chosen=chosen.filter(item=>item!==id);
    renderOrder();updatePreview();
   });
   return label;
  }));
  renderOrder();
 }
 function update(){
  settings.hidden=!enabled.checked;
  digits.disabled=!enabled.checked||(!showX.checked&&!showY.checked);
  if(enabled.checked&&panel.open&&!checks.size)buildPicker();
  updatePreview();
 }
 for(const control of [enabled,showX,showY,showSourceRow,xMeasurement,yMeasurement])control.addEventListener('change',update);
 panel.addEventListener('toggle',update);
 digits.addEventListener('input',updatePreview);
 return {
  panel,
  load(scatter,scatterData,hover){
   cancelPreview();
   panel.hidden=!scatter;data=scatterData;
   columns=new Map((data?.worksheetColumns??[]).map(column=>[column.id,column]));
   chosen=hoverColumnIds(hover).filter(id=>columns.has(id));
   checks=new Map();picker.replaceChildren();renderOrder();
   enabled.checked=Boolean(hover);
   showX.checked=hover?.showX!==false;showY.checked=hover?.showY!==false;
   showSourceRow.checked=Boolean(hover?.showSourceRow);
   digits.value=hover?.digits??'';
   update();
  },
  capture(){return enabled.checked?{hover:request()}:{};},
  suspend(){cancelPreview();known=null;data=null;values.replaceChildren();status.textContent='';},
 };
}
