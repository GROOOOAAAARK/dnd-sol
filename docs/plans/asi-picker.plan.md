---
name: asi-picker
overview: Player-chosen Ability Score Improvements at adventure claim. At levels 4/8/12/16/19 the player picks +2 to one ability or +1/+1 to two (5e), cap 20, and the choices ride in the CompletionTicket that claim_adventure applies. Referenced by evolution_v2; Phase 1 of evolution ships without it and blocks a claim that would cross an ASI level until this lands.
todos:
  - id: policy
    content: Define the picker rules (per ASI level, +2 to one ability or +1/+1 to two; cap 20; count == ASI levels crossed)
    status: pending
  - id: server
    content: resolution/ticket accepts and validates player ASI choices instead of blocking
    status: pending
  - id: ui
    content: Picker on the resolve screen (one per ASI level crossed), live score preview, validation
    status: pending
  - id: tests
    content: Validation (sum/cap/count), ticket encoding golden, localnet integration crossing level 4
    status: pending
isProject: false
---

# ASI picker — player-chosen ability score improvements

Referenced by [`evolution_v2.plan.md`](./evolution_v2.plan.md). The on-chain side
already exists: `claim_adventure` applies `CompletionTicket.asi` and enforces the
rules; this plan only adds the **player's choice** and the UI to make it.

## Context

`programs/dnd_sol/src/evolution.rs` levels a character from XP and, at levels
**4/8/12/16/19**, applies Ability Score Improvements. The program requires:

- one `AsiChoice { ability, amount }` per ASI level crossed (flattened
  `[AsiChoice; 10]`, two slots per level);
- each crossed level's two slots to **sum to 2** (`+2` to one ability, or `+1/+1`
  to two);
- no ability above **20**.

So the ticket can never be signed without valid choices. Phase 1 of
`evolution_v2` deliberately ships **without** any allocation (not even a default)
and **blocks** a claim that would cross an ASI level — the first ASI is level 4
(2,700 XP), well beyond early adventure rewards, so this is a rare edge.

## Decision

The **player chooses** at resolution, exactly like tabletop D&D 5e — no
server-side auto-allocation.

## UX

On the resolve screen, when the projected claim crosses N ASI levels, show N
pickers (one per level crossed, in order). Each picker: choose **+2 to one
ability** or **+1 to two abilities**, with the resulting scores previewed live.
Block submission until every crossed level is valid (sum 2, cap 20).

## Backend

- `POST .../resolution/ticket` gains an optional `asi` payload: an array of the
  player's choices. Validate `count === levelsCrossed`, each level sums to 2, and
  no ability exceeds 20 — reject otherwise.
- Encode into `CompletionTicket.asi` (10 slots; unused zeroed) via the existing
  `encodeCompletionTicket`.
- Remove the Phase 1 guard that rejects a claim crossing an ASI level.

## Testing

- Validation: wrong count, sum ≠ 2, over-cap rejected.
- Golden: ticket bytes for a claim with ASI choices (Rust + TS).
- Localnet: claim crossing level 4 applies the chosen scores on-chain.

## Out of scope

Feats (5e allows an ASI or a feat), retraining, and multiclass ASIs.
