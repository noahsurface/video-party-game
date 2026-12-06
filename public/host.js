/* global io, YT, esc, $, avatar, logo, letItSnow, makeCountdown */
const socket = io();
let S = null;                 // latest state from the server
let lobbySig = '';
let finalSig = '';
let revealSig = '';
const countdown = makeCountdown();

const PW_KEY = 'hhw-host-password';
socket.on('connect', () => socket.emit('host:hello', { password: localStorage.getItem(PW_KEY) || '' }));
socket.on('host:denied', ({ reason } = {}) => showPasswordGate(reason));
socket.on('state', () => { $('#gate').hidden = true; });

function showPasswordGate(reason) {
  const gate = $('#gate');
  gate.hidden = false;
  if (reason === 'notset') {
    gate.innerHTML = `<div class="gate-card"><h1 class="logo">${logo()}</h1>
      <p>The TV screen is locked because no host password has been set.</p>
      <p class="muted">Add a <b>HOST_PASSWORD</b> environment variable in your hosting settings (Render → your service → Environment), then reload this page.</p>
      <p class="muted">Joining as a player? <a href="/">Go to the player page</a>.</p></div>`;
    return;
  }
  if (reason === 'wrong') localStorage.removeItem(PW_KEY);
  gate.innerHTML = `<form class="gate-card" id="gateForm"><h1 class="logo">${logo()}</h1>
      <p>Enter the host password to open the TV screen.</p>
      <input id="gatePw" type="password" autocomplete="current-password" placeholder="Host password" autofocus>
      <button class="btn primary" type="submit">Open TV screen</button>
      <div class="err">${reason === 'wrong' ? 'That password is not right.' : ''}</div>
      <p class="muted">Joining as a player? <a href="/">Go to the player page</a>.</p></form>`;
  $('#gateForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const pw = $('#gatePw').value;
    if (!pw) return;
    localStorage.setItem(PW_KEY, pw);
    socket.emit('host:hello', { password: pw });
  });
  $('#gatePw').focus();
}

// Free hosts put the game to sleep when nobody visits; a light ping keeps it awake while this screen is open.
setInterval(() => { fetch('/ping', { cache: 'no-store' }).catch(() => {}); }, 4 * 60 * 1000);
socket.on('state', (s) => { S = s; render(); });
socket.on('laugh', ({ color }) => spawnLaugh(color));
socket.on('notice', (msg) => toast(msg));
socket.on('disconnect', () => toast(S?.online ? 'Lost connection to the game server. Reconnecting…' : 'Lost connection to the game server. Is its window still open?', 600000));
socket.on('connect', () => hideToast());

letItSnow(60);

// ---------------------------------------------------------------------------
function render() {
  if (!S) return;
  $('#lobby').hidden = S.phase !== 'lobby';
  $('#game').hidden = S.phase !== 'playing';
  $('#final').hidden = S.phase !== 'final';
  $('#snow').style.display = S.phase === 'playing' ? 'none' : '';
  if (S.phase !== 'playing') Player.destroy();
  if (S.phase === 'lobby') renderLobby();
  if (S.phase === 'playing') renderGame();
  if (S.phase === 'final') renderFinal();
  const needsClick = S.phase === 'playing' && navigator.userActivation && !navigator.userActivation.hasBeenActive;
  $('#activate').hidden = !needsClick;
}

// ---------------------------------------------------------------------------
// Lobby
// ---------------------------------------------------------------------------
const SETTINGS = [
  { key: 'maxVideos', label: 'Videos per player', opts: [[1, '1'], [2, '2'], [3, '3']], note: 'The most each player can add. Fewer is fine.' },
  { key: 'guessSeconds', label: 'Guess time', opts: [[10, '10s'], [15, '15s'], [20, '20s'], [30, '30s']], note: 'Time to lock in guesses after each video.' },
  { key: 'maxWatchSeconds', label: 'Max watch time', opts: [[0, 'Whole video'], [30, '30s'], [60, '1 min'], [90, '1.5 min'], [120, '2 min']] },
  { key: 'guessPoints', label: 'Right guess', opts: [[100, '100 pts'], [200, '200 pts']] },
  { key: 'laughPoints', label: 'Each 😂', opts: [[25, '25 pts'], [50, '50 pts'], [100, '100 pts']] },
];

function renderLobby() {
  const sig = JSON.stringify([S.players, S.settings, S.joinUrls, S.totalVideos]);
  if (sig === lobbySig) return;
  lobbySig = sig;
  const url = S.joinUrls[0]?.url;
  const players = S.players;
  const withVideos = players.filter((p) => p.count > 0).length;
  const canStart = players.length >= 2 && S.totalVideos >= 1;
  let why = '';
  if (players.length < 2) why = 'Waiting for at least 2 players…';
  else if (!S.totalVideos) why = 'Waiting for someone to add a video…';
  else {
    why = `${players.length} players · ${S.totalVideos} video${S.totalVideos === 1 ? '' : 's'}`;
    if (withVideos < players.length) why += ` · ${players.length - withVideos} still picking`;
    if (players.length < 3) why += ' · (more fun with 3+)';
  }

  $('#lobby').innerHTML = `
    <div class="left">
      <h1 class="logo">${logo()}</h1>
      <p class="tagline">Everyone sends in funny videos. Can you guess who sent each one?</p>
      ${url ? `
      <div class="join-card">
        <img src="/qr.svg?u=${encodeURIComponent(url)}" alt="QR code">
        <div>
          <p class="step">Scan with your phone camera, or go to</p>
          <div class="url">${esc(url.replace(/^https?:\/\//, ''))}</div>
          <p class="hint">${S.online ? '📱 Works on Wi-Fi or mobile data.' : '📶 Phones must be on the same Wi-Fi as this computer.'}</p>
          ${S.joinUrls.length > 1 ? `
            <div class="hint">Phones can't connect? Try another network address:
              <select id="ipSelect">${S.joinUrls.map((u) => `<option value="${esc(u.address)}">${esc(u.address)} (${esc(u.name)})</option>`).join('')}</select>
            </div>` : ''}
        </div>
      </div>` : '<p class="no-network">⚠️ This computer isn\'t connected to a network. Connect to Wi-Fi, then restart the game.</p>'}
      <div class="panel">
        <h2>How to play</h2>
        <div class="muted" style="line-height:1.6;font-size:1.1em">
          1. Join on your phone and paste links to funny YouTube, TikTok, or Instagram Reel videos. Keep them secret!<br>
          2. The videos play here on the TV, one at a time.<br>
          3. On your phone, guess who sent each one (<b>${S.settings.guessPoints} pts</b>) and tap 😂 if it's funny. The sender gets <b>${S.settings.laughPoints} pts</b> per laugh.
        </div>
      </div>
    </div>
    <div class="right">
      <div class="panel players-panel">
        <h2>Players <small>${players.length} joined</small></h2>
        ${players.length ? `<div class="player-grid">${players.map(playerChip).join('')}</div>` : '<div class="empty">Nobody yet. Scan the code to join! 🎄</div>'}
      </div>
      <div class="panel">
        <h2>Settings</h2>
        <div class="settings">
          ${SETTINGS.map((s) => `
            <label>${s.label}</label>
            <div class="seg">${s.opts.map(([v, l]) => `<button data-setting="${s.key}" data-value="${v}" class="${S.settings[s.key] === v ? 'on' : ''}">${l}</button>`).join('')}</div>
            ${s.note ? `<div class="note">${s.note}</div>` : ''}`).join('')}
        </div>
      </div>
      <div class="start-row">
        <button class="btn primary" data-act="start" ${canStart ? '' : 'disabled'}>Start the show ▶<kbd>Enter</kbd></button>
        <span class="why">${esc(why)}</span>
      </div>
    </div>`;
  const sel = $('#ipSelect');
  if (sel) sel.addEventListener('change', () => socket.emit('host:preferIp', sel.value));
}

function playerChip(p) {
  const dots = Array.from({ length: S.settings.maxVideos }, (_, i) => (i < p.count ? '<b>●</b>' : '○')).join('');
  return `<div class="pchip ${p.connected ? '' : 'off'}">
    ${avatar(p)}
    <div style="min-width:0">
      <div class="name">${esc(p.name)}</div>
      <div class="dots">${dots} ${p.count ? '' : '<span>picking…</span>'}</div>
    </div>
    <button class="kick" data-kick="${esc(p.id)}" title="Remove player">✕</button>
  </div>`;
}

// ---------------------------------------------------------------------------
// In-game
// ---------------------------------------------------------------------------
function renderGame() {
  const r = S.round;
  if (!r) return;
  if (r.key !== Player.key) Player.load(r);

  $('#count').innerHTML = `Video ${r.index} <small>of ${r.total}</small>`;
  $('#guessedCount').textContent = r.stage === 'reveal' ? '' : `🗳 ${r.guessedIds.length}/${r.eligibleIds.length} guessed`;

  const ctl = {
    watching: `${r.video?.platform === 'instagram' ? '' : '<button class="btn" data-act="pause">⏯ Pause<kbd>Space</kbd></button>'}
               <button class="btn" data-act="replay">↺ Restart</button>
               <button class="btn main" data-act="done">✓ Done watching<kbd>Enter</kbd></button>
               <button class="btn" data-act="skip">⏭ Skip video</button>`,
    guessing: `<button class="btn main" data-act="revealNow">Reveal now<kbd>Enter</kbd></button>
               <button class="btn" data-act="skip">⏭ Skip video</button>`,
    reveal: `<button class="btn main" data-act="next">${r.isLast ? 'Final results 🏆' : 'Next video ▶'}<kbd>Enter</kbd></button>`,
  }[r.stage];
  $('#controls').innerHTML = ctl + `<button class="btn" data-act="end">⏹ End game</button><button class="btn" data-act="fullscreen" title="Fullscreen (F)">⛶</button>`;

  if (r.stage === 'guessing') {
    Player.onGuessing();
    countdown.set(r.remainingMs);
    const byId = Object.fromEntries(S.players.map((p) => [p.id, p]));
    $('#guessOverlay').innerHTML = `
      <h2>Who sent it? 🤔</h2>
      <div class="timer" id="timer">${countdown.left()}</div>
      <p class="muted" style="font-size:1.5em;margin:0">Lock in your guess on your phone!</p>
      <div class="voters">${r.eligibleIds.map((id) => byId[id]).filter(Boolean).map((p) => `
        <div class="voter ${r.guessedIds.includes(p.id) ? 'done' : ''}">${avatar(p)}<span>${esc(p.name)}</span></div>`).join('')}
      </div>`;
  }
  $('#guessOverlay').hidden = r.stage !== 'guessing';

  if (r.stage === 'reveal') {
    Player.destroy(true);
    renderReveal(r);
  } else revealSig = '';
  $('#revealOverlay').hidden = r.stage !== 'reveal';
}

function renderReveal(r) {
  const sig = r.key + JSON.stringify(S.leaderboard);
  if (sig === revealSig) return;
  revealSig = sig;
  const res = r.results;
  const byId = Object.fromEntries(S.leaderboard.map((p) => [p.id, p]));
  const sub = byId[res.submitterId] || { name: '(left the game)', avatar: '👻', color: '#555' };
  const nm = (id) => esc(byId[id]?.name || '?');
  const correct = res.correct.length
    ? `<div class="res-row"><span class="icon">🕵️</span><div><div class="muted">Guessed right</div><div class="names">${res.correct.map((id) => `<span class="n">${nm(id)}</span>`).join('')}</div></div><span class="pts">+${res.guessPoints} each</span></div>`
    : '<div class="res-row"><span class="icon">🥸</span><div>Nobody guessed it!</div></div>';
  const wrong = res.wrong.length
    ? `<div class="res-row"><span class="icon">🙈</span><div><div class="muted">Fooled</div><div class="names">${res.wrong.map((w) => `<span><span class="n">${nm(w.id)}</span> <span class="arrow">guessed ${nm(w.guessed)}</span></span>`).join('')}</div></div></div>`
    : '';
  const laughs = `<div class="res-row"><span class="icon">😂</span><div>${res.laughs ? `${res.laughs} laugh${res.laughs === 1 ? '' : 's'}` : 'No laughs… tough crowd'}</div>${res.laughTotal ? `<span class="pts">+${res.laughTotal} for ${esc(sub.name)}</span>` : ''}</div>`;
  $('#revealOverlay').innerHTML = `
    <div class="reveal-main">
      <p class="label">That video was sent by…</p>
      <div class="big-who">${avatar(sub)}<span>${esc(sub.name)}</span></div>
      ${correct}${wrong}${laughs}
      <div class="next-row"><button class="btn primary" data-act="next">${r.isLast ? 'See final results 🏆' : 'Next video ▶'}<kbd>Enter</kbd></button></div>
    </div>
    ${scoreboard(S.leaderboard.slice(0, 10), 'Scores')}`;
}

function scoreboard(list, title, detail) {
  return `<div class="board"><h3>${title}</h3>${list.map((p, i) => `
    <div class="brow">
      <span class="rank">${i + 1}</span>${avatar(p)}
      <span class="name">${esc(p.name)}${detail ? `<div class="detail">🕵️ ${p.correct} right · 😂 ${p.laughsReceived} laughs · 🥸 fooled ${p.fooled}</div>` : ''}</span>
      <span class="score">${p.score}</span>
    </div>`).join('')}</div>`;
}

// ---------------------------------------------------------------------------
// Final results
// ---------------------------------------------------------------------------
function renderFinal() {
  const sig = JSON.stringify([S.leaderboard, S.awards]);
  if (sig === finalSig) return;
  finalSig = sig;
  const lb = S.leaderboard;
  const top = [lb[1], lb[0], lb[2]];
  $('#final').innerHTML = `
    <div>
      <h1 class="logo">${logo()}<span class="sub">Final scores 🏆</span></h1>
      <div class="podium">${top.map((p, i) => p ? `
        <div class="pod p${[2, 1, 3][i]}">${avatar(p)}<div class="nm">${esc(p.name)}</div><div class="sc">${p.score}</div><div class="block">${[2, 1, 3][i]}</div></div>` : '').join('')}
      </div>
      <div class="awards">${S.awards.map((a) => `
        <div class="award"><div class="i">${a.icon}</div><div class="t">${a.title}</div><div class="w">${a.who.map(esc).join(' & ')}</div><div class="d">${a.detail}</div></div>`).join('')}
      </div>
      <div class="final-btns">
        <button class="btn primary" data-act="playAgain">🔁 Play again (same players)</button>
        <button class="btn" data-act="newGame">🆕 New game</button>
      </div>
    </div>
    ${scoreboard(lb, 'Everyone', true)}`;
}

// ---------------------------------------------------------------------------
// Video player: YouTube IFrame API, TikTok Embed Player, Instagram embed
// ---------------------------------------------------------------------------
let ytPromise = null;
function loadYouTubeApi() {
  if (window.YT && window.YT.Player) return Promise.resolve();
  if (!ytPromise) {
    ytPromise = new Promise((resolve, reject) => {
      window.onYouTubeIframeAPIReady = resolve;
      const s = document.createElement('script');
      s.src = 'https://www.youtube.com/iframe_api';
      s.onerror = () => { ytPromise = null; reject(new Error('offline')); };
      document.head.appendChild(s);
    });
  }
  return ytPromise;
}

const YT_ERRORS = {
  2: "This YouTube link is broken.",
  5: "YouTube couldn't play this video in the browser.",
  100: 'This YouTube video was removed or made private.',
  101: "The uploader doesn't allow this video to play outside YouTube.",
  150: "The uploader doesn't allow this video to play outside YouTube (or it's age-restricted).",
  153: "YouTube refused to play this video here.",
};

const Player = {
  key: null, video: null, yt: null, frame: null,
  state: 'idle', ended: false, playedMs: 0, lastTick: 0,
  ttLast: 0, timers: [],

  load(round) {
    this.destroy();
    this.key = round.key;
    this.video = round.video;
    if (!this.video) return;
    $('#introLayer').innerHTML = `<div class="intro"><div><div class="sub">Video</div><div class="num">${round.index}</div><div class="sub">of ${round.total} · Who sent it? 🤔</div></div></div>`;
    this.later(() => { $('#introLayer').innerHTML = ''; }, 2600);
    this.later(() => this.mount(), 1900);
  },

  later(fn, ms) { this.timers.push(setTimeout(fn, ms)); },

  mount() {
    const v = this.video;
    const key = this.key;
    const box = $('#videoBox');
    box.className = v.platform === 'instagram' ? 'insta' : v.vertical || v.platform === 'tiktok' ? 'tall' : 'wide';
    box.innerHTML = '';
    this.state = 'loading';
    this.lastTick = performance.now();

    if (v.platform === 'youtube') {
      const div = document.createElement('div');
      box.appendChild(div);
      loadYouTubeApi().then(() => {
        if (key !== this.key) return;
        this.yt = new YT.Player(div, {
          videoId: v.vid,
          playerVars: { autoplay: 1, playsinline: 1, rel: 0, start: v.start || 0, iv_load_policy: 3, fs: 0, origin: location.origin },
          events: {
            onReady: (e) => { if (key === this.key) e.target.playVideo(); },
            onStateChange: (e) => {
              if (key !== this.key) return;
              if (e.data === 1) { this.state = 'playing'; this.clearMsg(); }
              else if (e.data === 2) this.state = 'paused';
              else if (e.data === 0) this.markEnded();
            },
            onError: (e) => { if (key === this.key) this.fail(YT_ERRORS[e.data] || `YouTube error ${e.data}.`); },
          },
        });
      }).catch(() => this.fail("Couldn't reach YouTube. Is this computer online?"));
    } else if (v.platform === 'tiktok') {
      const params = new URLSearchParams({
        autoplay: 1, loop: 0, controls: 1, progress_bar: 1, play_button: 1, volume_control: 1,
        fullscreen_button: 0, timestamp: 1, music_info: 0, description: 0, rel: 0, native_context_menu: 0, closed_caption: 1,
      });
      this.frame = this.makeFrame(`https://www.tiktok.com/player/v1/${encodeURIComponent(v.vid)}?${params}`);
      box.appendChild(this.frame);
    } else if (v.platform === 'instagram') {
      this.frame = this.makeFrame(`https://www.instagram.com/reel/${encodeURIComponent(v.vid)}/embed/`);
      this.frame.setAttribute('scrolling', 'no');
      box.appendChild(this.frame);
      this.msg('👆 Click the Reel to play it. Press <b>Done watching</b> when it ends.');
      // Instagram tells us nothing, so assume it's playing a few seconds after loading (for the time limit).
      this.later(() => { if (key === this.key) this.state = 'playing'; }, 6000);
    }

    this.later(() => {
      if (key === this.key && this.state !== 'playing' && !this.ended) {
        this.msg('Video not starting? Click it to play, or press <b>Skip video</b>.');
      }
    }, 12000);
  },

  makeFrame(src) {
    const f = document.createElement('iframe');
    f.src = src;
    f.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture; clipboard-write';
    f.referrerPolicy = 'strict-origin-when-cross-origin';
    return f;
  },

  ttSend(type, value) {
    if (!this.frame || this.video?.platform !== 'tiktok') return;
    const msg = { type, 'x-tiktok-player': true };
    if (value !== undefined) msg.value = value;
    this.frame.contentWindow?.postMessage(msg, '*');
  },

  onTikTokMessage(ev) {
    if (!this.frame || ev.source !== this.frame.contentWindow) return;
    let d = ev.data;
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch { return; } }
    if (!d || !d['x-tiktok-player']) return;
    if (d.type === 'onPlayerReady') this.ttSend('play');
    else if (d.type === 'onStateChange') {
      if (d.value === 1) { this.state = 'playing'; this.clearMsg(); }
      else if (d.value === 2) this.state = 'paused';
      else if (d.value === 0) this.markEnded();
    } else if (d.type === 'onCurrentTime' && d.value) {
      const { currentTime: t, duration: dur } = d.value;
      // Some TikToks loop instead of ending: treat a jump back to the start as the end.
      if (dur > 0 && (t >= dur - 0.25 || (this.ttLast > dur - 1.5 && t < this.ttLast - 2))) this.markEnded();
      this.ttLast = t;
    } else if (d.type === 'onError') {
      this.fail("TikTok couldn't play this video (it may be private or removed).");
    }
  },

  tick() {
    const now = performance.now();
    const dt = now - this.lastTick;
    this.lastTick = now;
    if (!this.key || this.ended || this.state !== 'playing') return;
    this.playedMs += dt;
    const cap = S?.settings?.maxWatchSeconds || 0;
    if (cap && this.playedMs >= cap * 1000) this.markEnded();
  },

  markEnded() {
    if (this.ended || !this.key) return;
    this.ended = true;
    this.pause();
    socket.emit('host:videoEnded', this.key);
  },

  pause() {
    try {
      if (this.yt?.pauseVideo) this.yt.pauseVideo();
      this.ttSend('pause');
    } catch { /* ignore */ }
  },

  togglePause() {
    const p = this.video?.platform;
    if (p === 'instagram') return toast('Click the Reel itself to pause Instagram videos.');
    if (p === 'youtube' && this.yt?.getPlayerState) {
      if (this.yt.getPlayerState() === 1) this.yt.pauseVideo(); else this.yt.playVideo();
    } else if (p === 'tiktok') {
      this.ttSend(this.state === 'playing' ? 'pause' : 'play');
    }
  },

  restart() {
    const p = this.video?.platform;
    this.playedMs = 0;
    this.ttLast = 0;
    if (p === 'youtube' && this.yt?.seekTo) { this.yt.seekTo(this.video.start || 0, true); this.yt.playVideo(); }
    else if (p === 'tiktok') { this.ttSend('seekTo', 0); this.ttSend('play'); }
    else if (p === 'instagram' && this.frame) { const s = this.frame.src; this.frame.src = 'about:blank'; this.frame.src = s; }
  },

  onGuessing() {
    this.ended = true;
    // Instagram can't be paused from here, so remove it to stop the sound.
    if (this.video?.platform === 'instagram') this.destroy(true);
    else this.pause();
    this.clearMsg();
  },

  fail(text) {
    let n = 15;
    const key = this.key;
    const show = () => {
      if (key !== this.key) return;
      this.msg(`😬 ${esc(text)}<br><button class="btn primary" data-act="skip">Skip this video (${n})</button>`, true);
    };
    show();
    const iv = setInterval(() => {
      if (key !== this.key || S.round?.stage !== 'watching') return clearInterval(iv);
      n--;
      if (n <= 0) { clearInterval(iv); socket.emit('host:skip'); } else show();
    }, 1000);
  },

  msg(html, isError) {
    const el = $('#videoMsg');
    el.innerHTML = html;
    el.className = isError ? 'error' : '';
    el.hidden = false;
  },
  clearMsg() { $('#videoMsg').hidden = true; },

  destroy(keepKey) {
    this.timers.forEach(clearTimeout);
    this.timers = [];
    try { this.yt?.destroy(); } catch { /* ignore */ }
    this.yt = null;
    this.frame = null;
    $('#videoBox').innerHTML = '';
    $('#introLayer').innerHTML = '';
    this.clearMsg();
    if (!keepKey) { this.key = null; this.video = null; }
    this.state = 'idle';
    this.playedMs = 0;
    this.ttLast = 0;
    if (!keepKey) this.ended = false;
  },
};
window.addEventListener('message', (ev) => Player.onTikTokMessage(ev));
setInterval(() => Player.tick(), 250);
setInterval(() => {
  const t = $('#timer');
  if (t && S?.round?.stage === 'guessing') {
    const left = countdown.left();
    t.textContent = left;
    t.classList.toggle('low', left <= 5);
  }
}, 200);

// ---------------------------------------------------------------------------
// Laughs
// ---------------------------------------------------------------------------
function spawnLaugh(color) {
  const el = document.createElement('div');
  el.className = 'laugh';
  el.textContent = Math.random() < 0.15 ? '🤣' : '😂';
  el.style.left = (5 + Math.random() * 85) + 'vw';
  el.style.setProperty('--dx', (Math.random() * 20 - 10) + 'vw');
  el.style.setProperty('--rot', (Math.random() * 60 - 30) + 'deg');
  el.style.filter = `drop-shadow(0 0 12px ${color})`;
  $('#laughLayer').appendChild(el);
  setTimeout(() => el.remove(), 3400);
}

// ---------------------------------------------------------------------------
// Controls
// ---------------------------------------------------------------------------
function act(name) {
  const stage = S?.round?.stage;
  switch (name) {
    case 'start': socket.emit('host:start'); break;
    case 'pause': Player.togglePause(); break;
    case 'replay': Player.restart(); break;
    case 'done': if (stage === 'watching') { Player.markEnded(); } break;
    case 'revealNow': socket.emit('host:revealNow'); break;
    case 'next': socket.emit('host:next'); break;
    case 'skip': socket.emit('host:skip'); break;
    case 'end': if (confirm('End the game now and show final scores?')) socket.emit('host:end'); break;
    case 'playAgain': socket.emit('host:playAgain'); break;
    case 'newGame': if (confirm('Start a brand new game? Everyone will need to join again.')) socket.emit('host:newGame'); break;
    case 'fullscreen': toggleFullscreen(); break;
    default:
  }
}

document.addEventListener('click', (e) => {
  $('#activate').hidden = true;
  const b = e.target.closest('[data-act]');
  if (b) return act(b.dataset.act);
  const s = e.target.closest('[data-setting]');
  if (s) return socket.emit('host:settings', { [s.dataset.setting]: Number(s.dataset.value) });
  const k = e.target.closest('[data-kick]');
  if (k && confirm('Remove this player from the game?')) socket.emit('host:kick', k.dataset.kick);
});

document.addEventListener('keydown', (e) => {
  if (e.target.matches('input, select, textarea') || e.repeat) return;
  const stage = S?.round?.stage;
  if (e.key === 'Enter') {
    e.preventDefault();
    if (S?.phase === 'lobby') act('start');
    else if (stage === 'watching') act('done');
    else if (stage === 'guessing') act('revealNow');
    else if (stage === 'reveal') act('next');
  } else if (e.key === ' ' && stage === 'watching') { e.preventDefault(); act('pause'); }
  else if (e.key === 'f' || e.key === 'F') toggleFullscreen();
});

// Clicking inside a video steals keyboard focus; hand it back so shortcuts keep working.
window.addEventListener('blur', () => {
  setTimeout(() => {
    if (document.activeElement && document.activeElement.tagName === 'IFRAME') document.activeElement.blur();
  }, 400);
});

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.().catch(() => {});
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
