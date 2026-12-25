# Adventure resolution and character evolution

Status: accepted

An adventure accrues XP off-chain in an append-only overlay; at resolution a
single attester-signed `CompletionTicket` is applied on-chain by the shared
`claim_adventure` instruction, which evolves the character with full D&D 5e
level-up rules. The commit vehicle — `CompletionRecord` nullifier, the
`AdventureOverlay` tables, and the lock/freeze — is defined in
[ADR 0007](./0007-equipment-and-derived-stats.md) and
[`inventory_v3`](../plans/inventory_v3.plan.md); this record covers the
**progression** half that `inventory_v3` explicitly defers.

## Context

Combat resolves on-chain and grants nothing ([ADR 0002](./0002-deferred-adventure-overlay.md)),
so progression has to live somewhere while a run is `Active`. `inventory_v3`
built the commit machinery (`claim_adventure`, `CompletionRecord`, overlay) but
left the XP/level rules open (§11): a half-applied claim would burn the nonce and
drop XP, so the rules must be defined before the commit is real.

Two forces shaped the design:

- **Anti-forge.** `advance` currently trusts a client `success` flag; recording
  client claims would make XP forgeable.
- **Faithfulness.** The provisional level rules (primary +1/level, con every
  second level) are not D&D; the game wants 5e-accurate evolution.

## Decision

- **Off-chain accrual.** An append-only `AdventureEvent` ledger records each
  resolved action / fight / step arrival; `AdventureOverlay.accrued_xp` caches
  `SUM(xp_awarded)`. The unique `(overlay, kind, ref)` key (action `ref =
stepId:actionId`) makes loop-back double-counting impossible.
- **Backend re-derives truth.** Combat steps ignore the client `success` flag;
  the backend reads the on-chain `CombatSession` status and credits only a
  `Victory`. XP values come from content, not the request.
- **On-chain 5e evolution.** `claim_adventure` applies the official cumulative XP
  table, hit-die + con-mod HP, and ASI at levels 4/8/12/16/19 (choices carried in
  the ticket). Level-up is incremental — one level at a time against the next
  threshold — never recomputed from scratch. Caps: level 20, stats 20.
- **Resolution semantics.** Terminal step (win/death) or abandon → single commit.
  Win/death commit full accrued XP; abandon commits `floor(xp × 0.5)` and its
  inventory deltas are forfeited (the latter is `inventory_v3`'s).
- **Reuse the existing nullifier.** The `CompletionRecord` PDA from ADR 0007 is
  the replay guard; this plan adds no second nullifier.
- **Level-1 HP aligned to 5e** (`hit_die_max(class) + mod(con)`, floor 1) inside
  the existing layout — no extra migration beyond the ADR 0007 character break.

## Considered options

- **Trust the client `success` flag.** Simplest, but forgeable — contradicts the
  server-authoritative premise of ADR 0002.
- **Server-simulate combat off-chain.** Cheapest, but discards the verifiable
  on-chain dice.
- **Backend-computed level/stats in the ticket.** Less program code, but makes
  the character's own evolution math unauditable and untestable in isolation.
- **Chosen: off-chain ledger + backend re-derivation + on-chain 5e curve.**

## Consequences

- Progression mutations happen at the single shared `claim_adventure`
  instruction, shrinking the cheat surface and transaction count.
- The backend is the authority for progression deltas — the same trust model as
  content attestation (rotatable attester key).
- Golden fixtures keep the Rust and TS 5e curve and the `CompletionTicket` bytes
  in lockstep (same discipline as the encounter/round tickets).
- Level-1 HP changes for new characters; existing on-chain characters keep their
  stored values (the ADR 0007 layout break forces a resize/re-create anyway).
- Inventory progression cannot be claimed until `inventory_v3`'s
  `claim_adventure` lands; the two plans meet at that instruction.
