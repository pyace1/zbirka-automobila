'use strict';
/* Zbirka autića: lokalna kolekcija (IndexedDB), bez servera, bez naloga, bez reklama, bez ograničenja broja modela. */

const BRANDS = ['Hot Wheels', 'Matchbox', 'Majorette', 'Mini GT', 'Tomica', 'Maisto', 'Bburago', 'Jada', 'Greenlight', 'Johnny Lightning', 'Siku', 'Welly', 'Corgi', 'Schuco', 'Tarmac Works', 'Kaido House', 'Inno64', 'Pop Race', 'Other'];
const HUNTS = ['', 'TH', 'STH', 'Chase'];
const CURRENCIES = ['USD', 'EUR', 'GBP', 'RSD', 'CHF', 'CZK', 'PLN', 'HUF', 'HRK', 'BAM'];
/* Razmere: predlozi u formi (može i upis svoje razmere) */
const SCALES = ['1:64', '1:43', '1:18', '1:24', '1:32', '1:50', '1:55', '1:72', '1:76', '1:87', '1:12', '1:10', '1:144'];
const DEFAULT_SCALE = '1:64';

/* ---------- Pomoćne ---------- */
const $ = (s, r = document) => r.querySelector(s);
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(kid));
  return el;
}
const norm = s => String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'dj').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, ' ').trim();
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const num = v => { const m = String(v == null ? '' : v).replace(',', '.').match(/-?\d+(\.\d+)?/); return m ? parseFloat(m[0]) : null; };

/* ---------- Jezik ---------- */
function detectLang() {
  if (localStorage.lang && I18N[localStorage.lang]) return localStorage.lang;
  const n = (navigator.language || 'en').slice(0, 2).toLowerCase();
  if (I18N[n]) return n;
  if (['bs', 'sh', 'cnr'].includes(n)) return 'sr';
  return 'en';
}
const S = {
  items: [], tab: 'garage', q: '', brand: '', onlyHunt: false, onlyFav: false, onlyDup: false, scale: '', sort: 'new',
  layout: localStorage.layout || 'grid', currency: localStorage.currency || 'USD', lang: detectLang(),
};
/* ---------- Kolekcije (moja, bratova...) ---------- */
const DEFAULT_COL = 'main', DEFAULT_COL_NAME = 'My Diecast Model Collection';
function loadCols() {
  try { const c = JSON.parse(localStorage.cols || '[]'); if (Array.isArray(c) && c.length) return c; } catch (e) { /* podrazumevana */ }
  return [{ id: DEFAULT_COL, name: DEFAULT_COL_NAME }];
}
S.cols = loadCols();
S.col = S.cols.some(c => c.id === localStorage.col) ? localStorage.col : S.cols[0].id;
const saveCols = () => { localStorage.cols = JSON.stringify(S.cols); localStorage.col = S.col; };
const colOf = i => i.col || DEFAULT_COL;                       // stari zapisi bez polja col pripadaju glavnoj kolekciji
const colName = id => (S.cols.find(c => c.id === id) || {}).name || '';
const inCol = id => S.items.filter(i => colOf(i) === id);
const mine = () => inCol(S.col);
function t(key, vars) {
  let s = (I18N[S.lang] && I18N[S.lang][key]) || I18N.en[key] || key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace('{' + k + '}', v);
  return s;
}
const money = n => (n || n === 0) ? new Intl.NumberFormat(S.lang, { maximumFractionDigits: 2 }).format(n) + ' ' + S.currency : '—';
const hunt = v => v || t('regular');

function toast(msg) {
  const el = $('#toast'); el.textContent = msg; el.classList.add('on');
  clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 2600);
}

/* Izvor slike ikonice (za otvaranje slike u punoj veličini na wikiju): blob -> URL sa wikija; pri čuvanju ide u it.iconSrc */
const iconSrcOf = new WeakMap();
const stampIcon = it => { if (!it.icon) { delete it.iconSrc; } else if (iconSrcOf.has(it.icon)) it.iconSrc = iconSrcOf.get(it.icon); return it; };

/* ---------- Baza (IndexedDB) ---------- */
const DB = {
  db: null,
  open() {
    return new Promise((res, rej) => {
      const rq = indexedDB.open('zbirka-autica', 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore('items', { keyPath: 'id' });
      rq.onsuccess = () => { DB.db = rq.result; res(); };
      rq.onerror = () => rej(rq.error);
    });
  },
  store(mode) { return DB.db.transaction('items', mode).objectStore('items'); },
  run(mode, fn) { return new Promise((res, rej) => { const r = fn(DB.store(mode)); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); },
  all() { return DB.run('readonly', s => s.getAll()); },
  put(it) { stampIcon(it); return DB.run('readwrite', s => s.put(it)); },
  del(id) { return DB.run('readwrite', s => s.delete(id)); },
  clear() { return DB.run('readwrite', s => s.clear()); },
  delMany(ids) {
    return new Promise((res, rej) => {
      const tx = DB.db.transaction('items', 'readwrite'); const st = tx.objectStore('items');
      ids.forEach(id => st.delete(id)); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error);
    });
  },
  putMany(list) {
    return new Promise((res, rej) => {
      const tx = DB.db.transaction('items', 'readwrite'); const st = tx.objectStore('items');
      list.forEach(i => st.put(stampIcon(i))); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error);
    });
  },
};

const urlCache = new Map();
function photoUrl(it, i) {
  const k = it.id + ':' + i + ':' + (it.photos[i] && it.photos[i].size);
  if (!urlCache.has(k)) urlCache.set(k, URL.createObjectURL(it.photos[i]));
  return urlCache.get(k);
}

function iconUrl(it) {
  const k = it.id + ':icon:' + it.icon.size;
  if (!urlCache.has(k)) urlCache.set(k, URL.createObjectURL(it.icon));
  return urlCache.get(k);
}

/* Prepoznavanje Treasure Hunt / Super Treasure Hunt / Chase iz bilo kog teksta (serija, napomena, naziv, kolona...) */
function detectHunt(...texts) {
  const x = texts.filter(Boolean).join(' | ');
  if (!x) return '';
  if (/super[\s-]*(treasure|t[\s-]?hunt|th\b)|\bsth\b/i.test(x) || /\bS\.?T\.?H\b/.test(x)) return 'STH';
  if (/treasure[\s-]*hunt|\bt[\s-]?hunts?\b/i.test(x) || /\bTH\b/.test(x)) return 'TH';
  if (/\bchase\b/i.test(x)) return 'Chase';
  return '';
}

/* ---------- Pretraga po SVIM poljima ---------- */
const FIELD_ALIASES = {
  name: ['name', 'naziv', 'model', 'ime', 'nom', 'nombre', 'nome', 'nazov', 'nazwa'],
  brand: ['brand', 'marka', 'marke', 'marque', 'marca', 'znacka', 'make'],
  series: ['series', 'serija', 'serie', 'sezona'],
  year: ['year', 'godina', 'jahr', 'annee', 'an', 'ano', 'anno', 'rok'],
  code: ['code', 'kod', 'sifra', 'sku', 'toy'],
  number: ['number', 'broj', 'nummer', 'numero', 'cislo'],
  color: ['color', 'colour', 'boja', 'farbe', 'couleur', 'colore', 'farba', 'barva'],
  scale: ['scale', 'razmera', 'mjerilo', 'massstab', 'echelle', 'escala', 'scala', 'mierka'],
  finish: ['finish', 'condition', 'stanje', 'zustand', 'etat', 'estado', 'condizione', 'stav'],
  hunt: ['hunt', 'special', 'posebno', 'chase', 'th', 'sth', 't hunt', 'treasure', 'treasure hunt', 'super treasure hunt', 'special edition', 'edition', 'rarity', 'retko'],
  qty: ['qty', 'kolicina', 'menge', 'quantite', 'cantidad', 'quantita', 'mnozstvo'],
  barcode: ['barcode', 'barkod', 'ean', 'upc'],
  price: ['price', 'cena', 'cijena', 'preis', 'prix', 'precio', 'prezzo'],
  date: ['date', 'datum', 'fecha', 'data'],
  value: ['value', 'vrednost', 'vrijednost', 'wert', 'valeur', 'valor', 'valore', 'hodnota'],
  loc: ['loc', 'location', 'lokacija', 'ort', 'lieu', 'lugar', 'posizione', 'miesto'],
  tags: ['tag', 'tags', 'oznaka', 'oznake', 'etiketten', 'etiquettes', 'etiquetas', 'stitky'],
  wikiUrl: ['wiki', 'wikiurl', 'wiki url'],
  deco: ['deco', 'tampo', 'graphics', 'sticker', 'grafika', 'dekor', 'decor'],
  notes: ['notes', 'note', 'beleske', 'bilješke', 'notizen', 'notas', 'poznamky', 'napomena'],
};
const ALIAS_TO_FIELD = {};
for (const [f, list] of Object.entries(FIELD_ALIASES)) list.forEach(a => { ALIAS_TO_FIELD[norm(a)] = f; });

function haystack(it) {
  if (it._hs) return it._hs;
  const parts = [it.name, it.brand, it.series, it.year, it.code, it.number, it.color, it.deco, it.scale, it.finish, it.finish === 'carded' ? 'carded boxed blister pakovanju' : 'loose',
    it.hunt, it.qty, it.barcode, it.price, it.date, it.value, it.loc, (it.tags || []).join(' '), it.notes, it.list, it.fav ? 'favorite omiljeni' : ''];
  Object.defineProperty(it, '_hs', { value: norm(parts.join(' ')), enumerable: false, configurable: true });
  return it._hs;
}
function fieldText(it, f) { return norm(f === 'tags' ? (it.tags || []).join(' ') : it[f]); }
function matches(it, q) {
  const tokens = q.trim().split(/\s+/).filter(Boolean);
  for (const tok of tokens) {
    const m = tok.match(/^([^:]+):(.+)$/);
    const f = m && ALIAS_TO_FIELD[norm(m[1])];
    if (f) { if (!fieldText(it, f).includes(norm(m[2]))) return false; }
    else { const w = norm(tok); if (w && !haystack(it).includes(w)) return false; }
  }
  return true;
}
const sc = i => norm(i.scale) || norm(DEFAULT_SCALE);   // prazna razmera = 1:64
/* Isti model: isti barkod, ILI isti naziv + marka + razmera, a godina/boja/serija/grafika/kod se poklapaju ili su kod jednog prazni.
   Pakovanje (u kutiji / izvađen) se NE računa: kutija i izvađen primerak istog modela jesu duplikat. */
const soft = (a, b) => !a || !b || a === b;
function sameModel(a, b) {
  if (a.id === b.id) return false;
  if (a.barcode && b.barcode && a.barcode === b.barcode) return true;
  return norm(a.name) !== '' && norm(a.name) === norm(b.name) && a.brand === b.brand && sc(a) === sc(b)
    && soft(String(a.year || ''), String(b.year || '')) && soft(norm(a.color), norm(b.color)) && soft(norm(a.series), norm(b.series))
    && soft(norm(a.deco), norm(b.deco)) && soft(norm(a.code), norm(b.code));
}
function findDuplicates(item, pool = S.items.filter(x => colOf(x) === colOf(item))) {
  return pool.filter(o => o.list === 'garage' && (sameModel(item, o) || (o.id !== item.id && item.code && o.code && norm(item.code) === norm(o.code))));
}

/* Isti odlivak = isti naziv + marka + razmera (boja/godina mogu biti drugačiji) */
const castKey = i => norm(i.name) ? [i.brand, norm(i.name), sc(i)].join('|') : '';
function castingOthers(item, pool = S.items.filter(x => colOf(x) === colOf(item))) {
  const k = castKey(item);
  return k ? pool.filter(o => o.id !== item.id && o.list === 'garage' && castKey(o) === k && !sameModel(item, o)) : [];
}
function findCastingGroups(items) {
  const by = new Map();
  for (const it of items) { const k = castKey(it); if (!k) continue; if (!by.has(k)) by.set(k, []); by.get(k).push(it); }
  const groups = [...by.values()].filter(g => g.length > 1 && g.some((x, i) => g.slice(i + 1).some(y => !sameModel(x, y))));
  return { groups, ids: new Set(groups.flat().map(i => i.id)) };
}
const colorsOf = arr => [...new Set(arr.map(x => x.color || t('noColor')))].join(', ');

/* Grupe duplikata (povezane komponente po sameModel) */
function findDupGroups(items) {
  const parent = items.map((_, i) => i);
  const find = x => parent[x] === x ? x : (parent[x] = find(parent[x]));
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) if (sameModel(items[i], items[j])) parent[find(i)] = find(j);
  const byRoot = new Map();
  items.forEach((it, i) => { const r = find(i); if (!byRoot.has(r)) byRoot.set(r, []); byRoot.get(r).push(it); });
  const groups = [...byRoot.values()].filter(g => g.length > 1);
  return { groups, ids: new Set(groups.flat().map(i => i.id)) };
}

/* ---------- Wiki i cena ---------- */
const WIKI_SOURCES = {
  hw: { name: 'Hot Wheels Wiki', host: 'hotwheels.fandom.com', api: 'https://hotwheels.fandom.com/api.php' },
  mb: { name: 'Matchbox Cars Wiki', host: 'matchbox.fandom.com', api: 'https://matchbox.fandom.com/api.php' },
  wp: { name: 'Wikipedia', host: 'en.wikipedia.org', api: 'https://en.wikipedia.org/w/api.php' },
};
const defaultWikiSource = it => it.brand === 'Hot Wheels' ? 'hw' : it.brand === 'Matchbox' ? 'mb' : 'wp';
async function wikiSearch(src, q) {
  const url = `${src.api}?action=query&generator=search&gsrsearch=${encodeURIComponent(q)}&gsrlimit=12&gsrnamespace=0&prop=pageimages&piprop=thumbnail&pithumbsize=200&format=json&origin=*`;
  const r = await fetch(url);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const j = await r.json();
  return Object.values((j.query || {}).pages || {}).sort((a, b) => a.index - b.index).map(p => ({
    title: p.title, thumb: p.thumbnail && p.thumbnail.source, url: `https://${src.host}/wiki/${encodeURIComponent(p.title.replace(/ /g, '_'))}`,
  }));
}
/* Pravo ime modela = naslov stranice na wikiju (samo Hot Wheels / Matchbox wiki; naslovi sa zagradom, npr. "Bone Shaker (Monster Truck)", ostaju celi jer su drugi model) */
function wikiNameFromUrl(url) {
  if (!/^https:\/\/(hotwheels|matchbox)\.fandom\.com\/wiki\//.test(url || '')) return '';
  try { return decodeURIComponent(new URL(url).pathname.replace('/wiki/', '')).replace(/_/g, ' ').replace(/\s*\(disambiguation\)\s*$/i, '').trim(); } catch (e) { return ''; }
}
/* Naslov na wikiju sadrži sve reči upisanog imena ("Dodge" ⊂ "1978 Dodge Li'l Red Express Truck") */
const nameHit = (title, name) => { const nt = norm(title), toks = norm(name).split(' ').filter(Boolean); return toks.length > 0 && toks.every(tk => nt.includes(tk)); };
const hasYear = (title, year) => !!year && new RegExp('(^|\\D)' + year + '(\\D|$)').test(title);
/* Pretraga po imenu + po imenu i godini; naslovi sa tom godinom idu prvi (npr. "Dodge" 1978 → "1978 Dodge Li'l Red Express Truck") */
async function wikiSearchSmart(src, name, year) {
  const res = await wikiSearch(src, name);
  if (!year) return res;
  let more = []; try { more = await wikiSearch(src, name + ' ' + year); } catch (e) { /* ostaje obična pretraga */ }
  const all = [...res]; for (const r of more) if (!all.some(x => x.url === r.url)) all.push(r);
  const yr = all.filter(r => hasYear(r.title, year) && nameHit(r.title, name));
  return [...yr, ...all.filter(r => !yr.includes(r))];
}
/* Biranje modela na wikiju: korisnik potvrdi pravi rezultat, mala slika postaje ikonica */
function openWikiPicker(it, onPick) {
  const dlg = $('#wikiDlg');
  const srcSel = h('select', {}, Object.entries(WIKI_SOURCES).map(([k, s]) => h('option', { value: k, selected: k === defaultWikiSource(it) }, s.name)));
  const initialQ = [it.name, it.brand === 'Hot Wheels' || it.brand === 'Matchbox' ? '' : it.brand].filter(Boolean).join(' ');
  const q = h('input', { type: 'search', value: initialQ });
  const list = h('div');
  const run = async () => {
    list.replaceChildren(h('p', { class: 'small' }, t('loading')));
    try {
      const src = WIKI_SOURCES[srcSel.value]; const qq = q.value.trim();
      const res = qq === initialQ ? await wikiSearchSmart(src, it.name, it.year) : await wikiSearch(src, qq);
      list.replaceChildren(...(res.length ? res.map(r => h('div', { class: 'found' },
        h('div', { class: 'wthumb' }, r.thumb ? h('img', { src: r.thumb, alt: '', referrerpolicy: 'no-referrer' }) : '🏎️'),
        h('div', { style: 'flex:1;min-width:0' }, h('div', { style: 'font-weight:600' }, r.title), h('a', { class: 'wikilink', href: r.url, target: '_blank', rel: 'noopener' }, '↗ ' + t('wikiOpen'))),
        h('button', { type: 'button', class: 'btn small', onclick: async () => {
          try {
            let icon = null;
            if (r.thumb) { icon = await shrink(await (await fetch(r.thumb)).blob(), 200); iconSrcOf.set(icon, r.thumb); }
            onPick({ icon, url: r.url }); dlg.close(); toast(t('wikiSet'));
          } catch (e) { toast(t('wikiErr') + e.message); }
        } }, t('wikiConfirm')))) : [h('p', { class: 'small' }, t('wikiNoResults'))]));
    } catch (e) { list.replaceChildren(h('p', { class: 'warn' }, t('wikiErr') + e.message)); }
  };
  q.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); run(); } });
  srcSel.addEventListener('change', run);
  dlg.replaceChildren(h('div', { class: 'dlg' }, h('h2', {}, t('wikiPickTitle')), h('p', { class: 'small' }, t('wikiPickHint')), srcSel,
    h('div', { class: 'search' }, q, h('button', { type: 'button', class: 'btn small', onclick: run }, '🔍')), list,
    h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn sec', onclick: () => dlg.close() }, t('close')))));
  dlg.showModal(); run();
}
/* ---- Verzije modela (boje / grafike) iz tabela na wiki stranici ---- */
const versionsCache = new Map();
const isFandom = url => /^https:\/\/(hotwheels|matchbox)\.fandom\.com\/wiki\//.test(url || '');
function getVersions(url) {
  if (!versionsCache.has(url)) versionsCache.set(url, wikiVersions(url).catch(e => { versionsCache.delete(url); throw e; }));
  return versionsCache.get(url);
}
async function wikiVersions(url) {
  if (!isFandom(url)) throw new Error(t('versionsNoWiki'));
  const u = new URL(url); const src = Object.values(WIKI_SOURCES).find(s => s.host === u.host);
  const title = decodeURIComponent(u.pathname.replace('/wiki/', ''));
  const r = await fetch(`${src.api}?action=parse&page=${encodeURIComponent(title)}&prop=text&redirects=1&format=json&origin=*&disablelimitreport=1`);
  const j = await r.json();
  if (j.error) throw new Error(j.error.info);
  const doc = new DOMParser().parseFromString(j.parse.text['*'], 'text/html');
  const out = [];
  for (const tb of doc.querySelectorAll('table')) {
    const rows = [...tb.querySelectorAll('tr')]; if (rows.length < 2) continue;
    const heads = [...rows[0].children].map(c => norm(c.textContent));
    const idx = keys => heads.findIndex(x => keys.some(k => x === k || x.startsWith(k + ' ')));
    const m = { number: idx(['col']), year: idx(['year']), series: idx(['series']), color: idx(['color', 'colour']), deco: idx(['tampo', 'sticker', 'deco', 'graphics', 'decoration']),
      code: idx(['toy']), photo: idx(['photo', 'image', 'picture']), country: idx(['country']), notes: idx(['notes']), wheels: idx(['wheel']), base: idx(['base']) };
    if (m.year < 0 || m.color < 0) continue;
    let section = '', el = tb;
    while (el && !section) { let p = el.previousElementSibling; while (p && !/^H[1-6]$/.test(p.tagName)) p = p.previousElementSibling; if (p) section = p.textContent.replace(/\[edit\]/gi, '').trim(); else el = el.parentElement; }
    for (const row of rows.slice(1)) {
      const cells = [...row.children]; if (cells.length < heads.length) continue;
      const tx = k => m[k] >= 0 ? cells[m[k]].textContent.replace(/\s+/g, ' ').trim() : '';
      let photo = '';
      if (m.photo >= 0) { const img = cells[m.photo].querySelector('img'); photo = img ? (img.getAttribute('data-src') || img.getAttribute('src') || '') : ''; if (photo.startsWith('data:')) photo = ''; photo = photo.replace(/scale-to-width-down\/\d+/, 'scale-to-width-down/220'); }
      const v = { section: section.replace(/\[[^\]]*\]/g, '').trim(), number: tx('number'), year: tx('year'), series: tx('series'), color: tx('color'), deco: tx('deco').replace(/^(none|n\/a|-)$/i, ''), code: tx('code'), country: tx('country'), notes: tx('notes'), wheels: tx('wheels'), base: tx('base'), photo };
      if (v.color || v.year) out.push(v);
    }
  }
  return out;
}
/* Ocena koliko se verzija sa wikija poklapa sa onim što je korisnik upisao */
const colNum = s => { const m = String(s || '').match(/^\s*0*(\d+)(?:\s*\/\s*(\d+))?/); return m ? { n: +m[1], of: m[2] ? +m[2] : null } : null; };
function bestVersion(vs, o) {
  const c = norm(o.color), on = colNum(o.number);
  if (!c && !on && !o.code) return { status: 'none' };
  let best = 0, hits = [];
  for (const v of vs) {
    const vc = norm(v.color), vn = colNum(v.number); let s = 0;
    if (c) { if (vc === c) s += 3; else if (vc && (vc.includes(c) || c.includes(vc))) s += 2; else if (!on && !o.code) continue; }
    if (on && vn && vn.n === on.n && (!on.of || !vn.of || on.of === vn.of)) s += 4; else if (on && !c && !o.code) continue;
    if (o.code && norm(v.code) === norm(o.code)) s += 3;
    if (s <= 0) continue;
    if (o.year && String(o.year) === String(v.year)) s += 2;
    if (o.series && norm(v.series) === norm(o.series)) s += 1;
    if (o.deco && norm(v.deco) === norm(o.deco)) s += 1;
    if (s > best) { best = s; hits = [v]; } else if (s === best) hits.push(v);
  }
  if (!hits.length) return { status: 'none' };
  const withPhoto = hits.filter(v => v.photo);
  const photos = new Set(withPhoto.map(v => v.photo));
  if (hits.length === 1 || photos.size === 1) return { status: 'one', v: withPhoto[0] || hits[0], n: hits.length };
  return { status: 'many', n: hits.length };
}
async function versionIcon(v) {
  if (!v.photo) return null;
  const b = await shrink(await (await fetch(v.photo)).blob(), 200); iconSrcOf.set(b, v.photo); return b;
}
/* Slika u punoj veličini: sa mini-slike (fandom ".../scale-to-width-down/220", Wikipedia ".../thumb/.../200px-X") skidamo oznaku smanjenja */
function fullImage(u) {
  if (!u) return '';
  return u.replace(/\/scale-to-width-down\/\d+/, '').replace(/\/smart\/width\/\d+\/height\/\d+/, '')
    .replace(/\/thumb\/([0-9a-f]\/[0-9a-f]{2}\/[^/]+)\/[^/]+$/, '/$1');
}
async function resolveFullIcon(it) {
  if (it.iconSrc) return fullImage(it.iconSrc);
  if (it.iconFrom === 'upload' && it.icon) return URL.createObjectURL(it.icon);
  // starije ikonice nemaju zapamćen izvor: nađi verziju (po boji/broju) na wiki stranici, pa glavnu sliku stranice
  const page = isFandom(it.wikiUrl) ? it.wikiUrl : ((await findWikiPage(it)) || {}).url;
  if (!page) return '';
  if (isFandom(page)) {
    try { const m = bestVersion(await getVersions(page), it); if (m.status === 'one' && m.v.photo) return fullImage(m.v.photo); } catch (e) { /* pređi na glavnu sliku */ }
    try {
      const u = new URL(page); const src = Object.values(WIKI_SOURCES).find(x => x.host === u.host);
      const r = await fetch(`${src.api}?action=query&titles=${encodeURIComponent(decodeURIComponent(u.pathname.replace('/wiki/', '')))}&redirects=1&prop=pageimages&piprop=original&format=json&origin=*`);
      const p = Object.values(((await r.json()).query || {}).pages || {})[0];
      if (p && p.original && p.original.source) return p.original.source;
    } catch (e) { /* bez slike */ }
  }
  return '';
}
async function openFullIcon(it) {
  const w = window.open('about:blank', '_blank');           // otvori odmah (da blokator iskačućih prozora ne reaguje), pa usmeri
  if (w) w.opener = null;
  toast(t('iconOpening'));
  let url = ''; try { url = await resolveFullIcon(it); } catch (e) { /* ispod: stranica wikija */ }
  const fallback = isFandom(it.wikiUrl) ? it.wikiUrl : wikiUrl(it);
  if (!url) toast(t('iconNoFull'));
  if (w) w.location.href = url || fallback; else window.location.href = url || fallback;
}
/* ---- Automatska ikonica: nađi stranicu modela na wikiju pa verziju po boji / broju (npr. 45/250) / toy kodu ---- */
const modelPageCache = new Map();
function findWikiPage(it) {
  const key = it.brand + '|' + norm(it.name);
  if (!modelPageCache.has(key)) modelPageCache.set(key, (async () => {
    const src = it.brand === 'Hot Wheels' ? WIKI_SOURCES.hw : it.brand === 'Matchbox' ? WIKI_SOURCES.mb : null;
    if (!src || !it.name) return null;
    const res = await wikiSearchSmart(src, it.name, it.year); const n = norm(it.name);
    // naslov sa istom godinom i svim rečima imena (jedini) je najpouzdaniji pogodak
    const yr = res.filter(r => hasYear(r.title, it.year) && nameHit(r.title, it.name));
    if (yr.length === 1) return { ...yr[0], prefixN: 1 };
    const prefixN = res.filter(r => nameHit(r.title, it.name)).length;     // koliko naslova sadrži upisano ime (1 = jednoznačno)
    const pick = res.find(r => norm(r.title) === n) || res.find(r => nameHit(r.title, it.name)) || res[0] || null;
    return pick && { ...pick, prefixN };
  })().catch(() => null));
  return modelPageCache.get(key);
}
async function autoIcon(it) {
  const found = await findWikiPage(it);
  // link koji je aplikacija sama stavila ranije (ne korisnik) se ne računa kao potvrđen, pa se pretraga ponavlja
  const autoSet = it.wikiFrom === 'auto' || (!it.wikiFrom && ['auto', 'auto-model'].includes(it.iconFrom));
  const confirmed = isFandom(it.wikiUrl) && !autoSet;                      // korisnik je sam potvrdio stranicu
  const url = (confirmed ? it.wikiUrl : found && found.url) || (isFandom(it.wikiUrl) ? it.wikiUrl : '');
  if (!url) return { status: 'none' };
  let vs = []; try { vs = await getVersions(url); } catch (e) { /* stranica bez tabele */ }
  const m = bestVersion(vs, it);
  const wname = wikiNameFromUrl(url);
  const starts = !!wname && nameHit(wname, it.name);                       // upisano ime je deo pravog naziva
  if (m.status === 'one' && m.v.photo) { const icon = await versionIcon(m.v); if (icon) return { status: 'version', icon, url, name: confirmed || starts ? wname : '' }; }
  // bez pogotka po boji/broju: ime menjamo samo ako je potvrđeno ili jedini naslov koji počinje upisanim imenom (nema nagađanja)
  const unique = starts && found && found.url === url && found.prefixN === 1;
  const name = confirmed || unique ? wname : '';
  if (found && found.thumb && found.url === url) { const icon = await shrink(await (await fetch(found.thumb)).blob(), 200); iconSrcOf.set(icon, found.thumb); return { status: 'model', icon, url, name }; }
  return { status: 'none', url, name: m.status === 'one' ? (confirmed || starts ? wname : '') : name };
}
/* Prolazi kroz sve modele bez ikonice i kači sliku sa wikija; prikazuje napredak */
async function bulkIcons(redo) {
  const dlg = $('#wikiDlg'); let stop = false;
  const todo = S.items.filter(i => (i.brand === 'Hot Wheels' || i.brand === 'Matchbox') && i.name && (redo ? !['version', 'manual', 'upload'].includes(i.iconFrom) : !i.icon));
  const skipped = S.items.length - todo.length;
  const stat = { done: 0, version: 0, model: 0, none: 0, renamed: 0 };
  const line = h('p', {}), bar = h('progress', { max: Math.max(todo.length, 1), value: 0, style: 'width:100%' });
  const stopBtn = h('button', { type: 'button', class: 'btn sec', onclick: () => { stop = true; } }, t('iconsStop'));
  const paint = () => { bar.value = stat.done; line.textContent = t('iconsProgress', { d: stat.done, n: todo.length, a: stat.version, b: stat.model, c: stat.none }); };
  dlg.replaceChildren(h('div', { class: 'dlg' }, h('h2', {}, t('iconsTitle')), h('p', { class: 'small' }, t('iconsHint')), bar, line, h('div', { class: 'actions' }, stopBtn)));
  paint(); dlg.showModal();
  let next = 0;
  const worker = async () => {
    while (!stop && next < todo.length) {
      const it = todo[next++];
      try {
        const r = await autoIcon(it);
        const fix = r.name && r.name !== it.name; if (fix) { it.name = r.name; stat.renamed++; }
        // r.url je stranica koju je pretraga stvarno koristila (kod korisnikove potvrđene stranice to je njegov link)
        const urlChanged = !!r.url && r.url !== it.wikiUrl; if (urlChanged) { it.wikiUrl = r.url; it.wikiFrom = 'auto'; }
        if (r.status !== 'none') { it.icon = r.icon; it.iconFrom = r.status === 'version' ? 'auto' : 'auto-model'; await DB.put(it); stat[r.status]++; }
        else { if (fix || urlChanged) await DB.put(it); stat.none++; }
      } catch (e) { stat.none++; }
      stat.done++; paint();
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  S.items = await DB.all(); render();
  dlg.replaceChildren(h('div', { class: 'dlg' }, h('h2', {}, t('iconsTitle')), h('p', {}, t('iconsDone', { a: stat.version, b: stat.model, c: stat.none, s: skipped }) + (stat.renamed ? t('iconsRenamed', { r: stat.renamed }) : '')),
    h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn', onclick: () => dlg.close() }, t('close')))));
}

async function versionToItem(base, v, k) {
  let icon = base.icon || null; try { icon = (await versionIcon(v)) || icon; } catch (e) { /* ostaje bez slike */ }
  return { id: uid(), added: Date.now() + k, photos: [], icon, iconFrom: 'version', name: wikiNameFromUrl(base.wikiUrl) || base.name, brand: base.brand, series: v.series, year: parseInt(v.year, 10) || null,
    code: v.code, number: v.number, color: v.color, deco: v.deco, scale: base.scale || '1:64', finish: 'loose', hunt: detectHunt(v.series, v.notes, v.section, v.deco), qty: 1, barcode: '', price: null, date: '', value: null, valueDate: '', loc: '',
    tags: [], notes: [v.wheels && 'Wheels: ' + v.wheels, v.base && 'Base: ' + v.base, v.country, v.notes].filter(Boolean).join(' · '), fav: false, list: base.list || 'garage', col: base.col || S.col, wikiUrl: base.wikiUrl };
}
const ownsVersion = (base, v) => mine().some(o => o.list === 'garage' && norm(o.name) === norm(base.name) && o.brand === base.brand && String(o.year || '') === String(parseInt(v.year, 10) || '') && norm(o.color) === norm(v.color) && norm(o.series) === norm(v.series) && norm(o.deco) === norm(v.deco));

async function openVersions(base, cb) {
  const dlg = $('#wikiDlg');
  const listEl = h('div', {}, h('p', { class: 'small' }, t('loading')));
  const filter = h('input', { type: 'search', placeholder: t('versionsFilter') });
  const addBtn = h('button', { type: 'button', class: 'btn', disabled: true }, t('versionsAddSel', { n: 0 }));
  const sel = new Set(); let vs = [];
  const draw = () => {
    const f = norm(filter.value);
    const rows = vs.map((v, i) => ({ v, i })).filter(({ v }) => !f || norm(Object.values(v).join(' ')).includes(f));
    listEl.replaceChildren(...(rows.length ? rows.map(({ v, i }) => {
      const owned = ownsVersion(base, v);
      return h('div', { class: 'found' },
        h('input', { type: 'checkbox', style: 'width:auto;flex:0 0 auto', checked: sel.has(i), disabled: owned, onchange: e => { e.target.checked ? sel.add(i) : sel.delete(i); addBtn.textContent = t('versionsAddSel', { n: sel.size }); addBtn.disabled = !sel.size; } }),
        h('div', { class: 'wthumb' }, v.photo ? h('img', { src: v.photo, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }) : '🏎️'),
        h('div', { style: 'flex:1;min-width:0;font-size:.85rem' },
          h('b', {}, [v.year, v.color].filter(Boolean).join(' · ')), h('div', { class: 'small' }, [v.series, v.deco, v.code && ('#' + v.code), v.number && ('Col ' + v.number)].filter(Boolean).join(' · ')),
          v.section && h('div', { class: 'small' }, v.section), owned && h('div', { class: 'small' }, '✓ ' + t('versionsOwned'))),
        cb.fill && h('button', { type: 'button', class: 'btn sec small', onclick: async () => { await cb.fill(v); dlg.close(); } }, t('versionsUse')));
    }) : [h('p', { class: 'small' }, t('versionsNone'))]));
  };
  filter.addEventListener('input', draw);
  addBtn.addEventListener('click', async () => {
    addBtn.disabled = true; toast(t('loading'));
    try {
      const items = []; let k = 0;
      for (const i of sel) items.push(await versionToItem(base, vs[i], k++));
      await DB.putMany(items); S.items = await DB.all(); render(); dlg.close(); toast(t('versionsAdded', { n: items.length }));
    } catch (e) { toast(t('wikiErr') + e.message); addBtn.disabled = false; }
  });
  dlg.replaceChildren(h('div', { class: 'dlg' }, h('h2', {}, t('versionsTitle') + ': ' + (base.name || '')), h('p', { class: 'small' }, t('versionsHint')), filter, listEl,
    h('div', { class: 'actions' }, addBtn, h('button', { type: 'button', class: 'btn sec', onclick: () => dlg.close() }, t('close')))));
  dlg.showModal();
  try { vs = await getVersions(base.wikiUrl); draw(); } catch (e) { listEl.replaceChildren(h('p', { class: 'warn' }, e.message)); }
}

function wikiUrl(it) {
  if (it.wikiUrl) return it.wikiUrl;
  const q = encodeURIComponent([it.name].filter(Boolean).join(' '));
  if (it.brand === 'Hot Wheels') return `https://hotwheels.fandom.com/wiki/Special:Search?query=${q}`;
  if (it.brand === 'Matchbox') return `https://matchbox.fandom.com/wiki/Special:Search?query=${q}`;
  return `https://en.wikipedia.org/w/index.php?search=${encodeURIComponent([it.brand, it.name].filter(Boolean).join(' '))}`;
}
function priceUrl(it) {
  const q = encodeURIComponent([it.brand, it.name, it.year, it.color].filter(Boolean).join(' '));
  return `https://www.ebay.com/sch/i.html?_nkw=${q}&LH_Sold=1&LH_Complete=1`;
}

/* eBay pretraga za kupovinu (aktivne ponude) - upisuje marku, ime, godinu i boju modela sa liste želja */
function ebayBuyUrl(it) {
  const q = encodeURIComponent([it.brand, it.name, it.year, it.color].filter(Boolean).join(' '));
  return `https://www.ebay.com/sch/i.html?_nkw=${q}&_sop=15`;
}

/* ---------- Prodaja na eBay-u: aplikacija priprema oglas (naslov + opis sa svim podacima), ostalo korisnik popuni na eBay-u ---------- */
function sellTitle(it) {
  const must = [it.brand, it.name, it.year, it.color].filter(Boolean);
  const nice = [it.series, it.number && '#' + it.number, it.scale, 'Diecast'].filter(Boolean);
  let title = must.join(' ');
  for (const p of nice) if ((title + ' ' + p).length <= 80) title += ' ' + p;
  return title.slice(0, 80);
}
function sellDescription(it, withNotes) {
  const hunts = { TH: 'Treasure Hunt', STH: 'Super Treasure Hunt', Chase: 'Chase' };
  const rows = [['Brand', it.brand], ['Model', it.name], ['Year', it.year], ['Series', it.series], ['Collector number', it.number], ['Toy code', it.code], ['Color', it.color],
    ['Deco / graphics', it.deco], ['Scale', it.scale], ['Special edition', hunts[it.hunt] || it.hunt], ['Barcode (UPC)', it.barcode], ['Quantity', it.qty > 1 ? it.qty : ''], ['Notes', withNotes ? it.notes : '']];
  return [sellTitle(it), '', ...rows.filter(r => r[1] !== '' && r[1] != null).map(([k, v]) => `${k}: ${v}`)].join('\n');
}
const copyText = async txt => { try { await navigator.clipboard.writeText(txt); return true; } catch (e) { return false; } };
function openSell(it) {
  const dlg = $('#wikiDlg');
  const title = h('input', { type: 'text', maxlength: 80, value: sellTitle(it) });
  const count = h('span', { class: 'small' });
  const upd = () => { count.textContent = title.value.length + '/80'; }; title.addEventListener('input', upd); upd();
  const notes = h('input', { type: 'checkbox', style: 'width:auto', onchange: () => { desc.value = sellDescription(it, notes.checked); } });
  const desc = h('textarea', { rows: 11 }, sellDescription(it, false));
  const price = it.value != null ? it.value : it.price;
  const done = async (txt, what) => toast((await copyText(txt)) ? t('sellCopied', { w: what }) : t('sellCopyFail'));
  dlg.replaceChildren(h('div', { class: 'dlg' }, h('h2', {}, '💰 ' + t('sellTitle')), h('p', { class: 'small' }, t('sellHow')),
    h('label', {}, t('sellListingTitle'), ' ', count), title,
    h('label', {}, t('sellDesc')), desc,
    h('label', { class: 'small', style: 'display:flex;gap:6px;align-items:center' }, notes, t('sellNotes')),
    price != null && h('p', { class: 'small' }, t('sellPrice', { p: money(price) })),
    h('div', { class: 'warn' }, t('sellStill')),
    h('div', { class: 'actions', style: 'position:static;flex-wrap:wrap' },
      h('button', { type: 'button', class: 'btn sec small', onclick: () => done(title.value, t('sellListingTitle')) }, '📋 ' + t('sellCopyTitle')),
      h('button', { type: 'button', class: 'btn sec small', onclick: () => done(desc.value, t('sellDesc')) }, '📋 ' + t('sellCopyDesc')),
      h('a', { class: 'btn sec small', href: priceUrl(it), target: '_blank', rel: 'noopener', style: 'text-decoration:none' }, '💲 ' + t('priceLink'))),
    h('div', { class: 'actions', style: 'position:static' },
      h('button', { type: 'button', class: 'btn', onclick: async () => { await done(title.value, t('sellListingTitle')); window.open('https://www.ebay.com/sl/prelist/suggest', '_blank', 'noopener'); } }, '🚀 ' + t('sellOpen')),
      h('button', { type: 'button', class: 'btn sec', onclick: () => dlg.close() }, t('close')))));
  dlg.showModal();
}

/* ---------- Kolekcije: biranje, dodavanje, brisanje, poređenje ---------- */
function addCollection(name) {
  name = String(name || '').trim(); if (!name) return null;
  const c = { id: 'c' + uid(), name }; S.cols.push(c); S.col = c.id; saveCols();
  S.q = ''; S.brand = ''; S.scale = ''; S.onlyDup = false; return c;
}
const cmpKey = () => (S.cmpMode || 'version') === 'model' ? i => [i.brand, norm(i.name), sc(i)].join('|') : i => [i.brand, norm(i.name), sc(i), i.year || '', norm(i.color)].join('|');
const switchCol = id => { S.col = id; saveCols(); S.q = ''; S.brand = ''; S.scale = ''; S.onlyDup = false; S.vsFilter = 'all'; render(); };
/* Kolekcije kao čipovi (jedan klik = prebaci); na listi još i izbor druge kolekcije za prikaz razlika */
function colBar(withVs) {
  const chips = S.cols.map(c => h('button', { type: 'button', class: 'chip colchip' + (c.id === S.col ? ' on' : ''), title: c.name, onclick: () => c.id !== S.col && switchCol(c.id) },
    c.name, h('small', {}, ' ' + inCol(c.id).filter(i => i.list === 'garage').length)));
  const bar = h('div', { class: 'colbar' }, h('span', { 'aria-hidden': 'true' }, '📚'), ...chips,
    h('button', { type: 'button', class: 'chip', onclick: () => { if (addCollection(prompt(t('colNamePrompt')))) { render(); toast(t('colAdded')); } } }, '＋ ' + t('colNew')));
  if (!(withVs && S.cols.length > 1)) return bar;
  if (!S.cols.some(c => c.id === S.vs) || S.vs === S.col) S.vs = '';
  const vs = h('select', { 'aria-label': t('vsLabel'), onchange: e => { S.vs = e.target.value; S.vsFilter = 'all'; render(); } }, h('option', { value: '' }, t('vsNone')),
    S.cols.filter(c => c.id !== S.col).map(c => h('option', { value: c.id, selected: c.id === S.vs }, c.name)));
  return h('div', {}, bar, h('div', { class: 'colbar vsbar' }, h('span', { 'aria-hidden': 'true' }, '⚖️'), h('label', { class: 'small' }, t('vsLabel')), vs));
}
async function renameCollection(id) {
  const c = S.cols.find(x => x.id === id); const name = (prompt(t('colNamePrompt'), c.name) || '').trim();
  if (name) { c.name = name; saveCols(); render(); }
}
async function deleteCollection(id) {
  if (S.cols.length < 2) return toast(t('colLast'));
  const ids = inCol(id).map(i => i.id), name = colName(id);
  const a = await askChoice(t('colDelTitle'), t('colDelQ', { c: name, n: ids.length }), [['backup', t('wipeBackup')], ['next', t('wipeContinue'), 'danger'], ['cancel', t('cancel'), 'sec']]);
  if (!a || a === 'cancel') return;
  if (a === 'backup') await exportJSON();
  const b = await askChoice(t('wipeQ3Title'), t('colDelFinal', { c: name, n: ids.length }), [['no', t('wipeNo')], ['yes', t('colDelYes'), 'danger']]);
  if (b !== 'yes') return;
  await DB.delMany(ids); S.items = S.items.filter(i => colOf(i) !== id);
  S.cols = S.cols.filter(c => c.id !== id); if (S.col === id) S.col = S.cols[0].id; saveCols(); render(); toast(t('deleted'));
}
async function addToWishlist(items, target) {
  const out = items.map((i, k) => ({ ...i, id: uid(), added: Date.now() + k, list: 'wish', col: target, photos: [], qty: 1, price: null, date: '', value: null, valueDate: '', loc: '', fav: false }));
  if (!out.length) return 0;
  await DB.putMany(out); S.items.push(...out); return out.length;
}
function renderCompare(view) {
  if (S.cols.length < 2) {
    view.append(h('div', { class: 'panel' }, h('h2', {}, t('cmpTitle')), h('p', {}, t('cmpNeedTwo')),
      h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: () => { if (addCollection(prompt(t('colNamePrompt')))) { S.tab = 'more'; render(); toast(t('colAdded')); } } }, '＋ ' + t('colNew')))));
    return;
  }
  if (!S.cols.some(c => c.id === S.cmpA)) S.cmpA = S.col;
  if (!S.cols.some(c => c.id === S.cmpB) || S.cmpB === S.cmpA) S.cmpB = (S.cols.find(c => c.id !== S.cmpA) || {}).id;
  const pick = (cur, key) => h('select', { onchange: e => { S[key] = e.target.value; render(); } }, S.cols.map(c => h('option', { value: c.id, selected: c.id === cur }, c.name)));
  const A = S.cmpA, B = S.cmpB, nA = colName(A), nB = colName(B);
  view.append(h('div', { class: 'panel' }, h('h2', {}, t('cmpTitle')), h('p', { class: 'small' }, t('cmpHint')),
    h('div', { class: 'cmprow' }, h('label', {}, t('cmpMine')), pick(A, 'cmpA')), h('div', { class: 'cmprow' }, h('label', {}, t('cmpTheirs')), pick(B, 'cmpB')),
    h('div', { class: 'filters' }, [['version', 'cmpByVersion'], ['model', 'cmpByModel']].map(([m, k]) => h('button', { class: 'chip' + ((S.cmpMode || 'version') === m ? ' on' : ''), onclick: () => { S.cmpMode = m; render(); } }, t(k))))));
  const key = cmpKey();
  const uniq = arr => { const m = new Map(); for (const i of arr) if (!m.has(key(i))) m.set(key(i), i); return [...m.values()]; };
  const own = id => uniq(inCol(id).filter(i => i.list === 'garage'));
  const a = own(A), b = own(B), ka = new Set(a.map(key)), kb = new Set(b.map(key));
  const both = a.filter(i => kb.has(key(i))), onlyA = a.filter(i => !kb.has(key(i))), onlyB = b.filter(i => !ka.has(key(i)));
  const wished = id => new Set(inCol(id).filter(i => i.list === 'wish').map(key));
  view.append(h('div', { class: 'kpis' }, kpi(a.length, nA), kpi(b.length, nB), kpi(both.length, t('cmpBoth')), kpi(onlyB.length, t('cmpMissing')), kpi(onlyA.length, t('cmpExtra'))));
  const section = (title, list, target, targetName) => {
    const w = target ? wished(target) : new Set(); const todo = list.filter(i => !w.has(key(i)));
    const p = h('div', { class: 'panel' }, h('h2', {}, `${title} (${list.length})`));
    if (target && todo.length) p.append(h('div', { class: 'actions', style: 'position:static;margin-bottom:8px' }, h('button', { class: 'btn small', onclick: async () => { const n = await addToWishlist(todo, target); render(); toast(t('cmpAdded', { n, c: targetName })); } }, '⭐ ' + t('cmpAddAll', { n: todo.length, c: targetName }))));
    if (!list.length) p.append(h('div', { class: 'small' }, t('cmpNone')));
    for (const i of list.slice().sort((x, y) => norm(x.name).localeCompare(norm(y.name)))) {
      const done = target && w.has(key(i));
      p.append(h('div', { class: 'found' },
        h('div', { class: 'wthumb' }, i.icon ? h('img', { src: iconUrl(i), alt: '' }) : '🏎️'),
        h('div', { style: 'flex:1;min-width:0;font-size:.88rem' }, h('b', {}, i.name || '—'), h('div', { class: 'small' }, [i.brand, i.year, i.color, i.series].filter(Boolean).join(' · '))),
        target && (done ? h('span', { class: 'small' }, '✓ ' + t('cmpOnWish'))
          : h('button', { class: 'btn sec small', onclick: async () => { await addToWishlist([i], target); render(); toast(t('cmpAdded', { n: 1, c: targetName })); } }, '⭐'))));
    }
    view.append(p);
  };
  section(t('cmpOnlyB', { b: nB, a: nA }), onlyB, A, nA);
  section(t('cmpOnlyA', { a: nA, b: nB }), onlyA, B, nB);
  section(t('cmpInBoth'), both, null, '');
}

/* ---------- Prikaz ---------- */
function renderTabs() {
  const tabs = [['garage', '🚗'], ['wish', '⭐'], ['compare', '⚖️'], ['stats', '📊'], ['more', '⚙️']];
  $('#tabs').replaceChildren(...tabs.map(([id, ic]) => h('button', { 'data-tab': id, class: S.tab === id ? 'on' : '' }, h('span', {}, ic), t(id))));
  $('#fab').setAttribute('aria-label', t('addCar'));
}
function setTab(tab) { S.tab = tab; render(); }

function render() {
  document.documentElement.lang = S.lang;
  renderTabs();
  $('#fab').classList.toggle('hide', S.tab === 'stats' || S.tab === 'more' || S.tab === 'compare');
  const view = $('#view'); view.replaceChildren();
  const ta = $('#topActions'); ta.replaceChildren();
  $('#title').textContent = S.tab === 'garage' ? colName(S.col) : t(S.tab);
  if (S.tab === 'garage' || S.tab === 'wish') {
    ta.append(h('button', { 'aria-label': t('scanBtn'), title: t('scanBtn'), onclick: () => openScan(code => { S.q = code; render(); }) }, '📷'),
      h('button', { 'aria-label': t('viewBtn'), title: t('viewBtn'), onclick: () => { S.layout = S.layout === 'grid' ? 'list' : 'grid'; localStorage.layout = S.layout; render(); } }, S.layout === 'grid' ? '☰' : '▦'));
    renderList(view);
  } else if (S.tab === 'stats') renderStats(view);
  else if (S.tab === 'compare') renderCompare(view);
  else renderMore(view);
}

function renderList(view) {
  const list = S.tab;
  const base = mine().filter(i => i.list === list);
  view.append(colBar(list === 'garage'));
  const brandsUsed = [...new Set(base.map(i => i.brand).filter(Boolean))].sort();
  const scalesUsed = [...new Set(base.map(i => i.scale || DEFAULT_SCALE))].sort((a, b) => (parseInt(a.split(':')[1], 10) || 999) - (parseInt(b.split(':')[1], 10) || 999));

  const search = h('input', { type: 'search', placeholder: t(list === 'garage' ? 'searchGarage' : 'searchWish'), title: t('searchHint'), value: S.q,
    oninput: e => {
      S.q = e.target.value; clearTimeout(renderList.t);
      renderList.t = setTimeout(() => { const pos = e.target.selectionStart; render(); const n = $('#view input[type=search]'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }, 220);
    } });
  const exactG = list === 'garage' ? findDupGroups(base) : { groups: [], ids: new Set() };
  const castG = list === 'garage' ? findCastingGroups(base) : { groups: [], ids: new Set() };
  const dupGroups = S.onlyDup === 'casting' ? castG.groups : S.onlyDup === 'exact' ? exactG.groups : [];
  const dupIds = S.onlyDup === 'casting' ? castG.ids : S.onlyDup === 'exact' ? exactG.ids : new Set();
  if (list === 'garage') {
    const pieces = base.reduce((s, i) => s + (i.qty || 1), 0);
    const pick = m => { S.onlyDup = S.onlyDup === m ? false : m; render(); };
    view.append(h('div', { class: 'totalbar' },
      exactG.groups.length
        ? h('div', { class: 'dupline' }, h('span', {}, t('dupExact', { g: exactG.groups.length, n: exactG.ids.size })), h('button', { class: 'chip' + (S.onlyDup === 'exact' ? ' on' : ''), onclick: () => pick('exact') }, t('dupShow')))
        : h('div', { class: 'dupline ok' }, t('noDupExact')),
      castG.groups.length
        ? h('div', { class: 'dupline cast' }, h('span', {}, t('castLine', { g: castG.groups.length, n: castG.ids.size })), h('button', { class: 'chip' + (S.onlyDup === 'casting' ? ' on' : ''), onclick: () => pick('casting') }, t('castShow')))
        : h('div', { class: 'dupline ok' }, t('noCast')),
      h('div', { class: 'sumline' }, t('totalLine', { p: pieces, m: base.length }))));
  }
  // razlike u odnosu na drugu kolekciju (npr. bratovu), direktno na listi
  let vsInfo = null;
  if (list === 'garage' && S.vs) {
    const key = cmpKey(), other = inCol(S.vs).filter(i => i.list === 'garage'), ok = new Set(other.map(key)), mk = new Set(base.map(key));
    const uniq = arr => [...new Map(arr.map(i => [key(i), i])).values()].sort((x, y) => norm(x.name).localeCompare(norm(y.name)));
    const bothL = uniq(base.filter(i => ok.has(key(i)))), onlyL = uniq(base.filter(i => !ok.has(key(i)))), missL = uniq(other.filter(i => !mk.has(key(i))));
    vsInfo = { key, ok, name: colName(S.vs), both: base.filter(i => ok.has(key(i))).length, only: base.filter(i => !ok.has(key(i))).length, missing: missL.length };
    const lst = (titleKey, arr, open) => h('details', open ? { open: true } : {}, h('summary', {}, t(titleKey, { n: arr.length })),
      arr.length ? h('ul', { class: 'vslist' }, arr.map(i => h('li', {}, h('b', {}, i.name || '—'), h('span', { class: 'small' }, ' ' + [i.brand, i.scale && i.scale !== DEFAULT_SCALE ? i.scale : '', i.year, i.color].filter(Boolean).join(' · '))))) : h('p', { class: 'small' }, t('cmpNone')));
    S.vsFilter = S.vsFilter || 'all';
    view.append(h('div', { class: 'totalbar vssum' },
      h('div', {}, t('vsSummary', { b: vsInfo.both, o: vsInfo.only, m: vsInfo.missing, c: vsInfo.name })),
      h('div', { class: 'filters', style: 'margin:8px 0 0' },
        [['all', 'vsFAll'], ['only', 'vsFOnly'], ['both', 'vsFBoth']].map(([v, k]) => h('button', { class: 'chip' + (S.vsFilter === v ? ' on' : ''), onclick: () => { S.vsFilter = v; render(); } }, t(k))),
        h('button', { class: 'chip', onclick: () => { S.cmpA = S.col; S.cmpB = S.vs; S.tab = 'compare'; render(); } }, '⚖️ ' + t('vsOpen'))),
      lst('vsSharedList', bothL, true), lst('vsOnlyList', onlyL), lst('vsMissList', missL)));
  }
  view.append(h('div', { class: 'search' }, search,
    list === 'wish' && h('button', { type: 'button', class: 'btn small ebaybtn', title: t('ebayHint'), onclick: () => { if (!S.q.trim()) { toast(t('ebayEmpty')); return; } window.open(ebayBuyUrl({ name: S.q }), '_blank', 'noopener'); } }, '🛒 eBay')),
    h('div', { class: 'small', style: 'margin:-4px 0 8px' }, t('searchHint')));

  view.append(h('div', { class: 'filters' },
    h('select', { onchange: e => { S.brand = e.target.value; render(); } }, h('option', { value: '' }, t('allBrands')), brandsUsed.map(b => h('option', { value: b, selected: b === S.brand }, b))),
    scalesUsed.length > 1 && h('select', { 'aria-label': t('allScales'), onchange: e => { S.scale = e.target.value; render(); } }, h('option', { value: '' }, t('allScales')), scalesUsed.map(x => h('option', { value: x, selected: x === S.scale }, x))),
    h('select', { onchange: e => { S.sort = e.target.value; render(); } }, [['new', 'sortNew'], ['name', 'sortName'], ['year', 'sortYear'], ['value', 'sortValue']].map(([v, k]) => h('option', { value: v, selected: v === S.sort }, t(k)))),
    h('button', { class: 'chip' + (S.onlyHunt ? ' on' : ''), onclick: () => { S.onlyHunt = !S.onlyHunt; render(); } }, t('chipHunt')),
    h('button', { class: 'chip' + (S.onlyFav ? ' on' : ''), onclick: () => { S.onlyFav = !S.onlyFav; render(); } }, t('chipFav'))));

  const items = base.filter(i => (!S.q || matches(i, S.q)) && (!S.brand || i.brand === S.brand) && (!S.scale || (i.scale || DEFAULT_SCALE) === S.scale) && (!S.onlyHunt || i.hunt) && (!S.onlyFav || i.fav) && (!S.onlyDup || dupIds.has(i.id)) && (!vsInfo || S.vsFilter === 'all' || (S.vsFilter === 'both') === vsInfo.ok.has(vsInfo.key(i))));
  const cmp = { new: (a, b) => b.added - a.added, name: (a, b) => norm(a.name).localeCompare(norm(b.name)), year: (a, b) => (b.year || 0) - (a.year || 0), value: (a, b) => (b.value || 0) - (a.value || 0) };
  items.sort(cmp[S.sort]);

  const pieces = items.reduce((s, i) => s + (i.qty || 1), 0);
  view.append(h('div', { class: 'summary' }, t('nModels', { m: items.length, p: pieces }) + (S.q || S.brand || S.scale || S.onlyHunt || S.onlyFav ? ' — ' + t('filtered') : '')));

  if (!items.length) {
    view.append(h('div', { class: 'empty' }, base.length ? t('noResults') + (list === 'garage' && S.q ? ' ' + t('notOwned') : '') : t('emptyList')));
    return;
  }
  const mkCard = it => h('div', { class: 'card', onclick: () => openForm(it) },
      h('div', { class: 'thumb' }, it.photos && it.photos.length ? h('img', { src: photoUrl(it, 0), alt: '', loading: 'lazy' }) : it.icon ? h('img', { class: 'icon wikiimg', src: iconUrl(it), alt: '', loading: 'lazy', title: t('iconFull'), onclick: e => { e.stopPropagation(); openFullIcon(it); } }) : '🏎️'),
      it.hunt && h('span', { class: 'badge' }, it.hunt),
      it.qty > 1 && h('span', { class: 'badge qty' }, '×' + it.qty),
      h('div', { class: 'info' },
        h('div', { class: 'nm' }, it.name || '—'),
        h('div', { class: 'sub' }, [it.brand, it.series, it.year].filter(Boolean).join(' · ')),
        h('div', { class: 'sub' }, it.value != null ? money(it.value) : ''),
        vsInfo && (vsInfo.ok.has(vsInfo.key(it)) ? h('div', { class: 'sub vsboth' }, '✓ ' + t('vsAlso', { c: vsInfo.name })) : h('div', { class: 'sub vsonly' }, '• ' + t('vsNotIn', { c: vsInfo.name }))),
        h('a', { class: 'wikilink', href: wikiUrl(it), target: '_blank', rel: 'noopener', onclick: e => e.stopPropagation() }, '🔗 Wiki'),
        list === 'wish' && h('a', { class: 'wikilink', style: 'margin-left:8px', href: ebayBuyUrl(it), target: '_blank', rel: 'noopener', title: t('ebayHint'), onclick: e => e.stopPropagation() }, '🛒 eBay'),
        list === 'garage' && h('a', { class: 'wikilink', style: 'margin-left:8px;cursor:pointer', role: 'button', title: t('sellTitle'), onclick: e => { e.stopPropagation(); openSell(it); } }, '💰 ' + t('sellBtn'))),
      it.fav && h('span', { class: 'fav' }, '❤️'));
  const gridCls = 'grid' + (S.layout === 'list' ? ' list' : '');
  if (S.onlyDup && dupGroups.length) {
    const shown = new Set(items.map(i => i.id));
    const sorted = dupGroups.map(g => g.filter(i => shown.has(i.id))).filter(g => g.length > 1).sort((x, y) => norm(x[0].name).localeCompare(norm(y[0].name)));
    if (!sorted.length) { view.append(h('div', { class: 'empty' }, t('noResults'))); return; }
    for (const g of sorted) {
      view.append(h('div', { class: 'dupgroup' },
        h('div', { class: 'duphead' }, h('b', {}, g[0].name || '—'), h('span', { class: 'small' }, ' ' + [g[0].brand, g[0].scale && g[0].scale !== DEFAULT_SCALE ? g[0].scale : ''].filter(Boolean).join(' · ') + ' — ' + t('groupInfo', { n: g.length, c: colorsOf(g) }))),
        h('div', { class: gridCls }, g.sort((x, y) => (x.year || 0) - (y.year || 0)).map(mkCard))));
    }
    return;
  }
  view.append(h('div', { class: gridCls }, items.map(mkCard)));
}

const kpi = (b, s) => h('div', { class: 'kpi' }, h('b', {}, b), h('span', {}, s));
function renderStats(view) {
  view.append(colBar());
  const g = mine().filter(i => i.list === 'garage');
  const pieces = g.reduce((s, i) => s + (i.qty || 1), 0);
  const spent = g.reduce((s, i) => s + (i.price || 0) * (i.qty || 1), 0);
  const worth = g.reduce((s, i) => s + (i.value != null ? i.value : (i.price || 0)) * (i.qty || 1), 0);
  view.append(h('div', { class: 'kpis' },
    kpi(pieces, t('kPieces', { m: g.length })), kpi(money(spent), t('kSpent')), kpi(money(worth), t('kWorth')), kpi(g.filter(i => i.hunt).length, t('kHunts')),
    kpi(mine().filter(i => i.list === 'wish').length, t('kWish')), kpi(g.filter(i => i.fav).length, t('kFavs'))));
  const group = (titleKey, keyFn) => {
    const m = new Map();
    for (const i of g) { const k = keyFn(i) || '—'; m.set(k, (m.get(k) || 0) + (i.qty || 1)); }
    const rows = [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
    const max = rows.length ? rows[0][1] : 1;
    const p = h('div', { class: 'panel' }, h('h2', {}, t(titleKey)));
    if (!rows.length) p.append(h('div', { class: 'small' }, t('noData')));
    rows.forEach(([k, v]) => p.append(h('div', { class: 'bar' }, h('span', { class: 'l' }, k), h('i', { style: `width:${Math.max(4, v / max * 100)}px;max-width:45%` }), h('span', { class: 'v' }, v))));
    view.append(p);
  };
  group('byBrand', i => i.brand); group('byScale', i => i.scale || DEFAULT_SCALE); group('bySeries', i => i.series); group('byYear', i => i.year); group('byColor', i => i.color); group('byLoc', i => i.loc);
  const top = [...g].filter(i => i.value).sort((a, b) => b.value - a.value).slice(0, 5);
  if (top.length) view.append(h('div', { class: 'panel' }, h('h2', {}, t('topValue')), top.map(i => h('div', { class: 'found' }, h('b', {}, i.name), h('span', { class: 'small' }, i.brand || ''), h('span', { style: 'margin-left:auto' }, money(i.value))))));
}

/* Dobrovoljna podrška: nalepi link (Ko-fi, Buy Me a Coffee, PayPal.me...) u url. Dok je prazan, odeljak se ne prikazuje. */
const TIP = { url: '' };
async function findHuntsInRecords() {
  const hits = [], todo = [];
  for (const it of S.items) {
    if (it.hunt) continue;
    const d = detectHunt(it.series, it.name, it.deco, it.notes, it.color, it.code, it.number, it.loc, (it.tags || []).join(' '));
    if (d) { it.hunt = d; hits.push(it); } else if (isFandom(it.wikiUrl) && (it.brand === 'Hot Wheels' || it.brand === 'Matchbox')) todo.push(it);
  }
  // ostali: pogledaj verziju na wiki stranici modela (serija "Treasure Hunts", napomena "Super Treasure Hunt"...)
  if (todo.length) {
    toast(t('huntWorking', { n: todo.length }));
    for (const it of todo) {
      try {
        const m = bestVersion(await getVersions(it.wikiUrl), it);
        if (m.status === 'one') { const d = detectHunt(m.v.series, m.v.notes, m.v.section, m.v.deco); if (d) { it.hunt = d; hits.push(it); } }
      } catch (e) { /* stranica bez tabele ili bez mreže */ }
    }
  }
  if (hits.length) await DB.putMany(hits);
  render(); toast(t('huntDone', { n: hits.length }));
}
const fmtMin = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
function themePanel() {
  const cur = localStorage.theme || 'auto';
  const sel = h('select', { onchange: e => { Theme.set('theme', e.target.value); render(); } },
    [['auto', 'themeAuto'], ['light', 'themeLight'], ['dark', 'themeDark'], ['black', 'themeBlack'], ['sun', 'themeSun']].map(([v, k]) => h('option', { value: v, selected: v === cur }, t(k))));
  const p = h('div', { class: 'panel' }, h('h2', {}, t('themeTitle')), sel);
  const eff = Theme.effective();
  p.append(h('p', { class: 'small' }, t('themeNow', { m: t(eff === 'light' ? 'themeLight' : eff === 'black' ? 'themeBlack' : 'themeDark') })));
  if (cur === 'sun') {
    let g = null; try { g = JSON.parse(localStorage.geo || 'null'); } catch (e) { /* bez lokacije */ }
    const sr = g ? Theme.sunMinutes(g.lat, g.lon, new Date(), true) : null, ss = g ? Theme.sunMinutes(g.lat, g.lon, new Date(), false) : null;
    p.append(h('p', { class: 'small' }, t('themeSunHint')),
      h('p', { class: 'small' }, g && sr != null && ss != null ? t('themeLocOn', { r: fmtMin(sr), s: fmtMin(ss) }) : t('themeLocOff')),
      h('div', { class: 'actions', style: 'position:static;margin:6px 0' },
        h('button', { class: 'btn', onclick: async () => { try { await Theme.useLocation(); render(); toast(t('themeLocSaved')); } catch (e) { toast(t('themeLocErr')); } } }, '📍 ' + t('themeLoc')),
        g && h('button', { class: 'btn sec', onclick: () => { Theme.clearLocation(); render(); } }, t('themeLocClear'))),
      h('div', { class: 'small', style: 'display:flex;gap:8px;align-items:center;flex-wrap:wrap' },
        t('themeFrom'), h('input', { type: 'time', style: 'width:auto', value: localStorage.nightFrom || '19:00', onchange: e => { Theme.set('nightFrom', e.target.value); render(); } }),
        t('themeTo'), h('input', { type: 'time', style: 'width:auto', value: localStorage.nightTo || '07:00', onchange: e => { Theme.set('nightTo', e.target.value); render(); } })),
      h('div', { class: 'small', style: 'margin-top:8px;display:flex;gap:8px;align-items:center' }, t('themeNightStyle'),
        h('select', { style: 'width:auto', onchange: e => { Theme.set('nightStyle', e.target.value); render(); } }, [['dark', 'themeDark'], ['black', 'themeBlack']].map(([v, k]) => h('option', { value: v, selected: (localStorage.nightStyle || 'dark') === v }, t(k))))));
  }
  return p;
}
function renderMore(view) {
  const colPanel = h('div', { class: 'panel' }, h('h2', {}, t('colManage')), h('p', { class: 'small' }, t('colHint')));
  for (const c of S.cols) {
    const mine_ = inCol(c.id), g = mine_.filter(i => i.list === 'garage');
    colPanel.append(h('div', { class: 'found' + (c.id === S.col ? ' activecol' : '') },
      h('div', { style: 'flex:1;min-width:0' }, h('b', {}, c.name), h('div', { class: 'small' }, t('colCount', { m: g.length, p: g.reduce((s, i) => s + (i.qty || 1), 0), w: mine_.length - g.length }))),
      c.id !== S.col && h('button', { class: 'btn sec small', onclick: () => { S.col = c.id; saveCols(); S.tab = 'garage'; render(); } }, t('colOpen')),
      h('button', { class: 'btn sec small', 'aria-label': t('colRename'), title: t('colRename'), onclick: () => renameCollection(c.id) }, '✏️'),
      S.cols.length > 1 && h('button', { class: 'btn sec small', 'aria-label': t('del'), title: t('del'), onclick: () => deleteCollection(c.id) }, '🗑')));
  }
  colPanel.append(h('div', { class: 'actions', style: 'position:static;margin-top:8px' }, h('button', { class: 'btn', onclick: () => { if (addCollection(prompt(t('colNamePrompt')))) { render(); toast(t('colAdded')); } } }, '＋ ' + t('colNew'))));
  view.append(colPanel);
  view.append(themePanel());
  view.append(h('div', { class: 'panel' }, h('h2', {}, t('language')),
    h('select', { onchange: e => { S.lang = e.target.value; localStorage.lang = S.lang; render(); } }, Object.entries(LANG_NAMES).map(([c, n]) => h('option', { value: c, selected: c === S.lang }, n)))));
  view.append(h('div', { class: 'panel' }, h('h2', {}, t('currency')),
    h('select', { onchange: e => { S.currency = e.target.value; localStorage.currency = S.currency; } }, CURRENCIES.map(c => h('option', { selected: c === S.currency }, c)))));
  view.append(h('div', { class: 'panel' }, h('h2', {}, t('iconsPanel')), h('p', { class: 'small' }, t('iconsHint')),
    h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: () => bulkIcons(false) }, t('iconsAll')), h('button', { class: 'btn sec', onclick: () => bulkIcons(true) }, t('iconsRedo')))));
  view.append(h('div', { class: 'panel' }, h('h2', {}, t('huntTitle')), h('p', { class: 'small' }, t('huntHint')),
    h('div', { class: 'actions', style: 'position:static' }, h('button', { class: 'btn', onclick: findHuntsInRecords }, '🔥 ' + t('huntBtn')))));
  view.append(h('div', { class: 'panel' }, h('h2', {}, t('backupTitle')), h('p', { class: 'small' }, t('backupText')),
    h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: exportJSON }, t('exportJson')))));
  view.append(h('div', { class: 'panel' }, h('h2', {}, t('exportTitle')),
    h('div', { class: 'actions' },
      h('button', { class: 'btn sec', onclick: () => exportTable('csv') }, 'CSV'), h('button', { class: 'btn sec', onclick: () => exportTable('xlsx') }, 'Excel'), h('button', { class: 'btn sec', onclick: () => exportTable('docx') }, 'Word'))));
  view.append(h('div', { class: 'panel' }, h('h2', {}, t('importTitle')), h('p', { class: 'small' }, t('importHint')),
    h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: () => pickFile('.csv,.tsv,.txt,.xlsx,.xls,.docx,.json,text/csv,application/json', importAny) }, t('importFile'))),
    h('p', { class: 'small', style: 'margin-top:10px' }, t('tplTitle') + ':'),
    h('div', { class: 'actions' }, h('button', { class: 'btn sec', onclick: () => downloadTemplate('csv') }, 'CSV'), h('button', { class: 'btn sec', onclick: () => downloadTemplate('xlsx') }, 'Excel'), h('button', { class: 'btn sec', onclick: () => downloadTemplate('docx') }, 'Word'))));
  view.append(h('div', { class: 'panel' }, h('h2', {}, t('danger')),
    h('button', { class: 'btn danger', onclick: wipeAll }, t('wipe'))));
  if (TIP.url) view.append(h('div', { class: 'tip' },
    h('div', { class: 'tipflame' }, '🔥🏎️🔥'), h('h2', {}, t('tipTitle')), h('p', {}, t('tipText')),
    h('a', { class: 'btn tipbtn', href: TIP.url, target: '_blank', rel: 'noopener' }, '☕ ' + t('tipBtn')), h('p', { class: 'small' }, t('tipNote'))));
  view.append(h('p', { class: 'small' }, t('footer')));
}

/* ---------- Forma (dodaj / izmeni) ---------- */
const FIELDS = [
  ['name', 'fName', 'text'], ['brand', 'fBrand', 'brand'], ['series', 'fSeries', 'text'], ['year', 'fYear', 'int'],
  ['code', 'fCode', 'text'], ['number', 'fNumber', 'text'], ['color', 'fColor', 'text'], ['deco', 'fDeco', 'text'], ['scale', 'fScale', 'text'],
  ['finish', 'fCondition', 'finish'], ['hunt', 'fSpecial', 'hunt'], ['qty', 'fQty', 'int'], ['barcode', 'fBarcode', 'barcode'],
  ['price', 'fPrice', 'dec'], ['date', 'fDate', 'date'], ['value', 'fValue', 'dec'], ['valueDate', 'fValueDate', 'date'], ['loc', 'fLoc', 'text'],
];

function openForm(existing, preset = {}) {
  const dlg = $('#formDlg');
  const it = existing
    ? { ...existing, photos: [...(existing.photos || [])], tags: [...(existing.tags || [])] }
    : { id: uid(), list: S.tab === 'wish' ? 'wish' : 'garage', col: S.col, brand: 'Hot Wheels', finish: 'loose', qty: 1, hunt: '', tags: [], photos: [], fav: false, added: Date.now(), scale: '1:64', ...preset };
  const inputs = {};
  if (!document.getElementById('scaleList')) document.body.append(h('datalist', { id: 'scaleList' }, SCALES.map(x => h('option', { value: x }))));
  const mk = ([key, labelKey, type]) => {
    let el;
    if (type === 'brand') el = h('select', {}, [...new Set([...BRANDS, it.brand].filter(Boolean))].map(b => h('option', { selected: b === it.brand }, b)));
    else if (type === 'finish') el = h('select', {}, [['loose', t('loose')], ['carded', t('carded')]].map(([v, l]) => h('option', { value: v, selected: v === it.finish }, l)));
    else if (type === 'hunt') el = h('select', {}, HUNTS.map(v => h('option', { value: v, selected: v === it.hunt }, hunt(v))));
    else if (type === 'int') el = h('input', { type: 'number', inputmode: 'numeric', value: it[key] ?? '' });
    else if (type === 'dec') el = h('input', { type: 'text', inputmode: 'decimal', value: it[key] ?? '' });
    else if (type === 'date') el = h('input', { type: 'date', value: it[key] || '' });
    else if (type === 'barcode') el = h('input', { type: 'text', inputmode: 'numeric', value: it.barcode || '' });
    else if (key === 'scale') { el = h('input', { type: 'text', value: it.scale || DEFAULT_SCALE, list: 'scaleList', placeholder: '1:64' }); }
    else el = h('input', { type: 'text', value: it[key] || '' });
    inputs[key] = el;
    return h('div', {}, h('label', {}, t(labelKey)), key === 'barcode'
      ? h('div', { style: 'display:flex;gap:6px' }, el, h('button', { type: 'button', class: 'btn sec small', onclick: () => openScan(code => { el.value = code; check(); }) }, '📷'))
      : el);
  };
  const tagsEl = h('input', { type: 'text', value: it.tags.join(', '), placeholder: t('tagsHint') });
  const notesEl = h('textarea', {}, it.notes || '');
  const warn = h('div');
  const photosEl = h('div', { class: 'photos' });
  const drawPhotos = () => {
    photosEl.replaceChildren();
    const move = (i, j) => { const [p] = it.photos.splice(i, 1); it.photos.splice(j, 0, p); drawPhotos(); };
    it.photos.forEach((p, i) => photosEl.append(h('div', { class: 'ph' + (i === 0 ? ' main' : '') }, h('img', { src: URL.createObjectURL(p), alt: '' }),
      i === 0 && h('span', { class: 'mainflag', title: t('photoMain') }, '★'),
      h('button', { type: 'button', class: 'del', 'aria-label': 'x', onclick: () => { it.photos.splice(i, 1); drawPhotos(); } }, '×'),
      it.photos.length > 1 && h('div', { class: 'mv' },
        h('button', { type: 'button', title: t('photoLeft'), disabled: i === 0, onclick: () => move(i, i - 1) }, '◀'),
        h('button', { type: 'button', title: t('photoMakeMain'), disabled: i === 0, onclick: () => move(i, 0) }, '★'),
        h('button', { type: 'button', title: t('photoRight'), disabled: i === it.photos.length - 1, onclick: () => move(i, i + 1) }, '▶')))));
    if (it.photos.length < 4) photosEl.append(h('div', { class: 'ph add', onclick: () => pickFile('image/*', async f => { it.photos.push(await shrink(f)); drawPhotos(); }) }, '＋'));
  };
  drawPhotos();

  const collect = () => {
    const o = { ...it };
    for (const [key, , type] of FIELDS) {
      const v = inputs[key].value.trim();
      o[key] = type === 'int' ? (v === '' ? null : parseInt(v, 10)) : type === 'dec' ? (v === '' ? null : num(v)) : v;
    }
    o.qty = o.qty || 1;
    o.tags = tagsEl.value.split(',').map(s => s.trim()).filter(Boolean);
    o.notes = notesEl.value.trim();
    return o;
  };
  const check = () => {
    warn.replaceChildren();
    const o = collect();
    if (!o.name && !o.barcode && !o.code) return;
    if (o.list !== 'garage') return;
    const fmt = x => `${x.name} (${[x.brand, x.year, x.color].filter(Boolean).join(', ')})`;
    const d = findDuplicates(o).filter(x => x.id !== o.id), c = castingOthers(o);
    if (d.length) warn.append(h('div', { class: 'warn' }, t('dupWarnExact'), d.slice(0, 3).map(fmt).join('; ')));
    if (c.length) warn.append(h('div', { class: 'warn cast' }, t('castWarn'), colorsOf(c) + ' — ', c.slice(0, 3).map(fmt).join('; ')));
  };
  const fieldEls = FIELDS.map(mk);
  ['name', 'brand', 'year', 'code', 'color', 'barcode'].forEach(k => { inputs[k].addEventListener('input', check); inputs[k].addEventListener('change', check); });
  inputs.value.addEventListener('input', () => { inputs.valueDate.value = new Date().toISOString().slice(0, 10); });

  const iconBox = h('div', { class: 'iconbox' });
  const drawIcon = () => {
    iconBox.replaceChildren();
    if (it.icon) iconBox.append(h('div', { class: 'ph' }, h('img', { class: 'wikiimg', src: URL.createObjectURL(it.icon), alt: '', title: t('iconFull'), onclick: () => openFullIcon(it) })),
      h('button', { type: 'button', class: 'btn sec small', onclick: () => { it.icon = null; drawIcon(); } }, t('wikiClear')));
  };
  drawIcon();
  const matchNote = h('p', { class: 'small' });
  /* Korisnik bira verziju sa wikija: popuni polja i uzmi sliku te verzije */
  /* Ime iz wikija: prepisuje ono što je korisnik ukucao (često samo prvi deo naziva) */
  const syncName = url => {
    const wn = wikiNameFromUrl(url);
    if (wn && wn !== inputs.name.value.trim()) { inputs.name.value = wn; check(); toast(t('nameFromWiki', { n: wn })); }
  };
  const applyVersion = async v => {
    syncName(it.wikiUrl);
    for (const k of ['year', 'series', 'color', 'deco', 'code', 'number']) if (v[k]) inputs[k].value = v[k];
    const dh = detectHunt(v.series, v.notes, v.section, v.deco); if (dh) inputs.hunt.value = dh;
    try { const ic = await versionIcon(v); if (ic) it.icon = ic; } catch (e) { /* bez slike */ }
    it.iconFrom = 'version'; drawIcon(); check(); toast(t('versionsFilled'));
  };
  /* Ako je model potvrđen na wikiju i upisana boja postoji u tabeli verzija, slika te verzije postaje ikonica */
  let matchTimer;
  const autoMatch = () => {
    clearTimeout(matchTimer);
    matchTimer = setTimeout(async () => {
      const o = collect(); if (!isFandom(o.wikiUrl) || !o.color) { matchNote.textContent = ''; return; }
      try {
        const m = bestVersion(await getVersions(o.wikiUrl), o);
        if (m.status === 'many') { matchNote.textContent = t('versionsMany', { n: m.n }); return; }
        if (m.status !== 'one') { matchNote.textContent = ''; return; }
        for (const k of ['year', 'series', 'deco', 'code', 'number']) if (!inputs[k].value && m.v[k]) inputs[k].value = m.v[k];
        syncName(o.wikiUrl);
        if (m.v.photo && !['version', 'upload'].includes(it.iconFrom)) { const ic = await versionIcon(m.v); if (ic) { it.icon = ic; it.iconFrom = 'auto'; drawIcon(); } }
        matchNote.textContent = t('versionsMatched', { v: [m.v.year, m.v.color, m.v.series, m.v.deco].filter(Boolean).join(' · ') });
      } catch (e) { matchNote.textContent = ''; }
    }, 700);
  };
  ['color', 'year', 'series', 'deco', 'code'].forEach(k => inputs[k].addEventListener('input', autoMatch));
  const openVersionsFlow = () => {
    const go = () => openVersions({ ...collect(), wikiUrl: it.wikiUrl }, { fill: applyVersion });
    if (isFandom(it.wikiUrl)) go();
    else openWikiPicker(collect(), r => { if (r.icon) { it.icon = r.icon; it.iconFrom = 'manual'; } it.wikiUrl = r.url; it.wikiFrom = 'manual'; syncName(r.url); drawIcon(); setTimeout(go, 60); });
  };
  /* Svoja slika / ikonica (npr. sa Google slika) - za bilo koju marku */
  const setCustomIcon = async (blob, src) => {
    try { const b = await shrink(blob, 400); iconSrcOf.set(b, src || ''); it.icon = b; it.iconFrom = 'upload'; drawIcon(); toast(t('iconSet')); }
    catch (e) { toast(t('iconBad')); }
  };
  const fileIn = h('input', { type: 'file', accept: 'image/*', style: 'display:none', onchange: e => { const f = e.target.files[0]; e.target.value = ''; if (f) setCustomIcon(f); } });
  const imgFrom = items => { for (const x of items || []) { const f = x.kind === 'file' ? x.getAsFile() : x; if (f && /^image\//.test(f.type)) return f; } return null; };
  dlg.addEventListener('paste', e => { const f = imgFrom(e.clipboardData && e.clipboardData.items); if (f) { e.preventDefault(); setCustomIcon(f); } });
  const pasteImg = async () => {
    try {
      for (const ci of await navigator.clipboard.read()) { const ty = ci.types.find(x => /^image\//.test(x)); if (ty) { setCustomIcon(await ci.getType(ty)); return; } }
      toast(t('iconPasteNone'));
    } catch (e) { toast(t('iconPasteNone')); }
  };
  const urlImg = async () => {
    const u = (prompt(t('iconUrlPrompt')) || '').trim(); if (!u) return;
    try { const r = await fetch(u); if (!r.ok) throw new Error('HTTP'); const b = await r.blob(); if (!/^image\//.test(b.type)) throw new Error('type'); await setCustomIcon(b, u); }
    catch (e) { toast(t('iconUrlErr')); }
  };
  const googleQ = () => { const o = collect(); return 'https://www.google.com/search?tbm=isch&q=' + encodeURIComponent([o.brand, o.name, o.year, o.color, o.scale && o.scale !== DEFAULT_SCALE ? o.scale : '', 'diecast'].filter(Boolean).join(' ')); };
  const ownCount = S.items.filter(o => colOf(o) === colOf(it) && o.id !== it.id && it.name && o.brand === it.brand && norm(o.name) === norm(it.name)).length;
  const links = h('div', { class: 'panel' }, h('h2', {}, t('linksTitle')), iconBox, matchNote, ownCount > 0 && h('p', { class: 'small' }, t('ownVersions', { n: ownCount })),
    h('div', { class: 'actions', style: 'position:static' },
      h('button', { type: 'button', class: 'btn small', onclick: () => openWikiPicker(collect(), r => { if (r.icon) { it.icon = r.icon; it.iconFrom = 'manual'; } it.wikiUrl = r.url; it.wikiFrom = 'manual'; syncName(r.url); drawIcon(); autoMatch(); }) }, '🔎 ' + t('findOnWiki')),
      h('button', { type: 'button', class: 'btn small', onclick: openVersionsFlow }, '🎨 ' + t('versionsBtn')),
      h('button', { type: 'button', class: 'btn sec small', onclick: () => window.open(wikiUrl(collect()), '_blank', 'noopener') }, '🔗 ' + t('wikiLink')),
      h('button', { type: 'button', class: 'btn sec small', onclick: () => window.open(priceUrl(collect()), '_blank', 'noopener') }, '💲 ' + t('priceLink')),
      h('button', { type: 'button', class: 'btn sec small', onclick: () => openSell(collect()) }, '💰 ' + t('sellBtn'))),
    h('p', { class: 'small' }, t('iconOwnHint')),
    h('div', { class: 'actions', style: 'position:static' }, fileIn,
      h('button', { type: 'button', class: 'btn sec small', onclick: () => window.open(googleQ(), '_blank', 'noopener') }, '🖼️ ' + t('googleImg')),
      h('button', { type: 'button', class: 'btn sec small', onclick: () => fileIn.click() }, '📁 ' + t('iconFile')),
      h('button', { type: 'button', class: 'btn sec small', onclick: pasteImg }, '📋 ' + t('iconPaste')),
      h('button', { type: 'button', class: 'btn sec small', onclick: urlImg }, '🔗 ' + t('iconUrl'))),
    h('p', { class: 'small' }, t('valueNote')));

  const save = async () => {
    const o = collect();
    if (!o.name) { toast(t('enterName')); inputs.name.focus(); return; }
    if (!existing && o.list === 'garage') {
      const d = findDuplicates(o), c = castingOthers(o);
      if (d.length) { if (!confirm(t('dupConfirmExact', { x: d.slice(0, 3).map(x => x.name + (x.color ? ' / ' + x.color : '')).join('; ') }))) return; }
      else if (c.length && !confirm(t('castConfirm', { x: colorsOf(c) }))) return;
    }
    await DB.put(o);
    const i = S.items.findIndex(x => x.id === o.id); if (i >= 0) S.items[i] = o; else S.items.push(o);
    dlg.close(); render(); toast(t('saved'));
  };

  dlg.replaceChildren(h('form', { class: 'dlg', method: 'dialog', onsubmit: e => { e.preventDefault(); save(); } },
    h('h2', {}, existing ? t('editCar') : t(it.list === 'wish' ? 'newWish' : 'newCar')),
    warn, photosEl, it.photos.length > 1 && h('p', { class: 'small' }, t('photoHint')),
    fieldEls[0],
    h('div', { class: 'row' }, fieldEls.slice(1)),
    links,
    h('div', {}, h('label', {}, t('fTags')), tagsEl),
    h('div', {}, h('label', {}, t('fNotes')), notesEl),
    h('div', { class: 'row' },
      h('label', {}, h('input', { type: 'checkbox', style: 'width:auto', checked: it.fav, onchange: e => { it.fav = e.target.checked; } }), ' ' + t('favorite')),
      h('select', { onchange: e => { it.list = e.target.value; check(); } }, h('option', { value: 'garage', selected: it.list === 'garage' }, t('inGarage')), h('option', { value: 'wish', selected: it.list === 'wish' }, t('inWish')))),
    h('div', { class: 'actions' },
      h('button', { type: 'submit', class: 'btn' }, t('save')),
      h('button', { type: 'button', class: 'btn sec', onclick: () => dlg.close() }, t('close')),
      existing && h('button', { type: 'button', class: 'btn sec', onclick: () => shareCard(collect()) }, t('share')),
      existing && h('button', { type: 'button', class: 'btn danger', onclick: async () => { if (confirm(t('confirmDelete'))) { await DB.del(it.id); S.items = S.items.filter(x => x.id !== it.id); dlg.close(); render(); toast(t('deleted')); } } }, t('del')))));
  check();
  dlg.showModal();
}

/* ---------- Slike ---------- */
function shrink(file, max = 900) {
  return new Promise((res, rej) => {
    const img = new Image(); const u = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      c.toBlob(b => { URL.revokeObjectURL(u); b ? res(b) : rej(new Error('image')); }, 'image/jpeg', 0.82);
    };
    img.onerror = () => rej(new Error('image'));
    img.src = u;
  });
}
function pickFile(accept, cb) {
  const inp = h('input', { type: 'file', accept, style: 'display:none' });
  inp.onchange = async () => { const f = inp.files[0]; inp.remove(); if (f) { try { await cb(f); } catch (e) { toast(e.message || 'Error'); } } };
  document.body.append(inp); inp.click();
}

/* ---------- Barkod skener ---------- */
async function openScan(onCode) {
  const dlg = $('#scanDlg'); let stream = null, stop = false;
  const cleanup = () => { stop = true; stream && stream.getTracks().forEach(tr => tr.stop()); };
  const close = () => { cleanup(); dlg.close(); };
  const manual = h('input', { type: 'text', inputmode: 'numeric', placeholder: t('scanManual') });
  const useCode = code => { close(); onCode(code); };
  dlg.replaceChildren(h('div', { class: 'dlg' }, h('h2', {}, t('scanTitle')),
    h('video', { id: 'vid', playsinline: true, muted: true }),
    h('p', { class: 'small', id: 'scanMsg' }, t('scanHint')), manual,
    h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: () => manual.value.trim() && useCode(manual.value.trim()) }, t('scanUse')), h('button', { class: 'btn sec', onclick: close }, t('close')))));
  dlg.addEventListener('close', cleanup, { once: true });
  dlg.showModal();
  if (!('BarcodeDetector' in window)) { $('#scanMsg').textContent = t('scanNo'); $('#vid').remove(); return; }
  try {
    const det = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'qr_code'] });
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    const v = $('#vid'); v.srcObject = stream; await v.play();
    const loop = async () => {
      if (stop) return;
      try { const r = await det.detect(v); if (r.length) return useCode(r[0].rawValue); } catch (e) { /* ignoriši */ }
      setTimeout(loop, 250);
    };
    loop();
  } catch (e) { $('#scanMsg').textContent = t('scanCamErr') + e.message; }
}

/* ---------- Kartica za deljenje ---------- */
async function shareCard(it) {
  const W = 1080, c = document.createElement('canvas'); c.width = W; c.height = W;
  const g = c.getContext('2d');
  g.fillStyle = '#ffb454'; g.fillRect(0, 0, W, W); g.fillStyle = '#fff'; g.fillRect(40, 40, W - 80, W - 80);
  if (it.photos && it.photos[0]) {
    const img = await createImageBitmap(it.photos[0]);
    const bw = W - 120, bh = 640, k = Math.max(bw / img.width, bh / img.height);
    g.save(); g.beginPath(); g.rect(60, 60, bw, bh); g.clip();
    g.drawImage(img, 60 + (bw - img.width * k) / 2, 60 + (bh - img.height * k) / 2, img.width * k, img.height * k); g.restore();
  } else { g.fillStyle = '#ddd'; g.fillRect(60, 60, W - 120, 640); g.font = '260px sans-serif'; g.textAlign = 'center'; g.fillStyle = '#999'; g.fillText('🏎️', W / 2, 460); }
  g.textAlign = 'left'; g.fillStyle = '#111'; g.font = 'bold 60px system-ui,sans-serif'; g.fillText((it.name || '').slice(0, 30), 70, 800);
  g.font = '40px system-ui,sans-serif'; g.fillStyle = '#555';
  g.fillText([it.brand, it.series, it.year].filter(Boolean).join(' · ').slice(0, 44), 70, 862);
  g.fillText([it.color, it.hunt, it.number].filter(Boolean).join(' · ').slice(0, 44), 70, 918);
  g.font = 'bold 34px system-ui,sans-serif'; g.fillStyle = '#a8510a'; g.fillText('My Diecast Model Collection', 70, 980);
  const blob = await new Promise(r => c.toBlob(r, 'image/png'));
  const file = new File([blob], 'car.png', { type: 'image/png' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: it.name }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  download((it.name || 'car') + '.png', blob);
}

/* ---------- Učitavanje biblioteka po potrebi ---------- */
const loadedLibs = {};
function loadLib(src, globalName) {
  if (window[globalName]) return Promise.resolve();
  if (!loadedLibs[src]) loadedLibs[src] = new Promise((res, rej) => { const s = h('script', { src }); s.onload = res; s.onerror = () => rej(new Error('Cannot load ' + src)); document.head.append(s); });
  return loadedLibs[src];
}

/* ---------- Izvoz ---------- */
const blobToDataUrl = b => new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); });
const dataUrlToBlob = async u => (await fetch(u)).blob();
function download(name, blob) { const a = h('a', { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); a.remove(); }
const stamp = () => new Date().toISOString().slice(0, 10);
/* Imena fajlova: "Diecast Model Collection - 2026-12-24.xlsx", "... - Backup 2026-12-24.json", "... - Empty Template.xlsx" */
const FILE_NAME = 'My Diecast Model Collection';
const colFile = () => (colName(S.col) || FILE_NAME).replace(/[\\/:*?"<>|]+/g, ' ').trim();

async function exportJSON() {
  const out = [];
  for (const it of S.items) out.push({ ...it, icon: it.icon ? await blobToDataUrl(it.icon) : null, photos: await Promise.all((it.photos || []).map(blobToDataUrl)) });
  download(FILE_NAME + ' - Backup ' + stamp() + '.json', new Blob([JSON.stringify({ app: 'zbirka-autica', v: 2, cols: S.cols, items: out })], { type: 'application/json' }));
  toast(t('exportDone'));
}
const TABLE_COLS = ['list', 'name', 'brand', 'series', 'year', 'code', 'number', 'color', 'scale', 'finish', 'hunt', 'qty', 'barcode', 'price', 'date', 'value', 'valueDate', 'loc', 'tags', 'notes', 'fav', 'wikiUrl', 'deco'];
function tableRows() {
  const head = TABLE_COLS.slice();
  const rows = mine().map(i => TABLE_COLS.map(c => c === 'tags' ? (i.tags || []).join('|') : c === 'fav' ? (i.fav ? 1 : 0) : (i[c] == null ? '' : i[c])));
  return { head, rows };
}
async function exportTable(kind) {
  try {
    const { head, rows } = tableRows();
    if (kind === 'csv') {
      const esc = v => { const s = String(v); return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
      download(colFile() + ' - ' + stamp() + '.csv', new Blob(['\ufeff' + [head, ...rows].map(r => r.map(esc).join(',')).join('\n')], { type: 'text/csv' }));
    } else if (kind === 'xlsx') {
      toast(t('loading')); await loadLib('vendor/xlsx.full.min.js', 'XLSX');
      const ws = XLSX.utils.aoa_to_sheet([head, ...rows]); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Collection');
      download(colFile() + ' - ' + stamp() + '.xlsx', new Blob([XLSX.write(wb, { type: 'array', bookType: 'xlsx' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    } else {
      toast(t('loading')); await loadLib('vendor/docx.umd.js', 'docx');
      const { Document, Packer, Paragraph, Table, TableRow, TableCell, TextRun, WidthType, PageOrientation } = window.docx;
      const cell = (txt, bold) => new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: String(txt), bold, size: 16 })] })] });
      const table = new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [new TableRow({ tableHeader: true, children: head.map(x => cell(x, true)) }), ...rows.map(r => new TableRow({ children: r.map(x => cell(x, false)) }))] });
      const doc = new Document({ sections: [{ properties: { page: { size: { orientation: PageOrientation.LANDSCAPE } } }, children: [new Paragraph({ children: [new TextRun({ text: colFile(), bold: true, size: 32 })] }), table] }] });
      download(colFile() + ' - ' + stamp() + '.docx', await Packer.toBlob(doc));
    }
    toast(t('exportDone'));
  } catch (e) { toast(e.message); }
}

/* ---------- Prazan šablon za uvoz (CSV, Excel, Word) ---------- */
const TEMPLATE_COLS = ['name', 'brand', 'series', 'year', 'code', 'number', 'color', 'deco', 'scale', 'finish', 'hunt', 'qty', 'barcode', 'price', 'date', 'value', 'valueDate', 'loc', 'tags', 'notes', 'fav', 'list', 'wikiUrl'];
function templateHelp() {
  const lab = Object.fromEntries(FIELDS.map(([k, l]) => [k, t(l)]));
  Object.assign(lab, { tags: t('fTags'), notes: t('fNotes'), fav: t('favorite'), list: t('inGarage') + ' / ' + t('inWish'), wikiUrl: 'Wiki URL' });
  const ex = { name: 'Twin Mill', brand: 'Hot Wheels, Matchbox, Majorette…', series: 'HW Exotics', year: '2019', code: '6258', number: '45/250', color: 'Spectraflame Red', deco: 'Flames', scale: '1:64',
    finish: 'loose | carded', hunt: 'TH | STH | Chase', qty: '1', barcode: '194735012345', price: '150', date: '2026-12-24', value: '400', valueDate: '2026-12-24', loc: 'Shelf 2',
    tags: 'gift|rare', fav: '1 | 0', list: 'garage | wish', wikiUrl: 'https://hotwheels.fandom.com/wiki/Twin_Mill' };
  return [[t('tplColumn'), t('tplMeaning'), t('tplExample')], ...TEMPLATE_COLS.map(c => [c, lab[c] || c, ex[c] || ''])];
}
async function downloadTemplate(kind) {
  try {
    if (kind === 'csv') download(FILE_NAME + ' - Empty Template.csv', new Blob(['\ufeff' + TEMPLATE_COLS.join(',') + '\n'], { type: 'text/csv' }));
    else if (kind === 'xlsx') {
      toast(t('loading')); await loadLib('vendor/xlsx.full.min.js', 'XLSX');
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([TEMPLATE_COLS]), 'Template');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(templateHelp()), 'Help');
      download(FILE_NAME + ' - Empty Template.xlsx', new Blob([XLSX.write(wb, { type: 'array', bookType: 'xlsx' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    } else {
      toast(t('loading')); await loadLib('vendor/docx.umd.js', 'docx');
      const { Document, Packer, Paragraph, Table, TableRow, TableCell, TextRun, WidthType, PageOrientation } = window.docx;
      const cell = (txt, bold) => new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: String(txt), bold, size: 16 })] })] });
      const tbl = rows => new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: rows.map((r, i) => new TableRow({ tableHeader: i === 0, children: r.map(x => cell(x, i === 0)) })) });
      const doc = new Document({ sections: [{ properties: { page: { size: { orientation: PageOrientation.LANDSCAPE } } }, children: [
        new Paragraph({ children: [new TextRun({ text: t('tplWordHint'), size: 20 })] }), tbl([TEMPLATE_COLS]),
        new Paragraph({ children: [new TextRun({ text: ' ', size: 20 })] }), tbl(templateHelp())] }] });
      download(FILE_NAME + ' - Empty Template.docx', await Packer.toBlob(doc));
    }
    toast(t('exportDone'));
  } catch (e) { toast(e.message); }
}

/* ---------- Brisanje svih podataka: tri koraka ---------- */
async function wipeAll() {
  const n = S.items.length;
  if (!n) return toast(t('noData'));
  const a = await askChoice(t('wipeQ1Title'), t('wipeQ1', { n }), [['next', t('wipeContinue'), 'danger'], ['cancel', t('cancel'), 'sec']]);
  if (a !== 'next') return;
  const b = await askChoice(t('wipeQ2Title'), t('wipeQ2'), [['backup', t('wipeBackup')], ['next', t('wipeContinue'), 'danger'], ['cancel', t('cancel'), 'sec']]);
  if (!b || b === 'cancel') return;
  if (b === 'backup') await exportJSON();
  const c = await askChoice(t('wipeQ3Title'), t('wipeQ3', { n }), [['no', t('wipeNo')], ['yes', t('wipeYes'), 'danger']]);
  if (c !== 'yes') return;
  await DB.clear(); S.items = []; S.cols = [{ id: DEFAULT_COL, name: DEFAULT_COL_NAME }]; S.col = DEFAULT_COL; saveCols(); render(); toast(t('wipeDone'));
}

/* ---------- Uvoz: CSV, Excel, Word, JSON (kolone se same prepoznaju) ---------- */
const HEADER_MAP = {};
for (const [f, list] of Object.entries(FIELD_ALIASES)) list.forEach(a => { HEADER_MAP[norm(a)] = f; });
for (const dict of Object.values(I18N)) for (const [f, labelKey] of FIELDS.map(x => [x[0], x[1]])) if (dict[labelKey]) HEADER_MAP[norm(dict[labelKey])] = f;
Object.assign(HEADER_MAP, { list: 'list', fav: 'fav', favorite: 'fav', valuedate: 'valueDate', 'value date': 'valueDate', 'collector number': 'number', col: 'number', 'toy code': 'code', 'purchase price': 'price', 'est value': 'value', 'estimated value': 'value', storage: 'loc', comment: 'notes', casting: 'name', description: 'name', title: 'name', collection: 'series', manufacturer: 'brand', pcs: 'qty', amount: 'qty', ks: 'qty' });

function mapHeader(hd) {
  const n = norm(hd);
  if (!n) return null;
  if (HEADER_MAP[n]) return HEADER_MAP[n];
  for (const [k, f] of Object.entries(HEADER_MAP)) if (k.length > 3 && (n.startsWith(k + ' ') || n.endsWith(' ' + k))) return f;
  return null;
}
/* kolona "Hunt"/"Special" (vrednost) ili kolona "TH"/"STH" sa da/x/1; ako nema kolone, traži u seriji, nazivu, napomenama i ostalim kolonama */
function huntFrom(o, hv, huntHead, extra) {
  const yes = /^(1|true|yes|da|ja|oui|si|x|y|ano|tak|✓|✔|❤|🔥)/i.test((o.hunt || '').trim());
  if (hv) {
    const d = detectHunt(o.hunt); if (d) return d;
    if (/^sth|super/.test(hv)) return 'STH'; if (/^th|treasure/.test(hv)) return 'TH'; if (/chase/.test(hv)) return 'Chase';
    if (yes) return /^(sth|super)/.test(huntHead) ? 'STH' : /chase/.test(huntHead) ? 'Chase' : 'TH';
  }
  return detectHunt(o.series, o.name, o.deco, o.notes, o.tags, ...extra);
}
function rowToItem(head, row, offset) {
  const o = {}; const extra = []; let huntHead = '';
  head.forEach((hd, i) => {
    const v = String(row[i] == null ? '' : row[i]).trim(); if (!v) return;
    const f = mapHeader(hd);
    if (f && !o[f]) { o[f] = v; if (f === 'hunt') huntHead = norm(hd); } else extra.push(hd + ': ' + v);
  });
  if (!o.name) return null;
  const hv = norm(o.hunt || '');
  const fin = norm(o.finish || '');
  const year = parseInt((String(o.year || '').match(/\d{4}/) || [])[0], 10);
  const brand = o.brand ? (BRANDS.find(b => norm(b) === norm(o.brand)) || o.brand) : 'Other';
  return {
    id: uid(), added: Date.now() + offset, photos: [], name: o.name, brand, series: o.series || '', year: isNaN(year) ? null : year,
    code: o.code || '', number: o.number || '', color: o.color || '', deco: o.deco || '', scale: o.scale || '1:64',
    finish: /^(bez|loose|sfus|ohne|sans|sin|without|los)/.test(fin) ? 'loose' : /card|pack|blister|box|pakov|karta|boite|scatola|packung|obal/.test(fin) ? 'carded' : 'loose',
    hunt: huntFrom(o, hv, huntHead, extra),
    qty: parseInt(o.qty, 10) || 1, barcode: (o.barcode || '').replace(/\s+/g, ''), price: o.price ? num(o.price) : null, date: o.date || '',
    value: o.value ? num(o.value) : null, valueDate: o.valueDate || '', loc: o.loc || '', wikiUrl: /^https?:\/\//.test(o.wikiUrl || '') ? o.wikiUrl : '',
    tags: (o.tags || '').split(/[|,;]/).map(s => s.trim()).filter(Boolean),
    notes: [o.notes, ...extra].filter(Boolean).join(' · '),
    fav: /^(1|true|yes|da|ja|oui|si|sì|x|❤)/i.test(o.fav || ''), list: /wish|zelj|želj|wunsch|souhait|deseo|desider|prani/i.test(o.list || '') ? 'wish' : 'garage',
  };
}
function parseCSV(text) {
  text = text.replace(/^\ufeff/, '');
  const first = text.split(/\r?\n/)[0] || '';
  const count = c => (first.split(c).length - 1);
  const delim = count('\t') > Math.max(count(';'), count(',')) ? '\t' : count(';') > count(',') ? ';' : ',';
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === delim) { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.some(x => x !== '')) rows.push(row); row = []; }
    else cur += ch;
  }
  row.push(cur); if (row.some(x => x !== '')) rows.push(row);
  return rows;
}
async function readRows(file) {
  const name = file.name.toLowerCase();
  if (/\.(xlsx|xls)$/.test(name)) {
    await loadLib('vendor/xlsx.full.min.js', 'XLSX');
    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
    return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: '' });
  }
  if (name.endsWith('.docx')) {
    await loadLib('vendor/mammoth.browser.min.js', 'mammoth');
    const html = (await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() })).value;
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const tbl = doc.querySelector('table');
    if (tbl) return [...tbl.querySelectorAll('tr')].map(tr => [...tr.children].map(td => td.textContent.trim()));
    return [['name'], ...[...doc.querySelectorAll('p,li')].map(p => [p.textContent.trim()]).filter(r => r[0])];
  }
  return parseCSV(await file.text());
}
function askChoice(title, text, buttons) {
  return new Promise(res => {
    const dlg = $('#askDlg');
    dlg.addEventListener('cancel', () => res(null), { once: true }); // Esc = odustani (ne 'close', da ulančani prozori ne smetaju jedan drugom)
    dlg.replaceChildren(h('div', { class: 'dlg' }, h('h2', {}, title), h('p', {}, text),
      h('div', { class: 'actions', style: 'flex-direction:column;position:static' }, buttons.map(([k, label, cls]) => h('button', { type: 'button', class: 'btn ' + (cls || ''), onclick: () => { res(k); dlg.close(); } }, label)))));
    dlg.showModal();
  });
}
/* Uvoz: pita da li da doda na postojeće ili da prvo obriše staru bazu */
async function commitImport(items, cols) {
  const all = !!(cols && cols.length);                           // JSON kopija sa svim kolekcijama
  const cur = all ? S.items : mine();
  let mode = 'add';
  if (cur.length) {
    const where = all ? t('importAllCols') : colName(S.col);
    mode = await askChoice(t('importAskTitle'), t('importAskCol', { n: items.length, m: cur.length, c: where }),
      [['add', t('importAdd')], ['replace', t('importReplaceCol', { m: cur.length, c: where }), 'danger'], ['cancel', t('cancel'), 'sec']]);
    if (!mode || mode === 'cancel') return toast(t('importCancelled'));
  }
  items.forEach(i => { if (!all || !i.col) i.col = S.col; });
  if (all) for (const c of cols) if (!S.cols.some(x => x.id === c.id)) S.cols.push({ id: c.id, name: c.name });
  const pool = mode === 'replace' ? (all ? [] : S.items.filter(i => colOf(i) !== S.col)) : S.items.slice(); let dups = 0;
  for (const i of items) { if (i.list === 'garage' && findDuplicates(i, pool.filter(x => colOf(x) === colOf(i))).length) dups++; pool.push(i); }
  if (mode === 'replace') {
    if (all) { await DB.clear(); S.cols = cols.map(c => ({ id: c.id, name: c.name })); if (!S.cols.some(c => c.id === S.col)) S.col = S.cols[0].id; }
    else await DB.delMany(cur.map(i => i.id));
  }
  for (const i of items) if (!S.cols.some(c => c.id === colOf(i))) S.cols.push({ id: colOf(i), name: colOf(i) === DEFAULT_COL ? DEFAULT_COL_NAME : colOf(i) });
  saveCols();
  await DB.putMany(items); S.items = await DB.all(); render();
  toast(t('importDone', { n: items.length }) + (dups ? t('importDup', { d: dups }) : ''));
  if (items.some(i => !i.icon && (i.brand === 'Hot Wheels' || i.brand === 'Matchbox'))) bulkIcons(false);
}
async function importAny(file) {
  try {
    if (/\.json$/i.test(file.name)) {
      const data = JSON.parse(await file.text());
      if (!data.items) throw new Error('JSON?');
      const list = [];
      for (const it of data.items) { it.photos = await Promise.all((it.photos || []).map(dataUrlToBlob)); it.icon = it.icon ? await dataUrlToBlob(it.icon) : null; list.push(it); }
      await commitImport(list, Array.isArray(data.cols) ? data.cols.filter(c => c && c.id && c.name) : null);
      return;
    }
    toast(t('loading'));
    const rows = (await readRows(file)).filter(r => r.some(x => String(x).trim() !== ''));
    if (!rows.length) return toast(t('importEmpty'));
    const head = rows[0].map(x => String(x).trim());
    const hasHeader = head.some(mapHeader);
    const body = hasHeader ? rows.slice(1) : rows;
    const hd = hasHeader ? head : ['name', 'brand', 'year', 'color', 'series'].concat(head.slice(5).map((_, i) => 'col' + (i + 6)));
    const items = body.map((r, i) => rowToItem(hd, r, i)).filter(Boolean);
    if (!items.length) return toast(t('importEmpty'));
    await commitImport(items);
  } catch (e) { toast(t('importErr') + e.message); }
}

/* ---------- Pokretanje ---------- */
(async function init() {
  await DB.open();
  S.items = await DB.all();
  $('#tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setTab(b.dataset.tab); });
  $('#fab').addEventListener('click', () => openForm(null));
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  render();
})();
