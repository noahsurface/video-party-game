// Turns a pasted YouTube / TikTok / Instagram link into something the TV can embed.

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

class LinkError extends Error {}

function extractUrl(text) {
  const t = String(text || '').trim();
  const m = t.match(/https?:\/\/[^\s<>"']+/i);
  if (m) return m[0];
  // People sometimes paste without https://
  const bare = t.match(/(?:^|\s)((?:www\.|m\.|vm\.|vt\.)?(?:youtube\.com|youtu\.be|tiktok\.com|instagram\.com)\/[^\s<>"']*)/i);
  if (bare) return 'https://' + bare[1];
  return null;
}

// "1m30s", "90", "90s", "1h2m3s" -> seconds
function parseTime(t) {
  if (!t) return 0;
  if (/^\d+$/.test(t)) return Number(t);
  const m = String(t).match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  if (!m) return 0;
  return (Number(m[1] || 0) * 3600) + (Number(m[2] || 0) * 60) + Number(m[3] || 0);
}

async function getJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(6000) });
  return { status: res.status, data: res.ok ? await res.json().catch(() => null) : null };
}

// ----- YouTube -----------------------------------------------------------
function youtubeId(u) {
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  let id = null;
  let shorts = false;
  if (host === 'youtu.be') id = u.pathname.split('/')[1];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (u.pathname === '/watch') id = u.searchParams.get('v');
    else {
      const m = u.pathname.match(/^\/(shorts|embed|live|v)\/([^/?#]+)/);
      if (m) { id = m[2]; shorts = m[1] === 'shorts'; }
    }
  } else return null;
  if (!id || !/^[A-Za-z0-9_-]{11}$/.test(id)) throw new LinkError("That YouTube link doesn't point to a video. Open the video and use Share → Copy link.");
  return { id, shorts, start: parseTime(u.searchParams.get('t') || u.searchParams.get('start')) };
}

async function youtube(u) {
  const yt = youtubeId(u);
  if (!yt) return null;
  const info = {
    platform: 'youtube', vid: yt.id, start: yt.start, vertical: yt.shorts,
    url: yt.shorts ? `https://www.youtube.com/shorts/${yt.id}` : `https://www.youtube.com/watch?v=${yt.id}`,
    title: '', author: '', thumb: `https://i.ytimg.com/vi/${yt.id}/mqdefault.jpg`,
  };
  try {
    const { status, data } = await getJson(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent('https://www.youtube.com/watch?v=' + yt.id)}`);
    if (status === 401 || status === 403) throw new LinkError("The uploader doesn't allow this video to be played outside YouTube. Pick a different one.");
    if (status === 404 || status === 400) throw new LinkError('YouTube says this video is private, removed, or doesn\'t exist.');
    if (data) {
      info.title = data.title || '';
      info.author = data.author_name || '';
      if (data.height > data.width) info.vertical = true;
    } else info.unverified = true;
  } catch (err) {
    if (err instanceof LinkError) throw err;
    info.unverified = true; // offline or YouTube unreachable: still allow it
  }
  return info;
}

// ----- TikTok ------------------------------------------------------------
async function tiktok(u) {
  const host = u.hostname.replace(/^(www|m)\./, '');
  if (host !== 'tiktok.com' && !host.endsWith('.tiktok.com')) return null;
  let final = u;
  const isShort = host === 'vm.tiktok.com' || host === 'vt.tiktok.com' || /^\/t\//.test(u.pathname);
  if (isShort) {
    try {
      const res = await fetch(u.href, { redirect: 'follow', headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(8000) });
      final = new URL(res.url);
      res.body?.cancel?.();
    } catch {
      throw new LinkError("Couldn't open that TikTok short link. In TikTok, tap Share → Copy link and try again.");
    }
  }
  if (/\/photo\//.test(final.pathname)) throw new LinkError("That's a TikTok photo post. Only videos work.");
  const m = final.pathname.match(/\/video\/(\d+)/) || final.pathname.match(/\/(?:embed(?:\/v2)?|player\/v1)\/(\d+)/);
  if (!m) throw new LinkError("That TikTok link doesn't point to a video. Open the video and tap Share → Copy link.");
  const id = m[1];
  const canonical = `https://www.tiktok.com${final.pathname.match(/^\/@[^/]+/)?.[0] || '/@tiktok'}/video/${id}`;
  const info = { platform: 'tiktok', vid: id, start: 0, vertical: true, url: canonical, title: '', author: '', thumb: '' };
  try {
    const { data } = await getJson(`https://www.tiktok.com/oembed?url=${encodeURIComponent(canonical)}`);
    if (data) {
      info.title = data.title || '';
      info.author = data.author_name || '';
      info.thumb = data.thumbnail_url || '';
    } else info.unverified = true;
  } catch {
    info.unverified = true;
  }
  return info;
}

// ----- Instagram ---------------------------------------------------------
async function instagram(u) {
  const host = u.hostname.replace(/^(www|m)\./, '');
  if (host !== 'instagram.com' && host !== 'instagr.am') return null;
  if (/^\/share\//.test(u.pathname)) {
    // New-style share links (instagram.com/share/reel/...) redirect to the real Reel.
    try {
      const res = await fetch(u.href, { redirect: 'follow', headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(8000) });
      res.body?.cancel?.();
      u = new URL(res.url);
    } catch {
      throw new LinkError("Couldn't open that Instagram share link. Open the Reel in a browser and copy the address instead.");
    }
    if (/^\/share\//.test(u.pathname) || /accounts\/login/.test(u.pathname)) {
      throw new LinkError("Instagram wouldn't reveal that Reel. Try copying the link again, or open it in a browser and copy the address.");
    }
  }
  const m = u.pathname.match(/^\/(?:[^/]+\/)?(reels?|p|tv)\/([A-Za-z0-9_-]+)/);
  if (!m) throw new LinkError("That Instagram link doesn't point to a Reel. Open the Reel, tap ⋯ or Share → Copy link.");
  const code = m[2];
  // Instagram offers no public way to check a Reel without a developer account; trust the format.
  return {
    platform: 'instagram', vid: code, start: 0, vertical: true,
    url: `https://www.instagram.com/reel/${code}/`, title: '', author: '', thumb: '',
  };
}

async function resolveLink(text) {
  const raw = extractUrl(text);
  if (!raw) throw new LinkError('Paste a YouTube, TikTok, or Instagram Reel link.');
  let u;
  try { u = new URL(raw); } catch { throw new LinkError("That doesn't look like a valid link."); }
  const result = (await youtube(u)) || (await tiktok(u)) || (await instagram(u));
  if (!result) throw new LinkError('Only YouTube, TikTok, and Instagram Reel links work.');
  return result;
}

module.exports = { resolveLink, extractUrl, parseTime };
