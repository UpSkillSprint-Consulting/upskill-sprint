import {verifyPortabilityQualification} from './workspace-portability-qualification.mjs';

const form = document.querySelector('#qualification');
const status = document.querySelector('#result');
const saveArchive = document.querySelector('#save-archive');
const saveReport = document.querySelector('#save-report');
const expected = JSON.parse(document.querySelector('#expected').textContent);
let verifiedCopy;
let report;

function download(blob, name) {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  const files = [...form.elements.archives.files];
  const mode = form.elements.mode.value;
  const run = form.querySelector('[type=submit]');
  run.disabled = true;
  verifiedCopy = undefined;
  report = undefined;
  saveArchive.disabled = true;
  saveReport.disabled = true;
  status.textContent = 'Verifying synthetic archives…';
  const context = {
    revision: expected.revision, dirty: expected.dirty, mode,
    device: form.elements.device.value.trim(), os: form.elements.os.value.trim(),
    browser: form.elements.browser.value.trim(), userAgent: navigator.userAgent,
    timestamp: new Date().toISOString()
  };
  try {
    if (!context.device || !context.os || !context.browser) throw new Error('Record the device, operating system, and browser version.');
    const archiveByName = new Map(files.map(file => [file.name, file]));
    if (mode === 'round-trip') {
      if (files.length !== 1) throw new Error('Choose the single archive re-exported by the other device.');
    } else if (files.length !== Object.keys(expected.archives).length ||
        Object.keys(expected.archives).some(name => !archiveByName.has(name))) {
      throw new Error('Select all six named .ppw files from the kit.');
    }
    const result = await verifyPortabilityQualification(expected, name => archiveByName.get(name),
      mode === 'round-trip' ? {roundTrip: files[0]} : undefined);
    verifiedCopy = result.reexport;
    report = {...context, result: 'pass', archives: result.states};
    status.textContent = [
      expected.dirty ? 'PASS — rehearsal generated from a changed checkout' : 'PASS',
      ...result.states.map(item => `${item.name} — ${item.result}`),
      'Save the result with the actual physical device information.'
    ].join('\n');
    saveArchive.disabled = false;
  } catch (error) {
    report = {...context, result: 'fail', error: error.message};
    status.textContent = `FAIL — ${error.message}`;
  } finally {
    saveReport.disabled = false;
    run.disabled = false;
  }
});

saveArchive.addEventListener('click', () => {
  if (verifiedCopy) download(verifiedCopy, 'round-trip.ppw');
});
saveReport.addEventListener('click', () => {
  if (report) download(new Blob([JSON.stringify(report, null, 2) + '\n'], {type: 'application/json'}),
    'portability-result.json');
});
