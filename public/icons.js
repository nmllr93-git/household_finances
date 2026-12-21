// Icons: buttons are written with a leading character (⚙ Settings, ✎ Arrange, ⟳, ☰, ⓘ, ×), which every platform
// draws in its own font and weight (Android can even draw some as emoji). This swaps that character for one small
// line icon (CSS masks in app.css, so it takes the text colour). The words, labels and translations stay as they are.
(function () {
  'use strict';
  const MAP = { '⚙': 'gear', '✎': 'pencil', '⟳': 'refresh', '☰': 'menu', 'ⓘ': 'info', '✕': 'close', '×': 'close' };
  const LEAD = /^(\s*)([⚙✎⟳☰ⓘ✕×])\uFE0F?\s?/;
  const icon = (name) => { const s = document.createElement('span'); s.className = 'fd-ico fd-ico-' + name; s.setAttribute('aria-hidden', 'true'); return s; };
  function swap(el) {
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n;
    while ((n = w.nextNode())) { if (n.nodeValue.trim()) break; }
    if (!n || n.parentElement.closest('.fd-ico')) return;
    const m = LEAD.exec(n.nodeValue); if (!m) return;
    const name = MAP[m[2]], rest = n.nodeValue.slice(m[0].length);
    n.nodeValue = rest.trim() ? ' ' + rest.replace(/^\s+/, '') : rest;
    n.parentNode.insertBefore(icon(name), n);
    if (!el.textContent.trim() && !el.getAttribute('aria-label') && el.title) el.setAttribute('aria-label', el.title);
  }
  let t = 0;
  function pass() { t = 0;
    document.querySelectorAll('button, summary, a.fd-link, .fd-gear').forEach(swap);
    document.querySelectorAll('.fd-caret:not(.fd-ico)').forEach((c) => { if (c.textContent.trim() === '▾') { c.textContent = ''; c.classList.add('fd-ico', 'fd-ico-down'); } });
  }
  const queue = () => { if (!t) t = requestAnimationFrame(pass); };
  new MutationObserver(queue).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', pass); else pass();
})();
