/* Werd 2 — a personal dictionary web app.
   All data is stored on the device in IndexedDB. No API keys are written in this file. */
'use strict';

const VERSION = '2.0.0';
const SCHEMA = 2;
const DAY = 86400000;
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const screen = $('#screen');

/* ---------- small helpers ---------- */
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function reEsc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function keyOf(w) { return String(w || '').trim().toLowerCase().replace(/\s+/g, ' '); }
function uid() { return 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
function dayStr(t = Date.now()) {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function startOfDay(t = Date.now()) { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); }
function endOfDay(t = Date.now()) { return startOfDay(t) + DAY - 1; }
function uniq(arr) { const seen = new Set(); return arr.filter(x => { const k = String(x).toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }); }
function plural(n, one, many) { return `${n} ${n === 1 ? one : (many || one + 's')}`; }
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function fileSafe(s) { return String(s).replace(/[^\p{L}\p{N} ._-]/gu, '').trim() || 'Werd'; }

function fetchTimeout(url, opts = {}, ms = 10000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  return fetch(url, { ...opts, signal: ctl.signal }).finally(() => clearTimeout(t));
}

const ICON = {
  bookmark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M6.5 3.5h11v17l-5.5-4-5.5 4z"/></svg>',
  bookmarkOn: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M6.5 3.5h11v17l-5.5-4-5.5 4z"/></svg>',
  speaker: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H2v6h4l5 4z" fill="currentColor"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9.5 9.5 0 0 1 0 13"/></svg>',
  glass: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.4 15.4 20.5 20.5"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  handle: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 8h16M4 12h16M4 16h16"/></svg>',
  share: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5"/><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg>',
  chevron: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>',
};

/* ---------- storage (IndexedDB) ---------- */
const DB = {
  db: null,
  open() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('werd', 1);
      r.onupgradeneeded = () => {
        const d = r.result;
        for (const s of ['kv', 'entries', 'audio']) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s);
      };
      r.onsuccess = () => { this.db = r.result; res(); };
      r.onerror = () => rej(r.error);
    });
  },
  req(store, mode, fn) {
    return new Promise((res, rej) => {
      const tx = this.db.transaction(store, mode);
      const r = fn(tx.objectStore(store));
      tx.oncomplete = () => res(r && 'result' in r ? r.result : undefined);
      tx.onerror = () => rej(tx.error);
      tx.onabort = () => rej(tx.error);
    });
  },
  get(store, key) { return this.req(store, 'readonly', s => s.get(key)); },
  put(store, key, val) { return this.req(store, 'readwrite', s => s.put(val, key)); },
  del(store, key) { return this.req(store, 'readwrite', s => s.delete(key)); },
  clear(store) { return this.req(store, 'readwrite', s => s.clear()); },
  all(store) {
    return new Promise((res, rej) => {
      const out = {};
      const tx = this.db.transaction(store, 'readonly');
      const c = tx.objectStore(store).openCursor();
      c.onsuccess = () => { const cur = c.result; if (cur) { out[cur.key] = cur.value; cur.continue(); } };
      tx.oncomplete = () => res(out);
      tx.onerror = () => rej(tx.error);
    });
  },
};

/* ---------- app state ---------- */
const DEFAULT_SETTINGS = { dark: null, mwDictKey: '', mwThesKey: '', defBack: 'definition', defDir: 'fb', retention: 0.9 };
const S = {
  settings: { ...DEFAULT_SETTINGS },
  collections: [],   // ordered: {id, name, kind:'favorites'|'tricky'|'custom', words:[{w,t}]}  (tricky's words are computed)
  progress: {},      // "word|back|dir" -> FSRS card {s, d, reps, lapses, due, last}
  log: [],           // ratings: {w, b, dir, r, t}
  reviewDays: [],
  entries: {},       // word key -> merged entry  (this is "All")
};
function defaultCollections() {
  return [
    { id: 'favorites', name: 'Favorites', kind: 'favorites', words: [] },
    { id: 'tricky', name: 'Tricky Words', kind: 'tricky', words: [] },
  ];
}
const save = {
  settings: () => DB.put('kv', 'settings', S.settings),
  collections: () => DB.put('kv', 'collections', S.collections),
  progress: () => DB.put('kv', 'progress', S.progress),
  log: () => DB.put('kv', 'log', S.log),
  reviewDays: () => DB.put('kv', 'reviewDays', S.reviewDays),
};

/* Werd 1 stored SM-2 progress and a History collection; convert both. */
function clampD(d) { return Math.min(10, Math.max(1, d)); }
function fromSM2(p, now = Date.now()) {
  if (!p) return null;
  return {
    s: Math.max(0.5, p.interval || 0.5),
    d: clampD(5 + (2.5 - (p.ef ?? 2.5)) * 4),
    reps: p.reps || 0, lapses: p.lapses || 0,
    due: p.due || now, last: p.last || now,
  };
}
function ensureSystemCollections() {
  S.collections = S.collections.filter(c => c.kind !== 'history');
  if (!S.collections.some(c => c.kind === 'favorites')) S.collections.unshift(defaultCollections()[0]);
  if (!S.collections.some(c => c.kind === 'tricky')) {
    const i = S.collections.findIndex(c => c.kind === 'favorites');
    S.collections.splice(i + 1, 0, defaultCollections()[1]);
  }
}
async function loadState() {
  const kv = await DB.all('kv');
  S.settings = { ...DEFAULT_SETTINGS, ...(kv.settings || {}) };
  S.collections = kv.collections || defaultCollections();
  S.progress = kv.progress || {};
  S.log = kv.log || [];
  S.reviewDays = kv.reviewDays || [];
  S.entries = await DB.all('entries');
  if ((kv.schema || 1) < SCHEMA) {
    const now = Date.now();
    for (const [pk, p] of Object.entries(S.progress)) if (p && 'ef' in p) S.progress[pk] = fromSM2(p, now);
    for (const k of Object.keys(S.entries)) if (!S.entries[k].addedAt) S.entries[k].addedAt = S.entries[k].fetchedAt || now;
    ensureSystemCollections();
    await Promise.all([save.collections(), save.progress(), save.log(), save.settings(), DB.put('kv', 'schema', SCHEMA)]);
    for (const [k, e] of Object.entries(S.entries)) await DB.put('entries', k, e);
  }
  ensureSystemCollections();
}

const favCol = () => S.collections.find(c => c.kind === 'favorites');
const colById = id => S.collections.find(c => c.id === id);
function trickySet() {
  const since = Date.now() - 30 * DAY;
  const s = new Set();
  for (const r of S.log) if (r.r <= 2 && r.t >= since && S.entries[r.w]) s.add(r.w);
  return s;
}
function colWords(c) { return c.kind === 'tricky' ? [...trickySet()] : c.words.map(x => x.w).filter(k => S.entries[k]); }
function inCol(col, k) { return col.words.some(x => x.w === k); }
function savedIn(k) { return S.collections.filter(c => c.kind !== 'tricky' && inCol(c, k)); }
function addTo(col, k) { if (col.kind !== 'tricky' && !inCol(col, k)) col.words.push({ w: k, t: Date.now() }); }
function removeFrom(col, k) { col.words = col.words.filter(x => x.w !== k); }
function allWords() { return Object.keys(S.entries); }
function scopeWords(scope) { return scope === 'all' ? allWords() : colWords(colById(scope) || { kind: 'custom', words: [] }); }
function scopeName(scope) { return scope === 'all' ? 'All' : (colById(scope)?.name || ''); }

async function storeEntry(entry) {
  const k = keyOf(entry.word);
  entry.addedAt = S.entries[k]?.addedAt || entry.addedAt || Date.now();
  S.entries[k] = entry;
  await DB.put('entries', k, entry);
  cacheAudio(entry);
}

/* Delete a word from the phone entirely. */
async function deleteWord(k) {
  const e = S.entries[k];
  delete S.entries[k];
  await DB.del('entries', k);
  for (const a of (e?.audio || [])) await DB.del('audio', a.url).catch(() => {});
  S.collections.forEach(c => removeFrom(c, k));
  for (const pk of Object.keys(S.progress)) if (pk.split('|')[0] === k) delete S.progress[pk];
  S.log = S.log.filter(r => r.w !== k);
  await Promise.all([save.collections(), save.progress(), save.log()]);
}

/* ---------- FSRS (Free Spaced Repetition Scheduler, FSRS-5 default parameters) ---------- */
const FSRS_W = [0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192, 1.01925,
  1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621];
const DECAY = -0.5, FACTOR = 19 / 81;
const fsrs = {
  initS: g => Math.max(0.1, FSRS_W[g - 1]),
  initD: g => clampD(FSRS_W[4] - Math.exp(FSRS_W[5] * (g - 1)) + 1),
  retrievability: (days, s) => Math.pow(1 + FACTOR * days / s, DECAY),
  interval(s) {
    const r = S.settings.retention || 0.9;
    return Math.min(36500, Math.max(1, Math.round(s / FACTOR * (Math.pow(r, 1 / DECAY) - 1))));
  },
  nextD(d, g) {
    const dp = d - FSRS_W[6] * (g - 3) * (10 - d) / 9;
    return clampD(FSRS_W[7] * fsrs.initD(4) + (1 - FSRS_W[7]) * dp);
  },
  recallS(d, s, r, g) {
    const hard = g === 2 ? FSRS_W[15] : 1, easy = g === 4 ? FSRS_W[16] : 1;
    return s * (1 + Math.exp(FSRS_W[8]) * (11 - d) * Math.pow(s, -FSRS_W[9]) * (Math.exp(FSRS_W[10] * (1 - r)) - 1) * hard * easy);
  },
  forgetS(d, s, r) {
    return Math.min(s, FSRS_W[11] * Math.pow(d, -FSRS_W[12]) * (Math.pow(s + 1, FSRS_W[13]) - 1) * Math.exp(FSRS_W[14] * (1 - r)));
  },
  shortS: (s, g) => s * Math.exp(FSRS_W[17] * (g - 3 + FSRS_W[18])),
  /* g: 1 Again, 2 Hard, 3 Good, 4 Easy. Returns a new card object. */
  rate(card, g, now = Date.now()) {
    let c;
    if (!card) c = { s: fsrs.initS(g), d: fsrs.initD(g), reps: 1, lapses: g === 1 ? 1 : 0 };
    else {
      c = { ...card };
      const elapsed = (now - (c.last || now)) / DAY;
      if (elapsed < 1) c.s = fsrs.shortS(c.s, g);
      else {
        const r = fsrs.retrievability(elapsed, c.s);
        c.s = g === 1 ? fsrs.forgetS(c.d, c.s, r) : fsrs.recallS(c.d, c.s, r, g);
      }
      c.d = fsrs.nextD(c.d, g);
      c.reps = (c.reps || 0) + 1;
      if (g === 1) c.lapses = (c.lapses || 0) + 1;
    }
    c.s = Math.max(0.1, c.s);
    c.last = now;
    c.due = g === 1 ? now + 60000 : startOfDay(now) + fsrs.interval(c.s) * DAY + 4 * 3600000;
    return c;
  },
};
const pkey = (k, back, dir) => `${k}|${back}|${dir}`;
function masteryOf(k) {
  let min = Infinity;
  for (const [pk, c] of Object.entries(S.progress)) if (pk.split('|')[0] === k) min = Math.min(min, c.s);
  if (min === Infinity) return 'new';
  return min < 7 ? 'learning' : min <= 30 ? 'familiar' : 'mastered';
}
const MASTERY = { new: 'New', learning: 'Learning', familiar: 'Familiar', mastered: 'Mastered' };

/* ---------- theme ---------- */
const mqDark = window.matchMedia('(prefers-color-scheme: dark)');
function isDark() { return S.settings.dark ?? mqDark.matches; }
function applyTheme() {
  document.documentElement.classList.toggle('dark', isDark());
  $('#theme-color').setAttribute('content', isDark() ? '#15151c' : '#fbfbfd');
}
mqDark.addEventListener?.('change', () => { if (S.settings.dark == null) applyTheme(); });

/* ---------- dialogs, sheets, toasts ---------- */
function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2200);
}
/* buttons: [{label, value, style:'bold'|'destructive'}] */
function dialog({ title, message = '', buttons, input = null }) {
  return new Promise(resolve => {
    const ov = document.createElement('div'); ov.className = 'overlay top';
    const d = document.createElement('div'); d.className = 'dialog';
    const two = buttons.length === 2;
    d.innerHTML = `<h4>${esc(title)}</h4>${message ? `<p>${esc(message)}</p>` : '<p></p>'}
      ${input !== null ? `<input type="text" value="${esc(input)}" autocapitalize="words">` : ''}
      <div class="btns ${two ? 'two' : ''}">${buttons.map((b, i) => `<button data-i="${i}" class="${b.style || ''}">${esc(b.label)}</button>`).join('')}</div>`;
    document.body.append(ov, d);
    const inp = $('input', d);
    if (inp) setTimeout(() => { inp.focus(); inp.select(); }, 50);
    const done = v => { ov.remove(); d.remove(); resolve(v); };
    d.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      const btn = buttons[+b.dataset.i];
      done(inp && btn.value !== null && btn.value !== false ? { value: btn.value, text: inp.value.trim() } : btn.value);
    });
    if (inp) inp.addEventListener('keydown', e => { if (e.key === 'Enter') { const ok = buttons.find(b => b.style === 'bold') || buttons[buttons.length - 1]; done({ value: ok.value, text: inp.value.trim() }); } });
  });
}
const confirmDanger = (title, message, label = 'Delete') =>
  dialog({ title, message, buttons: [{ label: 'Cancel', value: false }, { label, value: true, style: 'destructive' }] });
async function promptText(title, value = '', okLabel = 'Save', message = '') {
  const r = await dialog({ title, message, input: value, buttons: [{ label: 'Cancel', value: null }, { label: okLabel, value: true, style: 'bold' }] });
  return r && r.text ? r.text : null;
}
function sheet(title, html, { right = '' } = {}) {
  const ov = document.createElement('div'); ov.className = 'overlay';
  const sh = document.createElement('div'); sh.className = 'sheet';
  sh.innerHTML = `<div class="sheet-head"><button class="link" data-act="cancel">Cancel</button><h3>${esc(title)}</h3>${right || '<span style="width:56px"></span>'}</div><div class="sheet-body">${html}</div>`;
  document.body.append(ov, sh);
  const close = () => { ov.remove(); sh.remove(); };
  ov.onclick = close;
  return { el: sh, close };
}
/* Pick a collection (optionally including "All"). Resolves to an id, 'all', or null. */
function pickCollection(title, { includeAll = false, includeTricky = true } = {}) {
  return new Promise(resolve => {
    const cols = S.collections.filter(c => includeTricky || c.kind !== 'tricky');
    const rows = (includeAll ? [`<button class="row" data-pick="all"><span class="grow">All <span class="sub">${allWords().length}</span></span>${ICON.chevron}</button>`] : [])
      .concat(cols.map(c => `<button class="row" data-pick="${c.id}"><span class="grow">${esc(c.name)} <span class="sub">${colWords(c).length}</span></span>${ICON.chevron}</button>`));
    const sh = sheet(title, `<div class="group" style="margin-top:16px">${rows.join('')}</div>`);
    sh.el.onclick = e => {
      if (e.target.closest('[data-act=cancel]')) { sh.close(); resolve(null); }
      const r = e.target.closest('[data-pick]'); if (r) { sh.close(); resolve(r.dataset.pick); }
    };
    sh.el.previousElementSibling.onclick = () => { sh.close(); resolve(null); };
  });
}
/* A modal with live progress text and a Cancel button. */
function progressModal(title) {
  const ov = document.createElement('div'); ov.className = 'overlay top';
  const d = document.createElement('div'); d.className = 'dialog';
  d.innerHTML = `<h4>${esc(title)}</h4><p class="pm-text">Starting…</p><div class="pbar"><span></span></div><div class="btns"><button>Cancel</button></div>`;
  document.body.append(ov, d);
  const st = { cancelled: false };
  $('button', d).onclick = () => { st.cancelled = true; };
  st.update = (text, frac) => { $('.pm-text', d).textContent = text; $('.pbar span', d).style.width = Math.round(frac * 100) + '%'; };
  st.close = () => { ov.remove(); d.remove(); };
  return st;
}

/* ---------- dictionary sources ---------- */
const STOP = new Set('the and for that with from this which into such are was were has have had its their been being not but any all one who whom whose what when also than then them they you your our out over under upon about especially often usually something someone'.split(' '));
function tokens(s) { return new Set(s.toLowerCase().match(/[a-z]{3,}/g)?.filter(w => !STOP.has(w)) || []); }
function similar(a, b) {
  const na = a.toLowerCase().replace(/[^a-z ]/g, '').trim(), nb = b.toLowerCase().replace(/[^a-z ]/g, '').trim();
  if (!na || !nb) return false;
  if (na === nb || na.includes(nb) || nb.includes(na)) return true;
  const A = tokens(a), B = tokens(b);
  if (!A.size || !B.size) return false;
  let i = 0; A.forEach(x => { if (B.has(x)) i++; });
  return i / (A.size + B.size - i) >= 0.5;
}
function normPos(p) {
  p = String(p || '').toLowerCase().trim();
  if (!p) return 'other';
  return p.replace(/^(transitive|intransitive) /, '');
}
/* Merriam-Webster markup → plain text */
function cleanMW(s) {
  if (!s) return '';
  return String(s)
    .replace(/\{dx\}.*?\{\/dx\}/g, '')
    .replace(/\{dx_def\}.*?\{\/dx_def\}/g, '')
    .replace(/\{dx_ety\}.*?\{\/dx_ety\}/g, '')
    .replace(/\{ma\}.*?\{\/ma\}/g, '')
    .replace(/\{bc\}/g, ': ')
    .replace(/\{ldquo\}/g, '“').replace(/\{rdquo\}/g, '”')
    .replace(/\{(?:sx|a_link|d_link|i_link|et_link|mat|dxt)\|([^|}]*)[^}]*\}/g, '$1')
    .replace(/\{\/?[a-z_]+\}/g, '')
    .replace(/\{[a-z_]+\|([^|}]*)[^}]*\}/g, '$1')
    .replace(/\s+([,.;:])/g, '$1').replace(/:\s*:/g, ':')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .replace(/^[:;,]\s*/, '');
}
function mwAudioUrl(file) {
  let sub = file[0];
  if (file.startsWith('bix')) sub = 'bix';
  else if (file.startsWith('gg')) sub = 'gg';
  else if (/^[^a-z]/i.test(file)) sub = 'number';
  return `https://media.merriam-webster.com/audio/prons/en/us/mp3/${sub}/${file}.mp3`;
}
function mwMatches(e, k) {
  if (!e || typeof e !== 'object' || !e.meta) return false;
  const id = keyOf(String(e.meta.id || '').split(':')[0]);
  const hw = keyOf(String(e.hwi?.hw || '').replace(/\*/g, ''));
  return id === k || hw === k;
}
function parseMWDict(json, k) {
  const out = { pos: [], examples: [], etym: [], mw: [], audio: [], suggestions: [] };
  if (!Array.isArray(json)) return out;
  if (json.length && typeof json[0] === 'string') { out.suggestions = json.slice(0, 8); return out; }
  for (const e of json.filter(x => mwMatches(x, k))) {
    const defs = [];
    const handleDt = dt => {
      for (const [type, val] of (dt || [])) {
        if (type === 'text') { const t = cleanMW(val); if (t) defs.push(t); }
        else if (type === 'vis') (val || []).forEach(v => { const t = cleanMW(v.t); if (t) out.examples.push(t); });
        else if (type === 'uns') (val || []).forEach(u => handleDt(u));
      }
    };
    const sense = s => { if (!s) return; handleDt(s.dt); if (s.sdsense) handleDt(s.sdsense.dt); };
    const walk = n => {
      if (!Array.isArray(n)) return;
      if (n[0] === 'sense' && n[1] && typeof n[1] === 'object') return sense(n[1]);
      if (n[0] === 'bs' && n[1]) return sense(n[1].sense);
      n.forEach(walk);
    };
    (e.def || []).forEach(d => walk(d.sseq));
    if (!defs.length) (e.shortdef || []).forEach(t => defs.push(t));
    if (defs.length) out.pos.push({ pos: normPos(e.fl), defs: defs.map(text => ({ text, src: 'mw' })) });
    (e.et || []).forEach(([type, val]) => { if (type === 'text') { const t = cleanMW(val); if (t) out.etym.push({ text: t, src: 'mw' }); } });
    (e.hwi?.prs || []).forEach(p => {
      if (p.mw) out.mw.push(p.mw);
      if (p.sound?.audio) out.audio.push({ url: mwAudioUrl(p.sound.audio), label: 'US', src: 'mw' });
    });
  }
  return out;
}
function parseMWThes(json, k) {
  const out = { syns: [], ants: [] };
  if (!Array.isArray(json) || (json.length && typeof json[0] === 'string')) return out;
  for (const e of json.filter(x => mwMatches(x, k))) {
    (e.meta?.syns || []).forEach(list => out.syns.push(...list));
    (e.meta?.ants || []).forEach(list => out.ants.push(...list));
  }
  return out;
}
function parseFree(json) {
  const out = { pos: [], examples: [], syns: [], ants: [], etym: [], ipa: [], audio: [] };
  if (!Array.isArray(json)) return out;
  for (const e of json) {
    if (e.phonetic) out.ipa.push(e.phonetic);
    for (const ph of (e.phonetics || [])) {
      if (ph.text) out.ipa.push(ph.text);
      if (ph.audio) {
        const m = ph.audio.match(/-(us|uk|au|ca)\.mp3$/i);
        out.audio.push({ url: ph.audio.startsWith('//') ? 'https:' + ph.audio : ph.audio, label: m ? m[1].toUpperCase() : 'Audio', src: 'free' });
      }
    }
    if (e.origin) out.etym.push({ text: e.origin, src: 'free' });
    for (const m of (e.meanings || [])) {
      const defs = [];
      for (const d of (m.definitions || [])) {
        if (d.definition) defs.push({ text: d.definition, src: 'free' });
        if (d.example) out.examples.push(d.example);
        out.syns.push(...(d.synonyms || [])); out.ants.push(...(d.antonyms || []));
      }
      out.syns.push(...(m.synonyms || [])); out.ants.push(...(m.antonyms || []));
      if (defs.length) out.pos.push({ pos: normPos(m.partOfSpeech), defs });
    }
  }
  return out;
}
function mergeEntry(word, mw, th, fr) {
  const posMap = new Map();
  for (const group of [...(mw?.pos || []), ...(fr?.pos || [])]) {
    if (!posMap.has(group.pos)) posMap.set(group.pos, []);
    const list = posMap.get(group.pos);
    for (const d of group.defs) if (!list.some(x => similar(x.text, d.text))) list.push(d);
  }
  const examples = [];
  for (const ex of [...(mw?.examples || []), ...(fr?.examples || [])]) if (!examples.some(x => similar(x, ex))) examples.push(ex);
  const etym = [];
  for (const et of [...(mw?.etym || []), ...(fr?.etym || [])]) if (!etym.some(x => similar(x.text, et.text))) etym.push(et);
  const audio = []; const seenA = new Set();
  for (const a of [...(mw?.audio || []), ...(fr?.audio || [])]) if (!seenA.has(a.url)) { seenA.add(a.url); audio.push({ ...a }); }
  const counts = {}; audio.forEach(a => { counts[a.label] = (counts[a.label] || 0) + 1; });
  audio.forEach(a => { if (counts[a.label] > 1) a.label = `${a.label} · ${a.src === 'mw' ? 'M-W' : 'Free'}`; });
  const sources = [];
  if (mw && (mw.pos.length || mw.etym.length)) sources.push('Merriam-Webster Collegiate Dictionary');
  if (th && (th.syns.length || th.ants.length)) sources.push('Merriam-Webster Collegiate Thesaurus');
  if (fr && fr.pos.length) sources.push('Free Dictionary API');
  const kw = keyOf(word);
  return {
    word,
    fetchedAt: Date.now(),
    pos: [...posMap].map(([pos, defs]) => ({ pos, defs })),
    examples,
    syns: uniq([...(th?.syns || []), ...(fr?.syns || [])]).filter(s => keyOf(s) !== kw),
    ants: uniq([...(th?.ants || []), ...(fr?.ants || [])]).filter(s => keyOf(s) !== kw),
    etym,
    ipa: uniq(fr?.ipa || []),
    mw: uniq(mw?.mw || []),
    audio,
    sources,
  };
}
function normEntry(e) { return { pos: [], examples: [], syns: [], ants: [], etym: [], ipa: [], mw: [], audio: [], sources: [], ...e }; }
function entryHas(e, tab) {
  if (!e) return false;
  return {
    d: e.pos.length > 0, s: e.examples.length > 0, t: e.syns.length + e.ants.length > 0,
    e: e.etym.length > 0, p: e.ipa.length + e.mw.length + e.audio.length > 0,
  }[tab];
}
async function fetchJSON(url) {
  const r = await fetchTimeout(url);
  if (r.status === 404) return null;
  const text = await r.text();
  try { return JSON.parse(text); } catch { throw new Error(text.slice(0, 120) || 'Bad response'); }
}
const mwUrl = (ref, w, key) => `https://www.dictionaryapi.com/api/v3/references/${ref}/json/${encodeURIComponent(w)}?key=${encodeURIComponent(key)}`;

/* Returns {entry} | {notFound, suggestions} | {offline} */
async function fetchWord(word, { withSuggestions = true } = {}) {
  const k = keyOf(word);
  const jobs = [
    fetchJSON(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(k)}`),
    S.settings.mwDictKey ? fetchJSON(mwUrl('collegiate', k, S.settings.mwDictKey)) : Promise.resolve(undefined),
    S.settings.mwThesKey ? fetchJSON(mwUrl('thesaurus', k, S.settings.mwThesKey)) : Promise.resolve(undefined),
  ];
  const [fr, mw, th] = await Promise.allSettled(jobs);
  const anyReached = [fr, mw, th].some(r => r.status === 'fulfilled' && r.value !== undefined);
  if (!anyReached) return { offline: true };
  const free = fr.status === 'fulfilled' ? parseFree(fr.value) : null;
  const mwd = mw.status === 'fulfilled' ? parseMWDict(mw.value, k) : null;
  const mwt = th.status === 'fulfilled' ? parseMWThes(th.value, k) : null;
  const hasDefs = (free?.pos.length || 0) + (mwd?.pos.length || 0) > 0;
  if (!hasDefs) {
    let suggestions = mwd?.suggestions || [];
    if (!suggestions.length && withSuggestions) suggestions = await suggestWords(k, 8);
    return { notFound: true, suggestions: suggestions.filter(s => keyOf(s) !== k) };
  }
  let display = word.trim();
  const free0 = Array.isArray(fr.value) && fr.value[0]?.word;
  if (free0 && keyOf(free0) === k) display = free0;
  if (display === display.toUpperCase() && display.length > 1) display = display.toLowerCase();
  return { entry: mergeEntry(display, mwd, mwt, free) };
}
async function suggestWords(q, max = 7) {
  const k = keyOf(q);
  const local = Object.values(S.entries).map(e => e.word).filter(w => keyOf(w).startsWith(k) && keyOf(w) !== k).sort().slice(0, 3);
  let remote = [];
  if (navigator.onLine !== false) {
    try {
      const r = await fetchTimeout(`https://api.datamuse.com/sug?s=${encodeURIComponent(k)}&max=${max}`, {}, 4000);
      remote = (await r.json()).map(x => x.word);
    } catch { /* offline or blocked */ }
  }
  return uniq([...local, ...remote]).slice(0, max);
}

/* ---------- audio ---------- */
async function cacheAudio(entry) {
  for (const a of (entry.audio || [])) {
    try {
      if (await DB.get('audio', a.url)) continue;
      const r = await fetchTimeout(a.url, { mode: 'cors' }, 15000);
      if (!r.ok) continue;
      const blob = await r.blob();
      if (S.entries[keyOf(entry.word)]) await DB.put('audio', a.url, blob);
    } catch { /* this host doesn't allow caching; it will stream when online */ }
  }
}
let player = null;
async function playAudio(url, btn) {
  try {
    if (player) { player.pause(); player = null; }
    const blob = await DB.get('audio', url).catch(() => null);
    const src = blob ? URL.createObjectURL(blob) : url;
    player = new Audio(src);
    btn?.classList.add('playing');
    player.onended = player.onerror = () => { btn?.classList.remove('playing'); if (blob) URL.revokeObjectURL(src); };
    await player.play();
  } catch {
    btn?.classList.remove('playing');
    toast(navigator.onLine === false ? 'Audio needs a connection' : 'Couldn’t play audio');
  }
}

/* ---------- text rendering ---------- */
function wordRe(word, flags) {
  try { return new RegExp(`(?<![\\p{L}\\p{N}])(${reEsc(esc(word))})(?![\\p{L}\\p{N}])`, flags + 'u'); }
  catch { return new RegExp(`\\b(${reEsc(esc(word))})\\b`, flags); }
}
function boldWord(text, word) { return word ? esc(text).replace(wordRe(word, 'gi'), '<b class="hw">$1</b>') : esc(text); }
function maskWord(text, word) { return esc(text).replace(wordRe(word, 'gi'), '<span class="blank">＿＿＿</span>'); }
function dotHTML(k) { const m = masteryOf(k); return `<span class="mdot ${m}" title="${MASTERY[m]}"></span>`; }

/* ---------- navigation ---------- */
const nav = { tab: 'lookup' };
function setTab(tab) {
  nav.tab = tab;
  $$('#tabbar button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
}
$('#tabbar').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const tab = b.dataset.tab;
  if (tab === 'lookup') renderLookup();
  else if (tab === 'browse') renderBrowse();
  else if (tab === 'learn') (session && nav.tab !== 'learn') ? renderSession() : renderLearnHome();
  else renderSettings();
});
function show(html, cls = '') {
  screen.innerHTML = `<div class="page ${cls}">${html}</div>`;
  screen.scrollTop = 0;
  screen.onclick = null; screen.oninput = null; screen.onchange = null;
}

/* ---------- LOOKUP ---------- */
let sugTimer = null, sugSeq = 0;
function renderLookup() {
  setTab('lookup');
  show(`
    <h1 class="lookup-title">What would you like to look up?</h1>
    <form class="search" id="sform" autocomplete="off">
      <span class="glass">${ICON.glass}</span>
      <input id="q" type="search" enterkeyhint="search" autocapitalize="none" autocorrect="off" spellcheck="false" aria-label="Word or phrase">
      <button type="button" class="clear hidden" id="qclear" aria-label="Clear">×</button>
    </form>
    <div class="sugs" id="sugs"></div>`);
  const q = $('#q');
  $('#sform').onsubmit = e => { e.preventDefault(); if (q.value.trim()) lookup(q.value, 'lookup'); };
  $('#qclear').onclick = () => { q.value = ''; $('#sugs').innerHTML = ''; $('#qclear').classList.add('hidden'); q.focus(); };
  q.oninput = () => {
    const v = q.value.trim();
    $('#qclear').classList.toggle('hidden', !q.value);
    clearTimeout(sugTimer);
    if (!v) { $('#sugs').innerHTML = ''; return; }
    const seq = ++sugSeq;
    sugTimer = setTimeout(async () => {
      const list = await suggestWords(v);
      if (seq !== sugSeq || !$('#sugs')) return;
      $('#sugs').innerHTML = list.map(w => `<button data-w="${esc(w)}">${esc(w)}</button>`).join('');
    }, 180);
  };
  $('#sugs').onclick = e => { const b = e.target.closest('[data-w]'); if (b) lookup(b.dataset.w, 'lookup'); };
}

/* ---------- RESULTS ---------- */
let current = null; // {key, entry, tab, from, offline}
const TABS = [
  { id: 'd', letter: 'D', name: 'Definitions', none: 'There are no definitions for this word.' },
  { id: 's', letter: 'S', name: 'Sentences', none: 'Sorry, there are no example sentences for this word.' },
  { id: 't', letter: 'T', name: 'Thesaurus', none: 'Sorry, there are no synonyms or antonyms for this word.' },
  { id: 'e', letter: 'E', name: 'Etymology', none: 'Sorry, there is no etymology for this word.' },
  { id: 'p', letter: ICON.speaker, name: 'Pronunciation', none: 'Sorry, there is no pronunciation for this word.' },
];
async function lookup(word, from = 'lookup') {
  word = word.trim();
  if (!word) return;
  const k = keyOf(word);
  setTab(from);
  const back = () => from === 'browse' ? renderBrowse() : renderLookup();
  show(`<div class="topbar"><button class="link" id="back">‹ Back</button></div><div class="spinner"></div>`);
  $('#back').onclick = back;
  let res;
  try { res = await fetchWord(word); } catch { res = { offline: true }; }
  if (res.entry) {
    await storeEntry(res.entry);
    current = { key: k, entry: S.entries[k], tab: 'd', from };
    return renderResults();
  }
  if (res.offline && S.entries[k]) {
    current = { key: k, entry: S.entries[k], tab: 'd', from, offline: true };
    return renderResults();
  }
  show(`<div class="topbar"><button class="link" id="back">‹ Back</button></div>
    <h1 class="res-word hw" style="margin-top:14px">${esc(word)}</h1>
    ${res.offline
      ? `<p class="empty" style="text-align:left;margin:20px 0">You appear to be offline, and this word isn’t saved on your phone yet.</p>`
      : `<p style="color:var(--muted);font-size:17px">No entry found.</p>
         ${res.suggestions?.length ? `<div class="didyou"><p>Did you mean:</p><div class="chipset">${res.suggestions.map(s => `<button class="chip" data-w="${esc(s)}">${esc(s)}</button>`).join('')}</div></div>` : ''}`}`);
  $('#back').onclick = back;
  screen.onclick = e => { const b = e.target.closest('[data-w]'); if (b) lookup(b.dataset.w, from); };
}
function openWord(k, from) {
  const e = S.entries[k];
  if (!e) return lookup(k, from);
  current = { key: k, entry: e, tab: 'd', from };
  renderResults();
}
function sectionHTML(e, tab) {
  const meta = TABS.find(t => t.id === tab);
  if (!entryHas(e, tab)) return `<p class="nodata">${meta.none}</p>`;
  const w = e.word;
  if (tab === 'd') return e.pos.map(g => `<div class="pos">${esc(g.pos)}</div><ol class="defs">${g.defs.map(d => `<li>${boldWord(d.text, w)}</li>`).join('')}</ol>`).join('');
  if (tab === 's') return e.examples.map(s => `<p class="sent">${esc(s)}</p>`).join('');
  if (tab === 't') {
    const list = arr => `<div class="thes-list">${arr.map(s => `<button data-w="${esc(s)}">${esc(s)}</button>`).join('')}</div>`;
    return (e.syns.length ? `<div class="thes-head"><span class="k">Synonyms</span>${esc(w)}</div>${list(e.syns)}` : '')
      + (e.ants.length ? `<div class="thes-head"><span class="k">Antonyms</span>${esc(w)}</div>${list(e.ants)}` : '');
  }
  if (tab === 'e') return e.etym.map(x => `<p class="ety">${boldWord(x.text, w)}</p>`).join('');
  if (tab === 'p') {
    let h = '';
    if (e.ipa.length) h += `<div class="pron-label">IPA</div>${e.ipa.map(p => `<p class="ipa">${esc(p)}</p>`).join('')}`;
    if (e.mw.length) h += `<div class="pron-label">Merriam-Webster</div>${e.mw.map(p => `<p class="ipa">\\${esc(p)}\\</p>`).join('')}`;
    if (e.audio.length) h += `<div class="pron-label">Listen</div>${e.audio.map((a, i) => `<button class="playbtn" data-audio="${i}">${ICON.speaker}<span>${esc(a.label)}</span></button>`).join('')}`;
    return h;
  }
  return '';
}
function renderResults() {
  const { entry: e, from, key } = current;
  setTab(from);
  const saved = savedIn(key).length > 0;
  show(`
    <div class="topbar"><button class="link" id="back">‹ ${from === 'browse' ? 'Browse' : 'Back'}</button></div>
    ${current.offline ? '<div class="notice">Offline — showing your saved copy.</div>' : ''}
    <div class="res-head">
      <h1 class="res-word hw">${esc(e.word)}</h1>
      <button class="savebtn" id="save" aria-label="Save to collections">${saved ? ICON.bookmarkOn : ICON.bookmark}</button>
    </div>
    <div class="stabs" role="tablist">${TABS.map(t => `<button class="stab ${t.id} ${t.id === current.tab ? 'on' : ''} ${entryHas(e, t.id) ? '' : 'dim'}" data-tab="${t.id}" role="tab" aria-label="${t.name}"><span class="ltr">${t.letter}</span><span class="nm">${t.name}</span></button>`).join('')}</div>
    <div class="sec" id="sec">${sectionHTML(e, current.tab)}</div>
    ${e.sources?.length ? `<div class="credit">Sources: ${e.sources.map(esc).join(' · ')}</div>` : ''}`);
  $('#back').onclick = () => from === 'browse' ? renderBrowse() : renderLookup();
  $('#save').onclick = () => openSaveSheet(key, renderResults);
  screen.onclick = ev => {
    const tb = ev.target.closest('.stab');
    if (tb) {
      current.tab = tb.dataset.tab;
      $$('.stab').forEach(b => b.classList.toggle('on', b === tb));
      $('#sec').outerHTML = `<div class="sec" id="sec">${sectionHTML(e, current.tab)}</div>`;
      return;
    }
    const ab = ev.target.closest('[data-audio]');
    if (ab) return playAudio(e.audio[+ab.dataset.audio].url, ab);
    const wb = ev.target.closest('[data-w]');
    if (wb) return lookup(wb.dataset.w, from);
  };
}

/* ---------- SAVE SHEET (add a word to collections) ---------- */
function openSaveSheet(k, onDone) {
  const entry = S.entries[k];
  const choices = () => S.collections.filter(c => c.kind !== 'tricky');
  const already = savedIn(k).map(c => c.id);
  const checked = new Set(already.length ? already : [favCol()?.id].filter(Boolean));
  const sh = sheet(`Save “${entry?.word || k}”`, '', { right: '<button class="link" data-act="save" style="font-weight:600">Save</button>' });
  const draw = () => {
    $('.sheet-body', sh.el).innerHTML = `
      <div class="group-label">Collections</div>
      <div class="group">${choices().map(c => `<button class="row" data-col="${c.id}"><span class="grow">${esc(c.name)}</span><span class="check ${checked.has(c.id) ? 'on' : ''}">${checked.has(c.id) ? ICON.check : ''}</span></button>`).join('')}
        <button class="row action" data-act="new">＋ New collection</button></div>
      <p class="footnote">Every word you look up stays in “All,” whether or not it’s in a collection.</p>`;
  };
  draw();
  sh.el.onclick = async e => {
    const r = e.target.closest('[data-col]');
    if (r) { const id = r.dataset.col; checked.has(id) ? checked.delete(id) : checked.add(id); return draw(); }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'cancel') return sh.close();
    if (act === 'new') {
      const name = await promptText('New Collection', '', 'Create');
      if (name) { const c = { id: uid(), name, kind: 'custom', words: [] }; S.collections.push(c); checked.add(c.id); await save.collections(); draw(); }
      return;
    }
    if (act === 'save') {
      for (const c of choices()) checked.has(c.id) ? addTo(c, k) : removeFrom(c, k);
      await save.collections();
      sh.close();
      const names = choices().filter(c => checked.has(c.id)).map(c => c.name);
      toast(names.length ? `Saved to ${names.join(', ')}` : 'Not in any collection (still in All)');
      onDone?.();
    }
  };
}

/* ---------- BROWSE ---------- */
const browse = { filter: 'all', q: '' };
function browseWords() {
  let keys = scopeWords(browse.filter);
  const q = browse.q.trim().toLowerCase();
  if (q) {
    keys = keys.filter(k => {
      const e = S.entries[k];
      if (k.includes(q)) return true;
      if (!e) return false;
      return e.syns.some(s => s.toLowerCase().includes(q)) || e.etym.some(x => x.text.toLowerCase().includes(q));
    });
  }
  return keys.sort((a, b) => (S.entries[a]?.word || a).localeCompare(S.entries[b]?.word || b, undefined, { sensitivity: 'base' }));
}
function renderBrowse() {
  setTab('browse');
  if (browse.filter !== 'all' && !colById(browse.filter)) browse.filter = 'all';
  show(`
    <div class="topbar"><span></span><button class="link" id="edit">Edit Collections</button></div>
    <h1 class="large-title" style="margin-top:0">Browse</h1>
    <form class="search" onsubmit="return false" autocomplete="off">
      <span class="glass">${ICON.glass}</span>
      <input id="bq" type="search" placeholder="Words, synonyms, etymology" value="${esc(browse.q)}" autocapitalize="none" autocorrect="off" spellcheck="false">
    </form>
    <div class="chips" id="chips"></div>
    <div class="legend">${Object.entries(MASTERY).map(([k, n]) => `<span><span class="mdot ${k}"></span>${n}</span>`).join('')}</div>
    <div class="wlist" id="wlist"></div>
    <p class="footnote" id="swipehint" style="margin:14px 0 0">Swipe right to add a word to collections. Swipe left to remove it.</p>`);
  $('#edit').onclick = renderEditor;
  $('#bq').oninput = e => { browse.q = e.target.value; drawList(); };
  drawChips(); drawList();
}
function drawChips() {
  $('#chips').innerHTML = `<button class="fchip ${browse.filter === 'all' ? 'on' : ''}" data-f="all">All<span class="n">${allWords().length}</span></button>`
    + S.collections.map(c => `<button class="fchip ${browse.filter === c.id ? 'on' : ''}" data-f="${c.id}">${esc(c.name)}<span class="n">${colWords(c).length}</span></button>`).join('');
  $('#chips').onclick = e => { const b = e.target.closest('[data-f]'); if (!b) return; browse.filter = b.dataset.f; drawChips(); drawList(); };
}
function drawList() {
  const keys = browseWords();
  const box = $('#wlist');
  const col = colById(browse.filter);
  const isTricky = col?.kind === 'tricky';
  if (!keys.length) {
    box.innerHTML = `<p class="empty">${browse.q ? 'No matches.'
      : isTricky ? 'Words you rate “Again” or “Hard” in Learn appear here for 30 days.'
      : allWords().length ? 'This collection is empty.' : 'Words you look up will appear here.'}</p>`;
    return;
  }
  const leftLabel = browse.filter === 'all' ? 'Delete' : 'Remove';
  box.innerHTML = keys.map(k => {
    const e = S.entries[k];
    const gloss = e?.pos?.[0]?.defs?.[0]?.text || '';
    return `<div class="wrow" data-k="${esc(k)}"><div class="act-add">Collections</div>${isTricky ? '' : `<button class="del">${leftLabel}</button>`}
      <div class="inner">${dotHTML(k)}<div class="wtext"><div class="w hw">${esc(e?.word || k)}</div>${gloss ? `<div class="gloss">${esc(gloss)}</div>` : ''}</div></div></div>`;
  }).join('');
  bindSwipes(box, !isTricky);
}
let openRow = null;
function bindSwipes(box, allowLeft) {
  $$('.wrow', box).forEach(row => {
    const inner = $('.inner', row);
    let sx = 0, sy = 0, dx = 0, dragging = false, decided = false, base = 0;
    inner.addEventListener('pointerdown', ev => {
      sx = ev.clientX; sy = ev.clientY; dx = 0; dragging = true; decided = false;
      base = row === openRow ? -96 : 0;
    });
    inner.addEventListener('pointermove', ev => {
      if (!dragging) return;
      const mx = ev.clientX - sx, my = ev.clientY - sy;
      if (!decided) {
        if (Math.abs(mx) < 8 && Math.abs(my) < 8) return;
        decided = true;
        if (Math.abs(my) > Math.abs(mx)) { dragging = false; return; }
        inner.setPointerCapture(ev.pointerId);
        inner.classList.add('drag');
        if (openRow && openRow !== row) closeRow(openRow);
      }
      dx = Math.min(130, Math.max(allowLeft ? -140 : 0, base + mx));
      row.classList.toggle('adding', dx > 0);
      inner.style.transform = `translateX(${dx}px)`;
    });
    const end = () => {
      if (!dragging) return;
      dragging = false;
      inner.classList.remove('drag');
      if (!decided) {
        if (openRow) { closeRow(openRow); return; }
        return openWord(row.dataset.k, 'browse');
      }
      if (dx > 70) { closeRow(row); return openSaveSheet(row.dataset.k, () => { drawChips(); drawList(); }); }
      if (allowLeft && dx < -48) { inner.style.transform = 'translateX(-96px)'; openRow = row; }
      else closeRow(row);
    };
    inner.addEventListener('pointerup', end);
    inner.addEventListener('pointercancel', () => { dragging = false; inner.classList.remove('drag'); if (row !== openRow) closeRow(row); });
    const del = $('.del', row);
    if (del) del.onclick = () => removeWordFromView(row.dataset.k);
  });
}
function closeRow(row) { $('.inner', row).style.transform = ''; row.classList.remove('adding'); if (openRow === row) openRow = null; }
async function removeWordFromView(k) {
  openRow = null;
  const word = S.entries[k]?.word || k;
  if (browse.filter === 'all') {
    const ok = await confirmDanger(`Delete “${word}”?`, 'This permanently deletes the word from your phone, including its collections and flashcard progress.', 'Delete');
    if (!ok) return drawList();
    await deleteWord(k);
  } else {
    removeFrom(colById(browse.filter), k);
    await save.collections();
  }
  drawChips(); drawList();
}

/* ---------- COLLECTION EDITOR ---------- */
function renderEditor() {
  setTab('browse');
  show(`
    <div class="topbar"><span></span><button class="link" id="done" style="font-weight:600">Done</button></div>
    <h1 class="large-title" style="margin-top:0">Collections</h1>
    <div class="group" id="clist"></div>
    <p class="footnote">Tap a name to rename it. Drag ≡ to reorder. Deleting a collection doesn’t delete its words; they stay in “All.” Tricky Words fills itself from your flashcard ratings.</p>
    <div class="group" style="margin-top:20px"><button class="row action" id="newc">＋ New collection</button></div>`, 'grouped');
  $('#done').onclick = renderBrowse;
  $('#newc').onclick = async () => {
    const name = await promptText('New Collection', '', 'Create');
    if (name) { S.collections.push({ id: uid(), name, kind: 'custom', words: [] }); await save.collections(); drawEditor(); }
  };
  drawEditor();
}
function drawEditor() {
  const box = $('#clist');
  box.innerHTML = S.collections.map(c => `
    <div class="crow" data-id="${c.id}">
      <button class="minus ${c.kind !== 'custom' ? 'off' : ''}" ${c.kind !== 'custom' ? 'disabled aria-hidden="true"' : 'aria-label="Delete"'}>${c.kind !== 'custom' ? '' : '−'}</button>
      <button class="name" ${c.kind === 'tricky' ? 'disabled' : ''}>${esc(c.name)}<small>${colWords(c).length}</small></button>
      <button class="cshare" aria-label="Share">${ICON.share}</button>
      <div class="handle" aria-label="Reorder">${ICON.handle}</div>
    </div>`).join('');
  box.onclick = async e => {
    const row = e.target.closest('.crow'); if (!row) return;
    const c = colById(row.dataset.id);
    if (e.target.closest('.cshare')) return shareCollection(c.id);
    if (e.target.closest('.minus') && c.kind === 'custom') {
      const ok = await confirmDanger(`Delete “${c.name}”?`, 'The collection will be deleted. Its words stay in “All.”');
      if (!ok) return;
      S.collections = S.collections.filter(x => x !== c);
      if (browse.filter === c.id) browse.filter = 'all';
      await save.collections(); drawEditor();
    } else if (e.target.closest('.name') && c.kind !== 'tricky') {
      const name = await promptText('Rename Collection', c.name);
      if (name) { c.name = name; await save.collections(); drawEditor(); }
    }
  };
  $$('.handle', box).forEach(h => {
    h.addEventListener('pointerdown', ev => {
      ev.preventDefault();
      const row = h.closest('.crow');
      const rows = $$('.crow', box);
      const from = rows.indexOf(row);
      const H = row.offsetHeight;
      let to = from;
      const startY = ev.clientY;
      h.setPointerCapture(ev.pointerId);
      row.classList.add('lift');
      const move = e2 => {
        const dy = e2.clientY - startY;
        row.style.transform = `translateY(${dy}px)`;
        to = Math.max(0, Math.min(rows.length - 1, from + Math.round(dy / H)));
        rows.forEach((r, i) => {
          if (r === row) return;
          let shift = 0;
          if (from < to && i > from && i <= to) shift = -H;
          if (from > to && i < from && i >= to) shift = H;
          r.style.transform = shift ? `translateY(${shift}px)` : '';
        });
      };
      const up = async () => {
        h.removeEventListener('pointermove', move); h.removeEventListener('pointerup', up); h.removeEventListener('pointercancel', up);
        if (to !== from) { const [c] = S.collections.splice(from, 1); S.collections.splice(to, 0, c); await save.collections(); }
        drawEditor();
      };
      h.addEventListener('pointermove', move); h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);
    });
  });
}

/* ---------- LEARN ---------- */
const BACKS = { definition: 'Definition', synonym: 'Synonym', etymology: 'Etymology' };
const DIRS = { fb: 'Front to back', bf: 'Back to front' };
const MODES = { review: 'Study', reviewtest: 'Study & Test', test: 'Test' };
const learn = { scopes: new Set(), back: 'definition', dir: 'fb' };
let session = null;

function eligible(k, back) {
  const e = S.entries[k];
  if (!e) return false;
  return back === 'definition' ? e.pos.length > 0 : back === 'synonym' ? e.syns.length > 0 : e.etym.length > 0;
}
function chosenWords() {
  if (learn.scopes.has('all')) return allWords();
  const s = new Set();
  learn.scopes.forEach(id => scopeWords(id).forEach(k => s.add(k)));
  return [...s];
}
function stats() {
  const eod = endOfDay();
  let due = 0;
  for (const [pk, c] of Object.entries(S.progress)) if (S.entries[pk.split('|')[0]] && c.due <= eod) due++;
  const mastered = allWords().filter(k => masteryOf(k) === 'mastered').length;
  const days = new Set(S.reviewDays);
  let streak = 0; let t = Date.now();
  if (!days.has(dayStr(t))) t -= DAY;
  while (days.has(dayStr(t))) { streak++; t -= DAY; }
  return { due, mastered, streak };
}
function renderLearnHome() {
  setTab('learn');
  session = null;
  const st = stats();
  const hasWords = allWords().length > 0;
  show(`
    <h1 class="large-title">Learn</h1>
    <div class="stats">
      <div class="stat"><b>${st.due}</b><span>Due today</span></div>
      <div class="stat"><b>${st.mastered}</b><span>Words mastered</span></div>
      <div class="stat"><b>${st.streak}</b><span>Day streak</span></div>
    </div>
    <button class="bigbtn" id="start" ${hasWords ? '' : 'disabled'}>Start a Session</button>
    ${hasWords ? '' : '<p class="empty" style="margin:20px 0">Look up some words first.</p>'}
    <button class="graybtn" id="resetbtn">Reset progress</button>
    <div class="group hidden" id="resetlist" style="background:var(--field)">
      <button class="row danger" data-reset="all" style="background:transparent">All <span class="sub">&nbsp;${allWords().length}</span></button>
      ${S.collections.map(c => `<button class="row danger" style="background:transparent" data-reset="${c.id}">${esc(c.name)} <span class="sub">&nbsp;${colWords(c).length}</span></button>`).join('')}
    </div>`);
  $('#start').onclick = () => { learn.scopes = new Set(); renderPickScope(); };
  $('#resetbtn').onclick = () => { $('#resetlist').classList.toggle('hidden'); $('#resetbtn').classList.toggle('open'); };
  screen.onclick = async e => {
    const r = e.target.closest('[data-reset]'); if (!r) return;
    const scope = r.dataset.reset;
    const words = new Set(scopeWords(scope));
    const ok = await confirmDanger(`Reset progress for “${scopeName(scope)}”?`, `Flashcard progress for ${plural(words.size, 'word')} will be erased. This can’t be undone.`, 'Reset');
    if (!ok) return;
    for (const pk of Object.keys(S.progress)) if (words.has(pk.split('|')[0])) delete S.progress[pk];
    S.log = S.log.filter(x => !words.has(x.w));
    await Promise.all([save.progress(), save.log()]);
    toast('Progress reset');
    renderLearnHome();
  };
}
function renderPickScope() {
  setTab('learn');
  const on = id => learn.scopes.has(id);
  const row = (id, name, n) => `<button class="row" data-scope="${id}" style="background:transparent"><span class="grow">${name} <span class="sub">${n}</span></span><span class="check ${on(id) ? 'on' : ''}">${on(id) ? ICON.check : ''}</span></button>`;
  show(`
    <div class="topbar"><button class="link" id="back">‹ Learn</button><button class="link" id="next" style="font-weight:600;opacity:${learn.scopes.size ? 1 : .4}">Next</button></div>
    <h1 class="large-title" style="margin-top:0">What will you study?</h1>
    <div class="group" style="background:var(--field)">
      ${row('all', '<b>All</b>', allWords().length)}
      ${S.collections.map(c => row(c.id, esc(c.name), colWords(c).length)).join('')}
    </div>`);
  $('#back').onclick = renderLearnHome;
  $('#next').onclick = () => { if (learn.scopes.size && chosenWords().length) renderDefaultOrOptions(); else if (learn.scopes.size) toast('No words there yet'); };
  screen.onclick = e => {
    const r = e.target.closest('[data-scope]'); if (!r) return;
    const id = r.dataset.scope;
    if (id === 'all') learn.scopes = on('all') ? new Set() : new Set(['all']);
    else { learn.scopes.delete('all'); on(id) ? learn.scopes.delete(id) : learn.scopes.add(id); }
    renderPickScope();
  };
}
function renderDefaultOrOptions() {
  setTab('learn');
  const d = S.settings;
  show(`
    <div class="topbar"><button class="link" id="back">‹ Back</button></div>
    <h1 class="large-title" style="margin-top:0">How would you like to study?</h1>
    <button class="optbtn" id="def">Default<small>${BACKS[d.defBack]} on the back · ${DIRS[d.defDir]}</small></button>
    <button class="optbtn" id="opt">Options<small>Choose the back of the card and the direction</small></button>`);
  $('#back').onclick = renderPickScope;
  $('#def').onclick = () => { learn.back = d.defBack; learn.dir = d.defDir; renderMode(); };
  $('#opt').onclick = () => { learn.back = d.defBack; learn.dir = d.defDir; renderOptions(); };
}
function segHTML(name, options, value) {
  return `<div class="seg" data-seg="${name}">${Object.entries(options).map(([v, l]) => `<button data-v="${v}" class="${v === value ? 'on' : ''}">${l}</button>`).join('')}</div>`;
}
function renderOptions() {
  setTab('learn');
  show(`
    <div class="topbar"><button class="link" id="back">‹ Back</button></div>
    <h1 class="large-title" style="margin-top:0">Options</h1>
    <div class="group-label" style="margin-left:0">Back of the card</div>${segHTML('back', BACKS, learn.back)}
    <div class="group-label" style="margin-left:0">Direction</div>${segHTML('dir', DIRS, learn.dir)}
    <p class="footnote" id="optnote" style="margin:12px 0 26px"></p>
    <button class="bigbtn" id="cont">Continue</button>`);
  const note = () => {
    const n = chosenWords().filter(k => eligible(k, learn.back)).length;
    $('#optnote').textContent = `${plural(n, 'word')} ${n === 1 ? 'has' : 'have'} ${BACKS[learn.back].toLowerCase()} data. ` +
      (learn.dir === 'fb' ? `You’ll see the word and recall its ${BACKS[learn.back].toLowerCase()}.` : `You’ll see the ${BACKS[learn.back].toLowerCase()} and recall the word.`);
  };
  note();
  $('#back').onclick = renderDefaultOrOptions;
  $('#cont').onclick = renderMode;
  screen.onclick = e => {
    const b = e.target.closest('.seg button'); if (!b) return;
    const seg = b.parentElement.dataset.seg;
    learn[seg] = b.dataset.v;
    $$('button', b.parentElement).forEach(x => x.classList.toggle('on', x === b));
    note();
  };
}
function renderMode() {
  setTab('learn');
  const n = chosenWords().filter(k => eligible(k, learn.back)).length;
  show(`
    <div class="topbar"><button class="link" id="back">‹ Back</button></div>
    <h1 class="large-title" style="margin-top:0">Choose a mode</h1>
    <p class="stepnote">${BACKS[learn.back]} · ${DIRS[learn.dir]} · ${plural(n, 'card')}</p>
    <div class="pills">${Object.entries(MODES).map(([m, l]) => `<button class="pill" data-mode="${m}" ${n ? '' : 'disabled'}>${l}</button>`).join('')}</div>
    <div class="modehelp">
      <p><b>Study</b> Go through every card. No ratings; progress isn’t changed.</p>
      <p><b>Study &amp; Test</b> Study every card, then test the ones that are due.</p>
      <p><b>Test</b> Rate the cards that are due, plus a few new ones.</p>
    </div>
    ${n ? '' : `<p class="empty" style="margin:16px 0">None of these words have ${BACKS[learn.back].toLowerCase()} data.</p>`}`);
  $('#back').onclick = renderDefaultOrOptions;
  screen.onclick = e => { const b = e.target.closest('[data-mode]'); if (b && !b.disabled) startMode(b.dataset.mode); };
}
function startMode(mode) {
  const words = chosenWords().filter(k => eligible(k, learn.back));
  if (mode === 'test') return startTest(words);
  session = { mode: 'review', queue: shuffle([...words]), reviewed: 0, back: learn.back, dir: learn.dir, flipped: false, thenTest: mode === 'reviewtest' ? words : null };
  renderSession();
}
async function startTest(words) {
  const now = Date.now();
  const due = [], fresh = [], rest = [];
  for (const k of words) {
    const c = S.progress[pkey(k, learn.back, learn.dir)];
    if (!c) fresh.push(k); else if (c.due <= now) due.push(k); else rest.push(k);
  }
  due.sort((a, b) => S.progress[pkey(a, learn.back, learn.dir)].due - S.progress[pkey(b, learn.back, learn.dir)].due);
  shuffle(fresh);
  let queue = [...due, ...fresh.slice(0, 10)];
  if (!queue.length) {
    const ok = await dialog({ title: 'All caught up', message: 'Nothing is due right now. Practice these cards anyway?', buttons: [{ label: 'Not now', value: false }, { label: 'Practice', value: true, style: 'bold' }] });
    if (!ok) return renderLearnHome();
    queue = shuffle([...rest]);
  }
  session = { mode: 'test', queue, reviewed: 0, back: learn.back, dir: learn.dir, flipped: false };
  renderSession();
}
function backHTML(e, back, mode) { // mode: 'bold' | 'mask'
  const fmt = t => mode === 'mask' ? maskWord(t, e.word) : boldWord(t, e.word);
  if (back === 'definition') {
    const g = e.pos[0];
    return `<div class="fpos">${esc(g.pos)}</div>${g.defs.slice(0, 2).map((d, i) => `<p style="margin:0 0 10px">${g.defs.length > 1 ? (i + 1) + '. ' : ''}${fmt(d.text)}</p>`).join('')}`;
  }
  if (back === 'synonym') return `<p style="margin:0;text-align:center">${e.syns.slice(0, 8).map(esc).join(', ')}</p>`;
  return e.etym.slice(0, 2).map(x => `<p style="margin:0 0 10px">${fmt(x.text)}</p>`).join('');
}
function fmtInterval(c, g) {
  if (g === 1) return '<1m';
  const days = Math.round((c.due - startOfDay()) / DAY);
  return days >= 365 ? (days / 365).toFixed(1).replace(/\.0$/, '') + 'y' : days >= 30 ? Math.round(days / 30) + 'mo' : days + 'd';
}
function markStudiedToday() {
  const today = dayStr();
  if (!S.reviewDays.includes(today)) { S.reviewDays.push(today); return save.reviewDays(); }
}
function renderSession() {
  setTab('learn');
  const s = session;
  if (!s.queue.length) {
    if (s.mode === 'review' && s.thenTest) {
      const words = s.thenTest;
      const reviewed = s.reviewed;
      session = null;
      show(`
        <h1 class="large-title">Study complete</h1>
        <p style="font-size:18px;color:var(--muted)">You studied ${plural(reviewed, 'card')}. Now test yourself on the ones that are due.</p>
        <button class="bigbtn" id="go" style="margin-top:28px">Start the Test</button>
        <button class="graybtn" id="stop" style="margin-top:12px">Finish without testing</button>`);
      $('#go').onclick = () => startTest(words);
      $('#stop').onclick = renderLearnHome;
      return;
    }
    session = null;
    show(`
      <h1 class="large-title">Session complete</h1>
      <p style="font-size:18px;color:var(--muted)">You ${s.mode === 'review' ? 'studied' : 'tested'} ${plural(s.reviewed, 'card')}.</p>
      <button class="bigbtn" id="done" style="margin-top:28px">Done</button>`);
    $('#done').onclick = renderLearnHome;
    return;
  }
  const k = s.queue[0];
  const e = S.entries[k];
  if (!e) { s.queue.shift(); return renderSession(); }
  const pk = pkey(k, s.back, s.dir);
  const card = S.progress[pk];
  const wordFace = `<div class="fword hw">${esc(e.word)}</div>`;
  const front = s.dir === 'fb' ? wordFace : `<div class="fbody">${backHTML(e, s.back, 'mask')}</div>`;
  const back = s.dir === 'fb'
    ? `<div class="fword hw" style="font-size:24px;margin-bottom:14px">${esc(e.word)}</div><div class="fbody">${backHTML(e, s.back, 'bold')}</div>`
    : `${wordFace}<div class="fbody" style="margin-top:16px;font-size:16px;color:var(--muted)">${backHTML(e, s.back, 'bold')}</div>`;
  const controls = s.mode === 'test'
    ? `<div class="rates ${s.flipped ? '' : 'hidden'}" id="rates">
        ${[['Again', 1, 'r1'], ['Hard', 2, 'r2'], ['Good', 3, 'r3'], ['Easy', 4, 'r4']].map(([n, g, c]) => `<button class="${c}" data-g="${g}">${n}<small>${fmtInterval(fsrs.rate(card, g), g)}</small></button>`).join('')}
      </div>`
    : `<button class="bigbtn" id="next">Next</button>`;
  show(`
    <div class="topbar"><button class="link" id="end">End</button><span style="color:var(--muted);font-size:15px">${s.mode === 'test' ? 'Test' : 'Study'} · ${BACKS[s.back]} · ${s.dir === 'fb' ? 'Front to back' : 'Back to front'}</span></div>
    <div class="cardwrap"><div class="fcard ${s.flipped ? 'flipped' : ''}" id="card">
      <div class="face front">${front}<div class="hint">Tap to flip</div></div>
      <div class="face back">${back}</div>
    </div></div>
    ${controls}
    <div class="prog"><span>${plural(s.queue.length, 'card')} left</span><span>${s.reviewed} done</span></div>`);
  $('#end').onclick = renderLearnHome;
  $('#card').onclick = () => { s.flipped = !s.flipped; $('#card').classList.toggle('flipped', s.flipped); if (s.flipped) $('#rates')?.classList.remove('hidden'); };
  if (s.mode === 'review') {
    $('#next').onclick = async () => { s.queue.shift(); s.reviewed++; s.flipped = false; await markStudiedToday(); renderSession(); };
  } else {
    $('#rates').onclick = async ev => {
      const b = ev.target.closest('[data-g]'); if (!b) return;
      const g = +b.dataset.g;
      const now = Date.now();
      S.progress[pk] = fsrs.rate(S.progress[pk], g, now);
      S.log.push({ w: k, b: s.back, dir: s.dir, r: g, t: now });
      s.queue.shift();
      if (g === 1) s.queue.push(k);
      s.reviewed++; s.flipped = false;
      await Promise.all([save.progress(), save.log(), markStudiedToday()]);
      renderSession();
    };
  }
}

/* ---------- SETTINGS ---------- */
function renderSettings() {
  setTab('settings');
  const st = S.settings;
  show(`
    <h1 class="large-title">Settings</h1>
    <div class="group-label">Appearance</div>
    <div class="group"><label class="row"><span class="grow">Dark Mode</span><span class="toggle"><input type="checkbox" id="dark" ${isDark() ? 'checked' : ''}><span></span></span></label></div>

    <div class="group-label">Merriam-Webster</div>
    <div class="group">
      ${[['mwDictKey', 'Dictionary key', 'collegiate'], ['mwThesKey', 'Thesaurus key', 'thesaurus']].map(([id, label, ref]) => `
      <div class="row keyrow"><label for="${id}">${label}</label>
        <div class="kline"><input id="${id}" type="password" value="${esc(st[id])}" placeholder="Paste key" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false">
        <button class="test" data-test="${id}" data-ref="${ref}">Test</button></div>
        <div class="keystat" id="${id}-stat"></div></div>`).join('')}
    </div>
    <p class="footnote">Free keys from dictionaryapi.com. Keys are stored only on this phone and are never included in exports. Without them, Werd uses the Free Dictionary alone.</p>

    <div class="group-label">Learn defaults</div>
    <div class="group">
      <div class="row keyrow"><label>Back of the card</label>${segHTML('defBack', BACKS, st.defBack)}</div>
      <div class="row keyrow"><label>Direction</label>${segHTML('defDir', DIRS, st.defDir)}</div>
      <div class="row keyrow"><label for="ret">Target retention: <b id="retv">${Math.round(st.retention * 100)}%</b></label>
        <input type="range" id="ret" min="80" max="97" step="1" value="${Math.round(st.retention * 100)}"></div>
    </div>
    <p class="footnote">Higher retention means more frequent reviews. 90% suits most people.</p>

    <div class="group-label">Collections</div>
    <div class="group">
      <button class="row action" id="cexport">Export a collection</button>
      <button class="row action" id="cshare">Share a collection</button>
      <button class="row action" id="cimport">Import a collection</button>
      <input type="file" id="cfile" accept=".json,.csv,.txt,application/json,text/csv,text/plain" class="hidden">
    </div>
    <p class="footnote">Import a Werd collection file, or a CSV list with one word per row.</p>

    <div class="group-label">All data</div>
    <div class="group">
      <button class="row action" id="export">Export all data</button>
      <button class="row action" id="import">Import all data</button>
      <input type="file" id="file" accept="application/json,.json" class="hidden">
    </div>
    <div class="group" style="margin-top:16px"><button class="row danger" id="wipe">Delete all data</button></div>
    <p class="footnote">Werd ${VERSION} · ${plural(allWords().length, 'word')} on this phone.</p>`, 'grouped');

  $('#dark').onchange = async e => { S.settings.dark = e.target.checked; applyTheme(); await save.settings(); };
  for (const id of ['mwDictKey', 'mwThesKey']) $('#' + id).onchange = async e => { S.settings[id] = e.target.value.trim(); await save.settings(); };
  $('#ret').oninput = e => { $('#retv').textContent = e.target.value + '%'; };
  $('#ret').onchange = async e => { S.settings.retention = +e.target.value / 100; await save.settings(); };
  screen.onclick = async e => {
    const sb = e.target.closest('.seg button');
    if (sb) {
      const seg = sb.parentElement.dataset.seg;
      S.settings[seg] = sb.dataset.v;
      $$('button', sb.parentElement).forEach(x => x.classList.toggle('on', x === sb));
      return save.settings();
    }
    const t = e.target.closest('[data-test]');
    if (t) {
      const id = t.dataset.test, inp = $('#' + id), stat = $(`#${id}-stat`);
      S.settings[id] = inp.value.trim(); await save.settings();
      if (!S.settings[id]) { stat.className = 'keystat bad'; stat.textContent = 'Enter a key first.'; return; }
      stat.className = 'keystat'; stat.textContent = 'Testing…';
      try {
        const j = await fetchJSON(mwUrl(t.dataset.ref, 'test', S.settings[id]));
        if (Array.isArray(j) && j.length && typeof j[0] === 'object') { stat.className = 'keystat ok'; stat.textContent = '✓ Key works'; }
        else throw new Error('Unexpected response');
      } catch (err) {
        stat.className = 'keystat bad';
        stat.textContent = /invalid|key|subscri/i.test(err.message) ? 'That key wasn’t accepted. Check that it’s the right key for this reference.' : 'Couldn’t reach Merriam-Webster. Check your connection.';
      }
    }
  };
  $('#cexport').onclick = exportCollectionFlow;
  $('#cshare').onclick = async () => { const id = await pickCollection('Share a Collection', { includeAll: true }); if (id) shareCollection(id); };
  $('#cimport').onclick = () => $('#cfile').click();
  $('#cfile').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) importCollectionFile(f); };
  $('#export').onclick = exportData;
  $('#import').onclick = () => $('#file').click();
  $('#file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) importData(f); };
  $('#wipe').onclick = async () => {
    if (!await confirmDanger('Delete all data?', 'All words, collections, and flashcard progress will be permanently deleted. Your API keys and settings are kept.', 'Delete All')) return;
    S.collections = defaultCollections(); S.progress = {}; S.log = []; S.reviewDays = []; S.entries = {};
    await Promise.all([save.collections(), save.progress(), save.log(), save.reviewDays(), DB.clear('entries'), DB.clear('audio')]);
    browse.filter = 'all'; session = null;
    toast('All data deleted'); renderSettings();
  };
}

/* ---------- FILES: deliver via share sheet or download ---------- */
async function deliverFile(name, text, type, title) {
  const file = new File([text], name, { type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title }); return true; }
    catch (err) { if (err.name === 'AbortError') return false; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast('File downloaded');
  return true;
}

/* ---------- COLLECTION FILES (share / export / import / CSV) ---------- */
function collectionFile(scope) {
  return {
    format: 'werd-collection', version: 1, exportedAt: new Date().toISOString(),
    name: scopeName(scope),
    words: scopeWords(scope).map(k => ({ word: S.entries[k].word, entry: S.entries[k] })),
  };
}
function shareCollection(scope) {
  const data = collectionFile(scope);
  if (!data.words.length) return toast('That collection is empty');
  return deliverFile(`${fileSafe(data.name)}.werd.json`, JSON.stringify(data), 'application/json', `Werd collection: ${data.name}`);
}
function csvCell(s) { return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }
async function exportCollectionFlow() {
  const id = await pickCollection('Export a Collection', { includeAll: true });
  if (!id) return;
  const fmt = await dialog({ title: `Export “${scopeName(id)}”`, message: 'Choose a format.', buttons: [
    { label: 'Werd collection file', value: 'werd', style: 'bold' }, { label: 'CSV word list', value: 'csv' }, { label: 'Cancel', value: null }] });
  if (fmt === 'werd') return shareCollection(id);
  if (fmt === 'csv') {
    const words = scopeWords(id).map(k => S.entries[k].word).sort((a, b) => a.localeCompare(b));
    if (!words.length) return toast('That collection is empty');
    return deliverFile(`${fileSafe(scopeName(id))}.csv`, words.map(csvCell).join('\n') + '\n', 'text/csv', scopeName(id));
  }
}
function parseCSV(text) {
  const words = [];
  for (const raw of text.replace(/^﻿/, '').split(/\r\n|\n|\r/)) {
    const line = raw.trim();
    if (!line) continue;
    let cell;
    if (line.startsWith('"')) { const m = line.match(/^"((?:[^"]|"")*)"/); cell = m ? m[1].replace(/""/g, '"') : line.slice(1); }
    else cell = line.split(/[,;\t]/)[0];
    cell = cell.trim();
    if (cell) words.push(cell);
  }
  if (words.length && /^(words?|terms?|vocab(ulary)?|headwords?|entry|entries)$/i.test(words[0])) words.shift();
  return uniq(words);
}
/* Make or reuse a collection by name, asking when the name is taken. */
async function targetCollection(name) {
  const existing = S.collections.find(c => c.kind === 'custom' && c.name.toLowerCase() === name.toLowerCase())
    || (favCol().name.toLowerCase() === name.toLowerCase() ? favCol() : null);
  if (existing) {
    const choice = await dialog({ title: `“${existing.name}” already exists`, message: 'Add these words to it, or create a separate collection?',
      buttons: [{ label: 'Merge into it', value: 'merge', style: 'bold' }, { label: 'Create new', value: 'new' }, { label: 'Cancel', value: null }] });
    if (!choice) return null;
    if (choice === 'merge') return existing;
    let n = 2; while (S.collections.some(c => c.name.toLowerCase() === `${name} ${n}`.toLowerCase())) n++;
    name = `${name} ${n}`;
  }
  const c = { id: uid(), name, kind: 'custom', words: [] };
  S.collections.push(c);
  return c;
}
async function importCollectionFile(file) {
  const text = await file.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not JSON: treat as CSV */ }
  if (json && json.format === 'werd-export') return importData(file);
  if (json && json.format === 'werd-collection') return importWerdCollection(json);
  if (json) return dialog({ title: 'Couldn’t import', message: 'This file isn’t a Werd collection.', buttons: [{ label: 'OK', value: true }] });
  const words = parseCSV(text);
  if (!words.length) return dialog({ title: 'No words found', message: 'The file should have one word per row, in the first column.', buttons: [{ label: 'OK', value: true }] });
  const name = await promptText('Name the Collection', file.name.replace(/\.(csv|txt)$/i, ''), 'Next', `${plural(words.length, 'word')} found.`);
  if (!name) return;
  const col = await targetCollection(name);
  if (!col) return;
  await save.collections();
  const pm = progressModal(`Importing “${col.name}”`);
  const missing = []; let offline = false; let done = 0;
  const queue = [...words];
  const worker = async () => {
    while (queue.length && !pm.cancelled && !offline) {
      const w = queue.shift();
      const k = keyOf(w);
      if (!S.entries[k]) {
        let res; try { res = await fetchWord(w, { withSuggestions: false }); } catch { res = { offline: true }; }
        if (res.entry) await storeEntry(res.entry);
        else if (res.offline) { offline = true; queue.unshift(w); break; }
        else missing.push(w);
      }
      if (S.entries[k]) addTo(col, k);
      done++;
      pm.update(`Looking up ${done} of ${words.length}…`, done / words.length);
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  await save.collections();
  pm.close();
  const added = colWords(col).length;
  let msg = `“${col.name}” now has ${plural(added, 'word')}.`;
  if (missing.length) msg += ` Not found (${missing.length}): ${missing.slice(0, 15).join(', ')}${missing.length > 15 ? '…' : ''}.`;
  if (offline) msg += ` Stopped: you appear to be offline. ${plural(queue.length, 'word')} weren’t looked up.`;
  if (pm.cancelled) msg += ' Import was cancelled partway.';
  await dialog({ title: 'Import finished', message: msg, buttons: [{ label: 'OK', value: true }] });
  if (nav.tab === 'settings') renderSettings();
}
async function importWerdCollection(data) {
  const items = (data.words || []).filter(x => x && (x.word || x.entry?.word));
  if (!items.length) return toast('That collection is empty');
  const col = await targetCollection(data.name || 'Imported');
  if (!col) return;
  for (const it of items) {
    const k = keyOf(it.word || it.entry.word);
    if (!S.entries[k] && it.entry) await storeEntry(normEntry({ ...it.entry, addedAt: Date.now() }));
    if (S.entries[k]) addTo(col, k);
  }
  await save.collections();
  toast(`Imported “${col.name}” (${plural(colWords(col).length, 'word')})`);
  if (nav.tab === 'settings') renderSettings();
}

/* ---------- ALL DATA: EXPORT / IMPORT ---------- */
function buildExport() {
  return {
    format: 'werd-export',
    version: 2,
    exportedAt: new Date().toISOString(),
    app: { name: 'Werd', version: VERSION },
    settings: { darkMode: S.settings.dark, defaultBack: S.settings.defBack, defaultDirection: S.settings.defDir === 'fb' ? 'front-to-back' : 'back-to-front', targetRetention: S.settings.retention },
    words: Object.entries(S.entries).map(([k, e]) => ({ word: k, addedAt: new Date(e.addedAt || e.fetchedAt || Date.now()).toISOString() })),
    collections: S.collections.map((c, i) => ({
      id: c.id, name: c.name, kind: c.kind, position: i,
      words: c.kind === 'tricky' ? [] : c.words.map(x => ({ word: x.w, addedAt: new Date(x.t).toISOString() })),
    })),
    entries: S.entries,
    progress: Object.entries(S.progress).map(([pk, c]) => {
      const [word, back, dir] = pk.split('|');
      return {
        word, back, direction: dir === 'fb' ? 'front-to-back' : 'back-to-front',
        stability: +c.s.toFixed(4), difficulty: +c.d.toFixed(4), reps: c.reps || 0, lapses: c.lapses || 0,
        due: new Date(c.due).toISOString(), lastReviewed: c.last ? new Date(c.last).toISOString() : null,
      };
    }),
    ratings: S.log.map(r => ({ word: r.w, back: r.b, direction: r.dir === 'fb' ? 'front-to-back' : 'back-to-front', rating: r.r, at: new Date(r.t).toISOString() })),
    reviewDays: [...S.reviewDays].sort(),
  };
}
async function exportData() {
  await deliverFile(`werd-export-${dayStr()}.json`, JSON.stringify(buildExport(), null, 2), 'application/json', 'Werd export');
}
/* Reads both version 1 (Werd 1.x, SM-2 + History) and version 2 exports. */
function fromExport(d) {
  if (!d || d.format !== 'werd-export' || !Array.isArray(d.collections)) throw new Error('This isn’t a Werd export file.');
  const dirOf = s => s === 'back-to-front' ? 'bf' : 'fb';
  const collections = [...d.collections].sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
    .filter(c => c.kind !== 'history')
    .map(c => ({
      id: c.id || uid(), name: c.name || 'Untitled', kind: ['favorites', 'tricky'].includes(c.kind) ? c.kind : 'custom',
      words: c.kind === 'tricky' ? [] : (c.words || []).map(x => ({ w: keyOf(x.word), t: Date.parse(x.addedAt) || Date.now() })).filter(x => x.w),
    }));
  const progress = {};
  for (const p of (d.progress || [])) {
    const key = pkey(keyOf(p.word), p.back, dirOf(p.direction));
    if ('stability' in p) progress[key] = { s: p.stability, d: p.difficulty, reps: p.reps || 0, lapses: p.lapses || 0, due: Date.parse(p.due) || Date.now(), last: p.lastReviewed ? Date.parse(p.lastReviewed) : null };
    else progress[key] = fromSM2({ ef: p.ease ?? 2.5, reps: p.repetitions ?? 0, interval: p.intervalDays ?? 0, lapses: p.lapses ?? 0, due: Date.parse(p.due) || Date.now(), last: p.lastReviewed ? Date.parse(p.lastReviewed) : null });
  }
  const entries = {};
  for (const [k, e] of Object.entries(d.entries || {})) if (e && e.word) entries[keyOf(k)] = normEntry(e);
  for (const w of (d.words || [])) { const k = keyOf(w.word); if (entries[k] && !entries[k].addedAt) entries[k].addedAt = Date.parse(w.addedAt) || Date.now(); }
  const log = (d.ratings || []).map(r => ({ w: keyOf(r.word), b: r.back, dir: dirOf(r.direction), r: r.rating, t: Date.parse(r.at) || 0 })).filter(r => r.w && r.r);
  const s = d.settings || {};
  return { collections, progress, entries, log, reviewDays: d.reviewDays || [],
    settings: { dark: s.darkMode ?? null, defBack: s.defaultBack, defDir: s.defaultDirection ? dirOf(s.defaultDirection) : undefined, retention: s.targetRetention } };
}
async function importData(file) {
  let data;
  try { data = fromExport(JSON.parse(await file.text())); }
  catch (err) { return dialog({ title: 'Couldn’t import', message: err.message.includes('Werd') ? err.message : 'This file couldn’t be read as a Werd export.', buttons: [{ label: 'OK', value: true }] }); }
  const mode = await dialog({
    title: 'Import data',
    message: `This file has ${plural(Object.keys(data.entries).length, 'word')} and ${plural(data.collections.filter(c => c.kind === 'custom').length, 'custom collection')}.`,
    buttons: [{ label: 'Merge with my data', value: 'merge', style: 'bold' }, { label: 'Replace my data', value: 'replace', style: 'destructive' }, { label: 'Cancel', value: null }],
  });
  if (!mode) return;
  if (mode === 'replace') {
    if (!await confirmDanger('Replace all data?', 'Everything currently in Werd will be permanently replaced by the file’s contents.', 'Replace')) return;
    S.collections = data.collections; ensureSystemCollections();
    S.progress = data.progress; S.log = data.log; S.reviewDays = data.reviewDays;
    S.entries = {}; await DB.clear('entries'); await DB.clear('audio');
    for (const [k, e] of Object.entries(data.entries)) { S.entries[k] = e; await DB.put('entries', k, e); }
    for (const [k, v] of Object.entries(data.settings)) if (v !== undefined && v !== null) S.settings[k] = v;
    await save.settings(); applyTheme();
  } else {
    for (const c of data.collections) {
      const mine = c.kind === 'custom' ? S.collections.find(x => x.kind === 'custom' && x.name.toLowerCase() === c.name.toLowerCase()) : S.collections.find(x => x.kind === c.kind);
      if (mine) c.words.forEach(x => { if (!inCol(mine, x.w)) mine.words.push(x); });
      else S.collections.push({ ...c, id: colById(c.id) ? uid() : c.id });
    }
    for (const [k, e] of Object.entries(data.entries)) {
      if (!S.entries[k] || (e.fetchedAt || 0) > (S.entries[k].fetchedAt || 0)) { e.addedAt = S.entries[k]?.addedAt || e.addedAt; S.entries[k] = e; await DB.put('entries', k, e); }
    }
    for (const [pk, p] of Object.entries(data.progress)) if (!S.progress[pk] || (p.last || 0) > (S.progress[pk].last || 0)) S.progress[pk] = p;
    const seen = new Set(S.log.map(r => `${r.w}|${r.b}|${r.dir}|${r.t}`));
    for (const r of data.log) if (!seen.has(`${r.w}|${r.b}|${r.dir}|${r.t}`)) S.log.push(r);
    S.reviewDays = uniq([...S.reviewDays, ...data.reviewDays]);
  }
  for (const c of S.collections) c.words = c.words.filter(x => S.entries[x.w]);
  await Promise.all([save.collections(), save.progress(), save.log(), save.reviewDays()]);
  Object.values(S.entries).forEach(cacheAudio);
  toast('Import complete');
  renderSettings();
}

/* ---------- start ---------- */
(async function init() {
  try { await DB.open(); await loadState(); }
  catch (err) { console.error(err); S.collections = defaultCollections(); }
  applyTheme();
  renderLookup();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
