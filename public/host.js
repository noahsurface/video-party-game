/* global io, YT, esc, $, avatar, logo, channel, trackingSweep, makeCountdown */
const socket = io();
let S = null;                 // latest state from the server
let lobbySig = '';
let finalSig = '';
let revealSig = '';
let lastScene = '';
let replaying = false;        // host is re-watching the video from the reveal screen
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
      <p class="osd">Locked: no host password has been set.</p>
      <p>Add a <b>HOST_PASSWORD</b> environment variable in your hosting settings (Render → your service → Environment), then reload this page.</p>
      <p>Joining as a player? <a href="/">Go to the player page</a>.</p></div>`;
    return;
  }
  if (reason === 'wrong') localStorage.removeItem(PW_KEY);
  gate.innerHTML = `<form class="gate-card" id="gateForm"><h1 class="logo">${logo()}</h1>
      <p class="osd">Enter host password</p>
      <input id="gatePw" type="password" autocomplete="current-password" autofocus>
      <button class="btn go" type="submit">&#9654; Open TV screen</button>
      <div class="err">${reason === 'wrong' ? 'Wrong password. Try again.' : ''}</div>
      <p>Joining as a player? <a href="/">Go to the player page</a>.</p></form>`;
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
socket.on('laugh', (l) => spawnLaugh(l));
// Commands from the host's phone.
socket.on('remote', (action) => act(action));
socket.on('notice', (msg) => toast(msg));
socket.on('disconnect', () => toast(S?.online ? 'Signal lost. Reconnecting…' : 'Signal lost. Is the game window still open?', 600000));
socket.on('connect', () => hideToast());

// ---------------------------------------------------------------------------
function render() {
  if (!S) return;
  $('#lobby').hidden = S.phase !== 'lobby';
  $('#game').hidden = S.phase !== 'playing';
  $('#final').hidden = S.phase !== 'final';
  const scene = S.phase + (S.round ? S.round.key + S.round.stage : '');
  if (scene !== lastScene) { if (lastScene) trackingSweep(); lastScene = scene; }
  document.body.classList.toggle('in-game', S.phase === 'playing');
  if (S.phase !== 'playing' || S.round?.stage !== 'reveal') replaying = false;
  document.body.classList.toggle('watching', S.phase === 'playing' && (S.round?.stage === 'watching' || replaying));
  if (S.phase !== 'playing') Player.destroy();
  if (S.phase === 'lobby') renderLobby();
  if (S.phase === 'playing') renderGame();
  if (S.phase === 'final') renderFinal();
  const needsClick = S.phase === 'playing' && navigator.userActivation && !navigator.userActivation.hasBeenActive;
  $('#activate').hidden = !needsClick;
}

function clock() {
  const d = new Date();
  const h = d.getHours();
  return `${h < 12 ? 'AM' : 'PM'} ${((h + 11) % 12) + 1}:${String(d.getMinutes()).padStart(2, '0')}`;
}
setInterval(() => { const c = $('#osdClock'); if (c) c.textContent = clock(); }, 5000);

// ---------------------------------------------------------------------------
// Lobby: a VCR blue screen with an on-screen menu
// ---------------------------------------------------------------------------
const SETTINGS = [
  { key: 'mode', label: 'Mode', opts: [['standard', 'Standard'], ['ylyl', 'YLYL']] },
  { key: 'maxVideos', label: 'Videos each', opts: [[1, '1'], [2, '2'], [3, '3']] },
  { key: 'guessSeconds', label: 'Guess time', opts: [[10, '10s'], [15, '15s'], [20, '20s'], [30, '30s']] },
];
const MODE_TEXT = {
  standard: (sc) => `<b>Standard:</b> rate every video 0–3 😂 <span class="dot">●</span> <b>${sc.laugh} pts per 😂</b> to the sender <span class="dot">●</span> <b>Right guess ${sc.guess} pts</b>`,
  ylyl: (sc) => `<b>You Laugh You Lose:</b> laugh and you must press the button <span class="dot">●</span> <b>${sc.laugh} pts</b> to the sender for each person who cracks <span class="dot">●</span> <b>Right guess ${sc.guess} pts</b>`,
};

function renderLobby() {
  const sig = JSON.stringify([S.players, S.settings, S.joinUrls, S.totalVideos]);
  if (sig === lobbySig) return;
  lobbySig = sig;
  const url = S.joinUrls[0]?.url;
  const players = S.players;
  const picking = players.filter((p) => !p.bot && p.count === 0).length;
  const canStart = players.length >= 2 && S.totalVideos >= 1;
  let why;
  if (players.length < 2) why = 'Waiting for 2+ players';
  else if (!S.totalVideos) why = 'Waiting for videos';
  else why = `${S.totalVideos} video${S.totalVideos === 1 ? '' : 's'} loaded${picking ? `<br>${picking} still picking` : ''}${players.length < 3 ? '<br>(better with 3+)' : ''}`;
  const bots = players.filter((p) => p.bot).length;
  if (bots) why += `<br><span class="botnote">Bots borrow spares</span>`;

  $('#lobby').innerHTML = `
    <div class="osd-corner tl osd">&#9654; PLAY</div>
    <div class="osd-corner tr osd"><span id="osdClock">${clock()}</span>&nbsp;&nbsp;SP</div>
    <div class="left">
      <div class="title-block">
        <h1 class="logo">${logo()}</h1>
        <span class="script">the guess-who video show</span>
        <div class="burst"><span>Holiday<br>Special!</span></div>
      </div>
      ${url ? `
      <div class="dial">
        <div class="qr-frame"><img src="/qr.svg?u=${encodeURIComponent(url)}" alt="QR code to join"></div>
        <div>
          <div class="osd small">Scan or go to</div>
          <div class="url ${url.length > 30 ? 'long' : ''}">${esc(url.replace(/^https?:\/\//, '')).replace(/\./g, '.<wbr>')}</div>
          ${S.online ? '' : '<div class="osd net">Phones on the same Wi-Fi</div>'}
          ${S.joinUrls.length > 1 ? `
            <div class="osd net" style="font-size:1.4em">Can't connect? Try:
              <select id="ipSelect">${S.joinUrls.map((u) => `<option value="${esc(u.address)}">${esc(u.address)} (${esc(u.name)})</option>`).join('')}</select>
            </div>` : ''}
        </div>
      </div>` : '<p class="no-network osd">No network found. Connect to Wi-Fi, then restart the game.</p>'}
      <div class="fineprint">
        Send in your funniest clips <span class="dot">●</span> Watch them on the big screen <span class="dot">●</span> Guess who sent each one <span class="dot">●</span> Keep your picks secret!<br>
        ${(MODE_TEXT[S.settings.mode] || MODE_TEXT.standard)(S.scoring)}
      </div>
    </div>
    <div class="right">
      <div class="osd-head osd"><span>Tonight's players</span><span class="count">${String(players.length).padStart(2, '0')} tuned in</span></div>
      <div class="roster ${players.length > 5 ? 'two' : ''}">
        ${players.length ? players.map(playerRow).join('') : '<div class="empty">No signal. Scan the code to join.</div>'}
      </div>
      <div class="menu">
        <div class="osd-head osd"><span>Settings</span><span></span></div>
        ${SETTINGS.map((s) => `
          <div class="mrow"><span>${s.label}</span><span class="opts">${s.opts.map(([v, l]) => `<button data-setting="${s.key}" data-value="${v}" class="${S.settings[s.key] === v ? 'on' : ''}">${l}</button>`).join('')}</span></div>`).join('')}
        <div class="mrow" title="Robot players that guess and laugh on their own, for trying the game with one phone"><span>Test players</span><span class="opts">${[0, 1, 2, 3].map((n) => `<button data-bots="${n}" class="${bots === n ? 'on' : ''}">${n === 0 ? 'Off' : n}</button>`).join('')}</span></div>
      </div>
      <div class="start-row">
        <button class="btn go" data-act="start" ${canStart ? '' : 'disabled'}>&#9654; Start the show<kbd>Enter</kbd></button>
        <span class="why">${why}</span>
      </div>
    </div>
    ${activated() ? '<div class="osd-corner bl osd">CH03 <span class="blink">_</span></div>' : '<button class="osd-corner bl osd act-hint" data-act="activate">&#9654; Click here once: sound + fullscreen</button>'}`;
  const sel = $('#ipSelect');
  if (sel) sel.addEventListener('change', () => socket.emit('host:preferIp', sel.value));
}

const seenRows = new Set(); // only newly joined players get the "tuning in" animation
function playerRow(p, i) {
  const fresh = !seenRows.has(p.id);
  seenRows.add(p.id);
  const tapes = p.bot ? '<span class="bot-tag">TEST</span>' : Array.from({ length: S.settings.maxVideos }, (_, k) => (k < p.count ? '<b>▮</b>' : '▯')).join('');
  return `<div class="prow ${p.connected ? '' : 'off'} ${fresh ? 'new' : ''}">
    <span class="ch">${channel(i)}</span>${avatar(p)}
    <span class="name">${esc(p.name)}${p.host ? ' <i class="host-tag">HOST</i>' : ''}</span>
    <span class="tapes">${tapes}</span>
    ${p.host || p.bot ? '' : `<button class="mkhost" data-makehost="${esc(p.id)}" title="Make this player the host">Make host</button>`}
    <button class="kick" data-kick="${esc(p.id)}" title="Remove player">✕</button>
  </div>`;
}

// ---------------------------------------------------------------------------
// In-game
// ---------------------------------------------------------------------------
function vcrBtn(act, label, sym, opts = {}) {
  return `<button class="vcr-btn ${opts.cls || ''}" data-act="${act}" title="${opts.title || label}"><span class="lbl">${label}${opts.kbd ? ` <kbd>${opts.kbd}</kbd>` : ''}</span><span class="key">${sym}</span></button>`;
}

function renderGame() {
  const r = S.round;
  if (!r) return;
  if (r.key !== Player.key) Player.load(r);

  $('#count').textContent = `Video ${String(r.index).padStart(2, '0')}/${String(r.total).padStart(2, '0')}`;
  $('#guessedCount').textContent = r.stage === 'guessing' ? `Votes ${r.guessedIds.length}/${r.voterIds.length}` : '';
  $('#game').classList.toggle('insta', r.video?.platform === 'instagram');
  updatePlayState();

  const ctl = {
    watching: (r.video?.platform === 'instagram' ? '' : vcrBtn('pause', 'Pause', '▶❚❚', { kbd: 'Space' }))
      + vcrBtn('replay', 'Rew', '◀◀', { title: 'Restart video' })
      + vcrBtn('done', 'Done', '▶▶', { cls: 'main', kbd: 'Enter', title: 'Done watching: start guessing' })
      + vcrBtn('skip', 'Eject', '⏏', { title: 'Skip this video (no points)' }),
    guessing: vcrBtn('revealNow', 'Reveal', '▶▶', { cls: 'main', kbd: 'Enter' }) + vcrBtn('skip', 'Eject', '⏏', { title: 'Skip this video (no points)' }),
    reveal: replaying
      ? (r.video?.platform === 'instagram' ? '' : vcrBtn('pause', 'Pause', '▶❚❚', { kbd: 'Space' }))
        + vcrBtn('replay', 'Rew', '◀◀', { title: 'Restart video' })
        + vcrBtn('backToResults', 'Back', '■', { cls: 'main', kbd: 'Enter', title: 'Back to the results' })
      : vcrBtn('rewatch', 'Replay', '◀◀', { kbd: 'R', title: 'Watch this video again' })
        + vcrBtn('next', r.isLast ? 'Results' : 'Next', '▶', { cls: 'main', kbd: 'Enter' }),
  }[r.stage];
  $('#controls').innerHTML = ctl + vcrBtn('end', 'Stop', '■', { cls: 'rec', title: 'End the game now' }) + vcrBtn('fullscreen', 'Full', '⛶', { kbd: 'F', title: 'Fullscreen' });

  if (r.stage === 'guessing') {
    Player.onGuessing();
    countdown.set(r.remainingMs);
    const byId = Object.fromEntries(S.players.map((p) => [p.id, p]));
    $('#guessOverlay').innerHTML = `
      <h2 class="extrude">Who sent it?</h2>
      <div class="timer extrude hot" id="timer">${countdown.left()}</div>
      <div class="sub osd">Lock in your guess on your phone</div>
      <div class="voters">
        <div class="vh osd"><span>Locked in</span><span>${r.guessedIds.length}/${r.voterIds.length}</span></div>
        <div class="vrow">${r.voterIds.map((id) => byId[id]).filter(Boolean).map((p) => `
          <div class="voter ${r.guessedIds.includes(p.id) ? 'done' : ''}">${avatar(p)}<span class="nm">${esc(p.name)}</span></div>`).join('')}
        </div>
      </div>`;
  }
  $('#guessOverlay').hidden = r.stage !== 'guessing';

  if (r.stage === 'reveal') {
    if (!replaying) Player.destroy(true);
    renderReveal(r);
  } else revealSig = '';
  $('#revealOverlay').hidden = r.stage !== 'reveal' || replaying;
}

function updatePlayState() {
  const el = $('#playState');
  if (!el || !S?.round) return;
  const st = S.round.stage;
  let txt = '▶ PLAY';
  const live = st === 'watching' || replaying;
  if (live && Player.state === 'paused') txt = '❚❚ PAUSE';
  else if (!live) txt = '■ STOP';
  else if (replaying) txt = '◀◀ REPLAY';
  const secs = Math.floor(Player.playedMs / 1000);
  const tc = `${Math.floor(secs / 3600)}:${String(Math.floor(secs / 60) % 60).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;
  el.textContent = `${txt}  ${tc}`;
}
setInterval(updatePlayState, 500);

function renderReveal(r) {
  const sig = r.key + JSON.stringify(S.leaderboard);
  if (sig === revealSig) return;
  revealSig = sig;
  const res = r.results;
  const byId = Object.fromEntries(S.leaderboard.map((p) => [p.id, p]));
  const sub = byId[res.submitterId] || { name: '(left the game)', color: '#888' };
  const nm = (id) => esc(byId[id]?.name || '?');
  const row = (k, v, pts) => `<div class="lrow"><span class="k">${k}</span><span class="fill"></span><span class="v">${v}</span>${pts ? `<span class="fill"></span><span class="pts">${pts}</span>` : ''}</div>`;
  const rows = [
    res.correct.length ? row('Caught it', res.correct.map(nm).join(', '), `+${res.guessPoints} each`) : row('Caught it', 'Nobody!'),
    res.wrong.length ? row('Fooled', res.wrong.map((w) => `${nm(w.id)} <span class="said">(said ${nm(w.guessed)})</span>`).join(', ')) : '',
    S.settings.mode === 'ylyl'
      ? row('Cracked up', res.laughers.length ? res.laughers.map(nm).join(', ') : 'Nobody. Stone faces!', res.laughTotal ? `+${res.laughTotal} ${esc(sub.name)}` : '')
      : row('Laughs', res.laughs ? `😂 ×${res.laughs}` : 'Tough crowd', res.laughTotal ? `+${res.laughTotal} ${esc(sub.name)}` : ''),
  ].join('');
  $('#revealOverlay').innerHTML = `
    <div class="reveal-main">
      <div class="kicker osd">That tape came from…</div>
      <div class="big-who ${sub.name.length > 13 ? 'xlong' : sub.name.length > 9 ? 'long' : ''}" style="--c:${esc(sub.color)}">${avatar(sub)}<span class="n">${esc(sub.name)}</span></div>
      <div class="ledger">${rows}</div>
      <div class="reveal-btns">
        <button class="btn go" data-act="next">${r.isLast ? '▶ Final results' : '▶ Next video'}<kbd>Enter</kbd></button>
        <button class="btn" data-act="rewatch">◀◀ Replay video<kbd>R</kbd></button>
      </div>
    </div>
    ${ratings(S.leaderboard.slice(0, 10), 'Ratings')}`;
}

function ratings(list, title, detail) {
  return `<div class="ratings"><div class="osd-head osd"><span>${title}</span><span>Pts</span></div>${list.map((p, i) => `
    <div class="rrow">
      <span class="rk">${i + 1}</span>${avatar(p)}
      <span class="nm">${esc(p.name)}${detail ? `<span class="det">${p.correct} right ● ${S.settings.mode === 'ylyl' ? `made ${p.laughsReceived} laugh` : `${p.laughsReceived} 😂`} ● fooled ${p.fooled}</span>` : ''}</span>
      <span class="sc">${String(p.score).padStart(4, '0')}</span>
    </div>`).join('')}</div>`;
}

// ---------------------------------------------------------------------------
// Final results: the big infomercial
// ---------------------------------------------------------------------------
function renderFinal() {
  const sig = JSON.stringify([S.leaderboard, S.awards]);
  if (sig === finalSig) return;
  finalSig = sig;
  const lb = S.leaderboard;
  const top = lb[0];
  const tied = lb.filter((p) => top && p.score === top.score);
  const pods = [[lb[1], 2], [lb[0], 1], [lb[2], 3]];
  $('#final').innerHTML = `
    <div class="osd-corner tl osd">■ STOP</div>
    <div class="left">
      <span class="script kick-script">and the winner is…</span>
      <div class="winner extrude">${tied.length > 1 ? 'A tie!' : esc(top?.name || '')}</div>
      <div class="podium">${pods.map(([p, place]) => p ? `
        <div class="pod p${place}" style="--c:${esc(p.color)}">${avatar(p)}<div class="nm">${esc(p.name)}</div>
          <div class="block"><span class="pl">${place}</span><span class="sc">${p.score}</span></div></div>` : '').join('')}
      </div>
      <div class="final-btns">
        <button class="btn go" data-act="playAgain">◀◀ Play again (same players)</button>
        <button class="btn" data-act="newGame">⏏ New game</button>
      </div>
    </div>
    <div style="display:flex;flex-direction:column;gap:2em;min-width:0">
      <div class="stickers">${S.awards.map((a) => `
        <div class="burst sticker"><div><div class="t">${esc(a.title)}!</div><div class="w">${a.who.map(esc).join(' & ')}</div></div></div>`).join('')}
      </div>
      ${ratings(lb, 'Final ratings', true)}
    </div>`;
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

// Captions off, even if the browser's YouTube account has them switched on.
// (cc_load_policy: 0 only stops the embed from forcing them on.)
function captionsOff(player) {
  try {
    player.setOption?.('captions', 'track', {});
    player.unloadModule?.('captions');
    player.unloadModule?.('cc');
  } catch { /* older players: nothing to do */ }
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
    $('#introLayer').innerHTML = `<div class="intro">
      <div class="osd-corner tl osd">&#9654; PLAY</div><div class="osd-corner tr osd">SP</div>
      <div class="splat"><div><div class="lbl">Video</div><div class="num">${String(round.index).padStart(2, '0')}</div><div class="lbl of">of ${round.total}</div></div></div>
    </div>`;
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
      // A see-through layer over the video: the mouse never reaches YouTube, so it never
      // pops up its title bar or controls. Clicking it pauses/plays instead.
      const shield = document.createElement('div');
      shield.className = 'yt-shield';
      shield.addEventListener('click', () => this.togglePause());
      box.appendChild(shield);
      loadYouTubeApi().then(() => {
        if (key !== this.key) return;
        this.yt = new YT.Player(div, {
          videoId: v.vid,
          // controls: 0 hides YouTube's control bar; disablekb: 1 turns off its keyboard shortcuts
          // (Space/Enter/F on the TV page are the game's own).
          playerVars: { autoplay: 1, controls: 0, disablekb: 1, playsinline: 1, rel: 0, start: v.start || 0, iv_load_policy: 3, fs: 0, cc_load_policy: 0, origin: location.origin },
          events: {
            onReady: (e) => { if (key === this.key) { captionsOff(e.target); e.target.playVideo(); } },
            onStateChange: (e) => {
              if (key !== this.key) return;
              if (e.data === 1) { this.state = 'playing'; this.clearMsg(); captionsOff(e.target); }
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
        fullscreen_button: 0, timestamp: 1, music_info: 0, description: 0, rel: 0, native_context_menu: 0, closed_caption: 0,
      });
      this.frame = this.makeFrame(`https://www.tiktok.com/player/v1/${encodeURIComponent(v.vid)}?${params}`);
      box.appendChild(this.frame);
    } else if (v.platform === 'instagram') {
      this.frame = this.makeFrame(`https://www.instagram.com/reel/${encodeURIComponent(v.vid)}/embed/`);
      this.frame.setAttribute('scrolling', 'no');
      box.appendChild(this.frame);
      // Instagram tells us nothing, so assume it's playing a few seconds after loading (for the time limit).
      this.later(() => { if (key === this.key) this.state = 'playing'; }, 6000);
    }

    this.later(() => {
      if (key === this.key && this.state !== 'playing' && !this.ended) {
        this.msg('Not starting? Click the video, or press <b>Eject</b> to skip.');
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
    // TikTok starts muted when it autoplays; ask for sound (allowed once this screen has had a click).
    if (d.type === 'onPlayerReady') { this.ttSend('unMute'); this.ttSend('play'); }
    else if (d.type === 'onStateChange') {
      if (d.value === 1) { if (this.state !== 'playing') this.ttSend('unMute'); this.state = 'playing'; this.clearMsg(); }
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
  },

  // Watch the video again from the results screen (no points change).
  replay() {
    if (!this.video || S?.round?.stage !== 'reveal') return;
    replaying = true;
    socket.emit('host:replaying', true);
    this.destroy(true);
    this.ended = false;
    this.mount();
    render();
  },
  stopReplay() {
    if (!replaying) return;
    replaying = false;
    socket.emit('host:replaying', false);
    this.destroy(true);
    this.ended = true;
    render();
  },

  markEnded() {
    if (replaying) return this.stopReplay();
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
    else if (p === 'tiktok') { this.ttSend('seekTo', 0); this.ttSend('unMute'); this.ttSend('play'); }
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
      if (replaying) return this.msg(`Tracking error: ${esc(text)}<br><button class="btn go" data-act="backToResults">■ Back to results</button>`, true);
      this.msg(`Tracking error: ${esc(text)}<br><button class="btn go" data-act="skip">⏏ Skip this video (${n})</button>`, true);
    };
    show();
    const iv = setInterval(() => {
      if (replaying) { clearInterval(iv); return; }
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
// Laughs float up the empty space on either side of the video, never over it.
function laughLanes() {
  const W = window.innerWidth;
  const showingVideo = S?.round?.stage === 'watching' || replaying;
  const box = $('#videoBox').getBoundingClientRect();
  // No video on screen (countdown/results): keep to the outer edges, clear of the big text.
  const left = showingVideo && box.width ? box.left : W * 0.15;
  const right = showingVideo && box.width ? box.right : W * 0.85;
  return [[0, left], [right, W]];
}

function spawnLaugh({ count = 1, mode, player } = {}) {
  for (let k = 0; k < Math.min(count, 3); k++) setTimeout(() => floatOne(mode, player), k * 220);
}

function floatOne(mode, player) {
  const el = document.createElement('div');
  if (mode === 'ylyl' && player) {
    // You Laugh You Lose: everyone sees who cracked.
    el.className = 'laugh lost';
    el.innerHTML = `${avatar(player)}<span class="nm">${esc(player.name)}</span><span class="ha">HA!</span>`;
  } else {
    el.className = 'laugh';
    el.textContent = '😂';
    if (player?.color) el.style.filter = `drop-shadow(0.06em 0.06em 0 ${player.color})`;
  }
  el.style.visibility = 'hidden';
  $('#laughLayer').appendChild(el);
  const lanes = laughLanes().map(([a, b]) => ({ a, b, w: b - a }));
  const widest = Math.max(...lanes.map((l) => l.w));
  // (offsetWidth ignores the rise animation's scale.) It grows ~10% and tilts while rising, so leave a margin; shrink it if even the widest lane is tight.
  let w = el.offsetWidth;
  const maxW = (widest - 16) / 1.35;
  if (w > maxW && maxW > 10) {
    const fs = parseFloat(getComputedStyle(el).fontSize);
    el.style.fontSize = (fs * maxW / w) + 'px';
    w = el.offsetWidth;
  }
  const need = w * 1.35 + 16;
  const pool = lanes.filter((l) => l.w >= need);
  const usable = pool.length ? pool : [lanes.sort((x, y) => y.w - x.w)[0]];
  // Pick a side, weighted by how much room it has.
  let at = Math.random() * usable.reduce((n, l) => n + l.w, 0);
  let lane = usable[0];
  for (const l of usable) { if (at < l.w) { lane = l; break; } at -= l.w; }
  const pad = w * 0.18 + 8;
  const room = Math.max(0, lane.w - w - 2 * pad);
  el.style.left = (lane.a + pad + Math.random() * room) + 'px';
  el.style.setProperty('--dx', ((Math.random() * 2 - 1) * Math.min(room / 3, 30)) + 'px');
  el.style.setProperty('--rot', (Math.random() * 30 - 15) + 'deg');
  el.style.visibility = '';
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
    case 'rewatch': if (stage === 'reveal' && !replaying) Player.replay(); break;
    case 'backToResults': Player.stopReplay(); break;
    case 'done': if (stage === 'watching') { Player.markEnded(); } break;
    case 'revealNow': socket.emit('host:revealNow'); break;
    case 'next': replaying = false; socket.emit('host:next'); break;
    case 'skip': socket.emit('host:skip'); break;
    case 'end': if (confirm('End the game now and show final scores?')) socket.emit('host:end'); break;
    case 'playAgain': socket.emit('host:playAgain'); break;
    case 'newGame': if (confirm('Start a brand new game? Everyone will need to join again.')) socket.emit('host:newGame'); break;
    case 'fullscreen': toggleFullscreen(); break;
    case 'activate': if (!document.fullscreenElement) toggleFullscreen(); break;
    default:
  }
}

// Browsers only allow sound (and fullscreen) after a click on this screen.
function activated() { return !navigator.userActivation || navigator.userActivation.hasBeenActive; }

document.addEventListener('click', (e) => {
  const overlay = $('#activate');
  if (!overlay.hidden) {
    overlay.hidden = true;
    if (!document.fullscreenElement) toggleFullscreen();
  }
  const hint = $('.act-hint');
  if (hint) hint.outerHTML = '<div class="osd-corner bl osd">CH03 <span class="blink">_</span></div>';
  const mh = e.target.closest('[data-makehost]');
  if (mh) return socket.emit('host:makeHost', mh.dataset.makehost);
  const b = e.target.closest('[data-act]');
  if (b) return act(b.dataset.act);
  const s = e.target.closest('[data-setting]');
  if (s) {
    const v = s.dataset.value;
    return socket.emit('host:settings', { [s.dataset.setting]: /^\d+$/.test(v) ? Number(v) : v });
  }
  const bt = e.target.closest('[data-bots]');
  if (bt) return socket.emit('host:bots', Number(bt.dataset.bots));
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
    else if (stage === 'reveal') act(replaying ? 'backToResults' : 'next');
  } else if (e.key === ' ' && (stage === 'watching' || replaying)) { e.preventDefault(); act('pause'); }
  else if ((e.key === 'r' || e.key === 'R') && stage === 'reveal' && !replaying) act('rewatch');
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
