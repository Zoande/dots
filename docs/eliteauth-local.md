# Local EliteAuth integration

This pilot imports synthetic account rows from a legacy Dots database opened
read-only. The new account database is `accounts-eliteauth.sqlite`. The import
retains the UUID, display name, normalized name, salt and password digest. It
records completion transactionally. Players sign in once at cutover, while
world assignments and command data keep their existing storage and formats.
The browser still passes an opaque ticket in the same WebSocket message. The
auth server and game server now use an EliteAuth ticket scoped to the world,
a durable nonce record in the world database, and a private session check.

## Validate locally

Install public root dependencies with `npm ci`. The frontend-only command
`npm run build:frontend` can run at this point. It builds the existing Vite
entry and HTTP client with no private package in the root lockfile.

This migration checkpoint was verified with a privately supplied test archive
for the proposed `@elitedevs-org/auth@0.1.0`. Registry read-back is pending. A clean public install builds the frontend. Backend builds and
auth smoke checks require the verified archive in an isolated private
install. The final registry pin and integrity will be added after release.

Follow the [private backend install guide](private-backend-install.md)
for the separate npm lock, install, and runtime link.

## Cutover and recovery

Stop old writers before importing. Preserve a verified SQLite backup of both
databases with their coordinated world state. Legacy sessions stay isolated.
The pilot keeps the Dots username and password policy, fixed 30-day session,
cookie name and attributes, and existing successful API response shapes.
Malformed content and oversized requests use HTTP 415 and 413.

A source rollback can use the unchanged legacy DB before any post-cutover
account writes. Revoke legacy sessions before admitting traffic on rollback.
After new account creation or credential updates, old code cannot read modern
hashes or see accounts created in the new DB. A compatible reader or forward
fix is required to preserve those accounts. Restoring the prior backup may
discard post-cutover changes. Production rollout and restore procedures remain
pending review.

The auth and game processes must switch ticket formats together. Outstanding
tickets from the earlier signer are discarded and clients request fresh ones.
The auth process stays authoritative for browser sessions. Logout, expiry and
account disable make the next private session check fail and close active
sockets. The local check interval is two seconds with a separate one-second
probe deadline. The game
continues to verify its world and control its own country assignments.

The hardened local pilot writes new tickets to the shared EliteAuth ledger
in the world database. Existing receipts in the original table stay readable.
Coordinate a signer change and require fresh tickets after restoring an older
ledger or switching to code that reads a different ledger. Restore uses an
older snapshot and can lose post-cutover writes.

The installed pilot opened the Dots account database at EliteAuth schema 5
(`eliteauth_meta.version`). Before a downgrade, verify that the target
reader supports the current schema and credentials. Preserve the current
database for a compatible reader or forward fix if it does not. The public
gateway only relays the browser API paths to the loopback account service.
Verify the real TLS host and proxy trust before any deployment.
