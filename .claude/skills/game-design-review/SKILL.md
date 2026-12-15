---
name: game-design-review
description: Use only when the user explicitly asks to review or critique a game design, core loop or game design document. Skip routine coding tasks.
disable-model-invocation: true
---

Read the supplied design and relevant context first. Match the depth to the request. For a focused question or early pitch, use only applicable checks. Treat playtest predictions as hypotheses.

**Step 1: Document Intake**

Read the complete design document. Note the structure, length, and overall organization.
For a full GDD, check coverage of these areas where relevant to the game:

```
GDD COVERAGE
-------------------------------------------------
1. Game Overview (concept, genre, platform, audience)
2. Core Mechanics (player actions, systems, interactions)
3. Game Flow / Core Loop (30-sec to full-game timescales)
4. Level / World Design (spaces, progression through space)
5. Art Direction (visual style, references, asset requirements)
6. Audio Design (music, SFX, adaptive audio approach)
7. UI / UX Design (menus, HUD, accessibility considerations)
8. Technical Requirements (engine, platforms, performance targets)

OPTIONAL BUT VALUABLE
- Narrative Design (story, characters, dialogue systems)
- Monetization Model (if applicable)
- Multiplayer Design (if applicable)
- Accessibility Plan
- Competitive Analysis
-------------------------------------------------
```

**Step 2: Pillar Alignment Review**

This is the most important dimension. If the game has defined design pillars, every
mechanic and system must trace back to at least one pillar. If no pillars are defined,
flag this as a Critical finding.

```
PILLAR ALIGNMENT MATRIX
-------------------------------------------------
Mechanic/System        | Pillar 1 | Pillar 2 | Pillar 3 | Orphan?
-------------------------------------------------
[combat system]        | Yes      | --       | Yes      | No
[crafting system]      | --       | --       | --       | YES - flag
[dialogue choices]     | Yes      | Yes      | --       | No
[inventory management] | --       | --       | --       | YES - flag
-------------------------------------------------

Orphan mechanics are red flags. They either:
a) Should be cut (they serve no pillar, so they dilute focus)
b) Reveal a missing pillar (add a pillar that justifies them)
c) Are described poorly (clarify how they connect to pillars)
```

**Step 3: MDA Consistency Review**

Trace mechanics (rules) through dynamics (emergent play) to aesthetics (the intended player experience).


```
MDA CONSISTENCY CHECK
-------------------------------------------------
Target Aesthetic | Required Dynamics        | Mechanics That Deliver | Gap?
-------------------------------------------------
Discovery        | Exploration, revelation  | Fog of war, hidden areas | OK
Challenge        | Skill testing, escalation| [none described]         | GAP
-------------------------------------------------

Common MDA misalignments:
- Target "Discovery" but linear level progression (no exploration mechanics)
- Target "Challenge" but no difficulty scaling or mastery curve
- Target "Expression" but no player-facing creative tools
- Target "Fellowship" but single-player-only design
```

**Step 4: Player Psychology Review**

Evaluate through the lens of Self-Determination Theory and Flow Theory.

SDT Check -- Does the design support the three basic psychological needs?

```
SDT ASSESSMENT
-------------------------------------------------
Need         | Evidence in Design       | Threats in Design     | Rating
-------------------------------------------------
Autonomy     | [choices described]      | [forced linearity]    | [A/B/C/F]
Competence   | [skill expression]       | [unfair difficulty]   | [A/B/C/F]
Relatedness  | [social features]        | [isolation by design] | [A/B/C/F]
-------------------------------------------------
```

Flow Check -- Can the player maintain a flow state?

```
FLOW ASSESSMENT
-------------------------------------------------
Flow Element  | Present? | Notes
-------------------------------------------------
Clear goals   | Y/N      | [does the player always know what to do next?]
Immediate feedback | Y/N | [does every action produce visible response?]
Challenge/skill balance | Y/N | [does difficulty scale with player growth?]
Sense of control | Y/N   | [does the player feel agency?]
Loss of self-consciousness | Y/N | [can they forget they are playing?]
Time distortion | Y/N    | [does the design support losing track of time?]
-------------------------------------------------
```

**Step 5: Internal Consistency Review**

Look for contradictions between different sections of the document.

```
CONSISTENCY CROSS-CHECK
-------------------------------------------------
Check                        | Status | Finding
-------------------------------------------------
Pillars vs. mechanics        | OK/CONFLICT | [detail]
Core loop vs. progression    | OK/CONFLICT | [detail]
Art style vs. tone          | OK/CONFLICT | [detail]
Difficulty curve vs. target audience | OK/CONFLICT | [detail]
Feature scope vs. team capacity | OK/CONFLICT | [detail]
Platform vs. control scheme  | OK/CONFLICT | [detail]
-------------------------------------------------
```

**Step 6: Scope Feasibility Review**

Can this game actually be built with the stated resources?

- Count the number of unique systems described
- Estimate content volume (levels, enemies, items, dialogue)
- Compare against team size and timeline
- Flag any system that requires technology the team has not proven they can build
- Check for "hidden complexity" -- features that sound simple but are engineering nightmares
  (pathfinding, procedural generation, multiplayer netcode, physics-based gameplay)

**Step 7: Edge Case Coverage**

What happens when players do unexpected things?

- What if the player breaks the intended sequence?
- What if the player exhausts a resource the design assumes is renewable?
- What if the player refuses to engage with a system the design treats as mandatory?
- What if two systems interact in an unintended way?
- What happens at the extremes (maximum level, zero resources, impossible speed)?

**Step 8: Onboarding Assessment**

Can a new player learn this game without external help?

- Is the tutorial approach described?
- Does the complexity ramp match the teaching sequence?
- Are advanced mechanics introduced only after basic ones are mastered?
- Is there a "just play" entry point for players who skip tutorials?
- Does the game teach through play or through text walls?

**Step 9: Competitive Differentiation**

What distinguishes the experience from similar games?

- Identify the 3 closest comparable games
- For each comparable, define what makes THIS game different at the experience level, not the feature level
- Check whether the differentiators are mechanical or cosmetic (cosmetic differentiation is not real differentiation -- "our zombies are blue" is not a hook)
- Assess whether the unique hook is prominent enough to communicate in a 30-second trailer

## Report

Lead with the highest-impact findings. For each, cite the relevant section or design choice, explain the player impact and propose a concrete fix or test. Use critical for blockers, major for significant risks and minor for refinements. Include strengths worth preserving and the next most informative playtest. If no issues are supported, say so and identify untested assumptions. Leave the design unchanged unless asked to revise it.
