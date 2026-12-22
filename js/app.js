import { store } from './store.js';
import { t, lang, applyLang, LANGS } from './i18n.js';
import * as api from './api.js';
import { createDirect, createPlayer } from './player.js';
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
const metaH = v => [v.channel, v.views ? api.fmtNum(v.views) + ' ' + t('views') : '', v.ago].filter(Boolean).map(x => `<bdi>${esc(x)}</bdi>`).join(' • ');
function card(v) {
  seen.set(v.id, v); const fav = store.get('favs', []).includes(v.id);
  return `<a class="card" href="#/watch/${v.id}" data-id="${v.id}"><div class="th"><img loading="lazy" decoding="async" src="${api.thumb(v.id)}" alt="" width="320" height="180"><button class="heart ${fav ? 'on' : ''}" data-fav="${v.id}" aria-label="favorite"><svg viewBox="0 0 24 24" width="20" height="20"><path fill="${fav ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M12 20.5S3.5 15 3.5 8.9A4.4 4.4 0 0 1 12 7.3a4.4 4.4 0 0 1 8.5 1.6C20.5 15 12 20.5 12 20.5z"/></svg></button>${v.dur > 0 ? `<span class="dur">${api.fmtDur(v.dur)}</span>` : ''}</div>
  <div class="ci"><div class="ct"><h3>${esc(v.title)}</h3><p>${metaH(v)}</p></div><button class="kebab" data-more="${v.id}" aria-label="more"><svg viewBox="0 0 24 24" width="22" height="22"><circle cx="12" cy="5" r="2" fill="currentColor"/><circle cx="12" cy="12" r="2" fill="currentColor"/><circle cx="12" cy="19" r="2" fill="currentColor"/></svg></button></div></a>`;
}
document.addEventListener('click', e => {
  const f = e.target.closest('[data-fav]'), m = e.target.closest('[data-more]'); if (!f && !m) return; e.preventDefault(); e.stopPropagation();
  if (f) { const id = f.dataset.fav; let l = store.get('favs', []); const on = !l.includes(id); l = on ? [...l, id] : l.filter(x => x !== id); store.set('favs', l); f.classList.toggle('on', on); f.querySelector('path').setAttribute('fill', on ? 'currentColor' : 'none'); return; }
  const id = m.dataset.more, url = 'https://www.youtube.com/watch?v=' + id, v = seen.get(id) || {}; if ($('#sheet')) return;
  const d = document.createElement('div'); d.id = 'sheet'; d.innerHTML = `<div class="sh-bg"></div><div class="sh-box list"><button data-m="play">${t('open')}</button><button data-m="share">${t('share')}</button><button data-m="yt">${t('openYT')}</button></div>`; document.body.appendChild(d);
  const close = () => d.remove(); d.querySelector('.sh-bg').onclick = close;
  d.querySelector('.sh-box').onclick = ev => { const k = ev.target.closest('button')?.dataset.m; if (!k) return; close();
    if (k === 'play') location.hash = '#/watch/' + id; else if (k === 'yt') open(url, '_blank', 'noopener'); else if (navigator.share) navigator.share({ title: v.title, url }).catch(() => {}); else navigator.clipboard?.writeText(url).then(() => toast(t('copied'))); };
}, true);
const skeleton = (n = 8) => `<div class="grid">${Array.from({ length: n }, () => '<div class="card sk"><div class="th"></div><div class="ci"><span class="av"></span><div><h3></h3><p></p></div></div></div>').join('')}</div>`;
const errBox = fn => { const d = document.createElement('div'); d.className = 'msg'; d.innerHTML = `<p>${t('err')}</p><button class="btn">${t('retry')}</button>`; d.querySelector('button').onclick = fn; return d; };
const grid = list => `<div class="grid">${list.map(card).join('')}</div>`;

// ---------- nav
const ICON = {
  home: '<svg viewBox="0 0 24 24" width="25" height="25"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M4 11l8-7 8 7v9H4z"/></svg>',
  shorts: '<svg viewBox="0 0 24 24" width="25" height="25"><rect x="5" y="3" width="14" height="18" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10 8.5v7l5.5-3.5z" fill="currentColor"/></svg>',
  create: '<svg viewBox="0 0 24 24" width="34" height="34"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 7v10M7 12h10" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  subs: '<svg viewBox="0 0 24 24" width="25" height="25"><path d="M6 4h12M4 8h16" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><rect x="3.5" y="11" width="17" height="9.5" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10.5 13.5v4.5l4-2.25z" fill="currentColor"/></svg>',
  me: '<svg viewBox="0 0 24 24" width="28" height="28"><circle cx="12" cy="12" r="11" fill="#c8312b"/><circle cx="12" cy="9.5" r="3.6" fill="#f3d2c0"/><path d="M5 20c1-4 4-5.5 7-5.5s6 1.5 7 5.5" fill="#f3d2c0"/></svg>',
};
const NAV = [['home', '#/'], ['shorts', '#/shorts'], ['create', '#create'], ['subs', '#/subs'], ['me', '#/me']];
function renderNav(active) {
  $('#nav').innerHTML = NAV.map(([k, h]) => `<a href="${h}" data-k="${k}" class="${active === k ? 'on' : ''}" ${active === k ? 'aria-current="page"' : ''}><span class="ni" aria-hidden="true">${ICON[k]}</span><span>${t(k)}</span></a>`).join('');
  document.body.dataset.route = active;
}
$('#nav').addEventListener('click', e => { const a = e.target.closest('a[data-k="create"]'); if (a) { e.preventDefault(); openCreate(); } });
function openCreate() {
  if ($('#sheet')) return; const d = document.createElement('div'); d.id = 'sheet';
  d.innerHTML = `<div class="sh-bg"></div><div class="sh-box" role="dialog" aria-label="${t('create')}"><b>${t('openLink')}</b><form><input type="url" dir="ltr" placeholder="https://youtu.be/..." aria-label="${t('pasteLink')}"><button class="btn" type="submit">${t('open')}</button></form><small>${t('pasteLink')}</small></div>`;
  document.body.appendChild(d); const inp = d.querySelector('input'); inp.focus();
  const close = () => d.remove(); d.querySelector('.sh-bg').onclick = close;
  d.querySelector('form').onsubmit = e => { e.preventDefault(); const m = inp.value.match(/(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([\w-]{11})/) || inp.value.trim().match(/^([\w-]{11})$/); if (m) { close(); location.hash = '#/watch/' + m[1]; } else toast(t('badLink')); };
}
function pushHistory(id) {
  const x = seen.get(id); if (!x || !x.title) return;
  const h = store.get('watched', []).filter(v => v.id !== id); h.unshift({ id, title: x.title, channel: x.channel, avatar: x.avatar, channelId: x.channelId, dur: x.dur, views: x.views, ago: x.ago });
  store.set('watched', h.slice(0, 60));
}

// ---------- views
async function vHome(tok) {
  const region = defRegion(), chip = store.get('tab', 'home');
  const chips = ['home', 'subs', 'music', 'history', 'kids'];
  view.innerHTML = `<div class="chips" role="tablist">${chips.map(c => `<button class="chip ${c === chip ? 'on' : ''}" data-c="${c}">${t(c)}</button>`).join('')}</div>${chip === 'home' ? `<h2 class="sect">${t('featured')}</h2>` : ''}<div id="feed">${skeleton()}</div>`;
  view.querySelector('.chips').onclick = e => { const b = e.target.closest('.chip'); if (b) { store.set('tab', b.dataset.c); vHome(token = ++token); } };
  const feed = $('#feed'), setList = l => { if (tok === token) feed.innerHTML = l.length ? grid(l) : `<div class="msg">${t('noresults')}</div>`; };
  if (chip === 'history') { const h = store.get('watched', []); feed.innerHTML = h.length ? grid(h) : `<div class="msg">${t('nohist')}</div>`; return; }
  if (chip === 'subs') {
    const s = subs(); if (!s.length) { feed.innerHTML = `<div class="msg">${t('nosubs')}</div>`; return; }
    try { setList(await api.feed(s.map(x => x.id))); } catch { if (tok === token) { feed.innerHTML = ''; feed.append(errBox(() => vHome(token = ++token))); } } return;
  }
  const path = chip === 'home' ? `/trending?region=${region}` : `/search?q=${encodeURIComponent(chip === 'kids' ? ({ he: 'סרטונים לילדים', ru: 'мультики для детей' }[lang()] || 'kids videos') : t('music'))}&filter=videos`;
  const to = path.startsWith('/trending') ? api.videos : d => api.videos(d.items);
  const paint = d => { if (tok !== token) return; setList(to(d)); };
  const c = api.peek(path); if (c) paint(c);
  try { paint(await api.get(path)); } catch { if (!c && tok === token) { feed.innerHTML = ''; feed.append(errBox(() => vHome(token = ++token))); } }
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
const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
async function vWatch(id, tok) {
  if (wp && !wp.direct && document.querySelector('.watch .pw') && wid) { wid = id; wp.loadVideoById(id); fillWatch(id, tok); return; } // reuse player: fast video->video
  view.innerHTML = `<div class="watch"><div class="wmain"><div class="pw"><div id="wslot"></div><button class="unmute" id="wun" hidden>&#128263;</button></div><div id="winfo"></div></div><aside id="wrel"><h2>${t('related')}</h2>${skeleton(5)}</aside></div>`;
  wid = id; fillWatch(id, tok);
  const startPlayer = async () => { const opts = { mute: IOS, onEnded: () => { if (store.get('autoplay', true) && related[0]) location.hash = '#/watch/' + related[0].id; } }; if (store.get('direct', true)) { const dp = await createDirect($('#wslot'), id, i => api.get('/streams/' + i), opts).catch(() => null); if (dp) return dp; } return createPlayer($('#wslot'), id, { mute: IOS, onEnded: opts.onEnded, onReady: () => {} }); };
  startPlayer()
    .then(p => { if (document.querySelector('.watch .pw')) { wp = p; const u = $('#wun'); if (IOS && u) { u.hidden = false; u.onclick = () => { try { p.unMute(); p.setVolume(100); p.playVideo(); } catch {} u.hidden = true; }; } } else p.destroy(); }).catch(() => { $('.pw').innerHTML = `<div class="msg">${t('err')}</div>`; });
  cleanup = () => { try { wp && wp.destroy(); } catch {} wp = null; wid = ''; };
}
async function fillWatch(id, tok) {
  let v = seen.get(id); document.title = (v ? v.title + ' - ' : '') + 'TubeX';
  const info = () => { const x = seen.get(id) || {}; const sub = x.channelId && isSub(x.channelId);
    $('#winfo').innerHTML = `<h1>${esc(x.title || '')}</h1><p class="muted wmeta">${esc(meta(x))}</p>
    <div class="wrow">${x.channelId ? `<a class="wch" href="#/channel/${x.channelId}">${x.avatar ? `<img class="av" src="${esc(x.avatar)}" alt="" width="40" height="40">` : `<span class="cav">${esc((x.channel || '?').slice(0, 1).toUpperCase())}</span>`}<b>${esc(x.channel)}</b></a>` : `<span class="wch"><span class="cav">${esc((x.channel || '?').slice(0, 1).toUpperCase())}</span><b>${esc(x.channel || '')}</b></span>`}
    ${x.channelId ? `<button class="spill2 ${sub ? 'on' : ''}" id="sb">${sub ? t('subscribed') : t('subscribe')}</button>` : ''}</div>
    <div class="wact"><button class="wchip" id="lk"><svg viewBox="0 0 24 24" width="20" height="20"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" d="M7 11v9H4v-9zM7 11l4-8c1.5 0 2.5 1.2 2.2 2.7L12.6 9H19a2 2 0 0 1 2 2.3l-1.2 6.5A2.5 2.5 0 0 1 17.4 20H7"/></svg></button><button class="wchip" id="shr">${t('share')}</button><a class="wchip" target="_blank" rel="noopener" href="https://www.youtube.com/watch?v=${id}">${t('openYT')}</a></div>
    <label class="chk sw"><input type="checkbox" id="ap" ${store.get('autoplay', true) ? 'checked' : ''}> <span>${t('autoplay')}</span></label>`;
    { const lk = $('#lk'), L = () => store.get('likes', []); lk.classList.toggle('on', L().includes(id)); lk.onclick = () => { const l = L().includes(id) ? L().filter(z => z !== id) : [...L(), id]; store.set('likes', l); lk.classList.toggle('on', l.includes(id)); }; }
    const sb = $('#sb'); if (sb) sb.onclick = e => { const on = toggleSub({ id: x.channelId, name: x.channel, avatar: x.avatar }); e.target.textContent = on ? t('subscribed') : t('subscribe'); e.target.classList.toggle('on', on); };
    $('#shr').onclick = async () => { const u = 'https://www.youtube.com/watch?v=' + id; try { if (navigator.share) await navigator.share({ title: x.title, url: u }); else { await navigator.clipboard.writeText(u); toast(t('copied')); } } catch {} };
    $('#ap').onchange = e => store.set('autoplay', e.target.checked);
    pushHistory(id);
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
  let cur = null, curP = null;
  const I = {
    like: '<svg viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" d="M7 11v9H4v-9zM7 11l4-8c1.5 0 2.5 1.2 2.2 2.7L12.6 9H19a2 2 0 0 1 2 2.3l-1.2 6.5A2.5 2.5 0 0 1 17.4 20H7"/></svg>',
    chat: '<svg viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" d="M4 4h16v12H8l-4 4z"/></svg>',
    list: '<svg viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="M4 7h12M4 12h12M4 17h8M18 14v6M15 17h6"/></svg>',
    share: '<svg viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" d="M20 4L3 11l6 2 2 6zM9 13l11-9"/></svg>',
    dots: '<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="2" fill="currentColor"/><circle cx="12" cy="12" r="2" fill="currentColor"/><circle cx="19" cy="12" r="2" fill="currentColor"/></svg>',
    search: '<svg viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M10.5 18a7.5 7.5 0 1 1 0-15 7.5 7.5 0 0 1 0 15zM16 16l5 5"/></svg>',
    star: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 2l2.9 6.6 7.1.6-5.4 4.7 1.6 7L12 17.3 5.8 20.9l1.6-7L2 9.2l7.1-.6z"/></svg>',
    back: '<svg viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M5 12h14M13 6l6 6-6 6"/></svg>',
  };
  const liked = id => store.get('likes', []).includes(id);
  pager.innerHTML = list.slice(0, 30).map(v => { seen.set(v.id, v); return `<section class="slide" data-id="${v.id}"><img class="poster" src="${api.thumb(v.id, 'hqdefault')}" alt=""><div class="sp"></div><div class="tap"></div>
    <div class="sov" dir="ltr">
      <div class="scol"><button class="sb-like ${liked(v.id) ? 'on' : ''}" data-a="like" aria-label="like">${I.like}</button><button data-a="chat" aria-label="comments">${I.chat}</button><button data-a="list" aria-label="playlist">${I.list}</button><button data-a="share" aria-label="share">${I.share}<small>${t('share')}</small></button></div>
      <div class="stop"><button data-a="menu" aria-label="menu">${I.dots}</button><button data-a="search" aria-label="search">${I.search}</button><button data-a="star" aria-label="subscribe" class="${v.channelId && isSub(v.channelId) ? 'on' : ''}">${I.star}</button></div>
      <button class="sback" data-a="back" aria-label="back">${I.back}</button>
      <div class="scap2"><div class="crow"><button class="spill ${v.channelId && isSub(v.channelId) ? 'on' : ''}" data-a="sub">${v.channelId && isSub(v.channelId) ? t('subscribed') : t('subscribe')}</button><b>@${esc(v.channel)}</b><span class="cav">${esc((v.channel || '?').slice(0, 1).toUpperCase())}</span></div><p>${esc(v.title)}</p></div>
      <div class="sprog"><i></i></div>
    </div><button class="unmute" hidden>&#128263;</button></section>`; }).join('');
  const act = (sl, a) => {
    const id = sl.dataset.id, v = seen.get(id) || {}, url = 'https://www.youtube.com/shorts/' + id;
    if (a === 'like') { let l = store.get('likes', []); l = l.includes(id) ? l.filter(x => x !== id) : [...l, id]; store.set('likes', l); sl.querySelector('.sb-like').classList.toggle('on', l.includes(id)); }
    else if (a === 'chat' || a === 'list') { toast(t('openYT')); open(url, '_blank', 'noopener'); }
    else if (a === 'share') { if (navigator.share) navigator.share({ title: v.title, url }).catch(() => {}); else navigator.clipboard?.writeText(url).then(() => toast(t('copied'))); }
    else if (a === 'search') { document.body.classList.add('searching'); q.focus(); }
    else if (a === 'back') location.hash = '#/';
    else if (a === 'sub' || a === 'star') { if (!v.channelId) { toast(t('openYT')); return; } const on = toggleSub({ id: v.channelId, name: v.channel, avatar: v.avatar }); const p = sl.querySelector('.spill'); p.textContent = on ? t('subscribed') : t('subscribe'); p.classList.toggle('on', on); sl.querySelector('[data-a=star]').classList.toggle('on', on); }
    else if (a === 'menu') openMenu(sl, url, v);
  };
  const openMenu = (sl, url, v) => {
    if ($('#sheet')) return; const d = document.createElement('div'); d.id = 'sheet';
    d.innerHTML = `<div class="sh-bg"></div><div class="sh-box list"><button data-m="yt">${t('openYT')}</button><button data-m="copy">${t('share')}</button><button data-m="clean">${t('cleanScreen')}</button></div>`;
    document.body.appendChild(d); const close = () => d.remove(); d.querySelector('.sh-bg').onclick = close;
    d.querySelector('.sh-box').onclick = e => { const m = e.target.closest('button')?.dataset.m; if (!m) return; close();
      if (m === 'yt') open(url, '_blank', 'noopener'); else if (m === 'copy') navigator.clipboard?.writeText(url).then(() => toast(t('copied'))); else sl.classList.add('clean'); };
  };
  pager.addEventListener('click', e => { const sl = e.target.closest('.slide'); if (!sl) return; const b = e.target.closest('button[data-a]'); if (b) { act(sl, b.dataset.a); return; }
    if (sl.classList.contains('clean') && e.target.closest('.tap')) { sl.classList.remove('clean'); return; }
    if (e.target.closest('.tap') && curP && cur === sl) { try { curP.getPlayerState() === 1 ? curP.pauseVideo() : curP.playVideo(); sl.classList.toggle('paused', curP.getPlayerState() !== 1); } catch {} } });
  const sl_prog = (s, p) => { const bar = s.querySelector('.sprog i'); clearInterval(sl_prog.t); sl_prog.t = setInterval(() => { try { const d = p.getDuration(); if (d > 0) bar.style.width = (100 * p.getCurrentTime() / d) + '%'; } catch {} }, 250); };
  const activate = async s => {
    if (cur === s) return; if (curP) { try { curP.destroy(); } catch {} curP = null; } if (cur) cur.querySelector('.sp').innerHTML = '';
    cur = s; const host = document.createElement('div'); s.querySelector('.sp').append(host); const myTok = tok;
    let p = null; if (store.get('direct', true)) p = await createDirect(host, s.dataset.id, i => api.get('/streams/' + i), { mute: true, short: true, onEnded: () => { try { p.seekTo(0); p.playVideo(); } catch {} } }).catch(() => null);
    if (!p) p = await createPlayer(host, s.dataset.id, { mute: true, short: true, onEnded: p => { p.seekTo(0); p.playVideo(); } }).catch(() => null);
    if (!p) return; if (cur !== s || myTok !== token) { try { p.destroy(); } catch {} return; }
    curP = p; const fit = () => { try { const b = s.querySelector('.sp').getBoundingClientRect(); p.setSize(Math.round(b.width), Math.round(b.height)); } catch {} }; fit(); setTimeout(fit, 600); setTimeout(fit, 1800); sl_prog(s, p); const ub = s.querySelector('.unmute'); ub.hidden = false; ub.onclick = () => { p.unMute(); p.setVolume(100); ub.hidden = true; };
  };
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting && e.intersectionRatio > .7) activate(e.target); }), { root: pager, threshold: [.7] });
  pager.querySelectorAll('.slide').forEach(s => io.observe(s));
  cleanup = () => { io.disconnect(); clearInterval(sl_prog.t); try { curP && curP.destroy(); } catch {} };
}

// ----- my page
function vMe() {
  const row = (h, ic, label) => `<a class="mrow" href="${h}"><span class="mi">${ic}</span><span>${label}</span><span class="chev" aria-hidden="true">&#8249;</span></a>`;
  view.innerHTML = `<div class="me"><div class="mehead"><span class="meav">${ICON.me}</span><div><h1>${t('me')}</h1><small>${subs().length} ${t('subs')}</small></div></div>
  ${row('#/history', '&#8635;', t('history'))}${row('#/subs', '&#9733;', t('subs'))}${row('#/channels', '&#9786;', t('yourChannels'))}${row('#/settings', '&#9881;', t('settings'))}</div>`;
}
function vHistory() { const h = store.get('watched', []); view.innerHTML = `<h2>${t('history')}</h2>` + (h.length ? grid(h) : `<div class="msg">${t('nohist')}</div>`); }

// ----- settings
function vSettings() {
  const inst = store.get('instance', ''), region = defRegion();
  view.innerHTML = `<div class="settings"><h2>${t('settings')}</h2>
  <label>${t('language')}<select id="sl">${Object.entries(LANGS).map(([k, n]) => `<option value="${k}" ${k === lang() ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
  <label>${t('region')}<select id="sr">${Object.entries(REGIONS).map(([k, n]) => `<option value="${k}" ${k === region ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
  <label>${t('instance')}<input id="si" type="url" value="${esc(inst)}" placeholder="${esc(api.DEFAULT_INSTANCES[0])}" dir="ltr"><small>${t('instanceHint')}</small></label>
  <label class="chk sw"><input type="checkbox" id="dp" ${store.get('direct', true) ? 'checked' : ''}> <span>${t('direct')}</span></label>
  <div class="row"><button class="btn" id="ss">${t('save')}</button><button class="btn" id="inst" hidden>${t('install')}</button></div>
  <h2>${t('iosTitle')}</h2><ol>${t('ios').map(x => `<li>${esc(x)}</li>`).join('')}</ol>
  <h2>${t('desktopTitle')}</h2><p>${t('desktop')}</p>
  <h2>${t('limits')}</h2><ul>${t('lim').map(x => `<li>${esc(x)}</li>`).join('')}</ul>
  <div class="row"><button class="btn" id="ex">${t('export')}</button><label class="btn">${t('import')}<input id="im" type="file" accept="application/json" hidden></label><button class="btn danger" id="rs">${t('reset')}</button></div>
  <p class="muted">TubeX Web 1.0</p></div>`;
  $('#dp').onchange = e => store.set('direct', e.target.checked);
  $('#ss').onclick = () => { store.set('lang', $('#sl').value); store.set('region', $('#sr').value); store.set('instance', $('#si').value.trim()); applyLang(); renderNav('me'); vSettings(); toast(t('saved')); };
  if (deferredPrompt) { const b = $('#inst'); b.hidden = false; b.onclick = async () => { deferredPrompt.prompt(); deferredPrompt = null; b.hidden = true; }; }
  $('#ex').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ subs: subs() }, null, 1)], { type: 'application/json' })); a.download = 'tubex-subscriptions.json'; a.click(); };
  $('#im').onchange = async e => { try { const d = JSON.parse(await e.target.files[0].text()); if (Array.isArray(d.subs)) { store.set('subs', d.subs.filter(s => s && s.id)); toast(t('saved')); } } catch {} };
  $('#rs').onclick = () => { if (confirm(t('confirmReset'))) { store.clearAll(); location.hash = '#/'; location.reload(); } };
}

// ---------- router
const ROUTES = [[/^\/watch\/([\w-]{6,})/, 'watch'], [/^\/search\/?(.*)$/, 'search'], [/^\/channel\/([\w-]+)/, 'channel'], [/^\/shorts/, 'shorts'], [/^\/subs/, 'subs'], [/^\/me/, 'me'], [/^\/history/, 'history'], [/^\/channels/, 'channels'], [/^\/settings/, 'settings']];
async function route() {
  scrollPos[currentKey] = lastY;
  const path = location.hash.replace(/^#/, '') || '/'; const tok = ++token;
  let name = 'home', arg = '';
  for (const [re, n] of ROUTES) { const m = path.match(re); if (m) { name = n; arg = m[1] ? decodeURIComponent(m[1]) : ''; break; } }
  if (!(name === 'watch' && wp)) { if (cleanup) { cleanup(); cleanup = null; } }
  document.body.classList.toggle('shorts-mode', name === 'shorts');
  renderNav({ channel: 'subs', channels: 'me', settings: 'me', history: 'me', watch: 'home', search: 'home' }[name] || name);
  if (name !== 'search' && name !== 'watch') document.title = 'TubeX';
  const run = { home: () => vHome(tok), search: () => vSearch(arg, tok), watch: () => vWatch(arg, tok), channel: () => vChannel(arg, tok), shorts: () => vShorts(tok), subs: () => vSubs(tok), channels: vChannels, settings: vSettings, me: vMe, history: vHistory }[name];
  currentKey = path; await run();
  if (tok === token) { const y = scrollPos[path]; if (name !== 'watch' && name !== 'shorts') scrollTo(0, y || 0); else scrollTo(0, 0); view.focus({ preventScroll: true }); }
}
let deferredPrompt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; });
addEventListener('hashchange', route);
addEventListener('offline', () => toast(t('offline')));

// ---------- search box + suggestions
const q = $('#q'); let st;
const closeSearch = () => document.body.classList.remove('searching');
$('#btnSearch').onclick = () => { document.body.classList.add('searching'); q.focus(); };
$('#btnBack').onclick = closeSearch; q.addEventListener('keydown', e => { if (e.key === 'Escape') closeSearch(); });
$('#btnBell').onclick = () => toast(t('nonotif'));
$('#searchForm').onsubmit = e => { e.preventDefault(); const v = q.value.trim(); if (v) { q.blur(); closeSearch(); location.hash = '#/search/' + encodeURIComponent(v); } };
q.addEventListener('focus', () => { if (!location.hash.startsWith('#/search')) {} });
q.addEventListener('input', () => { clearTimeout(st); const v = q.value.trim(); if (v.length < 2) return; st = setTimeout(async () => { try { const s = await api.suggest(v); $('#sugg').innerHTML = s.slice(0, 8).map(x => `<option value="${esc(x)}">`).join(''); } catch {} }, 200); });
addEventListener('keydown', e => { if (e.key === '/' && document.activeElement !== q && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); q.focus(); } });

applyLang(); route(); showIosInstallHint();
if ('serviceWorker' in navigator && location.protocol !== 'file:') addEventListener('load', () => { const had = !!navigator.serviceWorker.controller; navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => r.update()).catch(() => {}); if (had) { let done = false; navigator.serviceWorker.addEventListener('controllerchange', () => { if (!done) { done = true; location.reload(); } }); } });
window.__tubex = { api, seen, playerState: () => (wp && wp.getPlayerState ? wp.getPlayerState() : null) };
