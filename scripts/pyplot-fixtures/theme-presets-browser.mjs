import assert from 'node:assert/strict';
import {listThemes} from '../../pyplot/core/theme-catalog.mjs';

export async function checkThemePresets(options){
 const preset=options.getByLabel('Theme preset',{exact:true});
 await preset.waitFor();
 const ids=await preset.locator('option').evaluateAll(items=>items.map(item=>item.value));
 assert.deepEqual(ids,listThemes().map(theme=>theme.id));
}
