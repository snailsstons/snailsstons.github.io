// Umblättern mit Seitenklappe und Papiergeräusch.
// Eigene Aufnahme: sfx/blaettern.mp3 ins Repo legen, sonst rauscht der Browser selbst.
(function () {
  const view = document.getElementById('viewport');
  if (!view) return;

  const css = document.createElement('style');
  css.textContent = `
    #viewport.flip-on { overflow-x: hidden; touch-action: pan-y pinch-zoom; }
    #flip-stage { position: fixed; inset: 0; z-index: 5; perspective: 1800px; pointer-events: none; overflow: hidden; }
    #flip-shade { position: absolute; inset: 0; background: #000; opacity: 0; }
    #flip-leaf { position: absolute; inset: 0; transform-origin: left center; backface-visibility: hidden;
                 background: #14110d; box-shadow: 8px 0 30px rgba(0,0,0,.75); will-change: transform; overflow: hidden; }
    #flip-leaf .slide { width: 100vw; height: 100vh; }
    #flip-gloss { position: absolute; inset: 0; opacity: 0;
                  background: linear-gradient(to right, rgba(0,0,0,.65), rgba(0,0,0,0) 25%, rgba(255,255,255,.18) 75%, rgba(0,0,0,.35)); }
    #flip-toggle { left: 25px; background: rgba(30,30,30,.95); color: #fff; border: 1px solid #444 !important; font-size: 1.3rem; }
  `;
  document.head.appendChild(css);

  let on = true;
  try { on = localStorage.getItem('ss_flip') !== 'off'; } catch (e) {}

  const btn = document.createElement('div');
  btn.id = 'flip-toggle';
  btn.className = 'bottom-btn';
  btn.title = 'Umblättern an/aus';
  document.body.appendChild(btn);
  function paint() {
    btn.textContent = on ? '📖' : '↔';
    view.classList.toggle('flip-on', on);
  }
  btn.onclick = () => {
    on = !on;
    try { localStorage.setItem('ss_flip', on ? 'on' : 'off'); } catch (e) {}
    paint();
  };
  paint();

  // ── Geräusch ──
  let ctx = null, sample = null;
  function unlock() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!ctx) {
      ctx = new AC();
      fetch('sfx/blaettern.mp3')
        .then(r => r.ok ? r.arrayBuffer() : Promise.reject())
        .then(b => ctx.decodeAudioData(b))
        .then(a => { sample = a; })
        .catch(() => {});
    }
    if (ctx.state === 'suspended') ctx.resume();
  }
  document.addEventListener('touchend', unlock, { passive: true });
  document.addEventListener('pointerup', unlock);
  document.addEventListener('keydown', unlock);

  function rustle() {
    unlock();
    if (!ctx) return;
    const src = ctx.createBufferSource();
    if (sample) { src.buffer = sample; src.connect(ctx.destination); src.start(); return; }
    const len = 0.45, rate = ctx.sampleRate;
    const buf = ctx.createBuffer(1, Math.floor(rate * len), rate);
    const d = buf.getChannelData(0);
    let grain = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / d.length;
      if (i % 220 === 0) grain = 0.35 + Math.random() * 0.65;          // Knistern
      const env = Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.15)), 1.6) + (t > 0.82 ? (1 - t) * 3 : 0); // Schwung + Aufklatschen
      d[i] = (Math.random() * 2 - 1) * grain * env;
    }
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass'; band.Q.value = 0.7;
    band.frequency.setValueAtTime(1400, ctx.currentTime);
    band.frequency.exponentialRampToValueAtTime(4200, ctx.currentTime + len);
    const gain = ctx.createGain();
    gain.gain.value = 0.55;
    src.buffer = buf;
    src.connect(band); band.connect(gain); gain.connect(ctx.destination);
    src.start();
  }

  // ── Klappe ──
  let turn = null, busy = false, start = null;
  const slides = () => view.querySelectorAll(':scope > .slide');
  const index = () => Math.round(view.scrollLeft / window.innerWidth);
  const jump = i => view.scrollTo({ left: i * window.innerWidth, behavior: 'instant' });

  // dir +1 = vorwärts (aktuelle Seite klappt weg), -1 = zurück (alte Seite klappt herein)
  function begin(dir) {
    const from = index(), to = from + dir, all = slides();
    if (!all[from] || !all[to]) return null;
    const face = all[dir > 0 ? from : to];
    const stage = document.createElement('div'); stage.id = 'flip-stage';
    const shade = document.createElement('div'); shade.id = 'flip-shade';
    const leaf = document.createElement('div'); leaf.id = 'flip-leaf';
    const copy = face.cloneNode(true);
    copy.querySelectorAll('video').forEach(v => { v.removeAttribute('autoplay'); v.muted = true; });
    const gloss = document.createElement('div'); gloss.id = 'flip-gloss';
    leaf.append(copy, gloss); stage.append(shade, leaf); document.body.appendChild(stage);
    copy.scrollTop = face.scrollTop;
    const t = { dir, from, to, stage, shade, leaf, gloss, p: 0 };
    set(t, 0);
    if (dir > 0) jump(to);
    return t;
  }

  // p: 0 = Start, 1 = fertig umgeblättert
  function set(t, p) {
    t.p = p;
    const open = t.dir > 0 ? p : 1 - p;           // 0 = Blatt liegt flach, 1 = weggeklappt
    t.leaf.style.transform = `rotateY(${-100 * open}deg)`;
    t.leaf.style.opacity = open > 0.85 ? Math.max(0, (1 - open) / 0.15) : 1;
    t.shade.style.opacity = 0.45 * (1 - open);
    t.gloss.style.opacity = Math.min(1, open * 1.6);
  }

  function finish(t, commit) {
    busy = true;
    const a = t.p, b = commit ? 1 : 0, ms = 120 + 330 * Math.abs(b - a), t0 = performance.now();
    if (commit) rustle();
    (function step(now) {
      const k = Math.min(1, Math.max(0, (now - t0) / ms));
      set(t, a + (b - a) * (1 - Math.pow(1 - k, 2.2)));
      if (k < 1) return requestAnimationFrame(step);
      jump(commit ? t.to : t.from);
      t.stage.remove();
      busy = false;
    })(t0);
  }

  view.addEventListener('touchstart', e => {
    if (turn) { finish(turn, false); turn = null; }
    start = (on && !busy && e.touches.length === 1)
      ? { x: e.touches[0].clientX, y: e.touches[0].clientY, at: Date.now(), dead: false } : null;
  }, { passive: true });

  view.addEventListener('touchmove', e => {
    if (!start || start.dead || busy) return;
    if (e.touches.length > 1) { start.dead = true; if (turn) { finish(turn, false); turn = null; } return; }
    const dx = e.touches[0].clientX - start.x, dy = e.touches[0].clientY - start.y;
    if (!turn) {
      if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { start.dead = true; return; }  // hoch/runter lesen
      if (Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
      turn = begin(dx < 0 ? 1 : -1);
      if (!turn) { start.dead = true; return; }
    }
    if (e.cancelable) e.preventDefault();
    set(turn, Math.min(1, Math.max(0, -turn.dir * dx / (window.innerWidth * 0.85))));
  }, { passive: false });

  function release(cancelled, e) {
    if (!turn) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const flick = Date.now() - start.at < 300 && -turn.dir * dx > 40;
    finish(turn, !cancelled && (turn.p > 0.3 || flick));
    turn = null;
  }
  view.addEventListener('touchend', e => release(false, e), { passive: true });
  view.addEventListener('touchcancel', e => release(true, e), { passive: true });

  // Tastatur am PC
  document.addEventListener('keydown', e => {
    const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!dir || !on || busy || turn) return;
    e.preventDefault();
    const t = begin(dir);
    if (t) finish(t, true);
  });
})();
