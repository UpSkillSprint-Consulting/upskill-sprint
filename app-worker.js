// Only handle the app's launch URL. Leave lessons, APIs and sign-in flows to the browser.
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.mode !== 'navigate' ||
      request.url !== self.location.origin + '/') return;

  event.respondWith(fetch(request).catch(() => new Response(
    '<!doctype html><html lang="en"><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>UpSkill Sprint</title><main><h1>UpSkill Sprint</h1>' +
    '<p>Unable to connect. Check your internet connection and try again.</p>' +
    '<a href="/">Try again</a></main></html>',
    { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }
  )));
});
