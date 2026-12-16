# Badges, equipment and companies

[Design contents](README.md) · [Economy](economy.md)

- **D02 — Strategic emphasis.** Discover powerful combinations through railway economics. A successful draft can change the best physical design for a network.
- **D10 — Draft and shop.** Choose one of three free company perks between working days. Spend capital on physical assets in a rotating catalogue. Keep basic equipment available so a missing specialty item cannot halt ordinary service.
- **D31 — Three upgrade layers.** Expand limited company badge slots over time. Technologies persist through the run. Individual engines carry attachments. Proposed ranges are three to seven badge slots and one to three attachments per engine.
- **D32 — Enamel badges.** Arrange collectible, illustrated badges in a wooden strip. Light and animate each badge when it contributes. Preserve discoveries in the hobby room.
- **D33 — Rarity and eras.** Common, uncommon, rare and legendary offerings become more transformative over time. Allow a rare early find to shape an entire run.
- **D34 — Guided randomness.** Combine paid rerolls, light relevance weighting and player-selected themes. Try one relevant offer, one unrestricted offer and one wildcard. Themed expansion boxes can support a pivot.
- **D35 — Positional interactions.** Resolve ordinary arithmetic automatically. Adjacency and explicit copy effects make placement matter. Define a deterministic trigger order, reject circular copying and bound retriggers. In the three-era campaign, a full strip allows rank-ups, replacement or a cash skip. There is no reserve strip.
- **D36 — Engines with histories.** Each model has an inherent specialty. Individual engines earn traits from service. A heavy hauler might benefit from longer freight trains, while an old engine becomes a heritage attraction. Let players see why a trait appeared.
- **D37 — Starting companies.** Unlock companies with different starting equipment, passives and specialties. Examples include a balanced Ironwood Railway, industrial Blackstone & Co. and steam-focused Crown Heritage.
- **D47 — Physical scoring conditions.** Major scoring effects primarily reward actual railway behavior. Supporting arithmetic and positional interactions remain useful. For a rare badge, ask what the player might rebuild after seeing it.

## Milestone D1 · Companies and service books

All three companies are open for playtesting. Pick one in the Hobby Room, then choose a [difficulty](campaign.md#milestone-d1--living-company). The table shows adjustments to that difficulty’s budget.

| Railway | Starting cash adjustment | Daily upkeep adjustment | Additional cash |
| --- | ---: | ---: | --- |
| Ironwood Railway | $0 | $0 | Standard freight rates |
| Blackstone & Co. | +$160 | +$32 | $7 per delivered unit from a full two-wagon load |
| Crown Heritage | −$100 | −$10 | $6 per delivered unit that passed both sights or rode a veteran. Qualifying twice still pays once. |

The consignment book lists company and wharf premiums. These premiums stay out of the margin that badge multipliers score. Shared upkeep affects the bottom line once. See [company data](../src/content/companies.ts) and [service accounting](../src/sim/history.ts).

Open **Train orders → Service history** to inspect the commissioning era, days worked, cumulative whole metres, settled deliveries, log, lumber and Fine Millwork units, passenger arrivals, quay exports and best delivery valuation. One delivery means one settlement, regardless of how many units it contains. A rebuild keeps the engine’s identity and history. A newly commissioned engine starts its own book. The cabinet keeps the longer-serving namesake if an engine is sold and recommissioned within a run.

| Distinction | Earned by | Effect on subsequent work |
| --- | --- | --- |
| Veteran | Enter a later era after a working day in a previous era | Qualifies for Living History and Crown’s heritage premium |
| Workhorse | Settle 15 deliveries | With any active hire, lifts take two ticks less (0.1 s), with a one-tick minimum |
| Iron Distance | Travel 500 m | Save $1 on every tenth metre of cumulative travel, down to $0 |
| Wharf Regular | Export six units at Copper Quay | With a second locomotive in service, earn $10 more per export unit |
| First Class | Bring 24 passengers to their ticketed destinations | Earn $3 extra per passenger on subsequent days |

The receipt highlights qualifying service. New distinctions stay on the working copy until acceptance. Rewind removes that day’s entries and awards. A repeated day can earn them again once.

## Milestone D2 · Golden Age equipment

At the 1910 Gazette the equipment catalogue adds **The Sovereign** for $1,450. Its 5.7 m/s express service includes one six-seat **Clerestory Coach**. An extra coach costs $320. Pick two or three connected passenger stops in Orders. A through passenger keeps their seat until their booked stop. An occupied seat cannot be sold, and a booked destination cannot be taken off the route. The Cabinet gives the express its own crimson-and-brass portrait. Its service book counts travel parties and individual passengers separately and records the day it earned First Class. The Campaign Ledger identifies the closing era of new runs.

**Sawmill** remains directly on the dock while it is the only available works. In the Golden Age its place becomes **Works**. Choose Sawmill ($260) or Timber Joinery ($490). The drawer offers placement, relocation and resale. Stock, transfers in progress and delivery promises constrain removal. A completed load already on a train can still be sold to its buyer. See [the three paid legs](campaign.md#timber-joinery-and-the-excursion-line).

## Milestone C+ · enamel ranks

Each occupied slot holds a badge and its rank. The colored enamel identifies its family. A bronze, silver or gold rim and one, two or three pips show its rank. Moving a badge moves its rank with it. Rarity affects the offer pool independently of rank.

Pioneer opens with slots I–III and a bare strip. There is one pick before days 2 and 3. The Industrial newspaper opens slot IV and each of the three Industrial mornings offers two consecutive picks. A fresh hand follows the first pick, so its result can change the second hand. The Golden Age opens slot V. Two picks before each of days 7–9 bring the total to 14 draft decisions. The Album keeps each badge’s highest rank across companies. Select a pin to read all three effects, including those still to discover.

| Strip at the deal | Three distinct offers |
| --- | --- |
| Empty, or only Gold badges | Three new badges |
| Room, with an eligible badge | Two new badges and one rank-up |
| Full, with two or more eligible badges | Two rank-ups and one new badge |
| Full, with one eligible badge | That rank-up and two new badges |

A rank-up shows the current and next rules and keeps its slot. A new badge starts at Bronze. If the strip is full, pick a badge to replace or return to the offers. A surrendered rescue badge stays out of the pool. **Skip draft · +$120** credits operating capital immediately for that pick. Taking cash twice can fund track or equipment. It contributes no valuation. Three seeded draws per hand keep the sequence independent of catalogue rerolls. From 1910, the last card reserves a new Golden Age badge while any remain available.

### The sixteen progressions

The [company pack](../src/content/company.ts) validates each three-rank progression. Amounts apply per qualifying log, board, crate or passenger. Prestige requires a profitable delivery. Distance is the separation of the yards. Drawing an empty detour earns no credit.

| Badge | I · Bronze | II · Silver | III · Gold Masterwork |
| --- | --- | --- | --- |
| Freight Contract | +$9 on all freight | +$16 | +$20, plus $25 at 13 m or more |
| Timber Bounty | +$22 on logs from full trains | +$35 | +$45 on logs, even on partial loads |
| Board Merchant | +$35 on lumber sold in town or at the quay | +$55 | +$70 in town or $115 at the quay |
| Improved Boiler | +40% acceleration and braking | +65% | +85%, plus $1/m savings with two wagons or two coaches, down to $0/m |
| Quick Hoist | 0.2 s quicker lifts | 0.3 s quicker | 0.4 s quicker lifts and 0.4 s less per log sawn |
| Night Express | +20% speed limit | +30% | +40%, rising to +55% with a Copper Quay call |
| Heavy Hauler | ×2 on full trains | ×3 | ×4 on full trains or any train with two wagons or coaches |
| Scenic Route | ×9 for passengers or freight passing the folly and lake | ×14 | ×20 and +$35 in cash |
| Grand Junction | ×3 after another engine delivers here today | ×4 | ×5 after another engine delivers anywhere today |
| Living History | ×2 on a veteran of an earlier era | ×3 | ×4 fleet-wide if one veteran is in service |
| Long Haul | ×3 over at least 13 m | ×4 | ×5 from 11 m |
| Station Master | Repeat the Prestige multiplier immediately left | Repeat it with +1 | Repeat both adjacent Prestige multipliers with +1 each |
| Excursion Express | ×3 on fares into Grand Pavilion | ×5 | ×7 plus $28 per passenger who passed both sights |
| Master Joiner | ×4 for a completed three-leg Fine Millwork sale | ×6 | ×9 plus $90 per exported crate |
| Pullman Comfort | +$8 per passenger on arrival | +$14 | +$20 plus $12 for two coaches or a full express |
| Golden Timetable | Express speed +15%, boarding and crafting each 0.15 s faster | +25% and 0.25 s | +40% and 0.4 s |

### Reading a delivery

A readiness tick follows possible deliveries in the current orders, including cargo already aboard. Grand Junction needs a shared receiving stop for any pair of engines at Bronze or Silver. A passenger call at Pine Ridge cannot activate Board Merchant, and a paid lumber intake at the Joinery is a processing leg. Economic badges add cash. Engineering badges change movement, running expenses or handling times. The [resolver](../src/sim/badges.ts) evaluates ordinary multipliers from the physical delivery before reading either neighbor. A Station Master between Scenic Route II and Heavy Hauler II can repeat ×14 as ×15 and ×3 as ×4. Its single slot shows ×60 and the consignment book lists both repeats. Any cash from Scenic Route III is paid once.

Resolve strikes in slot order, with the left repeat first. Reject duplicate badges, cycles, copy chains and repeated references to the same neighbor. Four ordinary triggers and two Station Master repeats allow six entries from five slots. Each contributing slot sounds once, staggered by 90 ms. The fourth chime plays at the recorded pitch. The fifth is a softer whole tone above it. The strip shows readiness and the expanded receipt explains misses.
