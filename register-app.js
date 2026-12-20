// Only browsers with install promotion need the launch worker.
if ('onbeforeinstallprompt' in window && 'serviceWorker' in navigator &&
    window.isSecureContext && window.top === window) {
  navigator.serviceWorker.register('/app-worker.js').catch(error => {
    console.warn('UpSkill Sprint service worker registration failed', error);
  });
}
