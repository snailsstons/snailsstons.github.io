// Bild-Cache für die Hefte: jedes Bild wird nur einmal geladen.
// share/bilder.json (baut tools/build_share.py) enthält je Bild einen Fingerabdruck.
// Ändert sich ein Bild, ändert sich der Fingerabdruck und nur dieses Bild lädt neu.
const CACHE = 'hefte-v1';
const LISTE = 'share/bilder.json';
const BILD = /\/(heft\d+\/[^/]+\.(?:jpe?g|png|webp|gif))$/i;
let liste = null;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

async function ladeListe() {
    const url = new URL(LISTE, self.registration.scope).href;
    const cache = await caches.open(CACHE);
    try {
        const r = await fetch(url, { cache: 'no-store' });
        if (!r.ok) throw new Error(r.status);
        await cache.put(url, r.clone());
        return await r.json();
    } catch (e) {
        const alt = await cache.match(url);
        return alt ? alt.json() : {};
    }
}

async function bild(request, pfad) {
    if (!liste) liste = ladeListe();
    const hash = (await liste)[pfad];
    if (!hash) return fetch(request); // noch nicht in der Liste: normal laden

    const cache = await caches.open(CACHE);
    const basis = new URL(pfad, self.registration.scope).href;
    const key = basis + '?h=' + hash;
    const da = await cache.match(key);
    if (da) return da;

    const r = await fetch(request.url, { cache: 'no-cache' });
    if (r.status === 200) {
        try {
            for (const k of await cache.keys()) {
                if (k.url.startsWith(basis + '?h=')) await cache.delete(k);
            }
            await cache.put(key, r.clone());
        } catch (e) { /* Speicher voll: Bild trotzdem anzeigen */ }
    }
    return r;
}

self.addEventListener('fetch', e => {
    const req = e.request;
    if (req.method !== 'GET') return;
    if (req.mode === 'navigate') { liste = null; return; } // neue Seite: Liste neu holen
    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return;
    const m = url.pathname.match(BILD);
    if (m) e.respondWith(bild(req, decodeURIComponent(m[1])));
});
