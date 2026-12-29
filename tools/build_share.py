#!/usr/bin/env python3
"""Baut share/*.html und share/*.jpg (Link-Vorschau). Member-Seiten zeigen nur das Cover."""
import glob, html, json, os, re, shutil, subprocess
from PIL import Image

BASE = "https://snailsstons.github.io/"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)

JS = """const fs=require('fs'),vm=require('vm');const hefte={};
for(const f of fs.readdirSync('data').filter(f=>/^heft\\d+\\.js$/.test(f))){
try{vm.runInNewContext(fs.readFileSync('data/'+f,'utf8'),{hefte},{timeout:1000})}catch(e){console.error(f,e.message)}}
process.stdout.write(JSON.stringify(hefte));"""
hefte = json.loads(subprocess.check_output(["node", "-e", JS]))

def locked(x):
    return x.get("members") is True or x.get("bonus") is True

def picture(hid, name):
    """Pfad zu einem Standbild, sonst None (Videos: gleichnamiges .jpg)."""
    if not name:
        return None
    path = f"heft{hid}/{re.sub(r'[.](mp4|mov)$', '.jpg', name, flags=re.I)}"
    stamm = os.path.splitext(path)[0]
    return next((p for p in (path, stamm + ".webp", stamm + ".jpg") if os.path.isfile(p)), None)

def og_image(src, out):
    canvas = Image.new("RGB", (1200, 630), (10, 10, 10))
    with Image.open(src) as im:
        im = im.convert("RGB")
        im.thumbnail((1200, 630), Image.LANCZOS)
        canvas.paste(im, ((1200 - im.width) // 2, (630 - im.height) // 2))
    canvas.save(out, "JPEG", quality=82, optimize=True)

def page(name, title, desc, target):
    t, d = html.escape(title), html.escape(desc)
    img, url = f"{BASE}share/{name}.jpg", f"{BASE}share/{name}.html"
    with open(f"share/{name}.html", "w", encoding="utf-8") as f:
        f.write(f"""<!DOCTYPE html>
<html lang="de"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{t}</title>
<meta property="og:type" content="website">
<meta property="og:site_name" content="Snails Stons × Dragons Chain">
<meta property="og:title" content="{t}">
<meta property="og:description" content="{d}">
<meta property="og:image" content="{img}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:url" content="{url}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{t}">
<meta name="twitter:description" content="{d}">
<meta name="twitter:image" content="{img}">
<script>location.replace({json.dumps(target)});</script>
</head><body><a href="{html.escape(target)}">Weiter zum Heft</a></body></html>
""")

shutil.rmtree("share", ignore_errors=True)
os.makedirs("share")
for hid, h in hefte.items():
    if not (h.get("released") is True or h.get("members") is True):
        continue
    cover = picture(hid, h.get("cover") or "cover.jpg") or picture(hid, "cover.jpg") or "pwa_snailsstons_512.png"
    title = f"Snails Stons – Heft {hid}"
    if h.get("titel") and h["titel"] != f"Heft {hid}":
        title += f": {h['titel']}"
    desc = re.sub(r"#\S+", "", h.get("teaser") or h.get("coverStory") or "Eine CGI Comic-Serie von der Costa de Valencia.").strip()
    if len(desc) > 150:
        desc = desc[:149].rstrip() + "…"
    og_image(cover, f"share/{hid}.jpg")
    page(hid, title, desc, f"../comic-reader.html?heft={hid}")
    for n, seite in enumerate(h.get("seiten") or [], 1):
        src = None
        if not (h.get("members") is True or locked(seite)):
            src = next((p for p in (picture(hid, x.get("bild")) for x in seite.get("panels", []) if not locked(x)) if p), None)
        og_image(src or cover, f"share/{hid}-{n}.jpg")
        page(f"{hid}-{n}", f"{title} · Seite {n}", desc, f"../comic-reader.html?heft={hid}&seite={n}")

# Fingerabdrücke aller Heftbilder für den Bild-Cache (sw.js)
import hashlib
bilder = {}
for p in sorted(glob.glob("heft*/*")):
    if re.search(r"[.](jpe?g|png|webp|gif)$", p, re.I):
        with open(p, "rb") as f:
            bilder[p.replace(os.sep, "/")] = hashlib.sha1(f.read()).hexdigest()[:10]
with open("share/bilder.json", "w", encoding="utf-8") as f:
    json.dump(bilder, f, indent=0)
print(len(bilder), "Bilder in share/bilder.json")
