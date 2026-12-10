/* Werd — a personal dictionary web app.
   All data is stored on the device in IndexedDB. No API keys are written in this file. */
'use strict';

const VERSION = '1.0.0';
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
const S = {
  settings: { dark: null, mwDictKey: '', mwThesKey: '' },
  collections: [],
  progress: {},      // "word|back|dir" -> {ef, reps, interval, due, lapses, last}
  reviewDays: [],
  entries: {},       // word key -> merged entry
};
function defaultCollections() {
  return [
    { id: 'favorites', name: 'Favorites', kind: 'favorites', words: [] },
    { id: 'history', name: 'History', kind: 'history', words: [] },
  ];
}
async function loadState() {
  const kv = await DB.all('kv');
  S.settings = { ...S.settings, ...(kv.settings || {}) };
  S.collections = kv.collections || defaultCollections();
  S.progress = kv.progress || {};
  S.reviewDays = kv.reviewDays || [];
  S.entries = await DB.all('entries');
}
const save = {
  settings: () => DB.put('kv', 'settings', S.settings),
  collections: () => DB.put('kv', 'collections', S.collections),
  progress: () => DB.put('kv', 'progress', S.progress),
  reviewDays: () => DB.put('kv', 'reviewDays', S.reviewDays),
};

const historyCol = () => S.collections.find(c => c.kind === 'history');
const favCol = () => S.collections.find(c => c.kind === 'favorites');
const colById = id => S.collections.find(c => c.id === id);
function inCol(col, k) { return col.words.some(x => x.w === k); }
function inAny(k) { return S.collections.some(c => inCol(c, k)); }
function savedIn(k) { return S.collections.filter(c => c.kind !== 'history' && inCol(c, k)); }
function addTo(col, k) { if (!inCol(col, k)) col.words.push({ w: k, t: Date.now() }); }
function removeFrom(col, k) { col.words = col.words.filter(x => x.w !== k); }
function allWords() { const s = new Set(); S.collections.forEach(c => c.words.forEach(x => s.add(x.w))); return [...s]; }

async function storeEntry(entry) {
  const k = keyOf(entry.word);
  S.entries[k] = entry;
  await DB.put('entries', k, entry);
  cacheAudio(entry);
}

/* Permanently delete everything stored for words that are no longer in any collection. */
async function purgeOrphans() {
  const keep = new Set(allWords());
  let progressChanged = false;
  for (const k of Object.keys(S.entries)) {
    if (keep.has(k)) continue;
    const e = S.entries[k];
    delete S.entries[k];
    await DB.del('entries', k);
    for (const a of (e.audio || [])) await DB.del('audio', a.url).catch(() => {});
  }
  for (const pk of Object.keys(S.progress)) {
    if (!keep.has(pk.split('|')[0])) { delete S.progress[pk]; progressChanged = true; }
  }
  if (progressChanged) await save.progress();
}

/* ---------- theme ---------- */
const mqDark = window.matchMedia('(prefers-color-scheme: dark)');
function isDark() { return S.settings.dark ?? mqDark.matches; }
function applyTheme() {
  document.documentElement.classList.toggle('dark', isDark());
  $('#theme-color').setAttribute('content', isDark() ? '#000000' : '#ffffff');
}
mqDark.addEventListener?.('change', () => { if (S.settings.dark == null) applyTheme(); });

/* ---------- dialogs, toasts ---------- */
function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 1900);
}
/* buttons: [{label, value, style:'bold'|'destructive'|'cancel'}] */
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
async function confirmDanger(title, message, label = 'Delete') {
  return dialog({ title, message, buttons: [{ label: 'Cancel', value: false }, { label, value: true, style: 'destructive' }] });
}
async function promptText(title, value = '', okLabel = 'Save') {
  const r = await dialog({ title, input: value, buttons: [{ label: 'Cancel', value: null }, { label: okLabel, value: true, style: 'bold' }] });
  return r && r.text ? r.text : null;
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
  for (const a of [...(mw?.audio || []), ...(fr?.audio || [])]) if (!seenA.has(a.url)) { seenA.add(a.url); audio.push(a); }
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
async function fetchWord(word) {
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
    if (!suggestions.length) suggestions = await suggestWords(k, 8);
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
function boldWord(text, word) {
  const t = esc(text);
  const w = esc(word);
  if (!w) return t;
  try {
    const re = new RegExp(`(?<![\\p{L}\\p{N}])(${reEsc(w)})(?![\\p{L}\\p{N}])`, 'giu');
    return t.replace(re, '<b class="hw">$1</b>');
  } catch {
    return t.replace(new RegExp(`\\b(${reEsc(w)})\\b`, 'gi'), '<b class="hw">$1</b>');
  }
}
function maskWord(text, word) {
  const t = esc(text);
  try {
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${reEsc(esc(word))}(?![\\p{L}\\p{N}])`, 'giu');
    return t.replace(re, '<span class="blank">＿＿＿</span>');
  } catch { return t; }
}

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
  else if (tab === 'learn') (session && session.queue.length && nav.tab !== 'learn') ? renderSession() : renderLearnHome();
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
  show(`<div class="topbar"><button class="link" id="back">‹ Back</button></div><div class="spinner"></div>`);
  $('#back').onclick = () => from === 'browse' ? renderBrowse() : renderLookup();
  let res;
  try { res = await fetchWord(word); } catch { res = { offline: true }; }
  if (res.entry) {
    await storeEntry(res.entry);
    let h = historyCol();
    if (!h) { h = { id: 'history', name: 'History', kind: 'history', words: [] }; S.collections.push(h); }
    removeFrom(h, k); h.words.unshift({ w: k, t: Date.now() });
    await save.collections();
    current = { key: k, entry: res.entry, tab: 'd', from };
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
  $('#back').onclick = () => from === 'browse' ? renderBrowse() : renderLookup();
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
  if (tab === 'd') {
    return e.pos.map(g => `<div class="pos">${esc(g.pos)}</div><ol class="defs">${g.defs.map(d => `<li>${boldWord(d.text, w)}</li>`).join('')}</ol>`).join('');
  }
  if (tab === 's') return e.examples.map(s => `<p class="sent">${esc(s)}</p>`).join('');
  if (tab === 't') {
    const list = (arr) => `<div class="thes-list">${arr.map(s => `<button data-w="${esc(s)}">${esc(s)}</button>`).join('')}</div>`;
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
      <button class="savebtn" id="save" aria-label="Save">${saved ? ICON.bookmarkOn : ICON.bookmark}</button>
    </div>
    <div class="stabs" role="tablist">${TABS.map(t => `<button class="stab ${t.id} ${t.id === current.tab ? 'on' : ''} ${entryHas(e, t.id) ? '' : 'dim'}" data-tab="${t.id}" role="tab" aria-label="${t.name}"><span class="ltr">${t.letter}</span><span class="nm">${t.name}</span></button>`).join('')}</div>
    <div class="sec" id="sec">${sectionHTML(e, current.tab)}</div>
    ${e.sources?.length ? `<div class="credit">Sources: ${e.sources.map(esc).join(' · ')}</div>` : ''}`);
  $('#back').onclick = () => from === 'browse' ? renderBrowse() : renderLookup();
  $('#save').onclick = () => openSaveSheet();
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

/* ---------- SAVE SHEET ---------- */
function openSaveSheet() {
  const k = current.key;
  const choices = () => S.collections.filter(c => c.kind !== 'history');
  const already = savedIn(k).map(c => c.id);
  const checked = new Set(already.length ? already : [favCol()?.id].filter(Boolean));
  const ov = document.createElement('div'); ov.className = 'overlay';
  const sh = document.createElement('div'); sh.className = 'sheet';
  const draw = () => {
    sh.innerHTML = `
      <div class="sheet-head"><button class="link" data-act="cancel">Cancel</button><h3>Save “${esc(current.entry.word)}”</h3><button class="link" data-act="save" style="font-weight:600">Save</button></div>
      <div class="sheet-body">
        <div class="group-label">Collections</div>
        <div class="group">${choices().map(c => `<button class="row" data-col="${c.id}"><span class="grow">${esc(c.name)}</span><span class="check ${checked.has(c.id) ? 'on' : ''}">${checked.has(c.id) ? ICON.check : ''}</span></button>`).join('')}
          <button class="row action" data-act="new">＋ New collection</button></div>
      </div>`;
  };
  draw();
  document.body.append(ov, sh);
  const close = () => { ov.remove(); sh.remove(); };
  ov.onclick = close;
  sh.onclick = async e => {
    const r = e.target.closest('[data-col]');
    if (r) { const id = r.dataset.col; checked.has(id) ? checked.delete(id) : checked.add(id); return draw(); }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'cancel') return close();
    if (act === 'new') {
      const name = await promptText('New Collection', '', 'Create');
      if (name) { const c = { id: uid(), name, kind: 'custom', words: [] }; S.collections.push(c); checked.add(c.id); await save.collections(); draw(); }
      return;
    }
    if (act === 'save') {
      if (!S.entries[k]) await storeEntry(current.entry);
      for (const c of choices()) checked.has(c.id) ? addTo(c, k) : removeFrom(c, k);
      await save.collections();
      await purgeOrphans();
      close();
      const names = choices().filter(c => checked.has(c.id)).map(c => c.name);
      toast(names.length ? `Saved to ${names.join(', ')}` : 'Removed from collections');
      renderResults();
    }
  };
}

/* ---------- BROWSE ---------- */
const browse = { filter: 'all', q: '' };
function browseWords() {
  let keys = browse.filter === 'all' ? allWords() : (colById(browse.filter)?.words.map(x => x.w) || []);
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
    <div class="wlist" id="wlist"></div>`);
  $('#edit').onclick = renderEditor;
  $('#bq').oninput = e => { browse.q = e.target.value; drawList(); };
  drawChips(); drawList();
}
function drawChips() {
  const all = allWords().length;
  $('#chips').innerHTML = `<button class="fchip ${browse.filter === 'all' ? 'on' : ''}" data-f="all">All<span class="n">${all}</span></button>`
    + S.collections.map(c => `<button class="fchip ${browse.filter === c.id ? 'on' : ''}" data-f="${c.id}">${esc(c.name)}<span class="n">${c.words.length}</span></button>`).join('');
  $('#chips').onclick = e => { const b = e.target.closest('[data-f]'); if (!b) return; browse.filter = b.dataset.f; drawChips(); drawList(); };
}
function drawList() {
  const keys = browseWords();
  const box = $('#wlist');
  if (!keys.length) {
    box.innerHTML = `<p class="empty">${browse.q ? 'No matches.' : allWords().length ? 'This collection is empty.' : 'Words you look up and save will appear here.'}</p>`;
    return;
  }
  box.innerHTML = keys.map(k => {
    const e = S.entries[k];
    const gloss = e?.pos?.[0]?.defs?.[0]?.text || '';
    return `<div class="wrow" data-k="${esc(k)}"><button class="del">Remove</button><div class="inner"><div class="w hw">${esc(e?.word || k)}</div>${gloss ? `<div class="gloss">${esc(gloss)}</div>` : ''}</div></div>`;
  }).join('');
  bindSwipes(box);
}
let openRow = null;
function bindSwipes(box) {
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
      dx = Math.min(0, Math.max(-140, base + mx));
      inner.style.transform = `translateX(${dx}px)`;
    });
    const end = () => {
      if (!dragging) return;
      dragging = false;
      inner.classList.remove('drag');
      if (!decided) { // a tap
        if (openRow) { closeRow(openRow); return; }
        return openWord(row.dataset.k, 'browse');
      }
      if (dx < -48) { inner.style.transform = 'translateX(-96px)'; openRow = row; }
      else closeRow(row);
    };
    inner.addEventListener('pointerup', end);
    inner.addEventListener('pointercancel', () => { dragging = false; inner.classList.remove('drag'); if (row !== openRow) closeRow(row); });
    $('.del', row).onclick = () => removeWordFromView(row.dataset.k);
  });
}
function closeRow(row) { $('.inner', row).style.transform = ''; if (openRow === row) openRow = null; }
async function removeWordFromView(k) {
  openRow = null;
  const word = S.entries[k]?.word || k;
  if (browse.filter === 'all') {
    const ok = await confirmDanger(`Remove “${word}”?`, 'This removes the word from every collection, including History, and deletes its saved data.', 'Remove');
    if (!ok) return drawList();
    S.collections.forEach(c => removeFrom(c, k));
  } else {
    removeFrom(colById(browse.filter), k);
  }
  await save.collections();
  await purgeOrphans();
  drawChips(); drawList();
}

/* ---------- COLLECTION EDITOR ---------- */
function renderEditor() {
  setTab('browse');
  show(`
    <div class="topbar"><span></span><button class="link" id="done" style="font-weight:600">Done</button></div>
    <h1 class="large-title" style="margin-top:0">Collections</h1>
    <div class="group" id="clist"></div>
    <p class="footnote">Tap a name to rename it. Drag ≡ to reorder. Deleting a collection removes its words’ saved data unless they’re in another collection.</p>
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
      <button class="minus ${c.kind === 'favorites' ? 'off' : ''}" ${c.kind === 'favorites' ? 'disabled aria-hidden="true"' : 'aria-label="Delete"'}>${c.kind === 'favorites' ? '' : '−'}</button>
      <button class="name">${esc(c.name)}<small>${c.words.length}</small></button>
      <div class="handle" aria-label="Reorder">${ICON.handle}</div>
    </div>`).join('');
  box.onclick = async e => {
    const row = e.target.closest('.crow'); if (!row) return;
    const c = colById(row.dataset.id);
    if (e.target.closest('.minus') && c.kind !== 'favorites') {
      const ok = await confirmDanger(`Delete “${c.name}”?`, c.words.length ? `Its ${plural(c.words.length, 'word')} will be removed from this collection. Words not in any other collection will be permanently deleted.` : '');
      if (!ok) return;
      S.collections = S.collections.filter(x => x !== c);
      if (browse.filter === c.id) browse.filter = 'all';
      await save.collections(); await purgeOrphans(); drawEditor();
    } else if (e.target.closest('.name')) {
      const name = await promptText('Rename Collection', c.name);
      if (name) { c.name = name; await save.collections(); drawEditor(); }
    }
  };
  // drag to reorder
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
const learn = { cols: new Set(), back: null, dir: null };
let session = null; // {queue:[k], done, back, dir, flipped}

function eligible(k, back) {
  const e = S.entries[k];
  if (!e) return false;
  return back === 'definition' ? e.pos.length > 0 : back === 'synonym' ? e.syns.length > 0 : e.etym.length > 0;
}
function stats() {
  const live = new Set(allWords());
  const eod = endOfDay();
  let due = 0; const learned = new Set();
  for (const [pk, p] of Object.entries(S.progress)) {
    const k = pk.split('|')[0];
    if (!live.has(k)) continue;
    if (p.due <= eod) due++;
    if (p.interval >= 7) learned.add(k);
  }
  const days = new Set(S.reviewDays);
  let streak = 0; let t = Date.now();
  if (!days.has(dayStr(t))) t -= DAY;
  while (days.has(dayStr(t))) { streak++; t -= DAY; }
  return { due, learned: learned.size, streak };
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
      <div class="stat"><b>${st.learned}</b><span>Words learned</span></div>
      <div class="stat"><b>${st.streak}</b><span>Day streak</span></div>
    </div>
    <button class="bigbtn" id="start" ${hasWords ? '' : 'disabled'}>Start a Session</button>
    ${hasWords ? '' : '<p class="empty" style="margin:20px 0">Look up and save some words first.</p>'}
    <div class="group-label" style="margin-left:0">Reset progress</div>
    <div class="group" style="background:var(--field)">
      <button class="row danger" data-reset="all" style="background:transparent">Reset all progress</button>
      ${Object.entries(BACKS).map(([b, n]) => `<button class="row danger" style="background:transparent" data-reset="back:${b}">Reset ${n} cards</button>`).join('')}
      ${S.collections.map(c => `<button class="row danger" style="background:transparent" data-reset="col:${c.id}">Reset “${esc(c.name)}”</button>`).join('')}
    </div>`);
  $('#start').onclick = () => { learn.cols = new Set(); learn.back = null; learn.dir = null; renderStep(1); };
  screen.onclick = async e => {
    const r = e.target.closest('[data-reset]'); if (!r) return;
    const v = r.dataset.reset;
    let label, test;
    if (v === 'all') { label = 'all progress'; test = () => true; }
    else if (v.startsWith('back:')) { const b = v.slice(5); label = `progress for ${BACKS[b]} cards`; test = pk => pk.split('|')[1] === b; }
    else { const c = colById(v.slice(4)); const ws = new Set(c.words.map(x => x.w)); label = `progress for “${c.name}”`; test = pk => ws.has(pk.split('|')[0]); }
    const ok = await confirmDanger(`Reset ${label}?`, 'Your spaced-repetition history for these cards will be erased. This can’t be undone.', 'Reset');
    if (!ok) return;
    for (const pk of Object.keys(S.progress)) if (test(pk)) delete S.progress[pk];
    if (v === 'all') { S.reviewDays = []; await save.reviewDays(); }
    await save.progress();
    toast('Progress reset');
    renderLearnHome();
  };
}
function pickedWords() {
  const s = new Set();
  S.collections.filter(c => learn.cols.has(c.id)).forEach(c => c.words.forEach(x => s.add(x.w)));
  return [...s];
}
function renderStep(n) {
  setTab('learn');
  if (n === 1) {
    const allOn = S.collections.length > 0 && S.collections.every(c => learn.cols.has(c.id));
    show(`
      <div class="topbar"><button class="link" id="back">‹ Learn</button><button class="link" id="next" style="font-weight:600" ${learn.cols.size ? '' : 'disabled'}>Next</button></div>
      <h1 class="large-title" style="margin-top:0">Which collections?</h1>
      <p class="stepnote">Step 1 of 3</p>
      <div class="group" style="background:var(--field)">
        <button class="row" data-all style="background:transparent"><span class="grow"><b>All collections</b></span><span class="check ${allOn ? 'on' : ''}">${allOn ? ICON.check : ''}</span></button>
        ${S.collections.map(c => `<button class="row" data-col="${c.id}" style="background:transparent"><span class="grow">${esc(c.name)} <span class="sub">${c.words.length}</span></span><span class="check ${learn.cols.has(c.id) ? 'on' : ''}">${learn.cols.has(c.id) ? ICON.check : ''}</span></button>`).join('')}
      </div>`);
    $('#back').onclick = renderLearnHome;
    $('#next').onclick = () => { if (learn.cols.size) renderStep(2); };
    $('#next').style.opacity = learn.cols.size ? 1 : .4;
    screen.onclick = e => {
      if (e.target.closest('[data-all]')) { if (allOn) learn.cols.clear(); else S.collections.forEach(c => learn.cols.add(c.id)); return renderStep(1); }
      const r = e.target.closest('[data-col]'); if (!r) return;
      learn.cols.has(r.dataset.col) ? learn.cols.delete(r.dataset.col) : learn.cols.add(r.dataset.col);
      renderStep(1);
    };
  } else if (n === 2) {
    const ws = pickedWords();
    show(`
      <div class="topbar"><button class="link" id="back">‹ Collections</button></div>
      <h1 class="large-title" style="margin-top:0">What’s on the back?</h1>
      <p class="stepnote">Step 2 of 3</p>
      ${Object.entries(BACKS).map(([b, name]) => { const n2 = ws.filter(k => eligible(k, b)).length; return `<button class="optbtn" data-back="${b}" ${n2 ? '' : 'disabled style="opacity:.4"'}>${name}<small>${plural(n2, 'word')} available</small></button>`; }).join('')}`);
    $('#back').onclick = () => renderStep(1);
    screen.onclick = e => { const b = e.target.closest('[data-back]'); if (b && !b.disabled) { learn.back = b.dataset.back; renderStep(3); } };
  } else {
    const bn = BACKS[learn.back].toLowerCase();
    show(`
      <div class="topbar"><button class="link" id="back">‹ Back</button></div>
      <h1 class="large-title" style="margin-top:0">Which direction?</h1>
      <p class="stepnote">Step 3 of 3</p>
      <button class="optbtn" data-dir="fb">Front to back<small>See the word, recall its ${bn}</small></button>
      <button class="optbtn" data-dir="bf">Back to front<small>See the ${bn}, recall the word</small></button>`);
    $('#back').onclick = () => renderStep(2);
    screen.onclick = e => { const b = e.target.closest('[data-dir]'); if (b) { learn.dir = b.dataset.dir; startSession(); } };
  }
}
const pkey = (k, back, dir) => `${k}|${back}|${dir}`;
async function startSession(force = false) {
  const ws = pickedWords().filter(k => eligible(k, learn.back));
  const now = Date.now();
  const due = [], fresh = [], rest = [];
  for (const k of ws) {
    const p = S.progress[pkey(k, learn.back, learn.dir)];
    if (!p) fresh.push(k); else if (p.due <= now) due.push(k); else rest.push(k);
  }
  due.sort((a, b) => S.progress[pkey(a, learn.back, learn.dir)].due - S.progress[pkey(b, learn.back, learn.dir)].due);
  shuffle(fresh);
  let queue = [...due, ...fresh.slice(0, 10)];
  if (!queue.length) {
    const ok = await dialog({ title: 'All caught up', message: 'Nothing is due right now. Practice these cards anyway?', buttons: [{ label: 'Not now', value: false }, { label: 'Practice', value: true, style: 'bold' }] });
    if (!ok) return renderLearnHome();
    queue = shuffle([...rest]);
  }
  session = { queue, total: queue.length, reviewed: 0, back: learn.back, dir: learn.dir, flipped: false };
  renderSession();
}
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

function backHTML(e, back, mode) { // mode: 'bold' | 'mask'
  const fmt = t => mode === 'mask' ? maskWord(t, e.word) : boldWord(t, e.word);
  if (back === 'definition') {
    const g = e.pos[0];
    return `<div class="fpos">${esc(g.pos)}</div>${g.defs.slice(0, 2).map((d, i) => `<p style="margin:0 0 10px">${g.defs.length > 1 ? (i + 1) + '. ' : ''}${fmt(d.text)}</p>`).join('')}`;
  }
  if (back === 'synonym') return `<p style="margin:0;text-align:center">${e.syns.slice(0, 8).map(esc).join(', ')}</p>`;
  return e.etym.slice(0, 2).map(x => `<p style="margin:0 0 10px">${fmt(x.text)}</p>`).join('');
}
function previewInterval(p, q) {
  const n = schedule(p ? { ...p } : null, q);
  if (q === 1) return '<1m';
  return n.interval >= 30 ? Math.round(n.interval / 30) + 'mo' : n.interval + 'd';
}
function schedule(p, q) { // q: 1 Again, 2 Hard, 3 Good, 4 Easy  (SM-2 style)
  p = p || { ef: 2.5, reps: 0, interval: 0, due: 0, lapses: 0 };
  const now = Date.now();
  if (q === 1) {
    p.reps = 0; p.lapses = (p.lapses || 0) + 1; p.interval = 0;
    p.ef = Math.max(1.3, p.ef - 0.2); p.due = now + 60000;
  } else {
    if (p.reps === 0) p.interval = q === 4 ? 4 : 1;
    else if (p.reps === 1) p.interval = q === 2 ? 3 : q === 4 ? 8 : 6;
    else p.interval = Math.max(p.interval + 1, Math.round(p.interval * (q === 2 ? 1.2 : q === 4 ? p.ef * 1.3 : p.ef)));
    p.reps += 1;
    p.ef = Math.max(1.3, p.ef + (q === 2 ? -0.15 : q === 4 ? 0.15 : 0));
    p.due = startOfDay(now) + p.interval * DAY + 4 * 3600000;
  }
  p.last = now;
  return p;
}
function renderSession() {
  setTab('learn');
  const s = session;
  if (!s.queue.length) {
    session = null;
    show(`
      <h1 class="large-title">Session complete</h1>
      <p style="font-size:18px;color:var(--muted)">You reviewed ${plural(s.reviewed, 'card')}.</p>
      <button class="bigbtn" id="done" style="margin-top:28px">Done</button>`);
    $('#done').onclick = renderLearnHome;
    return;
  }
  const k = s.queue[0];
  const e = S.entries[k];
  if (!e) { s.queue.shift(); return renderSession(); }
  const p = S.progress[pkey(k, s.back, s.dir)];
  const wordFace = `<div class="fword hw">${esc(e.word)}</div>`;
  const front = s.dir === 'fb' ? wordFace : `<div class="fbody">${backHTML(e, s.back, 'mask')}</div>`;
  const back = s.dir === 'fb'
    ? `<div class="fword hw" style="font-size:24px;margin-bottom:14px">${esc(e.word)}</div><div class="fbody">${backHTML(e, s.back, 'bold')}</div>`
    : `${wordFace}<div class="fbody" style="margin-top:16px;font-size:16px;color:var(--muted)">${backHTML(e, s.back, 'bold')}</div>`;
  show(`
    <div class="topbar"><button class="link" id="end">End</button><span style="color:var(--muted);font-size:15px">${BACKS[s.back]} · ${s.dir === 'fb' ? 'Front to back' : 'Back to front'}</span></div>
    <div class="cardwrap"><div class="fcard ${s.flipped ? 'flipped' : ''}" id="card">
      <div class="face front">${front}<div class="hint">Tap to flip</div></div>
      <div class="face back">${back}</div>
    </div></div>
    <div class="rates ${s.flipped ? '' : 'hidden'}" id="rates">
      ${[['Again', 1, 'r1'], ['Hard', 2, 'r2'], ['Good', 3, 'r3'], ['Easy', 4, 'r4']].map(([n, q, c]) => `<button class="${c}" data-q="${q}">${n}<small>${previewInterval(p, q)}</small></button>`).join('')}
    </div>
    <div class="prog"><span>${plural(s.queue.length, 'card')} left</span><span>${s.reviewed} reviewed</span></div>`);
  $('#end').onclick = renderLearnHome;
  $('#card').onclick = () => { s.flipped = !s.flipped; $('#card').classList.toggle('flipped', s.flipped); if (s.flipped) $('#rates').classList.remove('hidden'); };
  $('#rates').onclick = async ev => {
    const b = ev.target.closest('[data-q]'); if (!b) return;
    const q = +b.dataset.q;
    const pk = pkey(k, s.back, s.dir);
    S.progress[pk] = schedule(S.progress[pk] ? { ...S.progress[pk] } : null, q);
    s.queue.shift();
    if (q === 1) s.queue.push(k);
    s.reviewed++; s.flipped = false;
    const today = dayStr();
    if (!S.reviewDays.includes(today)) { S.reviewDays.push(today); await save.reviewDays(); }
    await save.progress();
    renderSession();
  };
}

/* ---------- SETTINGS ---------- */
function renderSettings() {
  setTab('settings');
  show(`
    <h1 class="large-title">Settings</h1>
    <div class="group-label">Appearance</div>
    <div class="group"><label class="row"><span class="grow">Dark Mode</span><span class="toggle"><input type="checkbox" id="dark" ${isDark() ? 'checked' : ''}><span></span></span></label></div>

    <div class="group-label">Merriam-Webster</div>
    <div class="group">
      ${[['mwDictKey', 'Dictionary key', 'collegiate'], ['mwThesKey', 'Thesaurus key', 'thesaurus']].map(([id, label, ref]) => `
      <div class="row keyrow"><label for="${id}">${label}</label>
        <div class="kline"><input id="${id}" type="password" value="${esc(S.settings[id])}" placeholder="Paste key" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false">
        <button class="test" data-test="${id}" data-ref="${ref}">Test</button></div>
        <div class="keystat" id="${id}-stat"></div></div>`).join('')}
    </div>
    <p class="footnote">Free keys from dictionaryapi.com. Keys are stored only on this phone and are never included in exports. Without them, Werd uses the Free Dictionary alone.</p>

    <div class="group-label">Your data</div>
    <div class="group">
      <button class="row action" id="export">Export data</button>
      <button class="row action" id="import">Import data</button>
      <input type="file" id="file" accept="application/json,.json" class="hidden">
    </div>
    <div class="group" style="margin-top:16px">
      <button class="row danger" id="clearh">Clear history</button>
      <button class="row danger" id="wipe">Delete all data</button>
    </div>
    <p class="footnote">Werd ${VERSION} · ${plural(allWords().length, 'word')} saved on this phone.</p>`, 'grouped');

  $('#dark').onchange = async e => { S.settings.dark = e.target.checked; applyTheme(); await save.settings(); };
  for (const id of ['mwDictKey', 'mwThesKey']) {
    $('#' + id).onchange = async e => { S.settings[id] = e.target.value.trim(); await save.settings(); };
  }
  screen.onclick = async e => {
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
  $('#export').onclick = exportData;
  $('#import').onclick = () => $('#file').click();
  $('#file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) importData(f); };
  $('#clearh').onclick = async () => {
    const h = historyCol(); if (!h || !h.words.length) return toast('History is already empty');
    if (!await confirmDanger('Clear history?', 'Words that aren’t in any other collection will be permanently deleted from this phone.', 'Clear')) return;
    h.words = []; await save.collections(); await purgeOrphans(); toast('History cleared'); renderSettings();
  };
  $('#wipe').onclick = async () => {
    if (!await confirmDanger('Delete all data?', 'All collections, history, saved words, and flashcard progress will be permanently deleted. Your API keys and Dark Mode setting are kept.', 'Delete All')) return;
    S.collections = defaultCollections(); S.progress = {}; S.reviewDays = []; S.entries = {};
    await Promise.all([save.collections(), save.progress(), save.reviewDays(), DB.clear('entries'), DB.clear('audio')]);
    browse.filter = 'all'; session = null;
    toast('All data deleted'); renderSettings();
  };
}

/* ---------- EXPORT / IMPORT ---------- */
function buildExport() {
  return {
    format: 'werd-export',
    version: 1,
    exportedAt: new Date().toISOString(),
    app: { name: 'Werd', version: VERSION },
    settings: { darkMode: S.settings.dark },
    collections: S.collections.map((c, i) => ({
      id: c.id, name: c.name, kind: c.kind, position: i,
      words: c.words.map(x => ({ word: x.w, addedAt: new Date(x.t).toISOString() })),
    })),
    entries: S.entries,
    progress: Object.entries(S.progress).map(([pk, p]) => {
      const [word, back, dir] = pk.split('|');
      return {
        word, back, direction: dir === 'fb' ? 'front-to-back' : 'back-to-front',
        ease: +p.ef.toFixed(3), repetitions: p.reps, intervalDays: p.interval, lapses: p.lapses || 0,
        due: new Date(p.due).toISOString(), lastReviewed: p.last ? new Date(p.last).toISOString() : null,
      };
    }),
    reviewDays: [...S.reviewDays].sort(),
  };
}
async function exportData() {
  const json = JSON.stringify(buildExport(), null, 2);
  const name = `werd-export-${dayStr()}.json`;
  const file = new File([json], name, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Werd export' }); return; }
    catch (err) { if (err.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast('Export downloaded');
}
function fromExport(d) {
  if (!d || d.format !== 'werd-export' || !Array.isArray(d.collections)) throw new Error('This isn’t a Werd export file.');
  const collections = [...d.collections].sort((a, b) => (a.position ?? 0) - (b.position ?? 0)).map(c => ({
    id: c.id || uid(), name: c.name || 'Untitled', kind: ['favorites', 'history'].includes(c.kind) ? c.kind : 'custom',
    words: (c.words || []).map(x => ({ w: keyOf(x.word), t: Date.parse(x.addedAt) || Date.now() })).filter(x => x.w),
  }));
  const progress = {};
  for (const p of (d.progress || [])) {
    const dir = p.direction === 'back-to-front' ? 'bf' : 'fb';
    progress[pkey(keyOf(p.word), p.back, dir)] = {
      ef: p.ease ?? 2.5, reps: p.repetitions ?? 0, interval: p.intervalDays ?? 0, lapses: p.lapses ?? 0,
      due: Date.parse(p.due) || Date.now(), last: p.lastReviewed ? Date.parse(p.lastReviewed) : null,
    };
  }
  const entries = {};
  for (const [k, e] of Object.entries(d.entries || {})) if (e && e.word) entries[keyOf(k)] = { pos: [], examples: [], syns: [], ants: [], etym: [], ipa: [], mw: [], audio: [], sources: [], ...e };
  return { collections, progress, entries, reviewDays: d.reviewDays || [], darkMode: d.settings?.darkMode };
}
async function importData(file) {
  let data;
  try { data = fromExport(JSON.parse(await file.text())); }
  catch (err) { return dialog({ title: 'Couldn’t import', message: err.message.includes('Werd') ? err.message : 'This file couldn’t be read as a Werd export.', buttons: [{ label: 'OK', value: true }] }); }
  const mode = await dialog({
    title: 'Import data',
    message: `This file has ${plural(Object.keys(data.entries).length, 'word')} in ${plural(data.collections.length, 'collection')}.`,
    buttons: [{ label: 'Merge with my data', value: 'merge', style: 'bold' }, { label: 'Replace my data', value: 'replace', style: 'destructive' }, { label: 'Cancel', value: null }],
  });
  if (!mode) return;
  if (mode === 'replace') {
    if (!await confirmDanger('Replace all data?', 'Everything currently in Werd will be permanently replaced by the file’s contents.', 'Replace')) return;
    S.collections = data.collections.length ? data.collections : defaultCollections();
    if (!favCol()) S.collections.unshift(defaultCollections()[0]);
    S.progress = data.progress; S.reviewDays = data.reviewDays;
    S.entries = {}; await DB.clear('entries'); await DB.clear('audio');
    for (const [k, e] of Object.entries(data.entries)) { S.entries[k] = e; await DB.put('entries', k, e); }
  } else {
    for (const c of data.collections) {
      const mine = c.kind === 'custom' ? S.collections.find(x => x.kind === 'custom' && x.name.toLowerCase() === c.name.toLowerCase()) : S.collections.find(x => x.kind === c.kind);
      if (mine) c.words.forEach(x => { if (!inCol(mine, x.w)) mine.words.push(x); });
      else S.collections.push({ ...c, id: colById(c.id) ? uid() : c.id });
    }
    for (const [k, e] of Object.entries(data.entries)) {
      if (!S.entries[k] || (e.fetchedAt || 0) > (S.entries[k].fetchedAt || 0)) { S.entries[k] = e; await DB.put('entries', k, e); }
    }
    for (const [pk, p] of Object.entries(data.progress)) {
      if (!S.progress[pk] || (p.last || 0) > (S.progress[pk].last || 0)) S.progress[pk] = p;
    }
    S.reviewDays = uniq([...S.reviewDays, ...data.reviewDays]);
  }
  await Promise.all([save.collections(), save.progress(), save.reviewDays()]);
  await purgeOrphans();
  Object.values(S.entries).forEach(cacheAudio);
  toast('Import complete');
  renderSettings();
}

/* ---------- start ---------- */
(async function init() {
  try { await DB.open(); await loadState(); }
  catch (err) { console.error(err); }
  if (!historyCol() && !S.collections.length) S.collections = defaultCollections();
  applyTheme();
  renderLookup();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
