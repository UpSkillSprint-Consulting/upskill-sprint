/* Administrator-only development entry. Server-confirmed role; fail closed.
   Public static assets are not a security boundary. Future protected APIs
   must independently enforce administrator authorization. */
(function () {
  'use strict';
  var status = document.getElementById('pyplot-access-status');
  var member = document.getElementById('pyplot-member');
  var started = Date.now(), revision = 0, timer;
  function hide(message) {
    member.hidden = true;
    status.hidden = false;
    status.textContent = message;
  }
  function unavailable() {
    revision++;
    clearTimeout(timer);
    hide('Account verification is unavailable. Please reload or sign in again.');
  }
  function init() {
    var auth = window.UpskillAuth;
    if (!auth || typeof auth.onChange !== 'function') {
      if (Date.now() - started < 8000) return setTimeout(init, 50);
      return unavailable();
    }
    if (!auth.isConfigured || !auth.isConfigured()) return unavailable();
    timer = setTimeout(unavailable, 8000);
    auth.onChange(function (user) {
      clearTimeout(timer);
      var request = ++revision;
      hide('Checking administrator access…');
      if (!user) {
        location.replace('/sign-in.html?next=' + encodeURIComponent('/pyplot/'));
        return;
      }
      var client = auth.getClient && auth.getClient();
      if (!client || typeof client.rpc !== 'function') return unavailable();
      timer = setTimeout(function () {
        if (request === revision) unavailable();
      }, 8000);
      Promise.resolve().then(function () {
        return client.rpc('current_access_level');
      }).then(function (result) {
        if (request !== revision) return;
        clearTimeout(timer);
        if (!result || result.error || typeof result.data !== 'string') return unavailable();
        if (result.data !== 'administrator') {
          hide('PyPlot is currently in private development and is available only to administrators.');
          return;
        }
        member.hidden = false;
        status.hidden = true;
      }).catch(function () {
        if (request === revision) unavailable();
      });
    });
  }
  init();
})();
