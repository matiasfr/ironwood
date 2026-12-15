# Prototype and open questions

[Design contents](README.md)

These experiments test the design in order of dependency. They are a proposed development sequence. Temporary simplifications do not change campaign rules. Use five first-time players as an initial qualitative check and record actual behavior alongside their explanations.

## A. Is the railway satisfying to build and watch?

Use one handcrafted table, one steam engine, two wagons, two stations, assisted curves and junctions, camera rotation, animated motion and the lever. Leave out scoring. Give players a simple connection goal, then let them decide when to stop.

**Signal to continue:** At least three of five voluntarily modify the railway after completing a circuit. Observe where players zoom in, lose track of a train or struggle with a curve. If construction feels awkward, fix it before adding rewards.

## B. Can players diagnose their railway?

Add two engines, timed days, costs, grants, delivery feedback and a receipt. Try a forest, sawmill and town using logs and lumber. Start with a capacity bottleneck. Temporarily allow trains to pass through each other to isolate economic comprehension. Then run a separate shared-bridge test with reservations enabled.

**Signal to continue:** At least four of five identify a bottleneck and improve the next dispatch. Ask them to explain the result before showing stationmaster guidance. Compare waiting time and actual deliveries.

## C. Do drafts change the railway?

Try two eras, six dispatches, twelve badges, three active slots, two historical events, a catalogue, valuation targets, a rewind and one table expansion. Use the same map for contrasting drafts. Include a direct route and a scenic alternative. If testing steel, provide both iron and coal.

**Signal to continue:** At least three of five change their railway because of a badge and at least three voluntarily start another campaign. Record which track, train or service changed. Check whether players can distinguish the cash they earned from their valuation gain.

## Before expanding to the full campaign

| Risk | Evidence to collect |
| --- | --- |
| Passive dispatch becomes downtime | Record voluntary normal-speed viewing on early and late days. Ask what players noticed and changed. |
| Scoring buys runaway capacity | Compare capital, valuation and meaningful purchase choices across ordinary and exceptional builds. |
| Traffic blocks a campaign | Stress opposing trains, crowded loops and queue fairness. Compare normal speed, fast-forward and rewind outcomes. |
| Map generation makes targets unfair | Try a basic viable service on multiple seeds at each difficulty. Record unreachable demand and forced purchases. |
| Campaign runs long | Measure planning, dispatch, receipts, drafts and era transitions separately. At 40 seconds per day, 18 dispatches use 12 minutes, leaving 18–33 minutes for everything else. |
| Recovery feels punitive | Track whether a setback leaves a viable next decision and whether rescue choices can actually restore viability. |

## Technical validation before production

The [technical design](technical-design.md) is the authoritative architecture specification. It fixes the browser targets, Three.js stack, asset workflow, performance goals and save boundaries. Use the [benchmark](technical-design.md#benchmark-specification) to test curved motion, stacked terrain seams, occlusion and deterministic replay. Check autosaves and interruption recovery before full-length campaign testing. Record measured results separately from the player observations above.

Defer the museum, full procedural generation, passenger transfers and endless scaling until the core experiments justify them.
