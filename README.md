<p align="center">
  <img src="docs/banner.svg" alt="SC Companion. Your second screen. Your second cockpit." width="100%">
</p>

<p align="center">
  <b>Live telemetry. Clear alerts. Session analytics.<br>Your journey through the Verse, logged.</b>
</p>

<p align="center">
  <a href="https://github.com/Na0f3l/Sc-companion/releases"><img alt="Latest test build" src="https://img.shields.io/github/v/release/Na0f3l/Sc-companion?include_prereleases&label=test%20build&color=63e4dd&labelColor=06191f"></a>
  <img alt="Windows x64" src="https://img.shields.io/badge/platform-Windows%20x64-63e4dd?labelColor=06191f">
  <img alt="Star Citizen LIVE 4.10" src="https://img.shields.io/badge/Star%20Citizen-LIVE%204.10-63e4dd?labelColor=06191f">
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/github/license/Na0f3l/Sc-companion?color=63e4dd&labelColor=06191f"></a>
</p>

<p align="center">
  <a href="https://github.com/Na0f3l/Sc-companion/releases"><b>⬇ Download for Windows</b></a>
  &nbsp;·&nbsp; <a href="#getting-started">Getting started</a>
  &nbsp;·&nbsp; <a href="#try-it-without-the-game">Try the preview</a>
</p>

SC Companion turns a second monitor, a tablet or your phone into an extra cockpit display for Star Citizen. Flight data, fuel, warning lights, your character's vitals and injuries, all live, all in one place. When something goes wrong, it tells you, loud and clear, with a different sound for each kind of trouble. And every session you play is saved, so you can look back at what happened, what you earned, and what the game did to your RAM.

It never touches the game's files or its memory, and your data stays on your PC. By default it only reads. The optional Command panel can press a few buttons for you (lights, landing gear, helmet, emotes…) through the game's official telemetry interface: it's off until you turn it on, and nothing is sent unless you tap a button.

![SC Companion ship screen](docs/ship.png)

<sub>Screenshots taken in preview mode, with sample data.</sub>

---

## The story so far

I built a second-screen cockpit for Star Citizen because the game kept eating my RAM. Things got slightly out of hand.

It started as a PowerShell script that watched the game's memory and shouted when it climbed too fast. Then I found out the game can stream live telemetry. A memory graph became a HUD, the HUD grew alerts, the alerts grew sounds, and somewhere along the way it started keeping a logbook of every session. Now it's the screen I keep next to the game, and I'm sharing it with my org and anyone else who wants one.

---

## Your personal cockpit display

Two screens that follow the game on their own: **Ship** when you're at the controls, **Player** when you're on foot. In Arena Commander, the whole interface switches to red.

**Ship**
- **Flight**: speed and boost as HUD bars, heading tape, radar altitude, vertical speed, time to impact, NAV/SCM mode, decoys and noise.
- **Propulsion**: hydrogen fuel and current G-load.
- **Warning lights**: power, weapons, thrusters, shields, cooling, quantum, radar, proximity, hit and missile, mirrored from your ship.
- **Diagnostics**: every component category, powered or not, with your weapons ready count.
- **Ship sheet**: click the ship name for its specs (speeds, acceleration in G, fuel, dimensions, cargo, hull…), or look up any other ship.

**Player**
- **Health**: health, hunger, thirst, body temperature, heart rate and oxygen.
- **Medical**: an X-ray of your body showing each injury, its location and its tier.
- **Environment**: gravity, atmosphere, pressure, temperature and radiation around you.
- **Account**: your aUEC balance.

**On any screen.** It runs in a browser, so it works on a second monitor, a tablet or a phone on the same Wi-Fi. Scan a QR code and you're in. Small screens get a scaled-down version of the same layout, and a *Keep screen on* option stops your phone from going to sleep.

| Player screen | Full-screen alert |
| --- | --- |
| ![Player screen](docs/player.png) | ![Crash imminent alert](docs/ship-alert.png) |

<!-- TODO: add docs/mobile.jpg (phone in landscape, next to the game) -->

---

## Your own button panel

Open **Command** on your phone and it becomes a touch panel for your ship: landing gear, lights, quantum drive, mining consumables, salvage heads, turrets, emotes… Buttons light up with the real state of the ship.

![Command panel on a phone](docs/command.png)

- **It follows you.** Switch to mining, scan or quantum mode in the game and the matching screen opens. The buttons you always need stay in a small row underneath.
- **Make it yours.** Tap **Edit**, then hold a button to drag it where you want. Add or remove buttons, build your own screens (name, icon, which mode opens them) and choose your essentials. The layout is kept on your PC and shared by all your screens.
- **Every action the game allows.** Edit lists them all, including the ones a future patch may add. The game doesn't offer missiles or countermeasures.
- **Nothing but buttons.** The two-arrow button hides everything else and goes full screen on phones that support it. If your RAM climbs too high, a small reminder shows up.
- **Safe by design.** Off until you turn it on from your PC. One tap sends one command, nothing runs on its own, and ejecting, self-destruct or jettison need a long press.

To use it: turn on **Command** in the app on your PC, and **Game Telemetry Actions** in Star Citizen (*Options › Comms, FOIP, VR & Head Tracking*). Add `?command` to the address and bookmark it to open straight on the panel.

---

## Know when things go wrong

You can't watch your HUD all the time, and you don't have to. When something happens, the whole screen flashes with a short message in **amber** (heads up), **red** (act now) or **green** (all clear), and a sound plays. Locks, component damage and the rest each have their own sound, so after a while you know what's going on without even looking.

| | Alerts |
| --- | --- |
| **Flight** | Crash imminent · Descent too fast · Collision imminent · Collision risk |
| **Threats** | Radar lock · Radar unlocked · Missile lock · Missile incoming |
| **Ship damage** | Power plant, thrusters, weapons, coolers or shields damaged / critical · Hit flash |
| **Survival** | Critical health · Dehydrated · Starving · Body temperature too high / too low |
| **Memory** | RAM leak detected · Memory high / critical · Game RAM high |

Crash warnings take your ship into account: they compare your descent rate with how hard *that* ship can actually brake, using community-measured acceleration data. Every alert, and its sound, can be turned on or off from the menu, and **Menu › Test alerts** lets you hear them all before you fly. Prefer your own? **Menu › Change sounds** replaces the sound of any alert with an audio file of yours, lets you cut the part you want on its waveform, or plays it backwards, on all your screens.

<!-- TODO: add docs/alerts.gif (a few alerts in a row: radar lock, component damaged, crash imminent) -->

---

## Every session tells a story

Each time you play, SC Companion keeps a logbook. Open **Menu › Sessions** afterwards and you get an after-action report:

- **Duration**, peak game RAM and peak Windows memory.
- **K/D ratio**, overall and against players only.
- **Money**: net change of your balance, with total earned and total spent.
- **Contracts**: completed, failed and abandoned.
- **Timeline** of everything that happened: deaths, kills, injuries, contracts, server changes, memory leaks.
- **Memory chart** with every event pinned on it. Click an event and the chart jumps to that moment, so you can see what the game was doing when your RAM took off.

The last five sessions are kept automatically. Star the ones you want to keep forever.

<!-- TODO: add docs/sessions.png (Sessions panel with a real session: tiles, chart and event list) -->

---

## Find the rocks worth cracking

Out mining? The crystal button at the top opens the **Mining computer**: what to look for, how to recognize it, what it's worth and where to sell it.

**Craft** plans what you want to build:

- **Blueprints**: search the game's blueprints by name, type, size or material, and add what you want with a quantity.
- **Materials**: the total for your whole list, identical materials grouped, plus the crafting time. Ship ores are told apart from gems you mine by hand or with a ROC.
- **Add** also sends the ship ores to your Prospecting targets and your Market ores, so their signatures and prices are ready. **Market ›** on each ore shows where to sell what you mine on top.
- **Where to mine**: for each material, the best locations from the game data: system, place, rock type, rocks per cluster, the game's spawn and share odds, and how much of the material the rock holds at each quality band. Filter by system or minimum quality (500 to 950), sort by odds, richest rocks or best quality. Also under **Where ›** on every Prospecting card. Materials the game gives no spawn data for (Sadaryx, Carinite, Saldynium, Yormandi Eye) show how and where to get them, from the game's own mission texts.

**Prospecting** works with or without the game running, even offline:

- **Targets**: pick the minerals you're after, color-coded by rarity, and their radar signatures are laid out from 1 rock to the largest cluster the game spawns for that rarity (legendary 2, epic 3, rare 4, uncommon 5, common 6). **Salvage** too: panels (2000 each) and wreck debris by hull size (1700, 1850, 2400, 3000). **Copy** puts them on your clipboard for Discord or in-game chat.
- **Identify a signal**: type the RS value your scanner shows in the lookup field and get every mineral that divides it exactly, for example *12810 → Iron, 3 rocks*. When two minerals share a number, both are listed. It's math, not a verdict: mixed clusters can show the same value.
- **Compact**: shrinks the finder to a small box in the corner with just your targets' numbers, while your ship screen stays in view.
- **Presets**: save your usual shopping lists and switch between them in one click.

**Market** uses prices from [UEX Corp](https://uexcorp.space):

- **Where to sell**: every terminal buying an ore, refined or raw, across Stanton, Pyro and Nyx, best price first, with the estimated revenue for your load and the age of each price.
- **Your ores**: keep the ores you sell one click away with **+ Add** (separate from what you prospect). With two or more, Market points out the terminal that buys the most of them in a single stop.
- **Sell route**: hit **+ Route** on a terminal to add it to your selling run. **Compact** puts the route in the corner box, where you drag the stops into the order you'll fly them and tick each one off as you sell. The box switches between your route and your signatures.

UEX prices are community reported: treat them as estimates, not as what your server will pay, and remember revenue isn't profit. A snapshot ships with the app, so both screens work offline; when UEX moves to a new game version, an **Update market data** button lights up, and you can refresh prices by hand anytime.

Open `?mining` in the address on a tablet or phone and bookmark it: it opens straight on the mining computer.

---

## Your bindings, on one page

**Menu › Bindings** shows what every button does, mode by mode (flight, mining, on foot…), on a drawing of your controls: two **VKB Gladiator NXT EVO** sticks (the left one as an omni-throttle), or your **keyboard and mouse**. It reads the XML file the game exports from *Options › Keybindings › Control Profiles*.

- **Edit**: click a button, pick an action, then export the XML under the profile name you want and load it in the game. SC Companion never writes to the game's folder itself.
- **Check** finds actions that fire together on the same button, and defaults you removed that the export would bring back.
- **Print**: export a PDF or PNG cheat sheet, black on white, one page per mode.

---

## How far is that, really?

**Menu › Distance scale** compares distances. Type a distance you see in the game (`500`, `3.5 Gm`, `50 million km`) and it lands on a ladder of real ones, from a football pitch to the nearest star: *500 km is about Paris to Bordeaux, 380 Mm is about Earth to the Moon*. It works without the game running, even offline.

---

## Catch memory leaks before it's too late

This is where it all started. A strip at the bottom of every screen shows Star Citizen's RAM and how fast it's growing, with system memory, CPU and GPU next to it. Expand it for the last few minutes as a chart, with game events marked underneath.

If the game's memory keeps climbing fast for too long, you get a **RAM leak detected** alert while there's still time to save your progress, park your ship or restart on your own terms, before Windows runs out and the game crashes. The leak threshold and the memory warning levels are adjustable.

It's built to stay out of the way. The background service is a small Node process: measured on my PC, it uses about 60 MB of memory and around 1 % of one CPU core. It sends only the values that changed, and stops sending when no screen is open.

---

## Loading screens don't have to be boring

While you sit in the main menu or wait for the Verse to load, the waiting screen has a little secret: a decoupled-flight rock-breaking game in the background. No friction, inertia only, just like the real thing. It plays itself until you touch a key.

**Arrows** or **WASD** to fly, **Shift** to boost, **Space** to fire. Your best score is saved. PC only for now.

<!-- TODO: add docs/minigame.gif (waiting screen with the rock game being played) -->

---

## Getting started

### 1. Download

Get `SC-Companion-<version>-win-x64.zip` from the [Releases page](https://github.com/Na0f3l/Sc-companion/releases). Current versions are **test builds**: everything works, but expect rough edges, and feedback is welcome.

Extract it anywhere, for example to `Documents\SC Companion`. Nothing to install: Node.js is included.

### 2. Launch

Double-click **`SC Companion.exe`**. The companion screen opens in your browser, and an SC Companion icon appears next to the clock. Double-click it to bring the screen back, right-click it for Sessions, Mobile connect or **Quit**.

For a desktop shortcut: right-click `SC Companion.exe` › *Send to* › *Desktop (create shortcut)*.

> **First launch warnings.** The download isn't code-signed yet, so Windows may show *Windows protected your PC*: click *More info* › *Run anyway*. Some antivirus programs may also warn about it. If Windows Firewall asks about Node.js, allow **Private networks** (only needed for phones and tablets).

### 3. Connect to Star Citizen

The live screens need the game's telemetry, which is off by default. The waiting screen shows an **Enable game telemetry** button: one click, no admin rights needed. Then quit the RSI Launcher from its icon next to the clock and start it again. The screen tells you if a restart is still needed.

SC Companion finds the game on its own (LIVE, PTU, any drive). To pick it yourself, use **Menu › Game folder › Choose…**.

### 4. Add your phone or tablet

On the PC, open **Mobile connect** (phone icon at the top) and scan the QR code. The device must be on the same Wi-Fi. The code holds a private key, so only devices that scanned it can open the screen, and they remember it afterwards. *Having issues?* in that window covers firewall and network settings.

### Try it without the game

Click **Preview mode** on the waiting screen to explore both screens with sample data. Handy to see what it looks like before your next session, or to show it to a friend.

### Compatibility and known limits

- **Windows 64-bit only.** Phones and tablets connect through their browser.
- **Made for Star Citizen 5.0 and later.** The game settings to turn on (*Options › Comms, FOIP, VR & Head Tracking*) are listed on the waiting screen, under **Game telemetry**, with what is still missing. Memory watch, session logging and ship sheets keep working without telemetry.
- **What the game doesn't send, SC Companion can't show.** The speed limiter's value or the state of the flashlight, for example, aren't in the telemetry.
- The mini-game is PC only (no touch controls yet).

### Your data

Sessions, settings and updated ship data are kept in `%LOCALAPPDATA%\SC Companion`, along with the service log (`service.log`). Nothing is sent anywhere. To uninstall, quit SC Companion from its icon, then delete its folder and that one.

---

## For developers

Building from source, project layout, release process and what the game's telemetry actually contains: see [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## Credits

- **Telemetry schema**: pioneering work by Sokren, [sc-telemetry-deck](https://github.com/Sokren/sc-telemetry-deck). SC Companion reads the schema from your own game install.
- **Ship data**: names, speeds, rotation and fuel from the [Star Citizen Wiki API](https://api.star-citizen.wiki); acceleration in G measured in game by the [SPViewer](https://www.spviewer.eu) community.
- **Crafting blueprints and mining locations**: recipes, materials, crafting times and where each material spawns, from the [Star Citizen Wiki API](https://api.star-citizen.wiki), under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) (Mining › Craft).
- **List of game actions** (Bindings): Star Citizen's own control profile, as published by [hamlet2k/star-controls](https://github.com/hamlet2k/star-controls).
- **Commodity prices**: [UEX Corp](https://uexcorp.space), community-reported sell prices (Mining › Market).
- **Alert sounds** (`interface/public/sounds/`): red alert, "warning" by **Lyubomir Ikonomov** ([Freesound 787777](https://freesound.org/s/787777/)), free to use; amber alert, "Mechanical gas release alert" ([Mixkit](https://mixkit.co/)).
- **Fonts**: Oxanium and Chakra Petch, SIL Open Font License 1.1.

The full list, with libraries and their licenses, is in the app under **Menu › About**.

## License

SC Companion is free and open source, under the MIT License (see `LICENSE`). Third-party material (sounds, fonts, ship data, telemetry schema, bundled Node.js) keeps its own license: see Credits above and the About window in the app.

Unofficial fan project, not affiliated with or endorsed by Cloud Imperium Games. Star Citizen®, Roberts Space Industries® and Cloud Imperium® are trademarks of Cloud Imperium Rights LLC.
