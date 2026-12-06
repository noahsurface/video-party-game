/* global io, esc, $, avatar, logo, letItSnow, makeCountdown, platformLabel, platformIcon */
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

letItSnow(25);

socket.on('connect', () => {
  hideToast();
  if (store.id) socket.emit('hello', { playerId: store.id });
  else { S = { phase: 'lobby', me: null }; render(true); }
});
socket.on('disconnect', () => toast('Reconnecting…', 600000));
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
  return `<div class="me-bar">${avatar(me)}<span class="nm">${esc(me.name)}</span>${S.phase !== 'lobby' ? `<span class="sc">${me.score} pts</span>` : '<button class="linkbtn" data-act="leave">change name</button>'}</div>`;
}

function joinScreen() {
  const late = S.phase !== 'lobby';
  return `
    <h1 class="logo">${logo()}</h1>
    <div class="card">
      <h2>Join the game 🎄</h2>
      <p class="muted">${late ? "The game already started. You can still join to guess and laugh!" : "Pick a name everyone will recognize."}</p>
      <form id="joinForm">
        <input id="nameInput" maxlength="16" autocomplete="off" autocapitalize="words" placeholder="Your name" value="${esc(store.name)}">
        <button class="btn primary" type="submit">Join</button>
        <div class="err" id="joinErr">${esc(flash)}</div>
      </form>
    </div>`;
}

function lobbyScreen() {
  const max = S.maxVideos;
  const vids = S.myVideos;
  const full = vids.length >= max;
  return `
    <h1 class="logo">${logo()}</h1>
    ${header()}
    <div class="card">
      <h2>Add your funny videos</h2>
      <p class="muted">Paste up to <b>${max}</b> link${max > 1 ? 's' : ''} from YouTube, TikTok, or Instagram Reels. In the app, tap <b>Share → Copy link</b>.</p>
      <div class="slots">${vids.length} of ${max} added ${full ? '✅' : ''}</div>
      ${full ? '' : `
        <form id="linkForm">
          <input id="linkInput" type="url" inputmode="url" autocomplete="off" placeholder="Paste a link here">
          <button class="btn primary" type="submit" id="addBtn">Add video</button>
          <div class="err" id="linkErr"></div>
        </form>`}
      <div class="vlist">${vids.map(videoItem).join('')}</div>
    </div>
    <p class="secret">🤫 Keep your picks secret, and no peeking at other phones!</p>
    <p class="status">${vids.length ? 'Waiting for the host to start the show…' : 'Add at least one video before the show starts!'}</p>`;
}

function videoItem(v) {
  const thumb = v.thumb ? `style="background-image:url('${esc(v.thumb)}')"` : '';
  return `<div class="vitem">
    <div class="thumb" ${thumb}>${v.thumb ? '' : platformIcon(v.platform)}</div>
    <div class="meta">
      <div class="ttl">${esc(v.title || v.url.replace(/^https?:\/\/(www\.)?/, ''))}</div>
      <div class="src">${platformLabel(v.platform)}${v.author ? ' · ' + esc(v.author) : ''}</div>
    </div>
    <button class="rm" data-remove="${esc(v.id)}" aria-label="Remove">✕</button>
  </div>`;
}

function gameScreen() {
  const r = S.round;
  if (!r) return `${header()}<p class="status">Get ready…</p>`;
  const head = `<div class="round-head"><span>Video ${r.index} of ${r.total}</span><span>${r.stage === 'guessing' ? '⏱ <span id="timer"></span>s' : ''}</span></div>`;

  if (r.stage === 'reveal' && r.result) return header() + head + resultCard(r);

  if (r.isMine) {
    return `${header()}${head}
      <div class="card mine">
        <div class="big">🤫</div>
        <h2>This one's yours!</h2>
        <p class="muted">Keep a straight face… Don't give it away!</p>
      </div>`;
  }

  const myGuess = pendingGuess || r.myGuess;
  const choices = r.options.length
    ? `<div class="choices">${r.options.map((p) => `
        <button class="choice ${myGuess === p.id ? 'on' : ''}" data-guess="${esc(p.id)}">${avatar(p)}<span class="nm">${esc(p.name)}</span></button>`).join('')}</div>`
    : '<p class="muted">Just enjoy this one!</p>';
  return `${header()}${head}
    <button class="laugh-btn ${r.laughed ? 'done' : ''}" data-act="laugh" ${r.laughed ? 'disabled' : ''}>
      <span class="e">😂</span><span>${r.laughed ? 'You laughed!' : 'This is funny!'}</span>
    </button>
    <div class="card">
      <h2>Who sent it?</h2>
      <p class="muted">${myGuess ? 'Locked in. Tap someone else to change it.' : `Guess right for ${r.guessPoints} points.`}</p>
      ${choices}
    </div>
    ${r.stage === 'guessing' ? '<p class="status">⏳ Time to lock in your guess!</p>' : '<p class="status">👀 Watch the TV!</p>'}`;
}

function resultCard(r) {
  const res = r.result;
  const who = res.submitter ? `${avatar(res.submitter)} <b>${esc(res.submitter.name)}</b>` : 'someone who left';
  if (r.isMine) {
    return `<div class="card result">
      <div class="big">${res.fooled > res.caught ? '🥸' : '😅'}</div>
      <h2>${res.fooled > res.caught ? 'You fooled them!' : 'They caught you!'}</h2>
      <p>${res.caught} guessed right · ${res.fooled} fooled</p>
      <p class="pts">😂 × ${res.laughs} = +${res.laughTotal}</p>
    </div>`;
  }
  if (!res.guessed) {
    return `<div class="card result"><div class="big">🤷</div><h2>No guess this time</h2><p>It was ${who}</p></div>`;
  }
  return `<div class="card result">
    <div class="big">${res.correct ? '🎉' : '❌'}</div>
    <h2>${res.correct ? 'You got it!' : 'Nope!'}</h2>
    <p>It was ${who}</p>
    ${res.correct ? `<p class="pts">+${res.points}</p>` : ''}
  </div>`;
}

function finalScreen() {
  const lb = S.leaderboard || [];
  const rank = lb.findIndex((p) => p.id === S.me.id) + 1;
  const medal = ['🥇', '🥈', '🥉'][rank - 1] || '🎄';
  return `
    <h1 class="logo">${logo()}</h1>
    ${header()}
    <div class="card result">
      <div class="big">${medal}</div>
      <h2>You finished #${rank || '?'}</h2>
      <p class="pts">${S.me.score} points</p>
    </div>
    <div class="board">${lb.map((p, i) => `
      <div class="brow ${p.id === S.me.id ? 'me' : ''}"><span class="rank">${i + 1}</span>${avatar(p)}<span class="name">${esc(p.name)}</span><span class="score">${p.score}</span></div>`).join('')}
    </div>
    <p class="status">Merry Christmas! 🎅</p>`;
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
    btn.textContent = 'Checking link…';
    $('#linkErr').textContent = '';
    socket.emit('addLink', { url }, (res) => {
      const b = $('#addBtn');
      if (b) { b.disabled = false; b.textContent = 'Add video'; }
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
    document.querySelectorAll('.choice').forEach((c) => c.classList.toggle('on', c === g));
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
    a.querySelector('span:last-child').textContent = 'You laughed!';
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
