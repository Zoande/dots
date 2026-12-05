# Dots

Dots is a persistent multiplayer territory game on a historical map of Europe, North Africa and the Atlantic. Choose one of 22 countries, start with 50 troops in its capital, and expand across 634 provinces. Each moving sphere is a living troop. A formation can lose its flank, hold a crossing, or reach a city from several directions.

![Country selection on the European campaign map](docs/atlas.jpg)

## Run locally

Use Node.js 24 or later. Install the public dependencies from the repository
root:

```sh
npm ci
```

Prepare the [private backend install](docs/eliteauth-local.md#validate-locally)
before running the combined development build and starting both services:

```sh
npm run dev
```

Open **http://localhost:3000**. Choose a country and create an account. A second browser profile can join the same world under another account. The first launch creates the account and world databases in `data/`. Later launches resume that world.

For a long-running installation, build once with `npm run build` and launch both services with `npm start`. Hosting, backups, compatibility checks and the environment variables are documented in the [operations guide](docs/operations.md).

## Play

| Action | Control |
| --- | --- |
| Dispatch troops | Set the percentage at the top. Drag from an owned center or army to a land coordinate and release. |
| Capture or reinforce | Aim at the center marker. The preview shows the route and travel estimate. |
| Queue a waypoint | Shift-click after dispatch, or Shift-drag from an army. Surviving troops continue in order. |
| Inspect | Click a province or one of your field troops for its current status. |
| Move the camera | Drag open land, middle-drag, use WASD, or use the arrow keys. |
| Zoom | Use the wheel, pinch, on-screen controls, or the plus and minus keys. |
| Orbit and tilt | Right-drag. Click the north indicator to restore orientation. |

Neutral garrisons defend their centers. Hatched territory protects available starting seats. Cities produce two troops per hour and other owned provinces one at the normal rate; this local campaign is configured for 100× production and 50× troop movement. Map Settings can use real lighting or an artificial cycle with a five-minute day and three-minute night. Mountain garrisons gain 50% defense. Production pauses at 100 stationary troops. Reinforcements can take a garrison above 100. The world continues while commanders are offline.

## Try a large battle

```sh
npm run build
npm run qa:field -- --troops 5000 --advance 2400 --speed 20
```

This launches an isolated, playable battle near Paris with a temporary account for each side. The terminal prints the local URL and credentials. `--advance` runs the specified number of simulated seconds before opening the world. `--speed` controls subsequent play. Ctrl+C closes the fixture. The regular campaign uses a separate database.

![Individual formations fighting near Paris in the WebGPU renderer](docs/field.jpg)

## Develop and verify

| Command | Coverage |
| --- | --- |
| `npm run build:frontend` | Build the public browser bundle from the root public install |
| `npm run build` | Check client and services and build the browser bundle for the integrated Node host |
| `npm run check` | Strict TypeScript across the client, services, compiler and tests |
| `npm test` | Geography, movement, combat, clocks, elimination and deterministic recovery |
| `npm run world` | Rebuild the checked-in, content-addressed world assets |
| `npm run qa:multiplayer` | Fill all 22 seats, retry deployments and compare authoritative snapshots |
| `npm run qa:browser` | Play through registration, dragging, queueing and server restart in WebGPU and Canvas 2D |
| `npm run qa:scenario -- --troops 5000 --seconds 3600` | Measure a reproducible headless battle and verify surviving positions |
| `npm run format` | Format project code |

The browser check uses Playwright Chromium with software Vulkan. Install the matching browser once with `npx playwright-core install chromium`, or supply a compatible Chromium executable in `CHROMIUM_PATH`. Open Settings to inspect or change the renderer during play.

## Project layout

| Directory | Responsibility |
| --- | --- |
| `apps/client` | Country selection, replica, camera, order controls and interchangeable renderers |
| `apps/auth-server` | Accounts, password verification, sessions and short-lived game tickets |
| `apps/game-server` | Authoritative commands, simulation scheduling, WebSockets and checkpoints |
| `packages/game-core` | Province rules, formation tracks, physical contacts, queues and elimination |
| `packages/navigation` | Free-coordinate paths and terrain-weighted travel time |
| `packages/world` | Geometry queries, heights and verified artifact loading |
| `packages/protocol` | Validated commands, versioned messages and ticket signing |
| `scripts/world`, `scripts/qa` | Offline compiler, battle fixtures and multi-client checks |

The [simulation guide](docs/simulation.md) describes the balancing constants, contact order and extension points. The source geography, camera, flag assets, account store and ticket implementation were imported or adapted from [Ironfronts at e515455](https://github.com/Zoande/ironfronts/tree/e5154550a9d6ac953b9e7958413098a45a8db42c).
