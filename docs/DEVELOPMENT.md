# Development notes

Technical documentation for SC Companion: how it's built, how to run it from source, and what the game actually sends. For installing and using the app, see the [README](../README.md).

## Project layout

Requires Node 24 (TypeScript runs natively, no build step for the service).

| Folder | Role |
|---|---|
| `service/` | Node service: reads the game's gRPC telemetry, sends the commands of the Command panel, or replays a capture, reads Game.log, measures memory / CPU / GPU, records sessions, and serves the interface. Pushes changes to the screens over WebSocket (5 Hz max, only changed values, fully paused when no screen is connected). |
| `interface/` | Vue 3 + Vite + TypeScript + SCSS: HUD-style screens (flight, character), full-screen alerts with sound. |
| `scripts/` | `release.mjs`: builds the portable zip. |
| `launcher/` | `Launcher.cs`: source of `SC Companion.exe`. |
| `telemetrie/` | Tools: probe, fake server, raw capture of unknown fields. |
| `memoire/` | Standalone PowerShell memory / CPU / GPU tracker with leak detection (not in the release). |

## Running from source

```
cd interface && npm install && npm run build   # after every interface change
cd service   && npm install && node src/index.ts  # then open http://localhost:2950
```

The release script also puts a copy of `SC Companion.exe` at the repository root (ignored by Git). There it starts the service with the installed Node, since there's no bundled `node\node.exe`. Launcher options: `--port <n>`, `--no-browser`; any other arguments go to the service. `Lancer.vbs` does the same, but VBScript is being removed from Windows. `npm run dev` in `interface/` is only for development: in normal use the service serves the built interface itself (Vite would cost ~500 MB).

Service options: `--game-dir <folder>` (forces the game folder), `--port <n>`, `--replay ../telemetrie/captures` (replays captures), `--no-tray`. Start it with `node` directly rather than `npm run`, because npm keeps a ~60 MB parent process alive.

Preview mode (`?demo` in the address) runs entirely in the browser on sample data, without the service.

## Release

Set the version in `interface/package.json`, then run `node scripts/release.mjs`. It produces `release/SC-Companion-<version>-win-x64.zip`. The zip contains the launcher `SC Companion.exe` (`launcher/Launcher.cs`, compiled with the C# compiler that ships with Windows), the official Node.js for the current version (checksum verified) with its license, the service with production dependencies only, the built interface, README and LICENSE.

## How it works

**Telemetry schema.** Not included and not downloaded. The service extracts it from the installed game (`Bin64\StarCitizen.exe` embeds its protobuf descriptors), once per game version, and caches it in `%LOCALAPPDATA%\SC Companion`, so it always matches the installed version. As a fallback, it uses `telemetrie/proto/sc_telemetry.proto` if present (for example from the community project [Sokren/sc-telemetry-deck](https://github.com/Sokren/sc-telemetry-deck)), only when the executable can't be read.

**Game telemetry switch.** The game only opens its telemetry server when `GRPC_CLIENT_SERVER_ENABLED=true` is set. The *Enable game telemetry* button writes it to the user's environment (`HKCU\Environment`, no admin rights) and notifies Windows (`service/src/grpcenv.ts`).

**Telemetry passphrase (5.0 LIVE and later).** The game rejects clients that do not send `authorization: Bearer <passphrase>` (`UNAUTHENTICATED`). When the player has not set one, the game generates it and stores it in its profile (`userient0Profilesdefaultttributes.xml`, attribute `GameTelemetryPassphrase`). The service reads it there on every (re)connection, so a passphrase regenerated in the game options is picked up on the next retry; a passphrase pasted in the menu (kept in `config.json`) takes precedence (`service/src/passphrase.ts`). The value is never broadcast to the screens, only its source (`svc.passphrase`) and the result (`svc.telemetry`: `wrong passphrase`, `passphrase needed`…). The tools in `telemetrie/` read it the same way, or take `--pass`. Since 5.0 the server itself is switched on in-game (Options › Comms, FOIP, VR & Head Tracking › *Game Telemetry*, profile attribute `GameTelemetryEnabled`, cvar `server.game.telemetry.enabled`); *Game Telemetry Debug Info* (`GameTelemetryDebugInfo`) adds `game.debug`. The service reports both (`svc.game_option`, `svc.game_debug`) and the waiting screen points to the option instead of the Windows variable. Official reference: developers.robertsspaceindustries.com/sc/sdk (protos in github.com/cig-oss/starcitizen-sdk).

**Memory leak detection.** The service samples the game's private memory every 2 s. A leak is flagged when the 15-second slope stays at or above 100 MB/s for 45 s (both adjustable), and cleared after 60 s of calm. System memory alerts default to 65 % (warning) and 75 % (critical) of the Windows commit limit, adjustable from the memory band.

**Mobile access.** The PC always has access. Other devices need the key from the Mobile connect QR code (`?k=…`), which is then kept in a cookie (`service/src/access.ts`). Anyone holding that key can also send commands once the Command panel is turned on.

**Footprint.** Measured on the developer's PC during play: the service uses ~59 MB of private memory, ~1 % of one CPU core, and ~0.3 KB/s of network per connected screen. The screens themselves run in your browser.

## What the game sends (LIVE 4.10)

**Received:** health, hunger, thirst, temperature, heart rate, O₂, environment, balance, speed, H-fuel, boost, G (total), radar altitude, heading, vertical speed, warning lights, landing gear, IFCS, power, weapons, countermeasures.

**Commands (Command panel).** `ListTriggerableActions` and `TriggerGameAction`, 5.0 and later, with *Game Telemetry Actions* on in the game. Off by default in the app (`commands` in `config.json`), and can only be turned on from the PC. The service (`service/src/actions.ts`, tested) forwards an action only if it is in the game's own list, one per tap, and requires a confirmation (long press) for eject, self destruct, emergency exit and jettison. The WebSocket refuses pages from other sites (`service/src/access.ts`). Lit buttons reflect the game's telemetry; it doesn't report the flashlight or the helmet, so the service remembers the last command (`cmd.*`) and a long press corrects it. The button catalog and the default layout are in `interface/src/commands.ts`; the user's own layout (`interface/src/layout.ts`, tested) is stored by the service as `layout` in `config.json` and shared by all screens. Actions missing from the catalog get a button named after the action (`interface/src/actionName.ts`). `node telemetrie/tools/list-actions.mjs` prints what the running game accepts.

**In the schema but never sent:** Q-fuel, hull, shields, flight mode, events, force feedback. No motion vectors either, so there's no reverse, drift or per-axis G. After a game update, you can check this with `npm run raw` in `telemetrie/`.

Injuries, deaths, kills, contracts and server changes come from `Game.log`, not from telemetry.

## Mining signatures

The Signature finder reads `interface/src/data/mining.json`: base RS per mineral, rarity, game version and sources. It also holds the FPS / ROC ground deposit values (3000 / 4000 RS), not shown in the app for now. After a patch, edit the values there and bump `gameVersion`; nothing else needs to change. The calculations (multiples, reverse lookup, input parsing, clipboard format) live in `interface/src/mining.ts`, independent of the UI, and are covered by `npm test` in `interface/` (Node's built-in test runner, no extra dependency).

Automatic lookup isn't possible today: the game's telemetry schema has no radar scan, signature or mining fields (checked against the schema extracted from LIVE 4.10).

## Market data (UEX Corp)

Market reads a **local snapshot** of [UEX Corp](https://uexcorp.space/api/documentation/) prices, the same way ship data works: prices move little between game patches, so there's no call when the screens open, and it works offline.

- **Snapshot**: `interface/public/data/market.json` (~125 KB) ships with the app, regenerated with `npm run market` in `service/`. *Update prices* in the app writes a newer copy to `%LOCALAPPDATA%\SC Companion\market.json`; the service serves whichever is newer (`GET /uex/market`). Without the service (hosted preview), the interface reads the static copy directly.
- **Update check**: at startup the service makes one call to `game_versions` (84 bytes). If UEX tracks another game version than the snapshot, the update button turns amber (`GET /uex/status`). Nothing else is fetched automatically.
- **Update** (`POST /uex/update`): 6 public requests, no key, at least 1 s apart, 20 s timeout each (UEX allows 120 per minute). On failure the current snapshot stays.
- **Endpoints used**: `commodities_prices_all` (sell prices, inventory level, reported stock and forecast demand at trade terminals), `commodities_raw_prices_all` (raw ore prices at refineries), `terminals` (location, in-game availability), `commodities`, `commodities_status` (inventory level names), `game_versions`. Responses are trimmed to the fields used.
- **Price age**: judged against the snapshot date, so an older snapshot stays usable. Refined prices are fresh (median 2 days in the 30 Nov 2026 snapshot) but refinery raw-ore prices are rarely reported (median 47 days), which is why the age filter defaults to "Any age" and old prices are flagged instead of hidden.
- `service/src/uex.ts` keeps every commodity, so salvage, trading or refinery tools can reuse it later.
- **Ore mapping**: `interface/src/data/mining.json` gives each ore its UEX commodity ids (`uex.refined`, `uex.raw`; `null` when UEX doesn't trade that form, like refined Ice). They were matched by name and checked by hand, because UEX's own links between raw and refined forms are incomplete.
- **Calculations** (`interface/src/market.ts`, tested): offers sorted by price with filters; revenue = SCU × price (gross, never called profit); "one stop for all your targets" (`singleStops`) ranks terminals by how many of the targets they buy, then by price. Inventory and demand are kept in the snapshot (and in `market.ts`) but not shown: they change too fast for a snapshot to be useful. The game's telemetry has no cargo or inventory fields (checked against the LIVE 4.10 schema).
- **Sell route** (`interface/src/route.ts`, tested): an ordered list of terminals with what to sell at each, stored in the settings with each terminal's name and location so it displays without the market data. It's managed in the compact corner box (`RouteList.vue`), opened from Market. Adding a terminal already on the route merges its goods. Stops are reordered with pointer events (mouse and touch alike), not HTML drag and drop, which doesn't work on touch screens.

Tests: `npm test` in `interface/` and in `service/`.

## Blueprints

Stored in `interface/public/data/blueprints.json` (~300 KB, loaded only when the Craft tab opens), regenerated with `npm run blueprints` in `service/` (`service/src/blueprints.ts`). The *Update blueprints* button in the Craft tab downloads a fresh copy into `%LOCALAPPDATA%SC Companion`, served first when newer. Source: [Star Citizen Wiki API](https://api.star-citizen.wiki) only (`/api/blueprints`; `/api/commodities` for how each material is obtained; `/api/commodities/{uuid}` for each mineable material's locations: spawn and share odds, quality bands, percentage in the rock, cluster sizes), CC BY-NC-SA 4.0. One download per game version, ~45 requests; locations trimmed to the 8 best per system and material.

Cluster sizes by rarity (`CLUSTER_MAX` in `interface/src/mining.ts`) come from the same data (4.10.3): legendary 2, epic 2-3, rare 2-4, uncommon 3-5, common 4-6. The wiki's own commodity `signature` values differ from ours and are not used: our RS values stay in `src/data/mining.json`, salvage ones included (panels 2000, wreck debris 1700 / 1850 / 2400 / 3000, from the same SC Signature Scanner extraction).

Materials with no locations in the game data get a note in `OBTAIN` (`service/src/blueprints.ts`), taken from the game's mission texts on the wiki (`/api/missions?filter[query]=…`; the mission's internal name gives the method: `…_FPSMine` hand mining, `…_GroundMine` ROC). `npm run blueprints` prints any new material that has neither.

## Bindings

The Bindings window (`BindingsPanel.vue`, loaded on first open; `?bindings` in the address opens it) shows the two supported sticks, VKB Gladiator NXT EVO with the left one on an omni-throttle adapter. Controls, button numbers, wireframes and the action groups of each tab are in `interface/src/vkb.ts`.

- **File** (`interface/src/bindings.ts`, tested): reads and writes the game's `layout_*_exported.xml`. Everything that isn't edited is written back unchanged, and a file that wouldn't survive the round trip is refused. The file only holds differences from the game defaults: an action that isn't in it keeps its default (joystick 1), `js2_ ` means cleared. Long press can't be set: the game has separate actions for it. Double tap is `multiTap="2"`.
- **Actions** (`interface/public/data/bindings.json`): names, labels, press type and default joystick input, generated by `scripts/bindings-catalog.mjs` from the game's `defaultProfile.xml` and `global.ini`. Run it again after a patch that changes the controls. Actions found in a file but not in the catalog still show, under their internal name.
- **Game folder** (`service/src/bindings.ts`, tested): lists and reads files in `user\client\0\controls\mappings`. Read only: the app never writes there. Export asks where to save (`showSaveFilePicker`, or a normal download where the browser lacks it); Chrome and Edge refuse folders under Program Files.
- **Printing** (`BindingsPrint.vue`, `bindingsPrint.ts`, `pdf.ts`): Export as PDF or PNG draws one black-on-white A4 sheet per tab for the device on screen. The sheets reuse the board's components (`print` prop), mounted off screen during the export, and go through an SVG image to a canvas; the PDF just wraps those images in grayscale.
- **Keyboard & mouse** (`interface/src/keyboard.ts`, `BindingsKeyboard.vue`): same file, same pages. An action's keys are the `kb1_` / `mo1_` entries of the file, or the game's defaults from `bindings.json`. The game names keys by their place on a US keyboard, so the screen shows the user's own legends (browser keyboard map, or the page language). Moving an action between keyboard and mouse clears the other one explicitly. Check skips keys shared only by game defaults.
- **Check** (`interface/src/bindingsCheck.ts`, tested): actions that fire on the same press of the same button. The game doesn't say which actions can be active together, so the rules are cautious: guns, missiles and quantum don't clash with each other, and special equipment (bombs, EMP, tractor beam) never does. It also compares the file with the active profile (`Profiles\default\actionmaps.xml`, read only) to find defaults the player removed but the export left out. Duplicates marked as intended are kept in the browser.
- Known game bug: loading a control profile can drop the `vehicle_mfd` bindings.

## Ship data

Stored in `interface/public/data/`, regenerated with `npm run ships` in `service/`. When the wiki announces a new game version, the interface's *Update ship data* button refreshes it without a rebuild.

- names, speeds, rotation, fuel: [Star Citizen Wiki API](https://api.star-citizen.wiki);
- acceleration in G measured in game: community data from [SPViewer](https://www.spviewer.eu).
