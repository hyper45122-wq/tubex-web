// Official YouTube IFrame Player API (supported embed). One player per view; reused across video->video changes.
import { lang } from './i18n.js';
let apiP;
export function loadApi() {
  if (window.YT && window.YT.Player) return Promise.resolve();
  if (apiP) return apiP;
  apiP = new Promise((res, rej) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { prev && prev(); res(); };
    const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.onerror = () => { apiP = null; rej(new Error('yt api')); };
    document.head.appendChild(s);
  });
  return apiP;
}
export async function createPlayer(el, id, { onEnded, onReady, onState, mute = false, short = false } = {}) {
  await loadApi();
  return new Promise(resolve => {
    const p = new window.YT.Player(el, {
      host: 'https://www.youtube-nocookie.com', width: '100%', height: '100%', videoId: id,
      playerVars: { autoplay: 1, playsinline: 1, rel: 0, modestbranding: 1, hl: lang(), cc_lang_pref: lang(), mute: mute ? 1 : 0, controls: short ? 0 : 1, fs: short ? 0 : 1, iv_load_policy: 3, origin: location.origin },
      events: {
        onReady: e => { onReady && onReady(e); resolve(p); },
        onStateChange: e => { onState && onState(e.data); if (e.data === 0) onEnded && onEnded(p); },
        onError: e => onState && onState('error:' + e.data),
      },
    });
  });
}

// Experimental ad-free direct playback through the Piped instance. Resolves a player-like object, or null (caller falls back to the YouTube embed).
export async function createDirect(el, id, getStreams, { mute = false, onEnded, onState, short = false } = {}) {
  let d; try { d = await getStreams(id); } catch { return null; }
  if (!d) return null;
  const muxed = (d.videoStreams || []).filter(v => !v.videoOnly && v.url && !/odycdn|lbry/i.test(v.url + (v.quality || '')));
  muxed.sort((a, b) => (b.height || parseInt(b.quality) || 0) - (a.height || parseInt(a.quality) || 0));
  const url = d.hls || (muxed[0] && muxed[0].url); if (!url) return null;
  const v = document.createElement('video'); v.playsInline = true; v.setAttribute('playsinline', ''); v.controls = !short; v.loop = false; v.autoplay = true; v.muted = !!mute; v.preload = 'auto'; v.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;background:#000;object-fit:' + (short ? 'cover' : 'contain');
  el.append(v); v.src = url;
  const ok = await new Promise(res => { const t = setTimeout(() => res(false), short ? 4000 : 7000); v.addEventListener('playing', () => { clearTimeout(t); res(true); }, { once: true }); v.addEventListener('error', () => { clearTimeout(t); res(false); }, { once: true }); v.play().catch(() => {}); });
  if (!ok) { v.removeAttribute('src'); v.load(); v.remove(); return null; }
  v.addEventListener('ended', () => onEnded && onEnded()); v.addEventListener('error', () => onState && onState('error'));
  return { direct: true, el: v, destroy() { try { v.pause(); v.removeAttribute('src'); v.load(); v.remove(); } catch {} }, unMute() { v.muted = false; }, setVolume(x) { v.volume = x / 100; }, playVideo() { v.play().catch(() => {}); }, pauseVideo() { v.pause(); }, getPlayerState() { return v.paused ? 2 : 1; }, getDuration() { return v.duration || 0; }, getCurrentTime() { return v.currentTime || 0; }, seekTo(t) { v.currentTime = t; }, setSize() {} };
}
