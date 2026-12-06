// Explicit allowlist for the authorized workspace transport. Internal legacy
// service helpers remain available only for compatibility tests.
const operations=new Set(['list','register','registrationStatus','metadata','range','projectNumeric','provenance','revise','delete','duplicate','activate','discoverSource','validateSource','importSource']);
export const isWorkspaceOperation=operation=>typeof operation==='string'&&operations.has(operation);
