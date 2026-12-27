import {inLightColors,pageIsDark} from './page-colors.mjs';
import {downloadScatterFile} from './scatterplot-export.mjs';

/** Zoom, 3D view and series hidden from the legend live in the drawn chart, so a picture takes them from there. */
export function shownView(from){
 const layout={};
 for(const [key,part] of Object.entries(from.layout??{})){
  if(/^[xy]axis\d*$/.test(key)&&part?.range&&part.autorange!==true)Object.assign(layout,{[key+'.range']:[...part.range],[key+'.autorange']:false});
  if(/^scene\d*$/.test(key)&&part?.camera)layout[key+'.camera']=part.camera;
 }
 return {layout,visible:(from.data??[]).map(trace=>trace.visible??true)};
}

/** A light figure to turn into a picture, with the zoom and hidden series of the chart on screen. */
export function lightPicture(plot,build){
 const {traces,layout}=inLightColors(build),view=shownView(plot),next={...layout};
 for(const [path,value] of Object.entries(view.layout)){
  const [part,key]=path.split('.');next[part]={...next[part],[key]:value};
 }
 return {data:view.visible.length===traces.length?traces.map((trace,index)=>({...trace,visible:view.visible[index]})):traces,layout:next};
}

/** On a dark page, the camera button in a chart's toolbar saves the light version. Elsewhere it stays the standard one. */
export function pictureButton(document,renderer,build,{filename,scale=1}){
 if(!pageIsDark()||!renderer.Icons?.camera)return null;
 return {name:'lightImage',title:'Download plot as a png',icon:renderer.Icons.camera,async click(plot){
  const {width,height}=plot._fullLayout;
  downloadScatterFile(document,filename+'.png',await renderer.toImage(lightPicture(plot,()=>build(width,height)),{format:'png',width,height,scale}));
 }};
}
