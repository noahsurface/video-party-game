# Clipo Clipo

A Jackbox-style party game. Everyone sends in links to funny videos from their phone. The videos play on the TV, and players use their phones to guess who sent each one and to show how funny it was.

Pick one of two modes in **Settings** on the TV:

| Mode | How laughs work | Points |
|---|---|---|
| **Standard** | Everyone rates each video **0–3 😂** on their phone. | Right guess **100** ● sender gets **25 per 😂** |
| **YLYL** (You Laugh You Lose) | If a video makes you laugh, you **must** press **Made me laugh**. The TV shows who cracked. | Right guess **100** ● sender gets **75 per person who laughed** |

- **Videos per player:** you choose 1, 2 or 3 as the maximum. Players can add fewer.
- Videos always play all the way through.

Nobody installs an app. There are two free ways to run it:

- **Online with Render (easiest):** the game lives at a web address. On party night you just open it in a browser. Guests can join on Wi-Fi or mobile data.
- **On your laptop:** runs entirely on your computer over your home Wi-Fi. Useful as a backup that doesn't depend on any website.

---

## Option A: Play online with Render (free)

### One-time setup (about 5 minutes)
1. Go to <https://render.com> and click **Get Started**. Choose **GitHub** to sign up, and allow Render to see this repository when GitHub asks.
2. In the Render dashboard, click **+ New** → **Web Service**.
3. Pick the **video-party-game** repository and click **Connect**.
4. Fill in the form:
   - **Name:** anything, e.g. `clipo-clipo`. It becomes part of your web address.
   - **Language:** Node
   - **Branch:** main
   - **Build Command:** `npm install`
   - **Start Command:** `node server.js`
   - **Instance Type:** **Free**
5. Under **Environment Variables**, click **Add Environment Variable**. Enter `HOST_PASSWORD` as the name and a password of your choice as the value. Only you need it: it unlocks the TV screen.
6. Click **Deploy Web Service**. After a few minutes the log says **Your service is live 🎉**. Your address is shown near the top, like `https://clipo-clipo.onrender.com`.

### Party night
1. On the laptop connected to the TV, open **`https://YOUR-ADDRESS.onrender.com/host`** in Chrome or Edge. Bookmark it.
2. Enter your host password (only the first time on that browser).
3. Guests scan the QR code with their phones. Then play as described under **Playing** below.

**Good to know about Render's free plan:**
- The game **goes to sleep after about 15 minutes with no visitors**. Opening the address wakes it up, which can take a minute. Open the TV screen a few minutes before you want to start.
- While the TV screen is open, it keeps the game awake.
- If Render restarts the game (rare, and also happens whenever the code is updated), a game in progress is lost. Don't update the code during the party.
- When this repository changes on GitHub, Render updates the game automatically.

---

## Option B: Run it on your laptop

### One-time setup (about 5 minutes)

#### 1. Install Node.js
Download the **LTS** version from <https://nodejs.org> and install it with the default options. Works on Windows and Mac.

#### 2. Download the game
On this page on GitHub, click the green **Code** button → **Download ZIP**, then unzip it somewhere easy to find, like your Desktop.

The first time you start the game it downloads a few small pieces it needs (about 30 seconds, internet required). After that it starts instantly.

#### 3. Start the game
- **Windows:** double-click **`start-windows.bat`**.
  - If Windows shows "Windows protected your PC", click **More info → Run anyway**.
  - When **Windows Defender Firewall** asks about Node.js, tick **Private networks** and click **Allow**. *Without this, phones can't connect.*
- **Mac:** right-click **`start-mac.command`** → **Open** → **Open**. (Right-clicking is only needed the first time.)
  - When macOS asks whether "node" may accept incoming network connections, click **Allow**.
  - If that doesn't work: open **Terminal**, type `cd ` (with a space after it), drag the game folder into the Terminal window, press Enter, then type `npm start` and press Enter.

A black window opens showing the game's addresses, and the **TV screen** opens in your browser. **Leave the black window open while you play.** Closing it stops the game.

> Use **Google Chrome** or **Microsoft Edge** for the TV screen. They handle video autoplay best. If a different browser opened, copy the address `http://localhost:3000/host` into Chrome.

### Party night (laptop)

1. **Connect the laptop to the TV.** An HDMI cable is best: picture and sound come out of the TV. AirPlay mirroring (Mac to Apple TV) also works but can stutter.
2. Start the game (step 3 above). Press **F** on the TV screen to go fullscreen.
3. Everyone joins **your main Wi-Fi network** (not a guest network, see Troubleshooting) and scans the QR code on the TV.
4. Players type their name, pick a symbol and a color, and paste their links. In the YouTube, TikTok or Instagram app, tap **Share → Copy link**.
5. Choose the mode and settings on the TV, then click **Start the show**.

---

## Playing

Connect the laptop to the TV (an HDMI cable is best) and press **F** on the TV screen for fullscreen. Players scan the QR code, type their name, pick a symbol and a color for their badge, and paste their links. Each symbol and color can only belong to one player: first come, first served. Grey ones are already taken. Players can change their name or badge in the lobby with **Edit name & badge** without losing their videos. In the YouTube, TikTok or Instagram app, tap **Share → Copy link**. Choose the mode and settings on the TV, then click **Start the show**.

### Run the show from your phone
The **first person to join becomes the host** (a yellow **HOST** tag shows next to their name). Their phone gets extra controls:
- **In the lobby:** mode, videos each, guess time, test players, remove players, and **Start the show**.
- **During the game:** a bar along the bottom with Pause, Restart, Done (stop watching and start guessing), Skip, Reveal now, Replay, Next video and End.
- **At the end:** Play again or New game.

Join on your own phone first so you become the host. If someone else got there first, hover over your name on the TV and click **Make host** (or ask them to tap **Make host** next to your name). The TV's own buttons keep working as well.

Two things still need the laptop, because browsers and Instagram don't allow them from another device:
- **Click the TV screen once** when you open it (the yellow "Click here once" button in the corner). This turns on sound and fullscreen.
- **Instagram Reels** must be clicked on the TV to start. Your phone can still press Done when the Reel ends. If you want to run everything from your phone, ask guests to send YouTube and TikTok links.

### TV controls
| Key | What it does |
|---|---|
| **Enter** | Main action: Start / Done watching / Reveal now / Next video |
| **Space** | Pause or play the video (YouTube & TikTok) |
| **R** | On the results screen: watch the video again (scores don't change) |
| **F** | Fullscreen |

The VCR-style buttons in the top corner also include **REW** (restart the video), **EJECT** (skip a video that won't play, no points) and **STOP** (end the game). You can remove a player from the lobby by hovering over their name and clicking ✕.

### How each round works
1. The video plays on the TV. Phones show the laugh controls (the 0–3 😂 rating, or the **Made me laugh** button in YLYL) and a "Who sent it?" list, which unlocks when the video ends. Laughs float up the sides of the TV, never over the video.
2. When the video ends, guessing opens and a countdown starts (15 seconds by default). A strip along the bottom shows who has locked in a guess. The sender appears in it too and "locks in" at a random moment, so it doesn't give them away. Once everyone has guessed, the countdown stops and the reveal starts. The host can also press **Reveal now**.
3. The reveal shows who sent the video, who guessed right, who got fooled, and how many laughs it got. Click **Replay video** (or press **R**) to watch it again.

The person who sent the video sees "This one's yours!" on their phone instead of the buttons. Nobody can guess or laugh at their own video.

### About each kind of link
- **YouTube** (including Shorts): starts automatically and moves on when it ends. YouTube's controls are hidden; click the video (or press Space) to pause. A few uploaders block their videos from playing outside YouTube; the game catches most of these when the link is added. Ads may play unless the browser on the laptop is signed in to YouTube Premium.
- **TikTok:** starts automatically with sound (after the one click on the TV screen) and moves on when it ends. Must be a public video, not a photo post.
- **Instagram Reels:** Instagram doesn't let other sites control its player, so **click the Reel to play it** and press **Enter** (DONE) when it's over. Must be from a public account.

---

## Troubleshooting

**Phones can't open the address / the page just spins (laptop version)**
- Make sure phones are on the **same Wi-Fi** as the laptop, and have **mobile data** off or are definitely on Wi-Fi.
- **Windows:** your Wi-Fi may be set to *Public*. Go to **Settings → Network & internet → Wi-Fi → (your network)** and set **Network profile type** to **Private**. Then restart the game. If you clicked "Cancel" on the firewall pop-up, open **Windows Security → Firewall & network protection → Allow an app through firewall** and tick **Private** for Node.js.
- **Guest networks** and some mesh/office networks block devices from talking to each other ("AP isolation"). Use your main network.
- If the TV shows a "Try another network address" drop-down, pick a different address and scan the new QR code.

**A video won't play on the TV:** press **EJECT**. If a player's video can't be played, a message appears on the TV and it skips itself after 15 seconds.

**No sound:** click anywhere on the TV screen once. Browsers only allow sound after a click. Check the TV/laptop volume and that the laptop's sound output is set to the TV.

**Online: the page shows a loading screen for a while:** the game was asleep. Give it a minute.

**Online: "The TV screen is locked because no host password has been set":** in Render, open your service → **Environment**, add `HOST_PASSWORD`, and save. Render restarts the game with it.

**Laptop: I closed the black window by accident:** start the game again. It picks up where you left off (it saves as you go), and phones reconnect by themselves. Click **New game** on the TV for a completely fresh start.

**Port already in use:** the game automatically tries the next port (3001, 3002, …). Use the address shown in the black window.

---

## Testing with one phone
In **Settings** on the TV, set **Test players** to 1, 2 or 3. Robot players named "Test 1", "Test 2"… join with their own badges. During each video they guess and laugh at random by themselves, so you can try every screen with just your phone.

Test players don't have links of their own. When the show starts, they **borrow your spare videos**, and you always keep at least one. Add 3 links and pick 2 test players: you'll guess on two videos, and the third shows "This one's yours". Set Test players back to **Off** before the real party (or click **New game**, which removes them).

## Dress rehearsal (recommended)
A day before the party, start the game, join with your phone (plus test players, or a second phone), and add one YouTube, one TikTok and one Instagram link to make sure everything plays on your TV.

## For the curious
- `server.js`: game logic and real-time connection to phones (Node.js, Express, Socket.IO)
- `links.js`: reads and checks YouTube, TikTok and Instagram links
- `public/host.*`: the TV screen; `public/play.*`: the phone controller
- Settings and the game in progress are saved to `saved-game.json` (cleared when you click New game, and ignored if it is more than 8 hours old).
