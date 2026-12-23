"""Local preliminary RustSec filter. No inventory is sent. Confirm matches with cargo audit."""
import io, zipfile, tomllib, json, urllib.request, subprocess
from pathlib import Path
with urllib.request.urlopen('https://codeload.github.com/RustSec/advisory-db/zip/refs/heads/main',timeout=45) as response:
    db=zipfile.ZipFile(io.BytesIO(response.read()))
packages=tomllib.loads(Path("src-tauri/Cargo.lock").read_text(encoding="utf8"))["package"]
rows=[]
for name in db.namelist():
    if '/crates/' not in name or not name.endswith('.md'): continue
    raw=db.read(name).decode()
    if '```toml' not in raw: continue
    meta=tomllib.loads(raw.split('```toml',1)[1].split('```',1)[0])
    a=meta['advisory']
    if 'withdrawn' in a: continue
    for p in packages:
        if a['package']==p['name']:
            versions=meta.get("versions",{})
            if a['package'] in ('zip','libsqlite3-sys'): print(a['id'],versions,flush=True)
            rows.append([p['name'],p['version'],a['id'],a.get('informational','review'),versions.get('patched',[])+versions.get('unaffected',[])])
subprocess.run(['bun','-e',"""const rows=await Bun.stdin.json(); console.log(rows.length,'comparisons'); for(const [name,v,id,category,ranges] of rows){if(!ranges.some(range=>Bun.semver.satisfies(v,range.replaceAll(',',' ')))) console.log(name,v,id,category)}"""],input=json.dumps(rows).encode(),check=True)

