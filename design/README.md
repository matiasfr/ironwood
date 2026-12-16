# Ironwood

*Build a railway through the ages.*

Ironwood is a single-player economic roguelike played on a miniature railway table. Start in 1830 with a little steam engine. Draw track, fit carriages and pull a brass lever to watch a working day unfold. A new enamel badge might make a winding passenger line through the hills worth more than the fastest route across the valley. By 2050, that first engine could still be your star attraction.

**The railway itself is the player's roguelike build.** A great upgrade changes what the player wants to build next.

## Reading the design

| Chapter | Use it to answer |
| --- | --- |
| [Working day](working-day.md) | What does the player see, decide and learn each round? |
| [Railway](railway.md) | How do construction, train movement and traffic interact? |
| [Economy](economy.md) | What earns money, what scores and what carries over? |
| [Badges and equipment](upgrades.md) | Why would the player rebuild a profitable line? |
| [Campaign](campaign.md) | How do eras, failure, recovery and unlocks work? |
| [Presentation](presentation.md) | How should the table look, sound and respond? |
| [Prototype and open questions](prototype.md) | Which gameplay and playtest questions remain? |
| [Technical design](technical-design.md) | What is the authoritative architecture for rendering, simulation, controls, saves and release? |
| [Implementation progress](implementation-progress.md) | What works in the current local build, and how was it verified? |
| [Astra implementation handoff](implementation-handoff.md) | How should a fresh session build and verify the local A–C slice? |

This is a preproduction design, not an implementation report. Numbered entries **D01–D48** record the agreed decisions in their owning chapters. Later decisions refine earlier ones. In particular, D45 changes the era objective in D06, D46 specifies traffic behavior in D14, D47 shapes badge design and D48 establishes the default experience.

The [technical design](technical-design.md) owns architecture. The handoff limits implementation scope for the first slice. Examples illustrate intent. Specific key bindings, sample content, formulas, tuning and proposed playtests remain adjustable. When a rule changes, update its owning chapter, preserve the decision number, record what superseded it and check affected examples and tests.

## Six design pillars

| Pillar | What it means in play |
| --- | --- |
| A joy to watch | Trains articulate around curves, cargo changes hands and the player can see why a delivery scored. |
| A joy to build | Assisted drawing, previews and reversible planning invite experimentation. |
| A joy to optimize | A visible bottleneck suggests an improvement whose effect can be observed the next day. |
| A joy to discover | A new badge can change the value of a route, engine or landscape. |
| A joy to remember | Engines earn histories. The hobby room preserves evidence of past campaigns. |
| A pleasure to settle into | Planning is untimed. Mistakes are recoverable and observation is rewarding. |

## A representative turn

At sunset, the receipt shows that the sawmill spent much of the day full. The player could buy another wagon. Then the draft offers a badge rewarding full trains. A bigger train might leave half empty, so the player keeps the short train and builds a passing loop to reduce waiting. Tomorrow's dispatch shows whether the train makes an extra delivery before dusk.

The test of that turn is whether the player can explain what they changed, why they tried it and what happened.
