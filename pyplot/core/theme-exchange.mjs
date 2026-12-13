import {getTheme} from './theme-catalog.mjs';
import {validateOverrides} from './saved-themes.mjs';
import {checkFields} from './validation-policy.mjs';

export const MAX_THEME_FILE_BYTES=8192;
const fields=(value,keys)=>checkFields(value,keys,'INVALID_THEME_FILE');

function normalize(theme){
  fields(theme,['format','schemaVersion','name','presetId','overrides']);
  if(theme.format!=='pyplot-theme'||theme.schemaVersion!==1||!getTheme(theme.presetId)||
     typeof theme.name!=='string'||!theme.name.trim()||theme.name.length>64||/[\u0000-\u001f\u007f]/u.test(theme.name)){
    throw new TypeError('Choose a PyPlot theme file with a supported preset and name.');
  }
  fields(theme.overrides,['plotColor','textColor','fontSize','lineWidth','markerSize','paletteId']);
  const overrides=validateOverrides(theme.overrides);
  if(Object.keys(overrides).length!==Object.keys(theme.overrides).length)throw new TypeError('The theme contains unsupported formatting.');
  return {format:'pyplot-theme',schemaVersion:1,name:theme.name.trim().normalize('NFC'),presetId:theme.presetId,overrides};
}

export function encodeTheme({name,presetId,overrides}){
  return JSON.stringify(normalize({format:'pyplot-theme',schemaVersion:1,name,presetId,overrides}),null,2)+'\n';
}

export function decodeTheme(text){
  if(typeof text!=='string'||new TextEncoder().encode(text).length>MAX_THEME_FILE_BYTES)throw new TypeError('Theme files are limited to 8 KiB.');
  let input;
  try{input=JSON.parse(text.replace(/^\uFEFF/u,''));}
  catch{throw new TypeError('Choose a readable PyPlot theme JSON file.');}
  return normalize(input);
}
