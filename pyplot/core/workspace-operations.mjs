// Explicit allowlist for the authorized workspace transport. Internal legacy
// service helpers remain available only for compatibility tests.
const operations=new Set(['list','register','registrationStatus','metadata','range','projectNumeric','provenance','revise','delete','duplicate','activate','discoverSource','validateSource','importSource','explorerPage','explorerProfile','explorerCell','explorerEdit','explorerOverride']);
export const isWorkspaceOperation=operation=>typeof operation==='string'&&operations.has(operation);
const cooperativeExplorer=new Set(['explorerPage','explorerProfile','explorerEdit']);
export const isCooperativeExplorerOperation=operation=>cooperativeExplorer.has(operation);
