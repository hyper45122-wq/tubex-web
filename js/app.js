import { store } from './store.js';
import { t, lang, applyLang, LANGS } from './i18n.js';
import * as api from './api.js';
import { createPlayer } from './player.js';
import { showIosInstallHint } from './install.js';

const $ = s => document.querySelector(s);
const view = $('#view');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const seen = new Map(); // id -> video meta (so the watch page has a title instantly)
const REGIONS = { US: 'United States', IL: 'ישראל / Israel', RU: 'Россия / Russia', GB: 'United Kingdom', DE: 'Deutschland', FR: 'France', ES: 'España', UA: 'Україна', CA: 'Canada', AU: 'Australia', IN: 'India', BR: 'Brasil', JP: '日本' };
const defRegion = () => store.get('region') || ({ he: 'IL', ru: 'RU' }[lang()] || 'US');
let cleanup = null, token = 0, currentKey = '';
const scrollPos = {}; let lastY = 0;
addEventListener('scroll', () => { lastY = scrollY; }, { passive: true });

// ---------- helpers
export function toast(m) { const e = $('#toast'); e.textContent = m; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 2200); }
const subs = () => store.get('subs', []);
const isSub = id => subs().some(s => s.id === id);
function toggleSub(ch) { let s = subs(); if (s.some(x => x.id === ch.id)) s = s.filter(x => x.id !== ch.id); else s.push({ id: ch.id, name: ch.name || '', avatar: ch.avatar || '' }); store.set('subs', s); return isSub(ch.id); }
const meta = v => [v.channel, v.views ? api.fmtNum(v.views) + ' ' + t('views') : '', v.ago].filter(Boolean).join(' • ');
function card(v) {
  seen.set(v.id, v);
  return `<a class="card" href="#/watch/${v.id}" data-id="${v.id}"><div class="th"><img loading="lazy" decoding="async" src="${api.thumb(v.id)}" alt="" width="320" height="180">${v.dur > 0 ? `<span class="dur">${api.fmtDur(v.dur)}</span>` : ''}</div>
  <div class="ci">${v.avatar ? `<img class="av" loading="lazy" decoding="async" src="${esc(v.avatar)}" alt="" width="36" height="36">` : '<span class="av"></span>'}<div><h3>${esc(v.title)}</h3><p>${esc(meta(v))}</p></div></div></a>`;
}
const skeleton = (n = 8) => `<div class="grid">${Array.from({ length: n }, () => '<div class="card sk"><div class="th"></div><div class="ci"><span class="av"></span><div><h3></h3><p></p></div></div></div>').join('')}</div>`;
const errBox = fn => { const d = document.createElement('div'); d.className = 'msg'; d.innerHTML = `<p>${t('err')}</p><button class="btn">${t('retry')}</button>`; d.querySelector('button').onclick = fn; return d; };
const grid = list => `<div class="grid">${list.map(card).join('')}</div>`;

// ---------- nav
const NAV = [['home', '#/', '&#8962;'], ['shorts', '#/shorts', '&#9654;'], ['subs', '#/subs', '&#9733;'], ['channels', '#/channels', '&#9786;']];
function renderNav(active) {
  $('#nav').innerHTML = NAV.map(([k, h, i]) => `<a href="${h}" class="${active === k ? 'on' : ''}" ${active === k ? 'aria-current="page"' : ''}><span class="ni" aria-hidden="true">${i}</span><span>${t(k)}</span></a>`).join('');
  document.body.dataset.route = active;
}

// ---------- views
async function vHome(tok) {
  const region = defRegion(), chip = store.get('chip', 'all');
  const chips = ['all', 'music', 'gaming', 'news', 'sports', 'live', 'learn'];
  view.innerHTML = `<div class="chips" role="tablist">${chips.map(c => `<button class="chip ${c === chip ? 'on' : ''}" data-c="${c}">${t(c)}</button>`).join('')}</div><div id="feed">${skeleton()}</div>`;
  view.querySelector('.chips').onclick = e => { const b = e.target.closest('.chip'); if (b) { store.set('chip', b.dataset.c); vHome(token = ++token); } };
  const path = chip === 'all' ? `/trending?region=${region}` : `/search?q=${encodeURIComponent(t(chip))}&filter=videos`;
  const to = path.startsWith('/trending') ? api.videos : d => api.videos(d.items);
  const paint = d => { if (tok !== token) return; const l = to(d); $('#feed').innerHTML = l.length ? grid(l) : `<div class="msg">${t('noresults')}</div>`; };
  const c = api.peek(path); if (c) paint(c);
  try { paint(await api.get(path)); } catch { if (!c && tok === token) { $('#feed').innerHTML = ''; $('#feed').append(errBox(() => vHome(token = ++token))); } }
}
async function vSearch(q, tok) {
  if (!q) { const h = store.get('hist', []); view.innerHTML = `<h2>${t('recent')}</h2>${h.length ? `<ul class="list">${h.map(x => `<li><a href="#/search/${encodeURIComponent(x)}">${esc(x)}</a></li>`).join('')}</ul><button class="btn" id="clh">${t('clear')}</button>` : `<div class="msg">${t('noresults')}</div>`}`; const b = $('#clh'); if (b) b.onclick = () => { store.set('hist', []); vSearch('', tok); }; return; }
  $('#q').value = q; const h = [q, ...store.get('hist', []).filter(x => x !== q)].slice(0, 15); store.set('hist', h);
  view.innerHTML = skeleton();
  try {
    const r = await api.search(q); if (tok !== token) return;
    view.innerHTML = (r.channels.length ? `<h2>${t('channelsT')}</h2><div class="chrow">${r.channels.slice(0, 6).map(chCard).join('')}</div>` : '') + (r.videos.length ? `<h2>${t('videos')}</h2>${grid(r.videos)}` : `<div class="msg">${t('noresults')}</div>`);
  } catch { if (tok === token) { view.innerHTML = ''; view.append(errBox(() => vSearch(q, token = ++token))); } }
}
const chCard = c => `<a class="chcard" href="#/channel/${c.id}"><img class="chav" loading="lazy" decoding="async" src="${esc(c.avatar)}" alt="" width="72" height="72"><b>${esc(c.name)}</b>${c.subs > 0 ? `<small>${api.fmtNum(c.subs)}</small>` : ''}</a>`;

async function vSubs(tok) {
  const s = subs(); if (!s.length) { view.innerHTML = `<div class="msg">${t('nosubs')}</div>`; return; }
  view.innerHTML = skeleton(6);
  try { const l = await api.feed(s.map(x => x.id)); if (tok === token) view.innerHTML = l.length ? grid(l) : `<div class="msg">${t('noresults')}</div>`; }
  catch { if (tok === token) { view.innerHTML = ''; view.append(errBox(() => vSubs(token = ++token))); } }
}
function vChannels() {
  const s = subs(); view.innerHTML = s.length ? `<div class="chrow big">${s.map(c => chCard({ id: c.id, name: c.name, avatar: c.avatar })).join('')}</div>` : `<div class="msg">${t('nochan')}<br><small>${t('nosubs')}</small></div>`;
}
async function vChannel(id, tok) {
  view.innerHTML = skeleton(6);
  try {
    const [info, l] = await Promise.all([api.channelInfo(id), api.feed([id])]); if (tok !== token) return;
    const ch = { id, name: info.name, avatar: info.avatarUrl };
    view.innerHTML = `<div class="chhead"><img class="chav" src="${esc(info.avatarUrl)}" alt="" width="72" height="72"><div><h2>${esc(info.name)}</h2><small>${info.subscriberCount > 0 ? api.fmtNum(info.subscriberCount) : ''}</small></div><button class="btn ${isSub(id) ? 'on' : ''}" id="sb">${isSub(id) ? t('subscribed') : t('subscribe')}</button></div>${l.length ? grid(l) : ''}`;
    $('#sb').onclick = e => { const on = toggleSub(ch); e.target.textContent = on ? t('subscribed') : t('subscribe'); e.target.classList.toggle('on', on); };
  } catch { if (tok === token) { view.innerHTML = ''; view.append(errBox(() => vChannel(id, token = ++token))); } }
}

// ----- watch
let wp = null, wid = '', related = [];
async function vWatch(id, tok) {
  if (wp && document.querySelector('.watch .pw') && wid) { wid = id; wp.loadVideoById(id); fillWatch(id, tok); return; } // reuse player: fast video->video
  view.innerHTML = `<div class="watch"><div class="wmain"><div class="pw"><div id="wslot"></div></div><div id="winfo"></div></div><aside id="wrel"><h2>${t('related')}</h2>${skeleton(5)}</aside></div>`;
  wid = id; fillWatch(id, tok);
  createPlayer($('#wslot'), id, { onEnded: () => { if (store.get('autoplay', true) && related[0]) location.hash = '#/watch/' + related[0].id; }, onReady: () => {} })
    .then(p => { if (document.querySelector('.watch .pw')) wp = p; else p.destroy(); }).catch(() => { $('.pw').innerHTML = `<div class="msg">${t('err')}</div>`; });
  cleanup = () => { try { wp && wp.destroy(); } catch {} wp = null; wid = ''; };
}
async function fillWatch(id, tok) {
  let v = seen.get(id); document.title = (v ? v.title + ' - ' : '') + 'TubeX';
  const info = () => { const x = seen.get(id) || {}; $('#winfo').innerHTML = `<h1>${esc(x.title || '')}</h1><div class="wrow">${x.channelId ? `<a class="wch" href="#/channel/${x.channelId}">${x.avatar ? `<img class="av" src="${esc(x.avatar)}" alt="" width="36" height="36">` : ''}<b>${esc(x.channel)}</b></a>` : `<b>${esc(x.channel || '')}</b>`}
    ${x.channelId ? `<button class="btn ${isSub(x.channelId) ? 'on' : ''}" id="sb">${isSub(x.channelId) ? t('subscribed') : t('subscribe')}</button>` : ''}<button class="btn" id="shr">${t('share')}</button><a class="btn" target="_blank" rel="noopener" href="https://www.youtube.com/watch?v=${id}">${t('openYT')}</a></div><p class="muted">${esc(meta(x))}</p>
    <label class="chk"><input type="checkbox" id="ap" ${store.get('autoplay', true) ? 'checked' : ''}> ${t('autoplay')}</label>`;
    const sb = $('#sb'); if (sb) sb.onclick = e => { const on = toggleSub({ id: x.channelId, name: x.channel, avatar: x.avatar }); e.target.textContent = on ? t('subscribed') : t('subscribe'); e.target.classList.toggle('on', on); };
    $('#shr').onclick = async () => { const u = 'https://www.youtube.com/watch?v=' + id; try { if (navigator.share) await navigator.share({ title: x.title, url: u }); else { await navigator.clipboard.writeText(u); toast(t('copied')); } } catch {} };
    $('#ap').onchange = e => store.set('autoplay', e.target.checked);
  };
  if (!v) { const o = await api.oembed(id); if (tok !== token) return; if (o) { seen.set(id, v = { id, title: o.title, channel: o.author_name }); document.title = o.title + ' - TubeX'; } }
  if (document.getElementById('winfo')) info();
  const q = (seen.get(id)?.title || '').split(/\s+/).slice(0, 6).join(' ');
  if (!q) return;
  try { const r = await api.search(q, 'videos'); if (tok !== token || wid !== id) return; related = r.videos.filter(x => x.id !== id).slice(0, 24); const rel = $('#wrel'); if (rel) rel.innerHTML = `<h2>${t('related')}</h2><div class="rlist">${related.map(card).join('')}</div>`; if (related[0]) api.prefetch(`/search?q=${encodeURIComponent((related[0].title || '').split(/\s+/).slice(0, 6).join(' '))}&filter=videos`); } catch {}
}

// ----- shorts
async function vShorts(tok) {
  view.innerHTML = `<div class="pager" id="pager"><div class="msg">${t('loading')}</div></div>`;
  let list = [];
  try {
    const trend = await api.trending(defRegion()).catch(() => []);
    const ids = [...new Set([...subs().map(x => x.id).slice(0, 4), ...trend.map(v => v.channelId).filter(Boolean)])].slice(0, 7);
    const lists = await Promise.all(ids.map(api.channelShorts));
    const pool = lists.flat().filter((v, i, ar) => ar.findIndex(x => x.id === v.id) === i);
    for (let i = pool.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [pool[i], pool[k]] = [pool[k], pool[i]]; }
    list = pool.length ? pool : trend.filter(v => v.dur > 0 && v.dur <= 60);
  } catch {}
  if (tok !== token) return;
  const pager = $('#pager');
  if (!list.length) { pager.innerHTML = ''; pager.append(errBox(() => vShorts(token = ++token))); return; }
  pager.innerHTML = list.slice(0, 30).map(v => { seen.set(v.id, v); return `<section class="slide" data-id="${v.id}"><img class="poster" src="${api.thumb(v.id, 'hqdefault')}" alt=""><div class="sp"></div><div class="scap"><b>${esc(v.channel)}</b><span>${esc(v.title)}</span></div><button class="unmute" hidden>&#128263;</button></section>`; }).join('');
  let cur = null, curP = null;
  const activate = async s => {
    if (cur === s) return; if (curP) { try { curP.destroy(); } catch {} curP = null; } if (cur) cur.querySelector('.sp').innerHTML = '';
    cur = s; const host = document.createElement('div'); s.querySelector('.sp').append(host); const myTok = tok;
    const p = await createPlayer(host, s.dataset.id, { mute: true, short: true, onEnded: p => { p.seekTo(0); p.playVideo(); } }).catch(() => null);
    if (!p) return; if (cur !== s || myTok !== token) { try { p.destroy(); } catch {} return; }
    curP = p; const ub = s.querySelector('.unmute'); ub.hidden = false; ub.onclick = () => { p.unMute(); p.setVolume(100); ub.hidden = true; };
  };
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting && e.intersectionRatio > .7) activate(e.target); }), { root: pager, threshold: [.7] });
  pager.querySelectorAll('.slide').forEach(s => io.observe(s));
  cleanup = () => { io.disconnect(); try { curP && curP.destroy(); } catch {} };
}

// ----- settings
function vSettings() {
  const inst = store.get('instance', ''), region = defRegion();
  view.innerHTML = `<div class="settings"><h2>${t('settings')}</h2>
  <label>${t('language')}<select id="sl">${Object.entries(LANGS).map(([k, n]) => `<option value="${k}" ${k === lang() ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
  <label>${t('region')}<select id="sr">${Object.entries(REGIONS).map(([k, n]) => `<option value="${k}" ${k === region ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
  <label>${t('instance')}<input id="si" type="url" value="${esc(inst)}" placeholder="${esc(api.DEFAULT_INSTANCES[0])}" dir="ltr"><small>${t('instanceHint')}</small></label>
  <div class="row"><button class="btn" id="ss">${t('save')}</button><button class="btn" id="inst" hidden>${t('install')}</button></div>
  <h2>${t('iosTitle')}</h2><ol>${t('ios').map(x => `<li>${esc(x)}</li>`).join('')}</ol>
  <h2>${t('desktopTitle')}</h2><p>${t('desktop')}</p>
  <h2>${t('limits')}</h2><ul>${t('lim').map(x => `<li>${esc(x)}</li>`).join('')}</ul>
  <div class="row"><button class="btn" id="ex">${t('export')}</button><label class="btn">${t('import')}<input id="im" type="file" accept="application/json" hidden></label><button class="btn danger" id="rs">${t('reset')}</button></div>
  <p class="muted">TubeX Web 1.0</p></div>`;
  $('#ss').onclick = () => { store.set('lang', $('#sl').value); store.set('region', $('#sr').value); store.set('instance', $('#si').value.trim()); applyLang(); renderNav('settings'); vSettings(); toast(t('saved')); };
  if (deferredPrompt) { const b = $('#inst'); b.hidden = false; b.onclick = async () => { deferredPrompt.prompt(); deferredPrompt = null; b.hidden = true; }; }
  $('#ex').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ subs: subs() }, null, 1)], { type: 'application/json' })); a.download = 'tubex-subscriptions.json'; a.click(); };
  $('#im').onchange = async e => { try { const d = JSON.parse(await e.target.files[0].text()); if (Array.isArray(d.subs)) { store.set('subs', d.subs.filter(s => s && s.id)); toast(t('saved')); } } catch {} };
  $('#rs').onclick = () => { if (confirm(t('confirmReset'))) { store.clearAll(); location.hash = '#/'; location.reload(); } };
}

// ---------- router
const ROUTES = [[/^\/watch\/([\w-]{6,})/, 'watch'], [/^\/search\/?(.*)$/, 'search'], [/^\/channel\/([\w-]+)/, 'channel'], [/^\/shorts/, 'shorts'], [/^\/subs/, 'subs'], [/^\/channels/, 'channels'], [/^\/settings/, 'settings']];
async function route() {
  scrollPos[currentKey] = lastY;
  const path = location.hash.replace(/^#/, '') || '/'; const tok = ++token;
  let name = 'home', arg = '';
  for (const [re, n] of ROUTES) { const m = path.match(re); if (m) { name = n; arg = m[1] ? decodeURIComponent(m[1]) : ''; break; } }
  if (!(name === 'watch' && wp)) { if (cleanup) { cleanup(); cleanup = null; } }
  document.body.classList.toggle('shorts-mode', name === 'shorts');
  renderNav(name === 'channel' ? 'channels' : name === 'watch' ? 'home' : name);
  if (name !== 'search' && name !== 'watch') document.title = 'TubeX';
  const run = { home: () => vHome(tok), search: () => vSearch(arg, tok), watch: () => vWatch(arg, tok), channel: () => vChannel(arg, tok), shorts: () => vShorts(tok), subs: () => vSubs(tok), channels: vChannels, settings: vSettings }[name];
  currentKey = path; await run();
  if (tok === token) { const y = scrollPos[path]; if (name !== 'watch' && name !== 'shorts') scrollTo(0, y || 0); else scrollTo(0, 0); view.focus({ preventScroll: true }); }
}
let deferredPrompt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; });
addEventListener('hashchange', route);
addEventListener('offline', () => toast(t('offline')));

// ---------- search box + suggestions
const q = $('#q'); let st;
$('#searchForm').onsubmit = e => { e.preventDefault(); const v = q.value.trim(); if (v) { q.blur(); location.hash = '#/search/' + encodeURIComponent(v); } };
q.addEventListener('focus', () => { if (!location.hash.startsWith('#/search')) {} });
q.addEventListener('input', () => { clearTimeout(st); const v = q.value.trim(); if (v.length < 2) return; st = setTimeout(async () => { try { const s = await api.suggest(v); $('#sugg').innerHTML = s.slice(0, 8).map(x => `<option value="${esc(x)}">`).join(''); } catch {} }, 200); });
addEventListener('keydown', e => { if (e.key === '/' && document.activeElement !== q && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); q.focus(); } });

applyLang(); route(); showIosInstallHint();
if ('serviceWorker' in navigator && location.protocol !== 'file:') addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
window.__tubex = { api, seen, playerState: () => (wp && wp.getPlayerState ? wp.getPlayerState() : null) };
