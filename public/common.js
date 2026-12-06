// Small helpers shared by the TV and phone pages.
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function $(sel, root = document) { return root.querySelector(sel); }
function avatar(p) {
  return `<span class="avatar" style="--c:${esc(p.color)}"><span>${esc(p.avatar)}</span></span>`;
}
function logo() {
  return '<span class="ho">Ho Ho</span> <span class="who">Who?</span>';
}
function letItSnow(count = 40) {
  const el = document.getElementById('snow');
  if (!el || el.childElementCount) return;
  for (let i = 0; i < count; i++) {
    const f = document.createElement('div');
    f.className = 'flake';
    f.textContent = Math.random() < 0.3 ? '❄' : '•';
    f.style.left = Math.random() * 100 + 'vw';
    f.style.fontSize = (6 + Math.random() * 14) + 'px';
    f.style.opacity = (0.25 + Math.random() * 0.6).toFixed(2);
    f.style.animationDuration = (8 + Math.random() * 14) + 's';
    f.style.animationDelay = (-Math.random() * 20) + 's';
    f.style.setProperty('--drift', (Math.random() * 80 - 40) + 'px');
    el.appendChild(f);
  }
}
function platformLabel(p) {
  return { youtube: 'YouTube', tiktok: 'TikTok', instagram: 'Instagram' }[p] || p;
}
function platformIcon(p) {
  return { youtube: '▶️', tiktok: '🎵', instagram: '📸' }[p] || '🎬';
}
// Countdown that survives re-renders: call with remaining ms whenever state arrives.
function makeCountdown() {
  let deadline = 0;
  return {
    set(ms) { deadline = Date.now() + ms; },
    left() { return Math.max(0, Math.ceil((deadline - Date.now()) / 1000)); },
  };
}
