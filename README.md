# 🎄 Ho Ho Who?

A Jackbox-style party game. Everyone sends in links to funny videos from their phone. The videos play on the TV, and players use their phones to guess who sent each one and to tap 😂 when something's funny.

- **Right guess:** 100 points (can be changed in Settings)
- **Each 😂 your video gets:** 50 points (can be changed in Settings)
- **Videos per player:** you choose 1, 2 or 3 as the maximum. Players can add fewer.

Everything runs on your laptop over your home Wi-Fi. It's free, and nobody installs an app.

---

## One-time setup (about 5 minutes)

### 1. Install Node.js
Download the **LTS** version from <https://nodejs.org> and install it with the default options. Works on Windows and Mac.

### 2. Download the game
On this page on GitHub, click the green **Code** button → **Download ZIP**, then unzip it somewhere easy to find, like your Desktop.

The first time you start the game it downloads a few small pieces it needs (about 30 seconds, internet required). After that it starts instantly.

### 3. Start the game
- **Windows:** double-click **`start-windows.bat`**.
  - If Windows shows "Windows protected your PC", click **More info → Run anyway**.
  - When **Windows Defender Firewall** asks about Node.js, tick **Private networks** and click **Allow**. *Without this, phones can't connect.*
- **Mac:** right-click **`start-mac.command`** → **Open** → **Open**. (Right-clicking is only needed the first time.)
  - When macOS asks whether "node" may accept incoming network connections, click **Allow**.
  - If that doesn't work: open **Terminal**, type `cd ` (with a space after it), drag the game folder into the Terminal window, press Enter, then type `npm start` and press Enter.

A black window opens showing the game's addresses, and the **TV screen** opens in your browser. **Leave the black window open while you play.** Closing it stops the game.

> Use **Google Chrome** or **Microsoft Edge** for the TV screen. They handle video autoplay best. If a different browser opened, copy the address `http://localhost:3000/host` into Chrome.

---

## Party night

1. **Connect the laptop to the TV.** An HDMI cable is best: picture and sound come out of the TV. AirPlay mirroring (Mac to Apple TV) also works but can stutter.
2. Start the game (step 3 above). Press **F** on the TV screen to go fullscreen.
3. Everyone joins **your main Wi-Fi network** (not a guest network, see Troubleshooting) and scans the QR code on the TV.
4. Players type their name and paste their links. In the YouTube, TikTok or Instagram app, tap **Share → Copy link**.
5. Choose your settings on the TV, then click **Start the show**.

### TV controls
| Key | What it does |
|---|---|
| **Enter** | Main action: Start / Done watching / Reveal now / Next video |
| **Space** | Pause or play the video (YouTube & TikTok) |
| **F** | Fullscreen |

There are also on-screen buttons: **Restart**, **Skip video** (for one that won't play) and **End game**. You can remove a player from the lobby by hovering over their name and clicking ✕.

### How each round works
1. The video plays on the TV. Phones show the 😂 button and a "Who sent it?" list. Players can guess while watching.
2. When the video ends, a countdown starts (15 seconds by default). It ends early once everyone has guessed.
3. The reveal shows who sent the video, who guessed right, who got fooled, and how many laughs it got.

The person who sent the video sees "🤫 This one's yours!" on their phone instead of the buttons. Nobody can guess or laugh at their own video.

### About each kind of link
- **YouTube** (including Shorts): starts automatically and moves on when it ends. A few uploaders block their videos from playing outside YouTube; the game catches most of these when the link is added. Ads may play unless the browser on the laptop is signed in to YouTube Premium.
- **TikTok:** starts automatically and moves on when it ends. Must be a public video, not a photo post.
- **Instagram Reels:** Instagram doesn't let other sites control its player, so **click the Reel to play it** and press **Enter** (Done watching) when it's over. Must be from a public account.
- **Max watch time** in Settings cuts off long videos. "Whole video" plays them all the way through.

---

## Troubleshooting

**Phones can't open the address / the page just spins**
- Make sure phones are on the **same Wi-Fi** as the laptop, and have **mobile data** off or are definitely on Wi-Fi.
- **Windows:** your Wi-Fi may be set to *Public*. Go to **Settings → Network & internet → Wi-Fi → (your network)** and set **Network profile type** to **Private**. Then restart the game. If you clicked "Cancel" on the firewall pop-up, open **Windows Security → Firewall & network protection → Allow an app through firewall** and tick **Private** for Node.js.
- **Guest networks** and some mesh/office networks block devices from talking to each other ("AP isolation"). Use your main network.
- If the TV shows a "Try another network address" drop-down, pick a different address and scan the new QR code.

**A video won't play on the TV:** press **Skip video**. If a player's video can't be played, a message appears on the TV and it skips itself after 15 seconds.

**No sound:** click anywhere on the TV screen once. Browsers only allow sound after a click. Check the TV/laptop volume and that the laptop's sound output is set to the TV.

**I closed the black window by accident:** start the game again. It picks up where you left off (it saves as you go), and phones reconnect by themselves. Click **New game** on the TV for a completely fresh start.

**Port already in use:** the game automatically tries the next port (3001, 3002, …). Use the address shown in the black window.

---

## Dress rehearsal (recommended)
A day before the party, start the game, join with two phones, and add one YouTube, one TikTok and one Instagram link to make sure everything plays on your TV.

## For the curious
- `server.js`: game logic and real-time connection to phones (Node.js, Express, Socket.IO)
- `links.js`: reads and checks YouTube, TikTok and Instagram links
- `public/host.*`: the TV screen; `public/play.*`: the phone controller
- Settings and the game in progress are saved to `saved-game.json` (cleared when you click New game, and ignored if it is more than 8 hours old).
