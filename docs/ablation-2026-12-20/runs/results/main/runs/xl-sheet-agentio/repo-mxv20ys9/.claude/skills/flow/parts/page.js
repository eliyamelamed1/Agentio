'use strict';
// The ONE script of every stage page (text only, no <script> tags; parts/index.js puts it in the shell).
// Listeners are registered at once; the DOM setup of the approved look is null-safe (a page may lack any part).
module.exports = `(function () {
  function post(m) { try { if (window.parent && window.parent !== window) window.parent.postMessage(m, '*'); } catch (x) { /* no parent */ } }

  document.addEventListener('click', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('[data-stage]') : null;
    if (!el) return;
    if (e.preventDefault) e.preventDefault();
    post({ flowGo: el.getAttribute('data-stage') });
  });

  document.addEventListener('keydown', function (e) {
    var t = e.target;
    if (e.key === 'Escape') {
      if (!document.querySelector('.pop:not([hidden]),[role=dialog]:not([hidden])')) post({ flowClose: true });
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && t && t.id === 'wtext') {
      var s = document.getElementById('wsend');
      if (!s) return;
      e.preventDefault();
      s.click();
    }
  });

  function setup() {
    var thread = document.getElementById('thread');
    if (thread && thread.parentNode && !document.querySelector('.dockline')) {
      var d = document.createElement('div');
      d.className = 'dockline';
      d.innerHTML = '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z"/></svg>Chat';
      thread.parentNode.insertBefore(d, thread);
    }
    var w = document.getElementById('wwait');
    var s = document.getElementById('wsend');
    if (w && s && s.parentNode) {
      w.innerHTML = '<span class="dots" aria-hidden="true"><i></i><i></i><i></i></span>Claude is answering';
      w.setAttribute('role', 'status');
      s.parentNode.insertBefore(w, s);
    }
    if (thread && typeof MutationObserver !== 'undefined') {
      new MutationObserver(function () { thread.scrollTop = thread.scrollHeight; }).observe(thread, { childList: true, subtree: true });
    }
  }
  if (document.readyState && document.readyState !== 'loading') setup();
  else document.addEventListener('DOMContentLoaded', setup);
})();`;
