/* Registered-user entry gate. No private data or tools are shipped here.
   Future protected server APIs must independently verify the session. */
(function () {
  'use strict';
  var status = document.getElementById('pyplot-access-status');
  var member = document.getElementById('pyplot-member');
  var started = Date.now();
  function unavailable() {
    member.hidden = true;
    status.hidden = false;
    status.textContent = 'Account verification is unavailable. Please reload or sign in again.';
  }
  function init() {
    var auth = window.UpskillAuth;
    if (!auth || typeof auth.onChange !== 'function') {
      if (Date.now() - started < 8000) return setTimeout(init, 50);
      return unavailable();
    }
    if (!auth.isConfigured || !auth.isConfigured()) return unavailable();
    var timer = setTimeout(unavailable, 8000);
    auth.onChange(function (user) {
      clearTimeout(timer);
      member.hidden = true;
      status.hidden = false;
      if (!user) {
        location.replace('/sign-in.html?next=' + encodeURIComponent('/pyplot/'));
        return;
      }
      member.hidden = false;
      status.hidden = true;
    });
  }
  init();
})();
