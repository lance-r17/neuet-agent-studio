# Neuet Agent Studio

An interactive 2.5D modular office workspace where specialized AI **Agents** collaborate across spliceable **Room Modules** to execute workflows with human oversight.

## Spatial Workspace

**Floorplan**:
The connected grid of **Room Modules** that forms the active office layout, with interior walls automatically opened between adjacent modules.
_Avoid_: Map, stage grid, campus map

**Room Module**:
A spliceable isometric architectural unit snapped onto the **Floorplan** (such as Command Pod, Dual Dev Studio, Pitch & Strategy, Coffee Lounge, Arcade & Supply, or Focus Suite).
_Avoid_: Chat room, tile, space, zone

**Station**:
An interactive furniture zone inside a **Room Module** containing one or more coordinated **Slots** where **Agents** sit, collaborate, or yield space to one another.
_Avoid_: Prop, node, desk group

**Slot**:
A discrete occupancy position within a **Station** (such as a primary chair, sofa cushion, or partner collaboration spot) held by at most one **Agent** at a time.
_Avoid_: Seat, tile, anchor

**Prop**:
A standalone interactive environment object inside a **Room Module** that toggles visual state without hosting **Agent** occupancy **Slots** (such as a floor lamp or potted plant).
_Avoid_: Station, decoration, widget

## Agents & Equipment

**Squad**:
A named team preset defining which **Agents** are deployed together on the **Floorplan** and their default layout.
_Avoid_: Chat room, team room, channel

**Agent**:
An autonomous character persona deployed in a **Squad** who navigates the **Floorplan**, occupies **Stations**, and performs specialized work according to their **Loadout**.
_Avoid_: Bot, sprite, worker, user

**Loadout**:
The three-slot equipment configuration worn or carried by an **Agent** and deployed onto their **Station** when seated, consisting of a locked primary terminal, a whitelisted **MCP Module**, and a **Protocol**.
_Avoid_: Inventory, gear set, build

## Workflow & Governance

**Role**:
One of the five governing AI business functions (*Orchestrator*, *Builder*, *Strategist*, *Creator*, or *Auditor*) that locks an **Agent**'s primary terminal and scopes which **MCP Modules** and **Protocols** they may equip.
_Avoid_: Class, job, profession

**MCP Module**:
A **Role**-whitelisted capability attachment in an **Agent**'s second **Loadout** slot that grants access to a specific external toolset.
_Avoid_: Gear, plugin, relic

**Protocol**:
A collaboration or governance rule in an **Agent**'s third **Loadout** slot that governs handoffs, peer review, group consensus, or **Approval Gates**.
_Avoid_: Perk, passive, totem

**Execution Field**:
A runtime operating mode projected by a specialized **Room Module** onto **Agents** working within it, such as deep reasoning, multi-agent consensus, adversarial stress-testing, or idle memory compaction.
_Avoid_: Room buff, aura, zone effect

**Dossier**:
A structured intermediate work payload relayed from an upstream **Agent** to a downstream **Agent** across the **Floorplan**.
_Avoid_: Packet, file, brief

**Approval Gate**:
A human-in-the-loop checkpoint (`NEEDS YOU`) that suspends an **Agent**'s workflow until a human approves or requests revisions.
_Avoid_: Popup, Needs You bubble, modal alert

**Output**:
A verified, human-approved work product sealed into the workspace archive.
_Avoid_: Deliverable, result, artifact

**Software Factory**:
A self-hosting **Squad** of **Agents** operating across the five governing **Roles** to evolve a codebase end-to-end through **Dossiers**, **Approval Gates**, and verified **Outputs**.
_Avoid_: Bot pipeline, CI workflow, agent swarm

**Field Report**:
A structured retrospective record captured at the end of a **Software Factory** cycle that distills coordination friction or capability gaps into product improvements.
_Avoid_: Postmortem, chat log, retro notes


