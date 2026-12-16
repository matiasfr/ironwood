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

Use the two-era run to compare a direct line over Brook bridge with an inland curve past both sights and a player-built export route. There are twelve badges, two contract options per era, six regular dispatches, a catalogue, a pocket watch and one table expansion.

**Signal to continue:** At least three of five change their railway because of a badge and at least three voluntarily start another campaign. Record which track, train or service changed. Check whether players can distinguish the cash they earned from their valuation gain.

### C+ · Depth & Agency

On the physical iPad Safari playtest of C at `bd46d94`, the owner liked the cargo and multiplying badges. Once the strip filled, the owner wanted to improve the badges already there. Skipping paid nothing. Copper Quay looked small, had no tappable station, arrived with fixed rails and hid its route choice. The owner kept running the old loop. Closing one opening gap did too little to make the railway feel like the build.

C+ preserves the quick opening and tests two changes together. The [three-rank strip](upgrades.md#milestone-c--enamel-ranks) offers an upgrade whenever possible, a new badge or a cash skip. Slot IV opens in Industrial. A larger [eastern leaf](campaign.md#from-willowmere-to-copper-quay) invites the player to build the export branch. The old circuit remains runnable.

For the next physical playtest, start a fresh company and observe before prompting.

1. Time the first connection, sawmill and Dispatch. Check whether the ten-second opening still feels immediate.
2. At a full strip, record the first rank-up, replacement or skip and what the player expects to gain. Ask where they would put a Gold Station Master and why.
3. At the newspaper, observe whether the player finds the wharf, understands the premium, draws both links and chooses a service. Distinguish a deliberate decision to stay on Brook bridge from missing the controls.
4. Look for a voluntary edit to Meadow straight, Lakeside bend, East curve, Ridge straight, West curve or a harbor approach. Ask which badge or order motivated it and whether the receipt supports the prediction.
5. Compare replaying a day after moving a badge with replaying after reshaping track. Record unprompted restarts, touch errors and any unwanted page zoom.

[Seeded comparisons and screen checks](implementation-progress.md) establish possible outcomes. The physical C+ observations and five-player thresholds remain open.

### Drawing through traffic on iPad

The owner found Kestrel and its log wagon parked on the Brook bridge points while connecting Copper Quay. A red straight line also hid useful ways around obstacles. Repeat both tasks in Safari at 130% interface size.

1. On a fresh table, draw across Copper Folly and Willowmere Lake. Before explaining the tools, observe whether the player sees the detour and can confirm it in one tap. Try **Manual** and **Auto-route** on the same two ends, drag a handle and undo. Watch for pauses under the finger, missed targets and obstructed prices.
2. To recreate the [bridge setup](../tests/occupied.ts), choose Pioneer fair, close the gap and build at Brook Meadow. After day one take Scenic Route and set the Scenic curve to 1.3 m (one Shift+Left from the preset). Commission Kestrel and buy a wagon. Take Station Master after day two. After day three open the eastern leaf, choose Steamship launch and skip both drafts.
3. Connect the approach, then start from the quay and finish on East curve near the bridge. Try the occupied junction with **Adjust** and **Remove**. Ask which train will move, where it will go and what happens to the logs. Compare the ticket with the result. Undo and try the two suggested pins and **Serve quay**. Verify both trains can leave Pine Ridge.
4. With the return still in preview, pan and pinch to inspect the placement. Tap open water. Check that both handles and the return warning disappear, Kestrel and cash stay put, the approach remains and **Dispatch** is ready. Ask the player to resume from the quay pin. On a fresh table, build halfway across the opening gap and see if they find the ringed **+** and can release the checked start without help.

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
