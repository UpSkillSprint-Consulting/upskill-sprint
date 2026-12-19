import {regressionReport,regressionReportTheme} from './simple-regression-report.mjs';

export async function regressionSummaryPng(document,data,graph){
 const report=regressionReport(data);
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
 if(!ctx)throw new Error('The browser could not prepare the regression report.');
 const width=1080,pad=34,body=width-2*pad;
 const colors=regressionReportTheme(graph);
 let drawing=false;
 function box(x,y,w,h,fill){
  if(!drawing)return;
  ctx.fillStyle=fill;ctx.fillRect(x,y,w,h);
 }
 function wrap(value,maxWidth){
  const text=String(value).trim().replace(/\s+/gu,' ');
  const lines=[];
  let line='';
  for(const word of text.split(' ')){
   const combined=line?line+' '+word:word;
   if(ctx.measureText(combined).width<=maxWidth){line=combined;continue;}
   if(line)lines.push(line);
   line='';
   if(ctx.measureText(word).width<=maxWidth){line=word;continue;}
   for(const character of word){
    if(line&&ctx.measureText(line+character).width>maxWidth){lines.push(line);line='';}
    line+=character;
   }
  }
  lines.push(line);
  return lines;
 }
 function text(value,x,y,w,{size=16,weight=400,color=colors.ink,align='left'}={}){
  ctx.font=weight+' '+size+'px '+colors.family;
  const lines=wrap(value,w),lineHeight=Math.ceil(size*1.29);
  if(drawing){
   ctx.fillStyle=color;ctx.textBaseline='top';ctx.textAlign=align;
   const left=align==='right'?x+w:x;
   lines.forEach((line,i)=>ctx.fillText(line,left,y+i*lineHeight));
  }
  return lines.length*lineHeight;
 }
 function pairs(title,rows,x,y,w){
  y+=text(title,x,y,w,{size:17,weight:700})+7;
  const labelWidth=w*.58,gutter=12;
  for(const [label,value] of rows){
   const labelHeight=text(label,x,y,labelWidth-gutter,{color:colors.muted,size:15});
   const valueHeight=text(value,x+labelWidth,y,w-labelWidth,{size:15,weight:600,align:'right'});
   y+=Math.max(labelHeight,valueHeight)+6;
  }
  return y;
 }
 function pairColumns(left,right,y){
  const gap=36,w=(body-gap)/2;
  return Math.max(pairs(left[0],left[1],pad,y,w),pairs(right[0],right[1],pad+w+gap,y,w));
 }
 function table({title,columns,rows},ratios,y){
  y+=text(title,pad,y,body,{size:17,weight:700})+8;
  for(const [rowIndex,cells] of [columns,...rows].entries()){
   const header=rowIndex===0;
   let x=pad;
   const blocks=cells.map((cell,index)=>{
    const w=body*ratios[index],style={size:15,weight:header||index===0?600:400,align:index===0?'left':'right',
     color:header||rowIndex%2===0?colors.shadeInk:colors.ink};
    const block={cell,x,w,style};
    x+=w;
    return block;
   });
   const height=Math.max(...blocks.map(({cell,w,style})=>{
    ctx.font=style.weight+' '+style.size+'px '+colors.family;
    return wrap(cell,w-24).length*20;
   }))+14;
   box(pad,y,body,height,header||rowIndex%2===0?colors.shade:colors.paper);
   box(pad,y+height-1,body,1,colors.rule);
   for(const {cell,x,w,style} of blocks)text(cell,x+12,y+7,w-24,style);
   y+=height;
  }
  return y+18;
 }
 function layout(){
  const title={size:31,weight:700,color:colors.headerInk},subtitle={size:19,weight:600,color:colors.headerInk};
  const context={size:15,color:colors.headerInk};
  const headerHeight=pad+textHeight(report.title,body,title)+8+
   textHeight(report.comparison,body,subtitle)+6+textHeight(report.context.join('  ·  '),body,context)+26;
  box(0,0,width,headerHeight,colors.header);
  let y=pad;
  y+=text(report.title,pad,y,body,title)+8;
  y+=text(report.comparison,pad,y,body,subtitle)+6;
  text(report.context.join('  ·  '),pad,y,body,context);
  y=headerHeight+24;
  if(report.exclusions)y+=text(report.exclusions,pad,y,body,{color:colors.muted})+18;
  for(const model of report.models){
   const groupTitle={size:21,weight:700,color:colors.shadeInk};
   const groupHeight=textHeight(model.title,body-24,groupTitle)+textHeight(model.observations+' observations',body-24,{size:14})+24;
   box(pad,y,body,groupHeight,colors.shade);
   y+=10;
   y+=text(model.title,pad+12,y,body-24,groupTitle)+3;
   y+=text(model.observations+' observations',pad+12,y,body-24,{size:14,color:colors.shadeInk})+18;
   if(model.warning)y+=text(model.warning,pad,y,body,{size:15,color:colors.muted})+14;
   if(model.model){
    y=pairColumns(['Model setup',model.model],['Model fit',model.fit],y)+14;
    y=table(model.coefficients,[.22,.13,.13,.11,.13,.14,.14],y);
    y+=text('Residual diagnostics',pad,y,body,{size:17,weight:700})+10;
    y=pairColumns(['Normality tests',model.diagnostics.slice(0,4)],['Residual and design checks',model.diagnostics.slice(4)],y)+10;
    y=table(model.anova,[.25,.10,.18,.18,.13,.16],y);
   }
   y+=12;
  }
  box(pad,y,body,1,colors.rule);y+=14;
  return y+text(report.assumptions,pad,y,body,{size:14,color:colors.muted})+pad;
 }
 function textHeight(value,w,style){
  const previous=drawing;drawing=false;
  const height=text(value,0,0,w,style);
  drawing=previous;return height;
 }
 const height=Math.ceil(layout());
 const scale=Math.min(2,16384/height,Math.sqrt(24000000/(width*height)));
 canvas.width=Math.floor(width*scale);canvas.height=Math.floor(height*scale);
 ctx.scale(scale,scale);drawing=true;
 box(0,0,width,height,colors.paper);
 layout();
 return new Promise((resolve,reject)=>canvas.toBlob(blob=>{
  if(blob)resolve(blob);else reject(new Error('The browser could not encode the regression summary.'));
 },'image/png'));
}
