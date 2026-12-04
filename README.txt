MAR3Y ERP — GitHub Pages PWA

DEPLOY
1. Create a new GitHub repository.
2. Upload every item in this folder, keeping the folder structure (index.html at repository root).
3. In GitHub: Settings → Pages → Deploy from a branch → main → /(root). Save.
4. Wait for the Pages URL, then open it in Chrome on Android over HTTPS.
5. In Chrome choose ⋮ → Install app (or Add to Home screen). Launch Mar3y from its new home-screen icon.

IMPORTANT
- Opening the URL in a normal browser tab still shows browser controls. Install the PWA to launch it as a standalone app without the usual Chrome toolbar.
- This remains a browser-based PWA, not a native APK.
- Data remains in this browser/device local storage unless the app's configured cloud sync is used. PWA installation does not automatically sync data across devices.
- The service worker caches the app shell for offline reopening. When publishing a new release, change CACHE_VERSION in sw.js (for example v2) to force the cache to refresh.
- Keep index.html, manifest.webmanifest, sw.js, and icons/ at the repository root.
