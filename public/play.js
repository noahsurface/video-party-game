/* global io, esc, $, avatar, logo, makeCountdown, platformLabel, platformIcon, PALETTE */
const socket = io();
const app = $('#app');
const countdown = makeCountdown();
let S = null;
let sig = '';
let pendingGuess = null;
let pendingReaction = null; // reaction tapped but not yet confirmed by the server
let flash = '';             // one-off message shown on the join screen
let taken = { symbols: [], colors: [] }; // symbols/colours other players already have
let pick = { symbol: null, color: null }; // what this phone has selected on the join/edit screen
let chose = { symbol: false, color: false }; // did the player tap it themselves (vs. picked for them)
let editing = false;        // joined player is changing their name/badge

const store = {
  get id() { return localStorage.getItem('hhw-id'); },
  set id(v) { v ? localStorage.setItem('hhw-id', v) : localStorage.removeItem('hhw-id'); },
  get name() { return localStorage.getItem('hhw-name') || ''; },
  set name(v) { localStorage.setItem('hhw-name', v); },
  get symbol() { return localStorage.getItem('hhw-symbol'); },
  set symbol(v) { localStorage.setItem('hhw-symbol', v); },
  get color() { return localStorage.getItem('hhw-color'); },
  set color(v) { localStorage.setItem('hhw-color', v); },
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
socket.on('taken', (t) => {
  taken = t;
  if (onProfileScreen()) {
    const lost = ensurePick();
    if (lost) flash = `Someone just grabbed that ${lost}. Pick another.`;
    render(true);
  }
});

// ---------------------------------------------------------------------------
function render(force) {
  if (!S) return;
  if (S.round) countdown.set(S.round.remainingMs || 0);
  if (editing && (!S.me || S.phase !== 'lobby')) editing = false;
  if (onProfileScreen()) ensurePick();
  const view = { ...S, round: S.round && { ...S.round, remainingMs: undefined }, editing, pick, taken: onProfileScreen() && taken };
  const nextSig = JSON.stringify(view);
  if (!force && nextSig === sig) return;
  sig = nextSig;
  if (S.round?.myGuess) pendingGuess = null;
  if (!S.round) pendingGuess = null;
  if (!S.round || S.round.myReaction === pendingReaction || S.round.stage === 'reveal') pendingReaction = null;

  // Keep whatever the player was typing.
  const input = $('#linkInput') || $('#nameInput');
  const saved = input && { id: input.id, value: input.value, focused: document.activeElement === input };

  if (!S.me || editing) app.innerHTML = profileScreen();
  else if (S.phase === 'lobby') app.innerHTML = lobbyScreen();
  else if (S.phase === 'playing') app.innerHTML = gameScreen();
  else app.innerHTML = finalScreen();
  document.body.classList.toggle('has-hostbar', !!app.querySelector('.hostbar'));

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
    : '<button data-act="edit">Edit name &amp; badge</button>';
  return `<div class="osdbar osd"><span>${esc(me.name)}${S.host ? ' <i class="host-tag">HOST</i>' : ''}</span>${right}</div>`;
}

// ---------------------------------------------------------------------------
// Join / edit screen: name, symbol and colour (first come, first served)
// ---------------------------------------------------------------------------
function onProfileScreen() {
  // store.id is set as soon as the join is accepted, a moment before the new state arrives.
  return !!S && ((!S.me && !store.id) || editing);
}

// Symbols/colours someone else has (your own current ones stay available to you).
function othersTaken() {
  const mine = editing && S.me ? S.me : {};
  return {
    symbols: taken.symbols.filter((x) => x !== mine.symbol),
    colors: taken.colors.filter((x) => x !== mine.color),
  };
}

// Make sure a free symbol and colour are selected. Returns 'symbol'/'color' if the
// player's choice was just taken by someone else.
function ensurePick() {
  const t = othersTaken();
  const choose = (list, used, ...prefs) => {
    for (const x of prefs) if (x && list.includes(x) && !used.includes(x)) return x;
    const free = list.filter((x) => !used.includes(x));
    return free.length ? free[Math.floor(Math.random() * free.length)] : list[0];
  };
  // Only complain about choices the player made; quietly swap ones picked for them.
  let lost = null;
  if (chose.symbol && t.symbols.includes(pick.symbol)) { lost = 'symbol'; chose.symbol = false; }
  if (chose.color && t.colors.includes(pick.color)) { lost = lost ? 'symbol and color' : 'color'; chose.color = false; }
  const me = editing && S.me ? S.me : {};
  pick.symbol = choose(PALETTE.SYMBOL_IDS, t.symbols, pick.symbol, me.symbol, store.symbol);
  pick.color = choose(PALETTE.COLOR_VALUES, t.colors, pick.color, me.color, store.color);
  return lost;
}

function profileScreen() {
  const late = S.phase !== 'lobby';
  const t = othersTaken();
  const name = editing ? S.me.name : store.name;
  const colorName = (PALETTE.COLORS.find((c) => c[0] === pick.color) || [])[1] || '';
  const syms = PALETTE.SYMBOL_IDS.map((id) => {
    const gone = t.symbols.includes(id);
    return `<button type="button" class="sym-pick ${pick.symbol === id ? 'on' : ''} ${gone ? 'gone' : ''}" data-sym="${id}" ${gone ? 'disabled' : ''} aria-label="${id}${gone ? ' (taken)' : ''}" aria-pressed="${pick.symbol === id}">${avatar({ symbol: id, color: gone ? '#4b5178' : pick.color })}</button>`;
  }).join('');
  const cols = PALETTE.COLORS.map(([c, n]) => {
    const gone = t.colors.includes(c);
    return `<button type="button" class="col-pick ${pick.color === c ? 'on' : ''} ${gone ? 'gone' : ''}" style="--c:${c}" data-col="${c}" ${gone ? 'disabled' : ''} aria-label="${n}${gone ? ' (taken)' : ''}" aria-pressed="${pick.color === c}"></button>`;
  }).join('');
  return `
    ${editing ? `<div class="osdbar osd"><span>${esc(S.me.name)}</span><button data-act="cancelEdit">Cancel</button></div>` : '<div class="osdbar osd"><span>&#9654; PLAY</span><span>SP</span></div>'}
    <h1 class="logo">${logo()}</h1>
    <div class="box profile">
      <h2>${editing ? 'Edit your badge' : 'Join the show'}</h2>
      <p class="dim">${editing ? 'Your videos stay put.' : late ? 'The show already started. Join anyway to guess and laugh.' : 'Pick a name everyone will recognize, then grab a symbol and a color before someone else does.'}</p>
      <form id="joinForm">
        <div class="me-row">
          <span class="me-badge">${avatar(pick)}</span>
          <input id="nameInput" maxlength="16" autocomplete="off" autocapitalize="words" placeholder="Your name" value="${esc(name)}">
        </div>
        <div class="pick-head osd"><span>Symbol</span><span class="dim">grey = taken</span></div>
        <div class="sym-grid">${syms}</div>
        <div class="pick-head osd"><span>Color</span><span>${esc(colorName)}</span></div>
        <div class="col-grid">${cols}</div>
        <button class="btn go" type="submit" id="joinBtn">${editing ? 'Save' : 'Join'}</button>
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
    ${modeCard()}
    ${S.host ? hostLobby() : ''}
    <p class="secret script">keep your picks secret!</p>
    <p class="status">${vids.length ? (S.host ? 'Start the show when everyone is ready' : 'Waiting for the host to start the show') : 'Add at least one video before the show starts'}<span class="blink">_</span></p>`;
}

function modeCard() {
  const sc = S.scoring;
  return S.mode === 'ylyl'
    ? `<div class="mode-card"><div class="mt osd">Tonight: <b>You Laugh You Lose</b></div>
        <p>If a video makes you laugh, you <b>must</b> press <b>Made me laugh</b>. The sender gets ${sc.laugh} pts for everyone who cracks. Right guess = ${sc.guess} pts.</p></div>`
    : `<div class="mode-card"><div class="mt osd">Tonight: <b>Standard</b></div>
        <p>Rate every video 0–3 😂. The sender gets ${sc.laugh} pts per 😂. Right guess = ${sc.guess} pts.</p></div>`;
}

// The laugh control: a 0–3 😂 rating (standard) or the "Made me laugh" button (ylyl).
function reactionControl(r) {
  const n = pendingReaction ?? r.myReaction;
  if (S.mode === 'ylyl') {
    return `<button class="laugh-btn ylyl ${n ? 'done' : ''}" data-react="${n ? 0 : 1}">
      <span class="t">${n ? 'You cracked!' : 'Made me laugh'}</span>
      <span class="s">${n ? 'Tap to take it back' : 'Be honest. You laugh, you press.'}</span>
    </button>`;
  }
  const words = ['Not funny', 'Funny', 'Very funny', 'Crying'];
  return `<div class="rate">
    <div class="rate-head osd"><span>How funny?</span><span class="v">${words[n]}</span></div>
    <div class="rate-row">
      <button class="zero ${n === 0 ? 'on' : ''}" data-react="0" aria-label="No laughs">0</button>
      ${[1, 2, 3].map((k) => `<button class="em ${k <= n ? 'lit' : ''} ${k === n ? 'on' : ''}" data-react="${k}" aria-label="${k} laugh${k > 1 ? 's' : ''}">😂</button>`).join('')}
    </div>
  </div>`;
}

// ---------------------------------------------------------------------------
// Host phone: run the show from here
// ---------------------------------------------------------------------------
const HOST_SETTINGS = [
  { key: 'mode', label: 'Mode', opts: [['standard', 'Standard'], ['ylyl', 'YLYL']] },
  { key: 'maxVideos', label: 'Videos each', opts: [[1, '1'], [2, '2'], [3, '3']] },
  { key: 'guessSeconds', label: 'Guess time', opts: [[10, '10s'], [15, '15s'], [20, '20s'], [30, '30s']] },
];

function hostLobby() {
  const h = S.host;
  const players = h.players;
  const bots = players.filter((p) => p.bot).length;
  const canStart = players.length >= 2 && h.totalVideos >= 1;
  const why = players.length < 2 ? 'Waiting for 2+ players (or add test players)' : !h.totalVideos ? 'Waiting for videos' : `${h.totalVideos} video${h.totalVideos === 1 ? '' : 's'} loaded`;
  const opt = (attr, v, label, on) => `<button ${attr}="${esc(v)}" class="${on ? 'on' : ''}">${label}</button>`;
  return `<div class="box hostbox">
    <h2>Host controls</h2>
    <p class="dim">You joined first, so you run the show. The TV's buttons work too.</p>
    ${HOST_SETTINGS.map((st) => `<div class="hrow"><span class="k osd">${st.label}</span><span class="opts">${st.opts.map(([v, l]) => opt(`data-hset="${st.key}" data-value`, v, l, h.settings[st.key] === v)).join('')}</span></div>`).join('')}
    <div class="hrow"><span class="k osd">Test players</span><span class="opts">${[0, 1, 2, 3].map((n) => opt('data-hbots', n, n ? n : 'Off', bots === n)).join('')}</span></div>
    <div class="hplayers">${players.map((p) => `
      <div class="hp ${p.connected ? '' : 'off'}">${avatar(p)}<span class="nm">${esc(p.name)}${p.host ? ' <i class="host-tag">HOST</i>' : ''}</span>
        <span class="ct osd">${p.bot ? 'TEST' : `${p.count} vid`}</span>
        ${p.id === S.me.id ? '' : `${p.bot ? '' : `<button class="mini" data-hmake="${esc(p.id)}">Make host</button>`}<button class="mini x" data-hkick="${esc(p.id)}" aria-label="Remove ${esc(p.name)}">✕</button>`}
      </div>`).join('')}
    </div>
    <button class="btn go" data-hact="start" ${canStart ? '' : 'disabled'}>Start the show</button>
    <div class="hwhy osd">${why}</div>
  </div>`;
}

function hostBar() {
  const r = S.host?.round;
  if (!r) return '';
  const b = (attr, v, label, cls = '') => `<button class="hb ${cls}" ${attr}="${v}">${label}</button>`;
  let btns = '';
  let tip = '';
  if (r.stage === 'watching') {
    if (r.platform === 'instagram') tip = 'Instagram: click the Reel on the TV to play it.';
    btns = (r.platform === 'instagram' ? '' : b('data-hremote', 'pause', '▶❚❚<small>Pause</small>'))
      + b('data-hremote', 'replay', '◀◀<small>Restart</small>')
      + b('data-hremote', 'done', '▶▶<small>Done</small>', 'main')
      + b('data-hact', 'skip', '⏏<small>Skip</small>');
  } else if (r.stage === 'guessing') {
    btns = b('data-hact', 'revealNow', '▶▶<small>Reveal now</small>', 'main') + b('data-hact', 'skip', '⏏<small>Skip</small>');
  } else if (r.replaying) {
    btns = (r.platform === 'instagram' ? '' : b('data-hremote', 'pause', '▶❚❚<small>Pause</small>'))
      + b('data-hremote', 'replay', '◀◀<small>Restart</small>')
      + b('data-hremote', 'backToResults', '■<small>Back</small>', 'main');
  } else {
    btns = b('data-hremote', 'rewatch', '◀◀<small>Replay</small>') + b('data-hact', 'next', `▶<small>${r.isLast ? 'Final results' : 'Next video'}</small>`, 'main');
  }
  return `<div class="hostbar-space"></div><div class="hostbar">
    ${tip ? `<div class="hb-tip osd">${tip}</div>` : ''}
    <div class="hb-row"><span class="hb-label osd">Host</span>${btns}${b('data-hact', 'end', '■<small>End</small>', 'rec')}</div>
  </div>`;
}

function hostFinal() {
  return `<div class="box hostbox"><h2>Host controls</h2>
    <button class="btn go" data-hact="playAgain">◀◀ Play again (same players)</button>
    <button class="btn" data-hact="newGame">⏏ New game</button></div>`;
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

function gameScreen() { return playerGameScreen() + (S.host ? hostBar() : ''); }

function playerGameScreen() {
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
  // Guessing opens when the video ends; until then the names are shown greyed out.
  const open = r.stage === 'guessing';
  const choices = r.options.length
    ? `<div class="choices ${open ? '' : 'wait'}">${r.options.map((p) => `
        <button class="choice ${myGuess === p.id ? 'on' : myGuess ? 'dim' : ''}" style="--c:${esc(p.color)}" ${open ? `data-guess="${esc(p.id)}"` : 'disabled'}>${avatar(p)}<span class="nm">${esc(p.name)}</span></button>`).join('')}</div>`
    : '<p class="dim">Nobody to guess. Just enjoy this one!</p>';
  return `${header()}${head}
    ${reactionControl(r)}
    <div class="box">
      <h2>Who sent it?</h2>
      <p class="dim">${!open ? 'Guessing opens when the video ends.' : myGuess ? 'Locked in. Tap someone else to change.' : `Right guess = ${r.guessPoints} pts`}</p>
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
      <div class="pts">${S.mode === 'ylyl' ? `${res.laughs} cracked up` : `😂 ×${res.laughs}`} = +${res.laughTotal}</div>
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
    ${S.host ? hostFinal() : ''}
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
    if (!name) { $('#joinErr').textContent = 'Type your name first.'; return; }
    store.name = name;
    store.symbol = pick.symbol;
    store.color = pick.color;
    flash = '';
    const btn = $('#joinBtn');
    btn.disabled = true;
    const wasEditing = editing;
    socket.emit(wasEditing ? 'updateProfile' : 'join', { name, symbol: pick.symbol, color: pick.color }, (res) => {
      const b = $('#joinBtn');
      if (b) b.disabled = false;
      if (res.error) {
        if (res.taken) { taken = res.taken; ensurePick(); flash = res.error; render(true); flash = ''; return; }
        const err = $('#joinErr');
        if (err) err.textContent = res.error;
        return;
      }
      if (wasEditing) { editing = false; render(true); }
      else store.id = res.playerId;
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
  const sym = e.target.closest('[data-sym]');
  if (sym && !sym.disabled) { pick.symbol = sym.dataset.sym; chose.symbol = true; flash = ''; render(true); return; }
  const col = e.target.closest('[data-col]');
  if (col && !col.disabled) { pick.color = col.dataset.col; chose.color = true; flash = ''; render(true); return; }
  if (hostClick(e)) return;
  const rx = e.target.closest('[data-react]');
  if (rx) {
    const n = Number(rx.dataset.react);
    pendingReaction = n;
    socket.emit('react', n);
    navigator.vibrate?.(n ? [30, 40, 30] : 15);
    render(true);
    return;
  }
  const rm = e.target.closest('[data-remove]');
  if (rm) return socket.emit('removeLink', rm.dataset.remove);
  const a = e.target.closest('[data-act]');
  if (!a) return;
  if (a.dataset.act === 'edit') {
    editing = true;
    pick = { symbol: S.me.symbol, color: S.me.color };
    chose = { symbol: true, color: true };
    flash = '';
    render(true);
    window.scrollTo(0, 0);
  }
  if (a.dataset.act === 'cancelEdit') {
    editing = false;
    flash = '';
    render(true);
  }
});

// Host phone buttons. Returns true if the click was one of them.
function hostClick(e) {
  const t = e.target.closest('[data-hset], [data-hbots], [data-hkick], [data-hmake], [data-hact], [data-hremote]');
  if (!t || !S.host) return false;
  const d = t.dataset;
  if (d.hset) socket.emit('host:settings', { [d.hset]: /^\d+$/.test(d.value) ? Number(d.value) : d.value });
  else if (d.hbots != null) socket.emit('host:bots', Number(d.hbots));
  else if (d.hkick) { if (confirm('Remove this player from the game?')) socket.emit('host:kick', d.hkick); }
  else if (d.hmake) { if (confirm('Make this player the host? Their phone will get these controls instead of yours.')) socket.emit('host:makeHost', d.hmake); }
  else if (d.hremote) socket.emit('host:remote', d.hremote);
  else if (d.hact) {
    if (d.hact === 'end' && !confirm('End the game now and show final scores?')) return true;
    if (d.hact === 'newGame' && !confirm('Start a brand new game? Everyone will need to join again.')) return true;
    socket.emit('host:' + d.hact);
  }
  navigator.vibrate?.(10);
  return true;
}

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
