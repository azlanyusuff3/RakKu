'use strict';
const VERSION = '1.2.0';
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
  const p = fix && nearPlace(fix);
  $('livePlace').textContent = !fix ? gpsMsg : p ? p.title : navigator.onLine ? 'Mencari nama kawasan…' : 'Offline, nama kawasan boleh taip nanti';
  $('liveLL').textContent = fix ? llNice(fix) : '';
  $('liveAcc').textContent = fix ? `Ketepatan ±${Math.round(fix.acc)} m` + (fix.acc > 50 ? ' (GPS lemah, tunggu kejap)' : '') : '';
  $('btnSnap').disabled = !fix || !stream || busy;
}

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
      for (const id of ['logoLive', 'logoPrev']) { if (img) $(id).src = url; else $(id).removeAttribute('src'); $(id).hidden = !img; }
      $('logoTxt').hidden = !!img; $('logoDel').hidden = !img; $('btnLogo').classList.toggle('has', !!img);
      $('logoPick').textContent = img ? 'Tukar logo' : 'Pilih logo';
      ok();
    };
    if (!url) return done(null);
    const i = new Image(); i.onload = () => done(i); i.onerror = no; i.src = url;
  });
}
$('btnLogo').onclick = () => $('logoDlg').showModal();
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
setLogo(store.get('logo')).catch(() => {});

/* ---------- Cop ---------- */
let shot = null, blob = null, blobUrl = null, drawSeq = 0, drawing = Promise.resolve();
const pad = n => String(n).padStart(2, '0');
function timeText(d) {
  const o = -d.getTimezoneOffset();
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())} GMT${o < 0 ? '-' : '+'}${Math.floor(Math.abs(o) / 60)}${o % 60 ? ':' + pad(Math.abs(o) % 60) : ''}`;
}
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
const llNice = f => `${Math.abs(f.lat).toFixed(6)}° ${f.lat < 0 ? 'S' : 'N'}, ${Math.abs(f.lng).toFixed(6)}° ${f.lng < 0 ? 'W' : 'E'}`;
function box(x, l, t, w, h, r) { x.beginPath(); x.moveTo(l + r, t); x.arcTo(l + w, t, l + w, t + h, r); x.arcTo(l + w, t + h, l, t + h, r); x.arcTo(l, t + h, l, t, r); x.arcTo(l, t, l + w, t, r); x.closePath(); }
// Kad putih: logo kiri, maklumat kanan, jalur nota kat bawah.
function stamp(s) {
  const c = document.createElement('canvas'); c.width = s.src.width; c.height = s.src.height;
  const x = c.getContext('2d'); x.drawImage(s.src, 0, 0);
  const u = Math.min(c.width, c.height) / 100, m = 3 * u, pd = 3 * u;
  const font = '"Roboto",system-ui,-apple-system,sans-serif', NAVY = '#12305c', GREY = '#4a5665';
  const maxCard = Math.min(c.width - 2 * m, 118 * u);
  let lw = 0, lh = 0;
  if (logo) { const k = Math.min(20 * u / logo.naturalWidth, 17 * u / logo.naturalHeight); lw = logo.naturalWidth * k; lh = logo.naturalHeight * k; }
  const left = logo ? pd + lw + 5 * u : pd + 2 * u;   // mula teks
  const max = maxCard - left - pd;
  const block = (list, width) => {
    const rows = []; let w = 0, h = 0;
    for (const [t, size, weight, color, gap] of list) {
      if (!t) continue;
      if (rows.length) h += (gap || 0) * u;
      let sz = size * u;
      x.font = `${weight} ${sz}px ${font}`;
      let lines = wrap(x, t, width);
      if (gap === 1.3 && lines.length > 1) { // latlong mesti sebaris
        sz *= width / x.measureText(t).width * .99; x.font = `${weight} ${sz}px ${font}`; lines = [t];
      }
      for (const l of lines) { rows.push({ l, y: h + sz * .64, f: x.font, color }); w = Math.max(w, x.measureText(l).width); h += sz * 1.26; }
    }
    return { rows, w, h };
  };
  const info = block([
    [s.place && s.typed ? s.place + ' (ditaip)' : s.place, 4.7, 700, '#17202b'],
    [s.sub, 3, 400, GREY, .3],
    [llNice(s.fix), 4.1, 700, '#0b62b8', 1.3],
    [`${timeText(s.when)}  ·  ±${Math.round(s.fix.acc)} m`, 3, 400, GREY, .5]
  ], max);
  const note = block([[s.note, 3.3, 600, '#fff']], maxCard - 2 * pd);
  const w = Math.max(left + info.w + pd, s.note ? note.w + 2 * pd : 0);
  const main = Math.max(info.h, lh) + 2 * pd, foot = s.note ? note.h + 2.4 * u : 0, h = main + foot;
  const l = m, t = c.height - m - h;
  x.save(); x.shadowColor = 'rgba(0,0,0,.35)'; x.shadowBlur = 2.5 * u; x.shadowOffsetY = .6 * u;
  x.fillStyle = '#fff'; box(x, l, t, w, h, 2.2 * u); x.fill(); x.restore();
  x.save(); box(x, l, t, w, h, 2.2 * u); x.clip();
  if (foot) { x.fillStyle = NAVY; x.fillRect(l, t + main, w, foot + 1); }
  if (logo) {
    x.imageSmoothingQuality = 'high'; x.drawImage(logo, l + pd, t + (main - lh) / 2, lw, lh);
    x.fillStyle = '#d5dbe3'; x.fillRect(l + pd + lw + 2.4 * u, t + pd, .25 * u, main - 2 * pd);
  } else { x.fillStyle = '#ffc93c'; x.fillRect(l, t, 1.4 * u, main); }
  x.restore();
  x.textBaseline = 'middle';
  const put = (b, px, py) => { for (const r of b.rows) { x.font = r.f; x.fillStyle = r.color; x.fillText(r.l, px, py + r.y); } };
  put(info, l + left, t + (main - info.h) / 2);
  put(note, l + pd, t + main + 1.2 * u);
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
function redraw() {
  const seq = ++drawSeq, s = shot;
  drawing = (async () => {
    const c = stamp(s);
    const raw = await new Promise(r => c.toBlob(r, 'image/jpeg', .93));
    if (!raw) throw new Error('jpeg');
    if (seq !== drawSeq) return shot === s ? drawing : undefined;
    blob = new Blob([raw.slice(0, 2), exifSegment(s.fix, s.when), raw.slice(2)], { type: 'image/jpeg' });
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
  shot = { src, when, fix: { ...f }, place: p ? p.title : '', sub: p ? p.sub : '', note: $('noteCam').value.trim() };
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
    const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext('2d').drawImage(v, 0, 0);
    await useShot(c, new Date());
  } finally { busy = false; renderLive(); }
}
function backToCam() { shot = null; blob = null; drawSeq++; show('cam'); startCam(); }

async function save() {
  const b = $('btnSave'); b.disabled = true;
  try {
    clearTimeout(editT); if (dirty) { applyEdit(); } await drawing;
    const d = shot.when;
    const name = `CopLokasi_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.jpg`;
    const file = new File([blob], name, { type: 'image/jpeg' });
    if (isIOS && navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file] });
      toast('Siap');
    } else {
      const url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      toast('Masuk folder Download, tengok dalam gallery');
    }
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
$('noteCam').oninput = e => store.set('note', e.target.value.trim());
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
