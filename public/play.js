/* global io, esc, $, avatar, logo, makeCountdown, platformLabel, platformIcon */
const socket = io();
const app = $('#app');
const countdown = makeCountdown();
let S = null;
let sig = '';
let pendingGuess = null;
let flash = '';             // one-off message shown on the join screen

const store = {
  get id() { return localStorage.getItem('hhw-id'); },
  set id(v) { v ? localStorage.setItem('hhw-id', v) : localStorage.removeItem('hhw-id'); },
  get name() { return localStorage.getItem('hhw-name') || ''; },
  set name(v) { localStorage.setItem('hhw-name', v); },
};

socket.on('connect', () => {
  hideToast();
  if (store.id) socket.emit('hello', { playerId: store.id });
  else { S = { phase: 'lobby', me: null }; render(true); }
});
socket.on('disconnect', () => toast('Signal lost. Reconnecting…', 600000));
socket.on('state', (s) => {
  if (!s.me) store.id = null;
  S = s;
  render();
});
socket.on('kicked', () => {
  store.id = null;
  flash = 'You were signed out of the game. Join again below.';
  S = { phase: 'lobby', me: null };
  render(true);
});
socket.on('notice', (m) => toast(m, 6000));

// ---------------------------------------------------------------------------
function render(force) {
  if (!S) return;
  if (S.round) countdown.set(S.round.remainingMs || 0);
  const view = { ...S, round: S.round && { ...S.round, remainingMs: undefined } };
  const nextSig = JSON.stringify(view);
  if (!force && nextSig === sig) return;
  sig = nextSig;
  if (S.round?.myGuess) pendingGuess = null;
  if (!S.round) pendingGuess = null;

  // Keep whatever the player was typing.
  const input = $('#linkInput') || $('#nameInput');
  const saved = input && { id: input.id, value: input.value, focused: document.activeElement === input };

  if (!S.me) app.innerHTML = joinScreen();
  else if (S.phase === 'lobby') app.innerHTML = lobbyScreen();
  else if (S.phase === 'playing') app.innerHTML = gameScreen();
  else app.innerHTML = finalScreen();

  if (saved) {
    const el = document.getElementById(saved.id);
    if (el) { el.value = saved.value; if (saved.focused) el.focus(); }
  }
  tickTimer();
}

function header() {
  const me = S.me;
  const right = S.phase !== 'lobby'
    ? `<span class="sc">SCORE ${String(me.score).padStart(4, '0')}</span>`
    : '<button data-act="leave">Change name</button>';
  return `<div class="osdbar osd"><span>${esc(me.name)}</span>${right}</div>`;
}

function joinScreen() {
  const late = S.phase !== 'lobby';
  return `
    <div class="osdbar osd"><span>&#9654; PLAY</span><span>SP</span></div>
    <h1 class="logo">${logo()}</h1>
    <div class="box">
      <h2>Join the show</h2>
      <p class="dim">${late ? 'The show already started. Join anyway to guess and laugh.' : 'Pick a name everyone will recognize.'}</p>
      <form id="joinForm">
        <input id="nameInput" maxlength="16" autocomplete="off" autocapitalize="words" placeholder="Your name" value="${esc(store.name)}">
        <button class="btn go" type="submit">&#9654; Join</button>
        <div class="err" id="joinErr">${esc(flash)}</div>
      </form>
    </div>`;
}

function lobbyScreen() {
  const max = S.maxVideos;
  const vids = S.myVideos;
  const full = vids.length >= max;
  return `
    ${header()}
    <h1 class="logo">${logo()}</h1>
    <div class="box">
      <h2>Send in your funniest videos</h2>
      <p class="dim">Paste up to ${max} link${max > 1 ? 's' : ''} from YouTube, TikTok or Instagram Reels. In the app: Share → Copy link.</p>
      <div class="slots osd">Videos loaded <b>${vids.length}/${max}</b>${full ? ' ● Ready' : ''}</div>
      ${full ? '' : `
        <form id="linkForm">
          <input id="linkInput" type="url" inputmode="url" autocomplete="off" placeholder="Paste a link here">
          <button class="btn go" type="submit" id="addBtn">+ Add video</button>
          <div class="err" id="linkErr"></div>
        </form>`}
      <div class="vlist">${vids.map(videoItem).join('')}</div>
    </div>
    <p class="secret script">keep your picks secret!</p>
    <p class="status">${vids.length ? 'Waiting for the host to start the show' : 'Add at least one video before the show starts'}<span class="blink">_</span></p>`;
}

function videoItem(v) {
  const thumb = v.thumb ? `style="background-image:url('${esc(v.thumb)}')"` : '';
  return `<div class="vitem">
    <div class="thumb" ${thumb}>${v.thumb ? '' : platformIcon(v.platform)}</div>
    <div>
      <div class="ttl">${esc(v.title || v.url.replace(/^https?:\/\/(www\.)?/, ''))}</div>
      <div class="src">${platformLabel(v.platform)}${v.author ? ' ● ' + esc(v.author) : ''}</div>
    </div>
    <button class="rm" data-remove="${esc(v.id)}" aria-label="Remove">✕</button>
  </div>`;
}

function gameScreen() {
  const r = S.round;
  if (!r) return `${header()}<p class="status">Stand by…</p>`;
  const head = `<div class="round-head osd"><span>Video ${String(r.index).padStart(2, '0')}/${String(r.total).padStart(2, '0')}</span><span class="t">${r.stage === 'guessing' ? '<span id="timer"></span> sec' : r.stage === 'watching' ? '&#9654; Watch the TV' : ''}</span></div>`;

  if (r.stage === 'reveal' && r.result) return header() + head + resultCard(r);

  if (r.isMine) {
    return `${header()}${head}
      <div class="box mine">
        <div class="big extrude">This one's yours!</div>
        <span class="script">keep a straight face…</span>
      </div>`;
  }

  const myGuess = pendingGuess || r.myGuess;
  const choices = r.options.length
    ? `<div class="choices">${r.options.map((p) => `
        <button class="choice ${myGuess === p.id ? 'on' : myGuess ? 'dim' : ''}" style="--c:${esc(p.color)}" data-guess="${esc(p.id)}">${avatar(p)}<span class="nm">${esc(p.name)}</span></button>`).join('')}</div>`
    : '<p class="dim">Nobody to guess. Just enjoy this one!</p>';
  return `${header()}${head}
    <button class="laugh-btn ${r.laughed ? 'done' : ''}" data-act="laugh" ${r.laughed ? 'disabled' : ''}>
      <span class="e">😂</span><span class="t">${r.laughed ? 'Laugh sent' : "That's funny!"}</span>
    </button>
    <div class="box">
      <h2>Who sent it?</h2>
      <p class="dim">${myGuess ? 'Locked in. Tap someone else to change.' : `Right guess = ${r.guessPoints} pts`}</p>
      ${choices}
    </div>
    ${r.stage === 'guessing' ? '<p class="status">Lock it in!<span class="blink">_</span></p>' : ''}`;
}

function resultCard(r) {
  const res = r.result;
  const who = res.submitter
    ? `<div class="who">${avatar(res.submitter)}<span>${esc(res.submitter.name)}</span></div>`
    : '<div class="who">Someone who left</div>';
  if (r.isMine) {
    const fooledMost = res.fooled > res.caught;
    return `<div class="box result">
      <div class="big extrude${fooledMost ? '' : ' hot'}">${fooledMost ? 'Fooled \'em!' : 'Busted!'}</div>
      <div class="line">${res.caught} caught you ● ${res.fooled} fooled</div>
      <div class="pts">😂 ×${res.laughs} = +${res.laughTotal}</div>
    </div>`;
  }
  if (!res.guessed) {
    return `<div class="box result"><div class="big extrude hot">No guess!</div><div class="line">It was</div>${who}</div>`;
  }
  return `<div class="box result">
    <div class="big extrude${res.correct ? '' : ' hot'}">${res.correct ? 'Got it!' : 'Nope!'}</div>
    <div class="line">It was</div>${who}
    ${res.correct ? `<div class="pts">+${res.points}</div>` : ''}
  </div>`;
}

function finalScreen() {
  const lb = S.leaderboard || [];
  const rank = lb.findIndex((p) => p.id === S.me.id) + 1;
  return `
    ${header()}
    <div class="box result">
      <div class="line">You finished</div>
      <div class="big extrude">#${rank || '?'}</div>
      <div class="pts">${S.me.score} pts</div>
    </div>
    <div class="ratings"><div class="osd-head osd"><span>Final ratings</span><span>Pts</span></div>${lb.map((p, i) => `
      <div class="rrow ${p.id === S.me.id ? 'me' : ''}"><span class="rk">${i + 1}</span>${avatar(p)}<span class="nm">${esc(p.name)}</span><span class="sc">${String(p.score).padStart(4, '0')}</span></div>`).join('')}
    </div>
    <p class="secret script">merry christmas!</p>`;
}

function tickTimer() {
  const t = $('#timer');
  if (t) t.textContent = countdown.left();
}
setInterval(tickTimer, 250);

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------
app.addEventListener('submit', (e) => {
  e.preventDefault();
  if (e.target.id === 'joinForm') {
    const name = $('#nameInput').value.trim();
    if (!name) return;
    store.name = name;
    flash = '';
    socket.emit('join', { name }, (res) => {
      if (res.error) { $('#joinErr').textContent = res.error; return; }
      store.id = res.playerId;
    });
  }
  if (e.target.id === 'linkForm') {
    const input = $('#linkInput');
    const url = input.value.trim();
    if (!url) return;
    const btn = $('#addBtn');
    btn.disabled = true;
    btn.textContent = 'Checking…';
    $('#linkErr').textContent = '';
    socket.emit('addLink', { url }, (res) => {
      const b = $('#addBtn');
      if (b) { b.disabled = false; b.textContent = '+ Add video'; }
      if (res.error) {
        const err = $('#linkErr');
        if (err) err.textContent = res.error;
        return;
      }
      const inp = $('#linkInput');
      if (inp) inp.value = '';
      if (res.warning) toast(res.warning, 7000);
    });
  }
});

app.addEventListener('click', (e) => {
  const g = e.target.closest('[data-guess]');
  if (g) {
    pendingGuess = g.dataset.guess;
    document.querySelectorAll('.choice').forEach((c) => { c.classList.toggle('on', c === g); c.classList.toggle('dim', c !== g); });
    socket.emit('guess', g.dataset.guess);
    navigator.vibrate?.(15);
    return;
  }
  const rm = e.target.closest('[data-remove]');
  if (rm) return socket.emit('removeLink', rm.dataset.remove);
  const a = e.target.closest('[data-act]');
  if (!a) return;
  if (a.dataset.act === 'laugh') {
    socket.emit('laugh');
    a.classList.add('done');
    a.disabled = true;
    a.querySelector('.t').textContent = 'Laugh sent';
    navigator.vibrate?.([30, 40, 30]);
  }
  if (a.dataset.act === 'leave') {
    socket.emit('leave');
    store.id = null;
    S = { ...S, me: null };
    render(true);
  }
});

let toastTimer = null;
function toast(msg, ms = 4000) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}
function hideToast() { $('#toast').hidden = true; }

// Keep the phone screen awake during the game (works on https sites, e.g. when hosted online).
let wakeLock = null;
async function keepAwake() {
  if (!('wakeLock' in navigator) || wakeLock || document.visibilityState !== 'visible') return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener('release', () => { wakeLock = null; });
  } catch { /* not allowed here; that's fine */ }
}
document.addEventListener('click', keepAwake);
document.addEventListener('visibilitychange', keepAwake);
