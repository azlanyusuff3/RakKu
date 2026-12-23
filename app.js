'use strict';
const VERSION = '2.1.0';
const $ = id => document.getElementById(id);
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const store = {
  get(k) { try { return localStorage.getItem('coplokasi.' + k) || ''; } catch { return ''; } },
  set(k, v) { try { localStorage.setItem('coplokasi.' + k, v); } catch {} }
};
$('ver').textContent = 'Versi ' + VERSION;

let toastT;
function toast(msg) {
  $('toast').textContent = msg; $('toast').classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('on'), 3500);
}
function show(id) { for (const s of ['start', 'cam', 'prev']) $(s).hidden = s !== id; }

/* ---------- Lokasi ---------- */
let fix = null, gpsMsg = 'Mencari lokasi…', watchId = null;
let place = null;             // {lat, lng, title, sub}
let geoBusy = false, geoLast = 0;

function metres(a, b) {
  const r = Math.PI / 180, x = (b.lng - a.lng) * r * Math.cos((a.lat + b.lat) / 2 * r), y = (b.lat - a.lat) * r;
  return Math.hypot(x, y) * 6371000;
}
function toFix(p) { return { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, t: p.timestamp }; }
function gotFix(p) { fix = toFix(p); renderLive(); lookup(fix); }
function gpsError(e) {
  if (e.code === 1) { fix = null; gpsMsg = 'Izin lokasi ditolak. Buka semula dalam Settings phone.'; }
  else if (!fix) gpsMsg = 'GPS belum dapat. Cuba kat tempat terbuka.';
  renderLive();
}
function startGPS() {
  if (!navigator.geolocation) { gpsMsg = 'Browser ni takde GPS.'; return renderLive(); }
  if (watchId !== null) navigator.geolocation.clearWatch(watchId);
  watchId = navigator.geolocation.watchPosition(gotFix, gpsError, { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
}
function freshFix() {
  if (fix && Date.now() - fix.t < 20000) return Promise.resolve(fix);
  return new Promise((ok, no) => navigator.geolocation.getCurrentPosition(p => { gotFix(p); ok(fix); }, no,
    { enableHighAccuracy: true, maximumAge: 10000, timeout: 10000 }));
}
function nearPlace(f) { return place && metres(place, f) < 150 ? place : null; }

// Nominatim: guna sikit je. Panggil bila gerak >75m, dan tak lebih sekali setiap 5 saat.
async function lookup(f) {
  if (geoBusy || !navigator.onLine || Date.now() - geoLast < 5000) return;
  if (place && metres(place, f) < 75) return;
  geoBusy = true; geoLast = Date.now();
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=17&addressdetails=1&accept-language=ms,en&lat=${f.lat.toFixed(6)}&lon=${f.lng.toFixed(6)}`, { signal: ctl.signal });
    if (!r.ok) throw 0;
    const d = await r.json();
    if (d.address) {
      const a = d.address, uniq = l => [...new Set(l.filter(Boolean))].join(', ');
      const area = a.neighbourhood || a.suburb || a.quarter || a.village || a.hamlet || a.residential;
      const town = a.city || a.town || a.municipality || a.county || a.district;
      place = { lat: f.lat, lng: f.lng, title: uniq([area, town]) || d.display_name || '', sub: uniq([a.road, a.postcode, a.state]) };
      renderLive();
      if (shot && !shot.place && metres(shot.fix, place) < 150) { // sampai lepas snap
        shot.place = place.title; shot.sub = place.sub;
        if (!$('placeIn').value) { $('placeIn').value = place.title; redraw(); }
      }
    }
  } catch {} finally { clearTimeout(t); geoBusy = false; }
}
function renderLive() {
  $('gpsDot').className = !fix ? '' : fix.acc > 50 ? 'weak' : 'ok';
  $('gpsTxt').textContent = fix ? `GPS ±${Math.round(fix.acc)} m` : 'GPS';
  $('gpsMsg').textContent = !fix ? gpsMsg : fix.acc > 50 ? 'GPS lemah, tunggu kejap untuk lebih tepat' : !nearPlace(fix) && !navigator.onLine ? 'Offline. Nama kawasan boleh ditaip lepas snap' : '';
  $('btnSnap').disabled = !fix || !stream || busy;
  drawLive();
}
// Kad dalam kamera dilukis guna fungsi yang sama dengan gambar, jadi apa yang nampak itulah yang dapat.
function drawLive() {
  const c = $('live'), r = $('stage').getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 3);
  if ($('cam').hidden || !r.width) return;
  c.width = Math.round(r.width * d); c.height = Math.round(r.height * d);
  if (!fix) return;
  const p = nearPlace(fix);
  drawCard(c.getContext('2d'), c.width, c.height, { fix, when: new Date(), place: p ? p.title : '', note: $('noteCam').value.trim(), by: $('byIn').value.trim() });
}
setInterval(drawLive, 5000);
addEventListener('resize', drawLive);

/* ---------- Kamera ---------- */
let stream = null, facing = 'environment', busy = false, camSeq = 0;
function stopCam() { camSeq++; if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; }
async function startCam() {
  stopCam(); const seq = camSeq;
  $('camErr').hidden = true;
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: facing }, width: { ideal: 3840 }, height: { ideal: 2160 } } });
    if (seq !== camSeq) return s.getTracks().forEach(t => t.stop());
    stream = s; $('video').srcObject = s;
    $('video').style.transform = facing === 'user' ? 'scaleX(-1)' : '';
    await $('video').play().catch(() => {});
    const caps = s.getVideoTracks()[0].getCapabilities?.() || {};
    $('btnTorch').style.visibility = caps.torch ? '' : 'hidden';
    $('btnTorch').setAttribute('aria-pressed', 'false');
  } catch (e) {
    if (seq !== camSeq) return;
    $('camErrText').textContent = e && e.name === 'NotAllowedError'
      ? 'Izin kamera ditolak. Bagi izin dalam Settings phone, pastu cuba lagi.'
      : 'Kamera tak boleh dibuka. Tutup app lain yang guna kamera, pastu cuba lagi.';
    $('camErr').hidden = false;
  }
  renderLive();
}
function begin() { show('cam'); store.set('started', '1'); startGPS(); startCam(); }

/* ---------- Logo (dalam phone sahaja, tak masuk repo) ---------- */
let logo = null;
function setLogo(url) {
  return new Promise((ok, no) => {
    const done = img => {
      logo = img;
      if (img) $('logoPrev').src = url; else $('logoPrev').removeAttribute('src'); $('logoPrev').hidden = !img;
      $('logoDel').hidden = !img;
      $('logoPick').textContent = img ? 'Tukar logo' : 'Pilih logo';
      drawLive(); ok();
    };
    if (!url) return done(null);
    const i = new Image(); i.onload = () => done(i); i.onerror = no; i.src = url;
  });
}
$('btnSet').onclick = () => $('logoDlg').showModal();
$('logoClose').onclick = () => $('logoDlg').close();
$('logoPick').onclick = () => $('logoFile').click();
$('logoDel').onclick = () => { store.set('logo', ''); setLogo(''); };
$('logoFile').onchange = async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  const tmp = URL.createObjectURL(f);
  try {
    const i = new Image(); i.src = tmp; await i.decode();
    const k = Math.min(1, 700 / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(i.naturalWidth * k)); c.height = Math.max(1, Math.round(i.naturalHeight * k));
    c.getContext('2d').drawImage(i, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/png');
    await setLogo(url); store.set('logo', url);
    toast(store.get('logo') === url ? 'Logo disimpan' : 'Logo boleh guna sekarang, tapi tak dapat disimpan untuk lain kali');
    $('logoDlg').close();
  } catch { toast('Logo tak boleh dibaca. Cuba fail PNG atau JPG.'); } finally { URL.revokeObjectURL(tmp); }
};

/* ---------- Cop ---------- */
let shot = null, blob = null, blobUrl = null, drawSeq = 0, drawing = Promise.resolve();
const pad = n => String(n).padStart(2, '0');
function wrap(ctx, text, max) {
  const out = []; let line = '';
  for (const word of text.split(/\s+/)) {
    let w = word;
    if (line && ctx.measureText(line + ' ' + w).width > max) { out.push(line); line = ''; }
    while (ctx.measureText(w).width > max && w.length > 1) {
      let n = w.length; while (n > 1 && ctx.measureText(w.slice(0, n)).width > max) n--;
      out.push(w.slice(0, n)); w = w.slice(n);
    }
    line = line ? line + ' ' + w : w;
  }
  if (line) out.push(line);
  return out;
}
const MONTHS = ['Jan', 'Feb', 'Mac', 'Apr', 'Mei', 'Jun', 'Jul', 'Ogos', 'Sep', 'Okt', 'Nov', 'Dis'];
const FONT = '"Roboto",system-ui,-apple-system,sans-serif';
function box(x, l, t, w, h, r) { x.beginPath(); x.moveTo(l + r, t); x.arcTo(l + w, t, l + w, t + h, r); x.arcTo(l + w, t + h, l, t + h, r); x.arcTo(l, t + h, l, t, r); x.arcTo(l, t, l + w, t, r); x.closePath(); }

/* Mini map: tile OpenStreetMap, hanya kawasan sekitar lokasi semasa. */
const ZOOM = 16, SPAN = 300, tiles = new Map();
function tileList(f, ratio) {
  const n = 256 * 2 ** ZOOM, sin = Math.sin(f.lat * Math.PI / 180);
  const px = (f.lng + 180) / 360 * n, py = (.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * n;
  const x0 = px - SPAN / 2, y0 = py - SPAN * ratio * .56, out = []; // pin bawah sikit dari tengah
  for (let i = Math.floor(x0 / 256); i * 256 < x0 + SPAN; i++) for (let j = Math.floor(y0 / 256); j * 256 < y0 + SPAN * ratio; j++)
    out.push({ key: `${ZOOM}/${i}/${j}`, dx: i * 256 - x0, dy: j * 256 - y0 });
  return out;
}
function mapReady(f, ratio) {
  let all = true;
  for (const { key } of tileList(f, ratio)) {
    let t = tiles.get(key);
    if (t && t.ok) continue;
    all = false;
    if (!navigator.onLine || (t && (!t.failed || Date.now() - t.failed < 15000))) continue;
    if (tiles.size > 80) tiles.delete(tiles.keys().next().value);
    t = { img: new Image(), ok: false, failed: 0 }; tiles.set(key, t);
    t.img.crossOrigin = 'anonymous';
    t.img.onload = () => { t.ok = true; drawLive(); if (shot && !shot.hasMap && mapReady(shot.fix, ratio)) redraw(); };
    t.img.onerror = () => { t.failed = Date.now(); };
    t.img.src = `https://tile.openstreetmap.org/${key}.png`;
  }
  return all;
}
function drawMap(x, l, t, w, h, u, f) {
  const k = w / SPAN;
  x.save(); box(x, l, t, w, h, 2 * u); x.clip();
  x.fillStyle = '#e9e6df'; x.fillRect(l, t, w, h); x.imageSmoothingQuality = 'high';
  for (const { key, dx, dy } of tileList(f, h / w)) x.drawImage(tiles.get(key).img, l + dx * k, t + dy * k, 256 * k + 1, 256 * k + 1);
  x.font = `500 ${1.45 * u}px ${FONT}`; x.textBaseline = 'middle';
  const a = '© OpenStreetMap', aw = x.measureText(a).width;
  x.fillStyle = 'rgba(255,255,255,.85)'; x.fillRect(l + w - aw - 2 * u, t + h - 2.2 * u, aw + 2 * u, 2.2 * u);
  x.fillStyle = '#333'; x.fillText(a, l + w - aw - 1.2 * u, t + h - 1.05 * u);
  const px = l + w / 2, py = t + h * .56, r = 1.75 * u, cy = py - 3.7 * u;
  x.fillStyle = 'rgba(0,0,0,.3)'; x.beginPath(); x.ellipse(px, py, 1.3 * u, .5 * u, 0, 0, 7); x.fill();
  x.fillStyle = '#e3202b'; x.strokeStyle = '#9d1018'; x.lineWidth = .18 * u;
  x.beginPath(); x.arc(px, cy, r, Math.PI * .85, Math.PI * .15); x.quadraticCurveTo(px + .8 * u, cy + 2 * u, px, py); x.quadraticCurveTo(px - .8 * u, cy + 2 * u, px - r * Math.cos(Math.PI * .15), cy + r * Math.sin(Math.PI * .15)); x.closePath(); x.fill(); x.stroke();
  x.fillStyle = '#fff'; x.beginPath(); x.arc(px, cy, .72 * u, 0, 7); x.fill();
  x.restore();
  x.strokeStyle = '#fff'; x.lineWidth = .4 * u; box(x, l, t, w, h, 2 * u); x.stroke();
}
function drawTower(x, cx, cy, u) {
  x.save(); x.translate(cx, cy); x.strokeStyle = x.fillStyle = '#12dbe8'; x.lineWidth = .75 * u; x.lineCap = x.lineJoin = 'round';
  const L = (...p) => { x.beginPath(); p.forEach(([a, b], i) => x[i ? 'lineTo' : 'moveTo'](a * u, b * u)); x.stroke(); };
  x.beginPath(); x.arc(0, -3.4 * u, .95 * u, 0, 7); x.fill();
  L([-3.2, 6.6], [0, -3], [3.2, 6.6]); L([-1.1, .4], [1.1, .4]); L([-1.1, .4], [2.2, 3.4], [-3.2, 6.6]); L([1.1, .4], [-2.2, 3.4], [3.2, 6.6]);
  for (const r of [2.3, 3.8, 5.3]) for (const a of [0, Math.PI]) { x.beginPath(); x.arc(0, -3.4 * u, r * u, a - .75, a + .75); x.stroke(); }
  x.restore();
}
// Kad gelap: logo (atau ikon menara), LAT/LONG, kawasan + masa, mini map.
function drawCard(x, W, H, s) {
  const u = Math.min(W, H) / 100, l = 2.4 * u, w = 95.2 * u, mw = 24.8 * u, mh = 18.2 * u;
  const map = mapReady(s.fix, mh / mw), left = 20 * u, max = w - left - (map ? mw + 4 * u : 3 * u);
  const rows = [], fits = (t, f) => { x.font = f; return x.measureText(t).width; };
  const add = (t, size, weight, color, gap = 0, one = false) => {
    let z = size * u, f = `${weight} ${z}px ${FONT}`; const tw = fits(t, f);
    if (one && tw > max) { z *= max / tw * .995; f = `${weight} ${z}px ${FONT}`; }
    x.font = f;
    for (const line of one ? [t] : wrap(x, t, max)) { rows.push({ line, f, z, color, gap: gap * u }); gap = 0; }
  };
  const { lat, lng, acc } = s.fix, d = s.when;
  add(`LAT ${Math.abs(lat).toFixed(6)}° ${lat < 0 ? 'S' : 'N'}`, 4.4, 700, '#fff', 0, true);
  add(`LONG ${Math.abs(lng).toFixed(6)}° ${lng < 0 ? 'W' : 'E'}`, 4.4, 700, '#fff', 0, true);
  const place = s.place ? s.place + (s.typed ? ' (ditaip)' : '') : '';
  const when = `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()} • ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const full = place ? `${place} • ${when}` : when;
  if (fits(full, `600 ${2.95 * u}px ${FONT}`) * .82 <= max) add(full, 2.95, 600, '#fff', .3, true);
  else { add(place, 2.95, 600, '#fff', .3); add(when, 2.7, 500, '#fff'); }
  add(`GPS ±${Math.round(acc)} m` + (s.note ? ` • ${s.note}` : '') + (s.by ? ` • ${s.by}` : ''), 2.35, 500, '#b9cbe2', .3);
  const th = rows.reduce((n, r) => n + r.gap + r.z * 1.2, 0), h = Math.max(th + 3 * u, 21 * u), t = H - 1.7 * u - h;
  const g = x.createLinearGradient(0, t, 0, t + h); g.addColorStop(0, 'rgba(30,52,82,.93)'); g.addColorStop(1, 'rgba(13,23,40,.95)');
  x.fillStyle = g; box(x, l, t, w, h, 3.6 * u); x.fill();
  x.strokeStyle = 'rgba(128,170,220,.75)'; x.lineWidth = .18 * u; x.stroke();
  if (logo) {
    const k = Math.min(13.2 * u / logo.naturalWidth, 15 * u / logo.naturalHeight), a = logo.naturalWidth * k, b = logo.naturalHeight * k;
    const lx = l + 8.9 * u - a / 2, ly = t + (h - b) / 2;
    x.imageSmoothingQuality = 'high';
    x.drawImage(logo, lx, ly, a, b);
  } else drawTower(x, l + 9 * u, t + h / 2 - .1 * u, u);
  x.fillStyle = '#12dbe8'; x.fillRect(l + 17.2 * u, t + 3 * u, .6 * u, h - 6 * u);
  let y = t + (h - th) / 2; x.textBaseline = 'middle';
  for (const r of rows) { y += r.gap; x.font = r.f; x.fillStyle = r.color; x.fillText(r.line, l + left, y + r.z * .62); y += r.z * 1.2; }
  if (map) drawMap(x, l + w - mw - 1.9 * u, t + (h - mh) / 2, mw, mh, u, s.fix);
  return map;
}
function stamp(s) {
  const c = document.createElement('canvas'); c.width = s.src.width; c.height = s.src.height;
  const x = c.getContext('2d'); x.drawImage(s.src, 0, 0);
  s.hasMap = drawCard(x, c.width, c.height, s);
  return c;
}

// EXIF (masa + GPS) supaya gallery pun tahu lokasi gambar.
function exifSegment(f, d) {
  const enc = s => [...s].map(ch => ch.charCodeAt(0)).concat(0);
  const n4 = n => [n >>> 24, n >>> 16 & 255, n >>> 8 & 255, n & 255], n2 = n => [n >> 8, n & 255];
  const dt = enc(`${d.getFullYear()}:${pad(d.getMonth() + 1)}:${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`);
  const dms = v => { const t = Math.round(Math.abs(v) * 3600 * 10000); return [Math.floor(t / 36e6), 1, Math.floor(t % 36e6 / 6e5), 1, t % 6e5, 10000].flatMap(n4); };
  const ifd = (off, list) => {
    let data = [], dir = n2(list.length); const base = off + 2 + list.length * 12 + 4;
    for (const [tag, type, count, bytes] of list) {
      dir.push(...n2(tag), ...n2(type), ...n4(count));
      if (bytes.length <= 4) dir.push(...bytes, ...Array(4 - bytes.length).fill(0));
      else { dir.push(...n4(base + data.length)); data.push(...bytes); if (data.length % 2) data.push(0); }
    }
    return [...dir, 0, 0, 0, 0, ...data];
  };
  const zero = [[0x0132, 2, 20, dt], [0x8769, 4, 1, n4(0)], [0x8825, 4, 1, n4(0)]];
  const exifOff = 8 + ifd(8, zero).length;
  const exif = ifd(exifOff, [[0x9003, 2, 20, dt]]);
  const gpsOff = exifOff + exif.length;
  const gps = ifd(gpsOff, [[0, 1, 4, [2, 3, 0, 0]], [1, 2, 2, enc(f.lat < 0 ? 'S' : 'N')], [2, 5, 3, dms(f.lat)], [3, 2, 2, enc(f.lng < 0 ? 'W' : 'E')], [4, 5, 3, dms(f.lng)]]);
  zero[1][3] = n4(exifOff); zero[2][3] = n4(gpsOff);
  const body = [...enc('Exif'), 0, 0x4d, 0x4d, 0, 42, ...n4(8), ...ifd(8, zero), ...exif, ...gps];
  return new Uint8Array([0xff, 0xe1, ...n2(body.length + 2), ...body]);
}
async function toJpeg(c, s, q) {
  const raw = await new Promise(r => c.toBlob(r, 'image/jpeg', q));
  if (!raw) throw new Error('jpeg');
  return new Blob([raw.slice(0, 2), exifSegment(s.fix, s.when), raw.slice(2)], { type: 'image/jpeg' });
}
// Gambar tanpa cop. Sediakan awal supaya share sheet iPhone boleh buka terus bila tekan Simpan.
async function makeOriginal(s) {
  const c = document.createElement('canvas'); c.width = s.src.width; c.height = s.src.height;
  c.getContext('2d').drawImage(s.src, 0, 0);
  s.original = await toJpeg(c, s, .95);
}
function redraw() {
  const seq = ++drawSeq, s = shot;
  drawing = (async () => {
    const c = stamp(s);
    const out = await toJpeg(c, s, .93);
    if ($('keepOrig').checked && !s.original) await makeOriginal(s);
    if (seq !== drawSeq) return shot === s ? drawing : undefined;
    blob = out;
    if (blobUrl) URL.revokeObjectURL(blobUrl);
    $('shot').src = blobUrl = URL.createObjectURL(blob);
  })();
  drawing.catch(() => toast('Gambar tak dapat diproses. Cuba ambik semula.'));
  return drawing;
}
async function useShot(src, when) {
  let f;
  try { f = await freshFix(); } catch { return toast('GPS tak dapat lokasi terkini. Gambar tak dicop, cuba lagi.'); }
  const p = nearPlace(f);
  blob = null;
  shot = { src, when, fix: { ...f }, place: p ? p.title : '', sub: p ? p.sub : '', note: $('noteCam').value.trim(), by: $('byIn').value.trim() };
  if (!p) lookup(f);
  $('placeIn').value = shot.place; $('noteIn').value = shot.note;
  try { await redraw(); } catch { shot = null; return; }
  stopCam(); show('prev');
}
async function snap() {
  const v = $('video');
  if (busy || !stream || !v.videoWidth) return;
  busy = true; renderLive();
  try {
    // Potong ikut apa yang nampak dalam skrin
    const r = $('stage').getBoundingClientRect(), k = Math.min(v.videoWidth / r.width, v.videoHeight / r.height);
    const w = Math.round(r.width * k), h = Math.round(r.height * k), c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d').drawImage(v, (v.videoWidth - w) / 2, (v.videoHeight - h) / 2, w, h, 0, 0, w, h);
    await useShot(c, new Date());
  } finally { busy = false; renderLive(); }
}
function backToCam() { shot = null; blob = null; drawSeq++; show('cam'); renderLive(); startCam(); }

let lastUrl = null;
async function save() {
  const b = $('btnSave'); b.disabled = true;
  try {
    clearTimeout(editT); if (dirty) { applyEdit(); } await drawing;
    const d = shot.when;
    const name = `CopLokasi_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
    const files = [new File([blob], name + '.jpg', { type: 'image/jpeg' })];
    if (shot.original) files.push(new File([shot.original], name + '_asal.jpg', { type: 'image/jpeg' }));
    if (isIOS && navigator.canShare?.({ files })) {
      await navigator.share({ files });
      toast('Siap');
    } else {
      for (const [n, file] of files.entries()) {
        if (n) await new Promise(r => setTimeout(r, 400)); // browser kadang abaikan download serentak
        const url = URL.createObjectURL(file), a = document.createElement('a');
        a.href = url; a.download = file.name; document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      }
      toast(files.length > 1 ? '2 gambar masuk folder Download: bercop dan asal' : 'Masuk folder Download, tengok dalam gallery');
    }
    if (lastUrl) URL.revokeObjectURL(lastUrl);
    lastUrl = URL.createObjectURL(blob); $('lastImg').src = $('lastBig').src = lastUrl; $('lastImg').hidden = false; $('btnLast').disabled = false;
    backToCam();
  } catch (e) {
    if (e?.name !== 'AbortError') toast('Tak dapat simpan. Tekan Simpan sekali lagi.');
  } finally { b.disabled = false; }
}

/* ---------- Butang ---------- */
let editT, dirty = false;
function applyEdit() {
  dirty = false; if (!shot) return;
  const p = $('placeIn').value.trim();
  if (p !== shot.place) { shot.place = p; shot.sub = ''; shot.typed = true; } // alamat auto tak ikut nama yang ditaip sendiri
  shot.note = $('noteIn').value.trim(); $('noteCam').value = shot.note; store.set('note', shot.note);
  redraw();
}
for (const id of ['placeIn', 'noteIn']) $(id).oninput = () => { dirty = true; clearTimeout(editT); editT = setTimeout(applyEdit, 350); };
$('noteCam').value = store.get('note');
$('noteCam').oninput = e => { store.set('note', e.target.value.trim()); drawLive(); };
setLogo(store.get('logo')).catch(() => {});
$('btnLast').onclick = () => $('lastDlg').showModal();
$('lastClose').onclick = () => $('lastDlg').close();
$('byIn').value = store.get('by');
$('byIn').oninput = e => { store.set('by', e.target.value.trim()); drawLive(); };
$('keepOrig').checked = store.get('orig') !== '0';
$('keepOrig').onchange = e => store.set('orig', e.target.checked ? '1' : '0');
$('btnStart').onclick = begin;
$('btnRetry').onclick = startCam;
$('btnSnap').onclick = snap;
$('btnSave').onclick = save;
$('btnRetake').onclick = backToCam;
$('btnFlip').onclick = () => { facing = facing === 'user' ? 'environment' : 'user'; startCam(); };
$('btnTorch').onclick = async e => {
  const b = e.currentTarget, on = b.getAttribute('aria-pressed') !== 'true';
  try { await stream.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: on }] }); b.setAttribute('aria-pressed', on); } catch { toast('Lampu tak boleh guna'); }
};
$('btnNative').onclick = () => $('native').click();
$('native').onchange = async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  if (Date.now() - f.lastModified > 120000) return toast('Gambar lama. Ambik gambar baru supaya lokasi betul.');
  try { const bmp = await createImageBitmap(f); await useShot(bmp, new Date(f.lastModified)); } catch { toast('Gambar tak boleh dibaca'); }
};
document.addEventListener('visibilitychange', () => {
  if ($('cam').hidden) return;
  if (document.hidden) stopCam(); else { startGPS(); startCam(); }
});
addEventListener('online', () => { renderLive(); if (shot || fix) lookup(shot ? shot.fix : fix); });
addEventListener('offline', renderLive);

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
if (store.get('started')) begin();
