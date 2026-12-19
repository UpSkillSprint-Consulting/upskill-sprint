import { getPalette, getTheme } from './theme-catalog.mjs';
import {normalizeAdaptiveFormat} from './adaptive-chart-format.mjs';

export function validateOverrides(overrides) {
  const result = {};
  for (const [field, value] of Object.entries(overrides)) {
    switch (field) {
      case 'plotColor':
      case 'textColor':
        if (typeof value === 'string' && /^#[a-f0-9]{6}$/i.test(value)) result[field] = value;
        break;
      case 'fontSize':
        if (Number.isInteger(value) && value >= 8 && value <= 32) result[field] = value;
        break;
      case 'lineWidth':
        if (typeof value === 'number' && Number.isInteger(value * 2) && value >= 0.5 && value <= 8) result[field] = value;
        break;
      case 'markerSize':
        if (Number.isInteger(value) && value >= 2 && value <= 20) result[field] = value;
        break;
      case 'paletteId':
        if (getPalette(value)?.kind === 'categorical') result[field] = value;
        break;
    }
  }
  return result;
}

function readTheme(record) {
  const { name, presetId, overrides } = record;
  if (typeof name !== 'string' || !name || name.length > 64 || /[\u0000-\u001f\u007f]/u.test(name) || !getTheme(presetId) ||
    !overrides || typeof overrides !== 'object' || Array.isArray(overrides)) return null;
  return { name, presetId, overrides: validateOverrides(overrides) };
}

export function createSavedThemeStore(openDatabase = () => globalThis.indexedDB.open('pyplot-saved-themes', 1)) {
  async function run(mode, operation) {
    const db = await new Promise((resolve, reject) => {
      const request = openDatabase();
      request.onupgradeneeded = () => {
        request.result.createObjectStore('themes', { keyPath: ['owner', 'key'] }).createIndex('owner', 'owner');
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise((resolve, reject) => {
        const transaction = db.transaction('themes', mode);
        const request = operation(transaction.objectStore('themes'));
        transaction.oncomplete = () => resolve(request.result);
        transaction.onabort = () => reject(request.error ?? transaction.error);
      });
    } finally {
      db.close();
    }
  }
  return {
    async listFormatting(owner) {
      const records=await run('readonly',store=>store.index('owner').getAll(owner));
      return records.flatMap(({key,formatting,name})=>{
        if(!formatting||!key.startsWith('\u0000format:')||typeof name!=='string')return [];
        try{return [{key,name,settings:normalizeAdaptiveFormat(formatting)}];}
        catch{return [];}
      });
    },
    async saveFormatting(owner,name,settings,isCurrent) {
      name=name.trim().normalize('NFC');
      if(!name||name.length>64||/[\u0000-\u001f\u007f]/u.test(name))throw new TypeError('Enter a preset name between 1 and 64 characters.');
      const key='\u0000format:'+name.toLowerCase(),formatting=normalizeAdaptiveFormat(settings);
      await run('readwrite',store=>{
        if(!isCurrent())throw new Error('The formatting session ended.');
        return store.add({owner,key,name,formatting});
      });
      return {key,name};
    },
    async list(owner) {
      const records = await run('readonly', store => store.index('owner').getAll(owner));
      return records.flatMap(record => {
        const theme = readTheme(record);
        return theme ? [{ ...theme, key: record.key }] : [];
      });
    },
    async favorites(owner) {
      const records = await run('readonly', store => store.index('owner').getAll(owner));
      return records.flatMap(record => getTheme(record.favorite) ? [record.favorite] : []);
    },
    async setFavorite(owner,presetId,favorite,isCurrent) {
      if(!getTheme(presetId))throw new TypeError('Choose a built-in theme.');
      const key='\u0000favorite:'+presetId;
      await run('readwrite',store=>{
        if(!isCurrent())throw new Error('Theme session ended.');
        return favorite ? store.put({owner,key,favorite:presetId}) : store.delete([owner,key]);
      });
    },
    async save(owner, name, presetId, overrides, isCurrent) {
      const theme = readTheme({ name: name.trim().normalize('NFC'), presetId, overrides });
      if (!theme) throw new TypeError('Enter a theme name between 1 and 64 characters.');
      const key = theme.name.toLowerCase();
      await run('readwrite', store => {
        if (!isCurrent()) throw new Error('Theme session ended.');
        return store.add({ ...theme, key, owner });
      });
      return { ...theme, key };
    },
  };
}
