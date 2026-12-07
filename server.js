// Clipo Clipo — a phone-controlled party game.
// Run with:  node server.js   (or double-click the start script for your OS)

const path = require('path');
const fs = require('fs');
const os = require('os');
const http = require('http');
const crypto = require('crypto');
const { exec } = require('child_process');
const express = require('express');
const { Server } = require('socket.io');
const QRCode = require('qrcode');
const { resolveLink } = require('./links');
const { SYMBOL_IDS, COLOR_VALUES } = require('./public/palette');

const START_PORT = Number(process.env.PORT) || 3000;
const SAVE_FILE = path.join(__dirname, 'saved-game.json');
const ALLOW_REMOTE_HOST = process.env.ALLOW_REMOTE_HOST === '1';
// When hosted online (e.g. Render), the TV screen is protected by this password.
const HOST_PASSWORD = (process.env.HOST_PASSWORD || '').trim();
// Public web address of the game. Render sets RENDER_EXTERNAL_URL automatically.
const PUBLIC_URL = (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || '').trim().replace(/\/+$/, '');
const ONLINE = !!PUBLIC_URL;

const MAX_PLAYERS = 20; // one per colour

const DEFAULT_SETTINGS = {
  mode: 'standard',    // standard | ylyl
  maxVideos: 2,        // 1–3 links per player (players may submit fewer)
  guessSeconds: 15,    // time to lock in guesses after a video ends
};

// Each mode has its own scoring.
//   standard: everyone rates each video 0–3 😂; the sender gets `laugh` points per 😂.
//   ylyl (You Laugh You Lose): press "Made me laugh" if it got you; the sender gets `laugh` points per person.
const MODES = {
  standard: { guess: 100, laugh: 25, maxReaction: 3 },
  ylyl: { guess: 100, laugh: 75, maxReaction: 1 },
};
const modeOf = () => MODES[game.settings.mode] || MODES.standard;

// ---------------------------------------------------------------------------
// Game state
// ---------------------------------------------------------------------------
let game = freshGame();

function cleanSettings(s = {}) {
  const out = { ...DEFAULT_SETTINGS };
  if (MODES[s.mode]) out.mode = s.mode;
  if ([1, 2, 3].includes(s.maxVideos)) out.maxVideos = s.maxVideos;
  if (Number.isFinite(s.guessSeconds)) out.guessSeconds = Math.min(120, Math.max(5, s.guessSeconds));
  return out;
}

function freshGame(settings) {
  return {
    phase: 'lobby',            // lobby | playing | final
    settings: cleanSettings(settings),
    players: new Map(),        // id -> player
    playlist: [],              // [{ playerId, videoId }]
    current: -1,
    round: null,
  };
}

function newId() { return crypto.randomBytes(6).toString('hex'); }

function makePlayer(name, symbol, color) {
  return {
    id: newId(), name, symbol, color,
    videos: [], sockets: new Set(),
    joinedAt: Date.now(),
    ...emptyScore(),
  };
}

// Symbols and colours are first come, first served.
function taken(exceptId) {
  const others = [...game.players.values()].filter((p) => p.id !== exceptId);
  return { symbols: others.map((p) => p.symbol), colors: others.map((p) => p.color) };
}
function firstFree(list, used) { return list.find((x) => !used.includes(x)) || list[0]; }

function emptyScore() {
  return { score: 0, guessPts: 0, laughPts: 0, correct: 0, laughsReceived: 0, laughsGiven: 0, fooled: 0 };
}

// Test players (bots) have no phone but always count as connected.
const connected = (p) => p.bot || p.sockets.size > 0;

// The host phone: whoever the TV picked, otherwise the first real player to join.
// It can run the show (settings, start, next, replay, …) as well as play.
function hostPlayer() {
  const chosen = game.hostId && game.players.get(game.hostId);
  if (chosen && !chosen.bot) return chosen;
  return playersArr().find((p) => !p.bot) || null;
}
const playersArr = () => [...game.players.values()].sort((a, b) => a.joinedAt - b.joinedAt);
const submitters = () => playersArr().filter((p) => p.videos.length > 0);

function currentEntry() {
  const e = game.playlist[game.current];
  if (!e) return null;
  const owner = game.players.get(e.playerId);
  const video = owner && owner.videos.find((v) => v.id === e.videoId);
  return video ? { owner, video } : null;
}

// Order videos randomly, but avoid the same person's videos playing back to back.
function buildPlaylist() {
  const pools = submitters().map((p) => ({ id: p.id, vids: shuffle(p.videos.map((v) => v.id)) }));
  const out = [];
  let last = null;
  let remaining = pools.reduce((n, p) => n + p.vids.length, 0);
  while (remaining > 0) {
    const live = pools.filter((p) => p.vids.length);
    let candidates = live.filter((p) => p.id !== last);
    if (!candidates.length) candidates = live; // unavoidable repeat
    // If one person holds more than half of what's left, they must go now or we'll be stuck later.
    const heavy = candidates.find((p) => p.vids.length > Math.ceil((remaining - 1) / 2));
    let pick = heavy;
    if (!pick) {
      let r = Math.random() * candidates.reduce((n, p) => n + p.vids.length, 0);
      pick = candidates.find((p) => (r -= p.vids.length) < 0) || candidates[0];
    }
    out.push({ playerId: pick.id, videoId: pick.vids.pop() });
    last = pick.id;
    remaining--;
  }
  return out;
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---------------------------------------------------------------------------
// Round flow
// ---------------------------------------------------------------------------
let roundTimer = null;
function clearRoundTimer() { if (roundTimer) { clearTimeout(roundTimer); roundTimer = null; } }

// ---------------------------------------------------------------------------
// Test players: let one person try the whole game with a single phone.
// ---------------------------------------------------------------------------
function setBots(count) {
  const bots = playersArr().filter((p) => p.bot);
  for (const b of bots.slice(count)) game.players.delete(b.id);
  for (let k = bots.length; k < count && game.players.size < MAX_PLAYERS; k++) {
    const t = taken();
    const freeSyms = SYMBOL_IDS.filter((x) => !t.symbols.includes(x));
    const freeCols = COLOR_VALUES.filter((x) => !t.colors.includes(x));
    let n = 1;
    while ([...game.players.values()].some((p) => p.name.toLowerCase() === `test ${n}`)) n++;
    const b = makePlayer(`Test ${n}`, freeSyms[Math.floor(Math.random() * freeSyms.length)], freeCols[Math.floor(Math.random() * freeCols.length)]);
    b.bot = true;
    game.players.set(b.id, b);
  }
}

// Test players have no links of their own, so at the start they borrow real players' spare videos
// (everyone keeps at least one), taking turns so the videos are spread out.
function lendVideosToBots() {
  const bots = playersArr().filter((p) => p.bot);
  if (!bots.length) return;
  for (const b of bots) b.videos = [];
  let gave = true;
  while (gave) {
    gave = false;
    for (const b of bots) {
      const donor = playersArr().filter((p) => !p.bot && p.videos.length > 1).sort((x, y) => y.videos.length - x.videos.length)[0];
      if (!donor) break;
      if (b.videos.length >= donor.videos.length) continue;
      b.videos.push(donor.videos.splice(Math.floor(Math.random() * donor.videos.length), 1)[0]);
      gave = true;
    }
  }
}

// Bots react a few seconds into each video, and guess a few seconds after guessing opens.
function botsFor(r) {
  const e = currentEntry();
  return e ? playersArr().filter((p) => p.bot && p.id !== e.owner.id) : [];
}
function scheduleBots() {
  const r = game.round;
  for (const b of botsFor(r)) {
    setTimeout(() => {
      if (game.round !== r || r.stage === 'reveal' || !game.players.has(b.id)) return;
      const max = modeOf().maxReaction;
      applyReaction(b, max === 1 ? (Math.random() < 0.4 ? 1 : 0) : Math.floor(Math.random() * (max + 1)));
    }, 2000 + Math.random() * 5000);
  }
}
function scheduleBotGuesses() {
  const r = game.round;
  for (const b of botsFor(r)) {
    setTimeout(() => {
      if (game.round !== r || r.stage !== 'guessing' || !game.players.has(b.id)) return;
      const options = submitters().filter((p) => p.id !== b.id);
      if (options.length) applyGuess(b, options[Math.floor(Math.random() * options.length)].id);
    }, 1500 + Math.random() * 4000);
  }
}

// Once everyone has guessed, skip the rest of the countdown. The sender's badge in the
// "who voted" strip must not light up together with the last real vote (that would
// give them away), so if it hasn't lit yet it lights a moment later, like a slow voter.
function finishEarlyIfAllGuessed() {
  const r = game.round;
  if (!r || r.stage !== 'guessing' || !allGuessed()) return;
  const now = Date.now();
  if (now < r.decoyAt) {
    r.decoyAt = Math.min(r.decoyAt, now + 400 + Math.random() * 1100);
    setTimeout(() => { if (game.round === r) sync(); }, r.decoyAt - now + 20);
  }
  clearRoundTimer();
  r.deadline = Math.max(now, r.decoyAt) + 1300;
  roundTimer = setTimeout(reveal, r.deadline - now);
}

function applyGuess(p, targetId) {
  // Guessing opens only once the video has finished.
  if (game.phase !== 'playing' || !game.round || game.round.stage !== 'guessing') return;
  const e = currentEntry();
  if (!e || e.owner.id === p.id) return;
  const target = game.players.get(targetId);
  if (!target || target.id === p.id || !target.videos.length) return;
  game.round.guesses.set(p.id, targetId);
  finishEarlyIfAllGuessed();
  sync();
}

// standard: rate 0–3 😂 (can change until the reveal). ylyl: 1 = it made me laugh, 0 = take it back.
function applyReaction(p, n) {
  if (game.phase !== 'playing' || !game.round || game.round.stage === 'reveal') return;
  const e = currentEntry();
  if (!e || e.owner.id === p.id) return;
  const r = game.round;
  const level = Math.min(modeOf().maxReaction, Math.max(0, Math.round(Number(n) || 0)));
  r.reactions.set(p.id, level);
  // Float new laughs up the TV, but only beyond what this player already showed (no spamming by toggling).
  const before = r.shown.get(p.id) || 0;
  if (level > before) {
    r.shown.set(p.id, level);
    io.to('hosts').emit('laugh', { count: level - before, mode: game.settings.mode, player: publicPlayer(p) });
  }
  sync();
}

function startGame() {
  for (const p of game.players.values()) Object.assign(p, emptyScore());
  lendVideosToBots();
  game.playlist = buildPlaylist();
  game.phase = 'playing';
  game.current = -1;
  nextVideo();
}

function nextVideo() {
  clearRoundTimer();
  game.current++;
  // Skip entries whose owner/video vanished (e.g. kicked player).
  while (game.current < game.playlist.length && !currentEntry()) game.current++;
  if (game.current >= game.playlist.length) return finishGame();
  game.round = {
    key: newId(),              // changes every round so the TV knows to load a new video
    stage: 'watching',         // watching | guessing | reveal
    guesses: new Map(),        // guesserId -> targetId
    reactions: new Map(),      // playerId -> 😂 rating (standard: 0–3) or 1 if it made them laugh (ylyl)
    shown: new Map(),          // playerId -> highest reaction already shown on the TV
    deadline: 0,
    decoyAt: 0,                // when the sender's badge pretends to have voted
    results: null,
  };
  scheduleBots();
  sync();
}

function eligibleGuessers() {
  const e = currentEntry();
  return playersArr().filter((p) => connected(p) && (!e || p.id !== e.owner.id));
}

function allGuessed() {
  const el = eligibleGuessers();
  return el.length > 0 && el.every((p) => game.round.guesses.has(p.id));
}

// Everyone who appears in the "who voted" strip on the TV. The sender is in it too (if connected),
// so that their missing vote doesn't give them away; they "vote" 2–4 s into the countdown.
function voterIds() {
  return playersArr().filter(connected).map((p) => p.id);
}
function votedIds() {
  const r = game.round;
  const e = currentEntry();
  const ids = eligibleGuessers().filter((p) => r.guesses.has(p.id)).map((p) => p.id);
  if (e && connected(e.owner) && r.stage === 'guessing' && Date.now() >= r.decoyAt) ids.push(e.owner.id);
  return ids;
}

function startGuessing() {
  if (!game.round || game.round.stage !== 'watching') return;
  game.round.stage = 'guessing';
  clearRoundTimer();
  const decoyMs = 1500 + Math.random() * 3500;
  game.round.decoyAt = Date.now() + decoyMs;
  const key = game.round.key;
  setTimeout(() => { if (game.round && game.round.key === key) sync(); }, decoyMs + 20);
  // Full countdown, cut short once everyone has guessed (the host can also press Reveal).
  const ms = game.settings.guessSeconds * 1000;
  game.round.deadline = Date.now() + ms;
  roundTimer = setTimeout(reveal, ms);
  scheduleBotGuesses();
  sync();
}

function reveal() {
  clearRoundTimer();
  const r = game.round;
  const e = currentEntry();
  if (!r || r.stage === 'reveal' || !e) return;
  const { guess: guessPoints, laugh: laughPoints } = modeOf();
  const correct = [];
  const wrong = [];
  for (const [guesserId, targetId] of r.guesses) {
    const g = game.players.get(guesserId);
    if (!g) continue;
    if (targetId === e.owner.id) {
      g.score += guessPoints; g.guessPts += guessPoints; g.correct++;
      correct.push(guesserId);
    } else {
      wrong.push({ id: guesserId, guessed: targetId });
      e.owner.fooled++;
    }
  }
  // standard: total 😂 across all ratings; ylyl: number of people it made laugh.
  const laughers = [...r.reactions].filter(([id, n]) => n > 0 && game.players.has(id) && id !== e.owner.id);
  const laughs = laughers.reduce((sum, [, n]) => sum + n, 0);
  for (const [id] of laughers) game.players.get(id).laughsGiven++;
  const laughTotal = laughs * laughPoints;
  e.owner.score += laughTotal; e.owner.laughPts += laughTotal; e.owner.laughsReceived += laughs;
  r.results = { submitterId: e.owner.id, correct, wrong, laughs, laughers: laughers.map(([id]) => id), laughTotal, guessPoints };
  r.stage = 'reveal';
  sync();
}

function finishGame() {
  clearRoundTimer();
  game.phase = 'final';
  game.round = null;
  sync();
}

function backToLobby({ keepPlayers }) {
  clearRoundTimer();
  const old = game;
  game = freshGame(old.settings);
  if (keepPlayers) {
    game.hostId = old.hostId;
    for (const p of old.players.values()) {
      p.videos = [];
      Object.assign(p, emptyScore());
      game.players.set(p.id, p);
    }
  } else {
    // Tell phones they've been signed out.
    for (const p of old.players.values()) for (const sid of p.sockets) io.to(sid).emit('kicked');
  }
  sync();
}

// ---------------------------------------------------------------------------
// Views sent to screens
// ---------------------------------------------------------------------------
function publicPlayer(p) {
  return { id: p.id, name: p.name, symbol: p.symbol, color: p.color, connected: connected(p), bot: !!p.bot, host: hostPlayer() === p };
}

function leaderboard() {
  return playersArr()
    .map((p) => ({ ...publicPlayer(p), score: p.score, guessPts: p.guessPts, laughPts: p.laughPts, correct: p.correct, laughsReceived: p.laughsReceived, laughsGiven: p.laughsGiven || 0, fooled: p.fooled, videos: p.videos.length }))
    .sort((a, b) => b.score - a.score);
}

function awards() {
  const lb = leaderboard();
  const best = (key) => {
    const top = Math.max(0, ...lb.map((p) => p[key]));
    return top > 0 ? lb.filter((p) => p[key] === top).map((p) => p.name) : [];
  };
  const list = [
    { icon: '😂', title: 'Funniest', who: best('laughsReceived'), detail: 'most laughs' },
    { icon: '🕵️', title: 'Best Detective', who: best('correct'), detail: 'most correct guesses' },
    { icon: '🥸', title: 'Master of Disguise', who: best('fooled'), detail: 'fooled the most people' },
  ];
  // You Laugh You Lose: whoever laughed the least (only if someone laughed, and it's not half the room).
  if (game.settings.mode === 'ylyl' && lb.some((p) => p.laughsGiven > 0)) {
    const low = Math.min(...lb.map((p) => p.laughsGiven));
    const who = lb.filter((p) => p.laughsGiven === low).map((p) => p.name);
    if (who.length <= 2) list.push({ icon: '🗿', title: 'Stone Face', who, detail: 'laughed the least' });
  }
  return list.filter((a) => a.who.length);
}

function remaining(deadline) { return Math.max(0, deadline - Date.now()); }

function hostView() {
  const view = {
    phase: game.phase,
    settings: game.settings,
    scoring: modeOf(),
    joinUrls: joinUrls(),
    online: ONLINE,
    players: playersArr().map((p) => ({ ...publicPlayer(p), count: p.videos.length, score: p.score })),
    totalVideos: playersArr().reduce((n, p) => n + p.videos.length, 0),
  };
  if (game.phase === 'playing' && game.round) {
    const e = currentEntry();
    const r = game.round;
    view.round = {
      key: r.key,
      index: game.current + 1,
      total: game.playlist.length,
      stage: r.stage,
      video: e && { platform: e.video.platform, vid: e.video.vid, start: e.video.start, vertical: e.video.vertical, title: e.video.title, url: e.video.url },
      voterIds: voterIds(),
      guessedIds: votedIds(),
      remainingMs: r.stage === 'guessing' ? remaining(r.deadline) : 0,
      results: r.results,
      isLast: game.current >= game.playlist.length - 1,
    };
    if (r.stage === 'reveal') view.leaderboard = leaderboard();
  }
  if (game.phase === 'final') { view.leaderboard = leaderboard(); view.awards = awards(); }
  return view;
}

function playerView(p) {
  const view = {
    phase: game.phase,
    mode: game.settings.mode,
    scoring: modeOf(),
    me: { ...publicPlayer(p), score: p.score },
    maxVideos: game.settings.maxVideos,
    myVideos: p.videos.map((v) => ({ id: v.id, platform: v.platform, title: v.title, author: v.author, thumb: v.thumb, url: v.url })),
  };
  if (game.phase === 'playing' && game.round) {
    const e = currentEntry();
    const r = game.round;
    const isMine = !!e && e.owner.id === p.id;
    view.round = {
      key: r.key,
      index: game.current + 1,
      total: game.playlist.length,
      stage: r.stage,
      isMine,
      options: isMine ? [] : submitters().filter((s) => s.id !== p.id).map(publicPlayer),
      myGuess: r.guesses.get(p.id) || null,
      myReaction: r.reactions.get(p.id) || 0,
      remainingMs: r.stage === 'guessing' ? remaining(r.deadline) : 0,
      guessPoints: modeOf().guess,
    };
    if (r.stage === 'reveal' && r.results) {
      const res = r.results;
      const owner = game.players.get(res.submitterId);
      view.round.result = {
        submitter: owner ? publicPlayer(owner) : null,
        guessed: r.guesses.has(p.id),
        correct: res.correct.includes(p.id),
        points: res.correct.includes(p.id) ? res.guessPoints : 0,
        laughs: res.laughs,
        laughTotal: res.laughTotal,
        fooled: res.wrong.length,
        caught: res.correct.length,
      };
    }
  }
  if (game.phase === 'final') view.leaderboard = leaderboard();
  if (hostPlayer() === p) {
    // Everything the host phone needs to run the show.
    view.host = {
      settings: game.settings,
      players: playersArr().map((x) => ({ ...publicPlayer(x), count: x.videos.length })),
      totalVideos: playersArr().reduce((n, x) => n + x.videos.length, 0),
    };
    if (game.phase === 'playing' && game.round) {
      const e = currentEntry();
      view.host.round = { stage: game.round.stage, platform: e && e.video.platform, isLast: game.current >= game.playlist.length - 1, replaying: !!game.round.replaying };
    }
  }
  return view;
}

let syncQueued = false;
let lastTaken = '';
function sync() {
  if (syncQueued) return;
  syncQueued = true;
  setImmediate(() => {
    syncQueued = false;
    // Every phone (joined or still on the join screen) sees which symbols/colours are gone.
    const t = JSON.stringify(taken());
    if (t !== lastTaken) { lastTaken = t; io.emit('taken', JSON.parse(t)); }
    io.to('hosts').emit('state', hostView());
    for (const p of game.players.values()) {
      if (p.sockets.size) {
        const v = playerView(p);
        for (const sid of p.sockets) io.to(sid).emit('state', v);
      }
    }
    save();
  });
}

// ---------------------------------------------------------------------------
// Network helpers
// ---------------------------------------------------------------------------
let PORT = START_PORT;
let preferredIp = null;

function lanAddresses() {
  const skip = /(vEthernet|VirtualBox|VMware|Hyper-V|WSL|docker|br-|veth|utun|awdl|llw|bridge|Loopback|Tailscale|ZeroTier|vboxnet)/i;
  const out = [];
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    for (const a of addrs || []) {
      if (a.family !== 'IPv4' && a.family !== 4) continue;
      if (a.internal) continue;
      if (a.address.startsWith('169.254.')) continue;
      out.push({ name, address: a.address, likelyVirtual: skip.test(name) });
    }
  }
  const privateRank = (ip) => (ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 2 : 3);
  out.sort((a, b) => (a.likelyVirtual - b.likelyVirtual) || (privateRank(a.address) - privateRank(b.address)));
  return out;
}

function joinUrls() {
  if (ONLINE) return [{ name: 'Internet', address: PUBLIC_URL, url: PUBLIC_URL }];
  const list = lanAddresses().map((a) => ({ ...a, url: `http://${a.address}:${PORT}` }));
  if (preferredIp) list.sort((a, b) => (b.address === preferredIp) - (a.address === preferredIp));
  return list;
}

function safeEqual(a, b) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function isLocal(addr) {
  return addr === '::1' || addr === '127.0.0.1' || addr === '::ffff:127.0.0.1';
}

// ---------------------------------------------------------------------------
// Save / restore (so an accidentally closed window doesn't lose the party)
// ---------------------------------------------------------------------------
let saveTimer = null;
function save() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    const data = {
      savedAt: Date.now(),
      phase: game.phase,
      settings: game.settings,
      playlist: game.playlist,
      current: game.current,
      revealed: !!(game.round && game.round.stage === 'reveal'),
      hostId: game.hostId || null,
      players: playersArr().map(({ sockets, ...rest }) => rest),
    };
    fs.writeFile(SAVE_FILE, JSON.stringify(data, null, 1), () => {});
  }, 400);
}

function restore() {
  try {
    const data = JSON.parse(fs.readFileSync(SAVE_FILE, 'utf8'));
    if (Date.now() - data.savedAt > 8 * 3600 * 1000) return false;
    game = freshGame(data.settings);
    for (const p of data.players) {
      // Saves from older versions may lack a symbol or use an old colour.
      const t = taken();
      const symbol = SYMBOL_IDS.includes(p.symbol) && !t.symbols.includes(p.symbol) ? p.symbol : firstFree(SYMBOL_IDS, t.symbols);
      const color = COLOR_VALUES.includes(p.color) && !t.colors.includes(p.color) ? p.color : firstFree(COLOR_VALUES, t.colors);
      delete p.avatar;
      game.players.set(p.id, { ...p, symbol, color, sockets: new Set() });
    }
    game.playlist = data.playlist || [];
    game.hostId = data.hostId || null;
    if (data.phase === 'playing' && game.playlist.length) {
      game.phase = 'playing';
      // Restart the video that was on screen; if its points were already handed out, move past it.
      game.current = Math.max(-1, (data.current ?? 0) - (data.revealed ? 0 : 1));
      nextVideo();
    } else {
      game.phase = data.phase === 'final' ? 'final' : 'lobby';
    }
    return game.players.size > 0;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// HTTP + sockets
// ---------------------------------------------------------------------------
const app = express();
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 1e5, pingInterval: 10000, pingTimeout: 20000 });

app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public', 'play.html')));
// The page itself is public; controlling the game needs the host password (checked over the socket).
app.get('/host', (req, res) => res.sendFile(path.join(__dirname, 'public', 'host.html')));
app.get('/ping', (req, res) => res.type('text/plain').send('ok'));
app.get('/qr.svg', async (req, res) => {
  const text = String(req.query.u || '').slice(0, 200);
  try {
    const svg = await QRCode.toString(text, { type: 'svg', margin: 1, color: { dark: '#0b1d17', light: '#ffffff' } });
    res.type('image/svg+xml').send(svg);
  } catch { res.status(400).end(); }
});

// Checks a name/symbol/colour choice. Returns { error } or { name, symbol, color }.
function checkProfile(data, selfId) {
  const name = cleanName(data && data.name);
  if (!name) return { error: 'Type your name first.' };
  const others = [...game.players.values()].filter((p) => p.id !== selfId);
  if (others.some((p) => p.name.toLowerCase() === name.toLowerCase())) return { error: 'Someone already has that name. Try another (add an initial?).' };
  const symbol = String((data && data.symbol) || '');
  const color = String((data && data.color) || '').toLowerCase();
  if (!SYMBOL_IDS.includes(symbol)) return { error: 'Pick a symbol.' };
  if (!COLOR_VALUES.includes(color)) return { error: 'Pick a color.' };
  if (others.some((p) => p.symbol === symbol)) return { error: 'Someone just grabbed that symbol. Pick another.' };
  if (others.some((p) => p.color === color)) return { error: 'Someone just grabbed that color. Pick another.' };
  return { name, symbol, color };
}

const cleanName = (s) => String(s || '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16);

io.on('connection', (socket) => {
  const local = isLocal(socket.handshake.address);
  let me = null; // player bound to this socket

  socket.emit('taken', taken());

  const bind = (p) => {
    if (me) me.sockets.delete(socket.id);
    me = p;
    p.sockets.add(socket.id);
    sync();
  };

  // ----- Host (TV) -----
  socket.on('host:hello', (data) => {
    const given = String((data && data.password) || '');
    const passwordOk = HOST_PASSWORD && safeEqual(given, HOST_PASSWORD);
    if (!(local && !ONLINE) && !ALLOW_REMOTE_HOST && !passwordOk) {
      // Slow down guessing a little.
      return setTimeout(() => socket.emit('host:denied', { reason: HOST_PASSWORD ? (given ? 'wrong' : 'password') : 'notset' }), given ? 800 : 0);
    }
    socket.join('hosts');
    socket.data.host = true;
    socket.emit('state', hostView());
  });

  // Host commands come from the TV screen or from the host phone.
  const hostOnly = (fn) => (...args) => { if (socket.data.host || (me && game.players.has(me.id) && hostPlayer() === me)) fn(...args); };

  // Video controls only the TV can carry out (pause, restart, done, replay): pass them on.
  const REMOTE = ['pause', 'replay', 'done', 'rewatch', 'backToResults'];
  socket.on('host:remote', hostOnly((action) => { if (REMOTE.includes(action)) io.to('hosts').emit('remote', action); }));
  // The TV tells us when it's re-watching a video, so the host phone shows the right buttons.
  socket.on('host:replaying', (on) => { if (socket.data.host && game.round) { game.round.replaying = !!on; sync(); } });
  socket.on('host:makeHost', hostOnly((id) => {
    const p = game.players.get(id);
    if (!p || p.bot) return;
    game.hostId = id;
    for (const sid of p.sockets) io.to(sid).emit('notice', "You're the host now. Your phone can run the show.");
    sync();
  }));

  socket.on('host:settings', hostOnly((patch) => {
    if (game.phase !== 'lobby' || !patch) return;
    const s = game.settings;
    const int = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(Number(v))));
    if (patch.maxVideos != null) s.maxVideos = int(patch.maxVideos, 1, 3);
    if (MODES[patch.mode]) s.mode = patch.mode;
    if (patch.guessSeconds != null) s.guessSeconds = int(patch.guessSeconds, 5, 120);
    // If the limit went down, drop each player's newest extra links.
    for (const p of game.players.values()) {
      if (p.videos.length > s.maxVideos) {
        p.videos = p.videos.slice(0, s.maxVideos);
        for (const sid of p.sockets) io.to(sid).emit('notice', `The host changed the limit to ${s.maxVideos} video${s.maxVideos > 1 ? 's' : ''}, so your newest one was removed.`);
      }
    }
    sync();
  }));
  socket.on('host:bots', hostOnly((n) => {
    if (game.phase !== 'lobby') return;
    setBots(Math.min(3, Math.max(0, Math.round(Number(n) || 0))));
    sync();
  }));
  socket.on('host:preferIp', hostOnly((ip) => { preferredIp = String(ip || ''); sync(); }));
  socket.on('host:kick', hostOnly((id) => {
    const p = game.players.get(id);
    if (!p) return;
    for (const sid of p.sockets) io.to(sid).emit('kicked');
    game.players.delete(id);
    if (game.phase === 'playing' && game.round) {
      game.round.guesses.delete(id);
      game.round.reactions.delete(id);
      if (!currentEntry()) return nextVideo();
      finishEarlyIfAllGuessed();
    }
    sync();
  }));
  socket.on('host:start', hostOnly(() => {
    if (game.phase !== 'lobby') return;
    if (game.players.size < 2 || submitters().length < 1) return socket.emit('notice', 'Need at least 2 players and 1 video to start.');
    startGame();
  }));
  socket.on('host:videoEnded', hostOnly((key) => { if (game.round && game.round.key === key) startGuessing(); }));
  socket.on('host:revealNow', hostOnly(() => { if (game.round && game.round.stage !== 'reveal') reveal(); }));
  socket.on('host:next', hostOnly(() => { if (game.phase === 'playing' && game.round && game.round.stage === 'reveal') nextVideo(); }));
  socket.on('host:skip', hostOnly(() => { if (game.phase === 'playing') nextVideo(); }));
  socket.on('host:end', hostOnly(() => { if (game.phase === 'playing') finishGame(); }));
  socket.on('host:playAgain', hostOnly(() => backToLobby({ keepPlayers: true })));
  socket.on('host:newGame', hostOnly(() => backToLobby({ keepPlayers: false })));

  // ----- Players (phones) -----
  socket.on('hello', (data) => {
    const p = data && game.players.get(data.playerId);
    if (p) bind(p);
    else socket.emit('state', { phase: game.phase, me: null });
  });

  socket.on('join', (data, ack = () => {}) => {
    if (game.players.size >= MAX_PLAYERS) return ack({ error: `The game is full (${MAX_PLAYERS} players).` });
    const c = checkProfile(data, null);
    if (c.error) return ack({ error: c.error, taken: taken() });
    const p = makePlayer(c.name, c.symbol, c.color);
    game.players.set(p.id, p);
    bind(p);
    ack({ playerId: p.id });
  });

  // Change name, symbol or colour without losing your videos (lobby only).
  socket.on('updateProfile', (data, ack = () => {}) => {
    if (!me) return ack({ error: 'Join the game first.' });
    if (game.phase !== 'lobby') return ack({ error: 'You can only change this before the show starts.' });
    const c = checkProfile(data, me.id);
    if (c.error) return ack({ error: c.error, taken: taken() });
    Object.assign(me, c);
    sync();
    ack({ ok: true });
  });

  socket.on('addLink', async (data, ack = () => {}) => {
    if (!me) return ack({ error: 'Join the game first.' });
    if (game.phase !== 'lobby') return ack({ error: 'The game has already started.' });
    if (me.videos.length >= game.settings.maxVideos) return ack({ error: `You can submit up to ${game.settings.maxVideos} video${game.settings.maxVideos > 1 ? 's' : ''}.` });
    const raw = String((data && data.url) || '').slice(0, 1000);
    let info;
    try { info = await resolveLink(raw); } catch (err) { return ack({ error: err.message || 'That link did not work.' }); }
    // Re-check after the (slow) lookup.
    if (game.phase !== 'lobby' || !game.players.has(me.id)) return ack({ error: 'The game has already started.' });
    if (me.videos.length >= game.settings.maxVideos) return ack({ error: `You can submit up to ${game.settings.maxVideos} videos.` });
    for (const p of game.players.values()) {
      if (p.videos.some((v) => v.platform === info.platform && v.vid === info.vid)) {
        return ack({ error: p.id === me.id ? 'You already added that one.' : 'Someone else already submitted that video. Great minds! Pick another.' });
      }
    }
    me.videos.push({ id: newId(), ...info });
    sync();
    ack({ ok: true, warning: info.unverified ? "Couldn't preview this link, but it was added. If it won't play on the TV, the host can skip it." : null });
  });

  socket.on('removeLink', (id) => {
    if (!me || game.phase !== 'lobby') return;
    me.videos = me.videos.filter((v) => v.id !== id);
    sync();
  });

  socket.on('guess', (targetId) => { if (me) applyGuess(me, targetId); });
  socket.on('react', (n) => { if (me) applyReaction(me, n); });

  socket.on('leave', () => {
    if (!me) return;
    if (game.phase === 'lobby') game.players.delete(me.id);
    else me.sockets.delete(socket.id);
    me = null;
    sync();
  });

  socket.on('disconnect', () => {
    if (me) {
      me.sockets.delete(socket.id);
      // If everyone still here has guessed, don't make the room wait.
      finishEarlyIfAllGuessed();
      sync();
    }
  });
});

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------
function openBrowser(url) {
  if (process.env.NO_OPEN === '1' || ONLINE || process.env.RENDER) return;
  const cmd = process.platform === 'win32' ? `start "" "${url}"` : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`;
  exec(cmd, () => {});
}

function listen(port, triesLeft = 10) {
  server.once('error', (err) => {
    if (err.code === 'EADDRINUSE' && triesLeft > 0) listen(port + 1, triesLeft - 1);
    else { console.error(err); process.exit(1); }
  });
  server.listen(port, '0.0.0.0', () => {
    PORT = port;
    const restored = restore();
    const urls = joinUrls();
    const line = '-'.repeat(60);
    console.log(`\n${line}\n  📼  CLIPO CLIPO  is running!\n${line}`);
    console.log(ONLINE
      ? `  TV screen:                          ${PUBLIC_URL}/host   (needs the host password)`
      : `  TV screen (open on THIS computer):  http://localhost:${PORT}/host`);
    if (ONLINE && !HOST_PASSWORD) console.log('  ⚠  HOST_PASSWORD is not set, so nobody can open the TV screen. Add it in your host\'s settings.');
    if (urls.length) {
      console.log(`  Players join on their phones at:   ${urls[0].url}`);
      for (const u of urls.slice(1)) console.log(`                                 or:   ${u.url}   (${u.name})`);
    } else {
      console.log('  ⚠  No network found. Connect this computer to Wi-Fi, then restart.');
    }
    if (restored) console.log('\n  ↺  Restored the game you had going. (Use "New game" on the TV to start fresh.)');
    console.log(`\n  Keep this window open during the party. Close it to stop the game.\n${line}\n`);
    openBrowser(`http://localhost:${PORT}/host`);
  });
}

listen(START_PORT);
