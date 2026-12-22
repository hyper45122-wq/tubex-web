// Data layer: Piped-compatible API with instance failover, in-flight de-duplication and
// stale-while-revalidate caching. Playback is NOT done here (official YouTube IFrame player).
import { store } from './store.js';

export const DEFAULT_INSTANCES = ['https://api.piped.private.coffee'];
const TTL = 5 * 60 * 1000;
const mem = new Map();      // url -> {t, data}
const inflight = new Map(); // url -> Promise
let good = 0;

export function instances() {
  const custom = (store.get('instance', '') || '').trim().replace(/\/+$/, '');
  return custom ? [custom, ...DEFAULT_INSTANCES.filter(i => i !== custom)] : DEFAULT_INSTANCES;
}

async function fetchJson(path, timeout = 9000) {
  const list = instances();
  let lastErr;
  for (let n = 0; n < list.length; n++) {
    const base = list[(good + n) % list.length];
    const ctl = new AbortController();
    const to = setTimeout(() => ctl.abort(), timeout);
    try {
      const r = await fetch(base + path, { signal: ctl.signal });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const d = await r.json();
      if (d && d.error && !Array.isArray(d)) throw new Error(d.message || d.error);
      good = (good + n) % list.length;
      return d;
    } catch (e) { lastErr = e; } finally { clearTimeout(to); }
  }
  throw lastErr || new Error('network');
}

// get(path, {fresh}) -> data. Returns cached value immediately when fresh enough; de-dupes parallel calls.
export function get(path, opts = {}) {
  const hit = mem.get(path);
  if (hit && !opts.fresh && Date.now() - hit.t < TTL) return Promise.resolve(hit.data);
  if (inflight.has(path)) return inflight.get(path);
  const p = fetchJson(path).then(d => { mem.set(path, { t: Date.now(), data: d }); try { sessionStorage.setItem('c:' + path, JSON.stringify({ t: Date.now(), d })); } catch {} return d; })
    .finally(() => inflight.delete(path));
  inflight.set(path, p);
  return p;
}
// Instant, possibly stale value (memory, then sessionStorage) for first paint.
export function peek(path) {
  const hit = mem.get(path); if (hit) return hit.data;
  try { const s = JSON.parse(sessionStorage.getItem('c:' + path)); if (s) { mem.set(path, { t: s.t, data: s.d }); return s.d; } } catch {}
  return null;
}
export function prefetch(path) { get(path).catch(() => {}); }

const idOf = u => (u || '').split('/').pop().split('?v=').pop();
export const thumb = (id, q = 'mqdefault') => `https://i.ytimg.com/vi/${id}/${q}.jpg`;

export function fmtDur(s) { s = +s; if (!s || s < 0) return ''; const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); }
export function fmtNum(n) { n = +n; if (!n || n < 0) return ''; if (n >= 1e9) return (n / 1e9).toFixed(1).replace('.0', '') + 'B'; if (n >= 1e6) return (n / 1e6).toFixed(1).replace('.0', '') + 'M'; if (n >= 1e3) return (n / 1e3).toFixed(n >= 1e4 ? 0 : 1).replace('.0', '') + 'K'; return '' + n; }

export function norm(it) {
  if (!it || (it.type && it.type !== 'stream')) return null;
  const id = idOf(it.url); if (!id || id.length < 6) return null;
  return { id, title: it.title || '', channel: it.uploaderName || '', channelId: idOf(it.uploaderUrl).startsWith('UC') ? idOf(it.uploaderUrl) : '',
    avatar: it.uploaderAvatar || '', dur: it.duration, views: it.views, ago: it.uploadedDate || '', ts: it.uploaded || 0, short: !!it.isShort };
}
export const videos = arr => (arr || []).map(norm).filter(Boolean);

export const trending = region => get(`/trending?region=${region || 'US'}`).then(videos);
export const suggest = q => get(`/suggestions?query=${encodeURIComponent(q)}`);
export async function search(q, filter = 'all') {
  const d = await get(`/search?q=${encodeURIComponent(q)}&filter=${filter}`);
  return { items: d.items || [], videos: videos(d.items), channels: (d.items || []).filter(i => i.type === 'channel').map(c => ({ id: idOf(c.url), name: c.name, avatar: c.thumbnail, subs: c.subscribers, verified: c.verified })) };
}
export const channelInfo = id => get(`/channel/${id}`);
export async function feed(ids) {
  if (!ids.length) return [];
  const out = [];
  for (let i = 0; i < ids.length; i += 25) out.push(...videos(await get(`/feed/unauthenticated?channels=${ids.slice(i, i + 25).join(',')}`)));
  return out.sort((a, b) => (b.ts || 0) - (a.ts || 0));
}
// oEmbed fallback for title/author when a video is opened from a bare link
export async function oembed(id) {
  try { const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent('https://www.youtube.com/watch?v=' + id)}`); if (r.ok) return await r.json(); } catch {}
  return null;
}

// Shorts of a channel (Piped "shorts" tab). Returns [] when the tab is unavailable.
export async function channelShorts(id) {
  try {
    const c = await channelInfo(id); const tab = (c.tabs || []).find(t => t.name === 'shorts'); if (!tab) return [];
    const r = await get(`/channels/tabs?data=${encodeURIComponent(tab.data)}`);
    return videos(r.content).map(v => ({ ...v, short: true, channel: v.channel || c.name, channelId: v.channelId || id, avatar: v.avatar || c.avatarUrl }));
  } catch { return []; }
}
