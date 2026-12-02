# Simulation and geography

## Compile once, query everywhere

The offline compiler preserves original polygon components, numeric province IDs, centers and historical ownership. It classifies terrain, counts starting cities, joins land neighbors, and authors six crossing corridors between named source-map shorelines. It verifies all province centers and a usable neighboring exit for each capital. Compiled artifacts contain the 8-unit navigation grid, legal neighbor links, intermediate provinces touched by those links, a bilinearly sampled height field, and vector geometry. Each artifact and the aggregate manifest have SHA-256 identities.

A route can start or end at fractional coordinates. The navigator first tests a direct segment. Otherwise it attaches endpoints to reachable grid cells, runs terrain-weighted A*, and simplifies the result with exact segment tests. Coast, political boundary and crossing intersections split a proposed segment into intervals. Each interval must be on traversable land or a designated bridge. Grid connectivity rejects disconnected islands early.

An available capital reserves itself and every land or crossing neighbor. Reservations combine as a union. Claiming a seat removes its contribution, while an already claimed capital always remains accessible. The compiler checks the worst case with all other seats reserved. Every player starts with their capital alone.

## Balancing values

| Parameter | V1 value |
| --- | --- |
| Authoritative tick | 1 simulated second with swept contacts |
| Flat-ground movement | 0.048 map units per second |
| Mountain movement | 20% additional distance cost in mountain provinces, plus height and uphill costs |
| Uphill cost | Two extra distance units per positive unit of elevation gain |
| Starting garrison | 50 |
| Production | One per hour on ordinary land and mountains, one per half hour in cities |
| Automatic production threshold | 100 stationary troops |
| Neutral defenders | 3–8 on ordinary land, 5–10 in mountains, 10–15 in cities |
| Sphere radius and spacing | 1.15 and 3.4 map units |
| Row width | Rounded `100 × (1 − exp(−√count / 35))`, clamped to 1–100 and the available count |
| Row assembly | 12 seconds, with a higher emission rate for wider rows |
| Center combat radius | 5 map units |
| Hostile exposure | One army casualty per accumulated 60 seconds with at least one exposed troop |
| Queued destinations | Up to 32 per army |

The geometry scale gives a clear-land Paris–Berlin journey of about four hours at the original 0.048 map units per second. Capital reservations, route shape and elevation affect actual orders. The shared rule table lives in `packages/game-core/model.ts`, with movement costs in `packages/navigation/route.ts`. This local campaign multiplies production by 100 and movement by 50.

## Physical movement

A departure debits the current garrison once. Every sphere receives an identity, row, column, emission time and release time. During assembly it travels outward from the center. Row starts leave enough time for the preceding row to move one spacing interval. Columns share validated tracks along a common route. Each column’s cumulative travel costs include terrain and time spent compressing into restricted passages. Each troop has a position along its track, and flanks can contact other troops or centers independently.

At a center objective, flank offsets shrink as the army approaches, producing several approach angles. At a field objective, rows keep a longitudinal offset. A redirection preserves each troop’s identity and position. Each reassigned troop gets an individual approach to its new shared column. Partial orders transfer a proportional share of accumulated hostile exposure.

## Combat order

1. Advance due production, emit pending troops, and calculate each living sphere’s swept motion.
2. Collect potential enemy contacts from spatial hash buckets and potential garrison contacts from a province-center index.
3. Resolve contacts in chronological order with stable troop identifiers breaking ties. A removed troop can take part in one lethal contact. Friendly armies pass through each other.
4. Calculate exposed troops from their physical positions after ownership changes. An exposed army accumulates one tick of time. Its first living exposed member in stable formation order takes the casualty when the minute completes.
5. Advance completed queues, then evaluate elimination. A player with surviving field troops or pending departures can continue after losing their last province.

A defender has two durability units on normal land and three in a mountain garrison. Each attacker expends two units. Residual damage belongs to the garrison and survives subsequent attacks and restarts. A surviving arrival occupies an empty hostile center. A simultaneous depletion leaves the previous owner in place until an occupier arrives.

A completed center order records the arriving contingent and the ownership generation. A queued departure can draw at most the survivors still available in that same garrison. The server checks queued destinations again at activation. An invalid waypoint is skipped and the following one is tried.

## Replication and extension

The server sends a baseline at login or resynchronization. Deltas contain changed garrisons, new formations and their tracks, removed armies, casualty IDs, queue changes, clock anchors and impact events. Both renderers use the same local replica and deterministic trajectory sampler. The browser interpolates between samples and freezes after a bounded prediction interval. The server decides all movement, casualties and ownership.

Relationship policy is centralized in `enemies`. New terrain behavior belongs in the shared world and route cost modules. Rendering changes can use the scene contract in `apps/client/render/scene.ts`. Altering serialized state or wire semantics calls for an explicit format or protocol version change and compatibility tests.
