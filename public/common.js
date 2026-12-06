// Small helpers shared by the TV and phone pages.
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function $(sel, root = document) { return root.querySelector(sel); }
// A symbol drawn as inline SVG (see palette.js).
function symbolSvg(id) {
  const body = window.PALETTE && PALETTE.SYMBOLS[id];
  return body ? `<svg class="sym" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>` : '';
}
// A player's badge: a starburst in their colour with their symbol (or initial for old saves).
function avatar(p) {
  const sym = symbolSvg(p.symbol);
  if (sym) return `<span class="avatar" style="--c:${esc(p.color)}">${sym}</span>`;
  const initial = (Array.from(String(p.name || '?').trim())[0] || '?').toUpperCase();
  return `<span class="avatar" style="--c:${esc(p.color)}"><span>${esc(initial)}</span></span>`;
}
function logo() {
  return '<span class="l1">Clipo</span><span class="l2">Clipo</span>';
}
// Two-digit channel number for a player's position, e.g. "CH 04".
function channel(i) { return 'CH' + String(i + 1).padStart(2, '0'); }
// Quick VHS tracking sweep, used on scene changes.
function trackingSweep() {
  const el = document.createElement('div');
  el.className = 'tracking';
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 800);
}
function platformLabel(p) {
  return { youtube: 'YouTube', tiktok: 'TikTok', instagram: 'Instagram' }[p] || p;
}
function platformIcon(p) {
  return { youtube: 'YT', tiktok: 'TT', instagram: 'IG' }[p] || 'VID';
}
// Countdown that survives re-renders: call with remaining ms whenever state arrives.
function makeCountdown() {
  let deadline = 0;
  return {
    set(ms) { deadline = Date.now() + ms; },
    left() { return Math.max(0, Math.ceil((deadline - Date.now()) / 1000)); },
  };
}
