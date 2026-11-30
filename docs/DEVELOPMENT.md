# Development notes

Technical documentation for SC Companion: how it's built, how to run it from source, and what the game actually sends. For installing and using the app, see the [README](../README.md).

## Project layout

Requires Node 24 (TypeScript runs natively, no build step for the service).

| Folder | Role |
|---|---|
| `service/` | Node service: reads the game's gRPC telemetry (read-only) or replays a capture, reads Game.log, measures memory / CPU / GPU, records sessions, and serves the interface. Pushes changes to the screens over WebSocket (5 Hz max, only changed values, fully paused when no screen is connected). |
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

**Memory leak detection.** The service samples the game's private memory every 2 s. A leak is flagged when the 15-second slope stays at or above 100 MB/s for 45 s (both adjustable), and cleared after 60 s of calm. System memory alerts default to 65 % (warning) and 75 % (critical) of the Windows commit limit, adjustable from the memory band.

**Mobile access.** The PC always has access. Other devices need the key from the Mobile connect QR code (`?k=…`), which is then kept in a cookie (`service/src/access.ts`). It's deliberately light protection: the service can't control the game and knows no credentials.

**Footprint.** Measured on the developer's PC during play: the service uses ~59 MB of private memory, ~1 % of one CPU core, and ~0.3 KB/s of network per connected screen. The screens themselves run in your browser.

## What the game sends (LIVE 4.10)

**Received:** health, hunger, thirst, temperature, heart rate, O₂, environment, balance, speed, H-fuel, boost, G (total), radar altitude, heading, vertical speed, warning lights, landing gear, IFCS, power, weapons, countermeasures.

**In the schema but never sent:** Q-fuel, hull, shields, flight mode, events, force feedback. No motion vectors either, so there's no reverse, drift or per-axis G. After a game update, you can check this with `npm run raw` in `telemetrie/`.

Injuries, deaths, kills, contracts and server changes come from `Game.log`, not from telemetry.

## Ship data

Stored in `interface/public/data/`, regenerated with `npm run ships` in `service/`. When the wiki announces a new game version, the interface's *Update ship data* button refreshes it without a rebuild.

- names, speeds, rotation, fuel: [Star Citizen Wiki API](https://api.star-citizen.wiki);
- acceleration in G measured in game: community data from [SPViewer](https://www.spviewer.eu).
