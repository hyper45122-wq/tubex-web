# TubeX Web

Dark, responsive YouTube client that runs in any modern browser and installs as a PWA (iPhone Home Screen, Android, Windows/macOS Chrome/Edge). No build step, no dependencies: plain ES modules.

## Features
Home (trending + category chips) · Search with suggestions and history · Watch page (official YouTube player, related list, autoplay-next, player reuse between videos) · Shorts pager (vertical snap, one live player) · Subscriptions feed · Channels + channel pages · Settings (He/En/Ru with RTL, region, optional custom data server, import/export subscriptions) · offline app shell + thumbnail cache.

## Run locally
```
node serve.mjs 8080        # http://localhost:8080  (LAN: http://192.168.1.76:8080)
node tests/e2e.mjs         # Playwright (Edge) mobile+desktop tests, screenshots in tests/shots
```
Service workers and "Install" need HTTPS (localhost counts as secure). On a phone over plain LAN http the site works, but PWA install/offline need the HTTPS deployment below.

## Deploy with HTTPS (static hosting)
Upload this folder as-is (exclude `tests/`, `serve.mjs`). Configs included:
- **Vercel**: `vercel.json` (headers, no-cache sw.js). `vercel --prod` from this folder.
- **Netlify**: `netlify.toml`. Drag-drop the folder or `netlify deploy --prod`.
- **Cloudflare Pages / GitHub Pages**: publish the folder; start_url/scope are relative so a sub-path (e.g. /TubeX-Web/) works.
Nothing has been published from this machine; deploying is your decision.

## Install
**iPhone / iPad (Safari 16.4+):** open the HTTPS URL in Safari → Share → *Add to Home Screen* → Add. It opens full-screen (apple-mobile-web-app-capable, apple-touch-icon 180px).
**Android:** Chrome menu → *Install app*. **Windows/macOS/Linux:** Chrome/Edge address-bar install icon, or menu → *Install TubeX*.

## How data and playback work
- Video listing/search/channels use a Piped-compatible API (default `https://api.piped.private.coffee`, configurable in Settings). Browsers cannot call YouTube's private APIs (CORS), so a public instance is required; public instances can be slow or go offline. Self-hosting Piped and entering its URL in Settings is the reliable option.
- Playback uses the official **YouTube IFrame Player** (youtube-nocookie). Consequences: YouTube ads can appear, some videos disallow embedding, quality/captions follow the YouTube player menu.

## Limitations (verify on device)
- **iPhone background playback is NOT supported**: audio stops on screen lock / leaving the app (iOS + embed restriction). Picture-in-Picture depends on iOS/Safari and the embed; untested.
- iOS blocks autoplay with sound: Shorts start muted (unmute button), the watch page may need one tap on play.
- Subscriptions live in localStorage on that device (export/import JSON to move them). No account sign-in, no comments, no likes.
- Shorts come from the Shorts tabs of your subscribed channels plus channels from trending; it is not YouTube's personalised Shorts feed.
- Not yet tested on a real iPhone (see PWA checklist in the report).

## iPhone Home Screen web app (update 2026-12-22)
- Added: 10 `apple-touch-startup-image` splash screens (iPhone SE ... 16 Pro Max, portrait) in `splash/`, a one-time "Add to Home Screen" hint for iOS Safari (`js/install.js`, he/en/ru, dismissible), service worker v2, manifest `id`/`lang`.
- `node make-dist.mjs` builds `dist/` (only deployable files + `_headers` for Cloudflare Pages + `.nojekyll`). Vercel/Netlify configs now publish `dist`. `.github/workflows/pages.yml` is prepared for GitHub Pages (manual trigger).
- Tests: `node tests/e2e.mjs` (features) and `node tests/pwa.mjs` (manifest, icons, splash, SW, offline shell, he/en/ru, all views, iOS hint). Both pass at `/` and from `dist` under a sub-path.
- v3 (2026-12-22): Android-app look - Hebrew default, logo + search + bell header, tabs (home, subscriptions, music, history, kids), 5-item bottom bar (home, Shorts, create = open a YouTube link, subscriptions, my page with history/channels/settings), local watch history.
- iPhone steps: open the HTTPS URL in Safari -> Share -> Add to Home Screen -> Add.
