# Running a persistent world

Use a persistent disk and one game-server process per world. Run `npm ci`
with development dependencies available, prepare the
[private backend install](eliteauth-local.md#validate-locally), then run
`npm run build` from the repository root. The start command uses the installed
TypeScript runner. For a public browser-only build, use `npm run build:frontend`
from the public install.

```sh
DATA_DIR=/srv/dots/data PUBLIC_ORIGIN=https://dots.example.org npm start
```

Use a process supervisor to restart `npm start` after a host restart or process failure. Route HTTPS traffic and WebSocket upgrades for `/play` to the public game port. Keep the original Host and Origin headers. The game process serves the built client and forwards account requests to the loopback authentication service. The browser uses its same-origin HttpOnly session cookie to obtain a short-lived ticket.

| Setting | Default | Purpose |
| --- | --- | --- |
| `HOST` | `0.0.0.0` | Public game and HTTP listener |
| `PORT` | `3000` | Public port |
| `AUTH_PORT` | `3101` | Local-only account service |
| `DATA_DIR` | `data` | Writable persistent storage |
| `PUBLIC_ORIGIN` | Request host in local development | Public browser origin. An HTTPS origin enables Secure cookies. |
| `WORLD_TIMEZONE` | `Europe/Amsterdam` | IANA timezone for all players’ clocks and lighting |
| `WORLD_SEED` | `23114` | Neutral defender seed at world creation |
| `SIM_SPEED` | `1` | Simulated seconds per wall second. Higher values accelerate development worlds. |

`GET /health` returns the loaded world identity and simulation timestamp once initial recovery completes. `GET /api/world` publishes the occupied seats and real-world time. Account-session tokens are random and stored as hashes. The game service checks ticket signatures, expiration and a durable single-use nonce.

## Checkpoints and recovery

The game uses SQLite WAL with full synchronization. Each accepted command and its receipt commit in a single transaction. Command retries reuse a UUID. The server writes a simulation checkpoint every 15 seconds and on graceful shutdown. A checksum, format version and world artifact identity guard loading. A stale writer fails its conditional update.

A checkpoint contains the last accounted-for wall timestamp and simulation speed. On restart, the server replays elapsed ticks before accepting clients. Production, formation assembly, collisions, capture, queues and attrition retain their chronological order. Empty worlds can advance production in one operation. Settled field formations can advance to the next possible attrition event. Active battles replay in bounded batches that yield to the event loop.

The service needs more recovery time for longer, more heavily populated battles. Simulation speed changes take effect after recovery at the previously persisted speed. Clients reconnect with a fresh ticket and receive a full baseline.

## Backup, restore and reset

For a portable backup, stop both services and copy the entire data directory, including SQLite sidecar files and the signing key. Preserve its filesystem permissions. Restore the directory with the matching build and world manifest, then start the services. For a live backup, use SQLite’s backup facilities and coordinate the account and world backups.

To start a separate development world, point `DATA_DIR` at a new directory. To reset only a development campaign while retaining accounts, stop the services and archive the world database and its SQLite sidecars together before restarting. A new world has fresh seat assignments.

Changing map geometry, relief or navigation produces a new world identity. Existing campaigns require their original assets or an explicit migration. Keep the corresponding Git revision with each backup.

## Cloudflare frontend

Cloudflare serves the public build at `https://dots.316123.nl` using the
assets-only Worker `dots-client-316123`. Build and publish the frontend
with Node 24 and an authorized Cloudflare CLI profile:

```sh
npm ci
npm run build:frontend
npx --yes cf@1.0.0-rc.7 deploy ./dist
```

The `dots.316123.nl/*` Worker route serves static files. The more specific
`dots.316123.nl/api/*`, `dots.316123.nl/play*`, and
`dots.316123.nl/health*` routes have no Worker assigned and pass directly
to the existing Pi tunnel. Keep those exclusions when editing Cloudflare
routing so login cookies and WebSocket requests stay same origin.

The frontend build uses public dependencies. The Pi still installs the
separate private backend dependency and owns all sessions, accounts, and
world state. Publish a matching backend and frontend when changing the
map or the game protocol. Check `/health` and compare the world ID to the
static `/world/manifest.json` after a release.
