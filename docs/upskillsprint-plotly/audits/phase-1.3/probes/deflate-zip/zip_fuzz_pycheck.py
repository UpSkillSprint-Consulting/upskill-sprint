"""Compare accepted fuzz archives with Python zipfile. Usage: python3 -I zip_fuzz_pycheck.py <accepted-dir> <zip_fuzz.json>"""
import hashlib, json, sys, zipfile, warnings
warnings.simplefilter('ignore')
d = json.load(open(sys.argv[2])); agree = differ = pyfail = 0; samples = []
for a in d['accepted']:
    try:
        z = zipfile.ZipFile(f"{sys.argv[1]}/{a['i']}.zip")
        py = {i.filename: hashlib.sha256(z.read(i)).hexdigest() for i in z.infolist() if not i.filename.endswith('/')}
    except Exception as e:
        pyfail += 1; samples.append((a['i'], 'python rejects: ' + type(e).__name__ + ' ' + str(e)[:60])); continue
    if py == a['files']: agree += 1
    else: differ += 1; samples.append((a['i'], 'differs', sorted(py), sorted(a['files'])))
print(json.dumps({'accepted': len(d['accepted']), 'agree': agree, 'differ': differ, 'python_rejects': pyfail, 'samples': samples[:10]}, indent=1))
