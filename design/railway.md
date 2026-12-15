# Railway construction and operations

[Design contents](README.md) · [Economic rules](economy.md)

## Build and revise

- **D03 — Assisted construction.** Drag between points to preview fitted track, including curves. Allow manual adjustments before placement. Show cost and invalid connections.
- **D11 — Finite space.** Money, terrain and the edge of the wooden table constrain construction. Players can continue building while they have room and capital. Era expansion opens new land.
- **D12 — Reversible planning.** Unlimited undo, redo and reset within the current planning phase. Refund current purchases in full. Rearrange owned assets freely without creating extra assets. Selling previously committed equipment or demolishing infrastructure returns only part of its cost. The original 75% figure is provisional.
- **D13 — Displaced trains.** Preview affected trains before an edit. If occupied track is removed, return the affected train to its last station with cargo intact. It loses travel progress and earns nothing for the move.

## Run the railway

- **D07 — Physical transport.** Travel, acceleration, consist capacity and loading affect actual deliveries. Simplify station operations and production. A stronger engine should visibly improve a difficult climb.
- **D08 — Continuous state.** Preserve positions, cargo, stockpiles, growth and unfinished journeys between dispatches, including across era boundaries. Freeze the world while planning.
- **D15 — Station sequences.** The player names stops in order. Carriage type, available goods and reachable demand determine automatic loading and unloading. Show the expected cargo at each stop. Define tie-breaking before introducing competing destinations.
- **D14 — Automatic signaling.** Shared track can cause observable delays. The player can improve throughput with passing loops, alternative routes or additional capacity.
- **D46 — Traffic guarantees.** Automatically reserve contested paths to safe waiting locations. Stations abstract waiting space and queue trains for limited loading capacity. Validate broken routes before dispatch. Give waiting trains increasing priority. Every valid, serviceable network must eventually make progress without player intervention.

The progress guarantee concerns traffic. A train waiting for an empty mine needs a supply explanation. A train waiting for a blocked junction needs a traffic explanation. Display these separately.

### Proposed geography

Rivers concentrate traffic at bridges. A hill trades shorter distance against slower heavy trains. Tunnels buy shortcuts. A forest can supply timber and reward a scenic passenger service. Preview gradient difficulty in plain language. Specific terrain costs and slope behavior need testing.

### Cases to resolve before shipping

- Moving a station must preserve a shipment's economic origin. Define unloading and storage overflow if a loaded carriage is removed or sold.
- Test opposing trains on a single bridge, circular waiting across several junctions, long trains at short loops and repeated arrivals on a busy main line. Local reservations alone do not prove network-wide progress.
- Compare identical dispatches at normal speed, fast-forward and after rewind. Verify matching cargo, train positions, earnings and valuation. Use the [fixed-tick simulation](technical-design.md#deterministic-simulation) independent of rendering. Verify matching outcomes across supported browsers for the same version, content, seed and commands.
