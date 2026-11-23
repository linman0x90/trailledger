/** Registers public/service-worker.js so the site and saved maps work offline. */
export function registerServiceWorker() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  // Only on the real site: a service worker on the dev server would serve stale bundles.
  if (process.env.NODE_ENV !== 'production') return;
  navigator.serviceWorker.register('/service-worker.js').catch((error) => console.warn('Service worker not registered', error));
}
