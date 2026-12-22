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
