// Reproduces scripts/pyplot-regression-compare.mjs normalize() (line 8 at 090631d) on the two CI checkout roots.
function normalize(value){return String(value??'').replace(/\\/g,'/').replace(/(?:file:\/\/)?\/[^\s"'<>]*?\/(tests|scripts|pyplot|netlify|node_modules)\//g,'$1/');}
const cases=[
 ["/home/runner/work/_temp/pyplot-base/test-bank-phase2-quality-assurance.js","/home/runner/work/upskill-sprint/upskill-sprint/test-bank-phase2-quality-assurance.js"],
 ["/home/runner/work/_temp/pyplot-base/tests/x.test.js","/home/runner/work/upskill-sprint/upskill-sprint/tests/x.test.js"]];
for(const [b,c] of cases)console.log(JSON.stringify({baseline:normalize(b),candidate:normalize(c),equal:normalize(b)===normalize(c)}));
