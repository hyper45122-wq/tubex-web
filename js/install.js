// "Add to Home Screen" hint for iPhone/iPad Safari (iOS has no install prompt API). Shown once, dismissible.
import { store } from './store.js';
import { lang } from './i18n.js';
const TXT = {
  en: { title: 'Install TubeX on your iPhone', steps: ['Tap the Share button', 'Choose "Add to Home Screen"', 'Tap "Add"'], close: 'Close', safari: 'Open this page in Safari to install.' },
  he: { title: 'התקנת TubeX באייפון', steps: ['לחץ על כפתור השיתוף', 'בחר "הוסף למסך הבית"', 'לחץ "הוסף"'], close: 'סגור', safari: 'פתח את הדף ב-Safari כדי להתקין.' },
  ru: { title: 'Установка TubeX на iPhone', steps: ['Нажмите кнопку «Поделиться»', 'Выберите «На экран Домой»', 'Нажмите «Добавить»'], close: 'Закрыть', safari: 'Откройте страницу в Safari, чтобы установить.' },
};
export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isStandalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const SHARE = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M12 3v12M8 7l4-4 4 4M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg>';
export function showIosInstallHint() {
  if (!isIOS() || isStandalone() || store.get('iosHintDismissed')) return;
  setTimeout(() => {
    if (document.getElementById('iosHint')) return;
    const x = TXT[lang()] || TXT.en, el = document.createElement('div');
    el.id = 'iosHint'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', x.title);
    el.innerHTML = `<button class="x" aria-label="${x.close}">&times;</button><b>${x.title}</b><ol>${x.steps.map((s, i) => `<li>${i === 0 ? SHARE + ' ' : ''}${s}</li>`).join('')}</ol><div class="arrow" aria-hidden="true">&#9660;</div>`;
    el.querySelector('.x').onclick = () => { store.set('iosHintDismissed', 1); el.remove(); };
    document.body.appendChild(el);
  }, 2500);
}
