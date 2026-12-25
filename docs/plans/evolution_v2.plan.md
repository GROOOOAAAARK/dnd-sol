---
name: evolution-v2
overview: Adventure resolution → character evolution, owned end-to-end by this subject. The backend accrues XP in an append-only overlay; a single attester-signed CompletionTicket is applied on-chain by claim_adventure, which runs the full D&D 5e evolution (official XP table, hit-die + con-mod HP, ASI) and is guarded by a per-(character, adventure) CompletionRecord. claim_adventure lives here, not in the inventory subject; inventory deltas ride along in the ticket but are ignored until inventory lands.
todos:
  - id: rules
    content: evolution.rs — 5e XP table, incremental level-up loop, hit-die HP, ASI application, level-1 HP alignment + Rust unit tests
    status: completed
  - id: ticket
    content: CompletionTicket asi field + adventure_id [u8;32] + TS encoder + completion-ticket golden fixture
    status: completed
  - id: claim
    content: claim_adventure instruction + CompletionRecord nullifier + guards (inventory-free)
    status: completed
  - id: ledger
    content: AdventureEvent ledger (unique key) feeding the overlay's accrued_xp; anti-double-count
    status: pending
  - id: content-xp
    content: GameAction.xp + AdventureStep.xp + monster loot.xp wiring (content-driven values)
    status: pending
  - id: authoring
    content: advance route re-derives XP (on-chain CombatSession read for combat); checkpoint terminal/abandon detection
    status: pending
  - id: routes
    content: Resolution preview + signed CompletionTicket endpoint + confirm; claim/abandon routes
    status: pending
  - id: ui
    content: Resolution preview + ASI picker + level-up banner on the terminal step
    status: pending
  - id: tests
    content: localnet-mock fight -> claim integration (level changed, replay rejected)
    status: pending
isProject: false
---

# Evolution v2 — adventure resolution → character evolution

Progression subject of the
[`combat-and-evolution_v2`](./combat-and-evolution_v2.plan.md) umbrella.
Decisions in
[ADR 0008](../adr/0008-adventure-resolution-and-evolution.md).

> **Ownership.** `claim_adventure` is implemented **here**, not in
> [`inventory_v3`](./inventory_v3.plan.md). Inventory is deliberately out of
> scope: `CompletionTicket.inventory_delta` travels in the ticket but is ignored
> by this instruction. The adventure lock/freeze and item tables stay in
> `inventory_v3`, which will apply its deltas through its own path.

## Premise

Combat resolves on-chain and grants nothing ([ADR 0002](../adr/0002-deferred-adventure-overlay.md)).
While a run is `Active`, progression lives in the backend overlay; at the end,
one attester-signed `CompletionTicket` is applied on-chain by `claim_adventure`,
which computes the full 5e evolution. XP is accrued off-chain without
double-counting.

## Locked decisions (grilled)

| #    | Decision                                                                                                                                     |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Home | Own subject plan + ADR; owns `claim_adventure` + `CompletionRecord`. Inventory-free.                                                         |
| XP1  | XP = creatures (`monster.loot.xp` on `Victory`) + actions (`GameAction.xp` on success) + optional `AdventureStep.xp` on first arrival.       |
| XP2  | Append-only `AdventureEvent` ledger; unique `(overlay, kind, ref)` where action `ref = stepId:actionId` → loop-backs cannot re-farm.         |
| AX1  | Backend is the only writer and re-derives truth: combat steps ignore the client `success` flag and read the on-chain `CombatSession` status. |
| RES1 | Resolution = terminal step (win/death) or abandon → single commit. Win/death commit full accrued XP; abandon commits `floor(accrued × 0.5)`. |
| EVO1 | XP→level math runs **on-chain**, full D&D 5e (official XP table, hit-die + con-mod HP, ASI at 4/8/12/16/19).                                 |
| HP2  | Level-1 HP aligned to 5e: `hit_die_max(class) + mod(con)`, floor 1, in `Character::create`.                                                  |
| ASI1 | ASI choices travel in the `CompletionTicket`; backend validates count/caps, program enforces sum-per-ASI and cap 20.                         |
| NUL  | Persistent nullifier `CompletionRecord` PDA `[b"completion", character, adventure_id]` with monotonic `revision` + `nonce`.                  |
| Inv  | Inventory deltas are ignored here (the inventory subject owns them); `adventure_id` is a bounded `[u8; 32]` so it is a valid PDA seed.       |

## On-chain — `dnd_sol`

### `evolution.rs` — pure 5e rules (implemented)

- Cumulative XP table (official 5e):
  `[0,300,900,2700,6500,14000,23000,34000,48000,64000,85000,100000,120000,140000,165000,195000,225000,265000,305000,355000]`.
- `apply_xp(character, xp_delta, asi) -> EvolutionOutcome`:
  - `experience = experience.saturating_add(xp_delta)`.
  - Level up **one level at a time** while `experience >= XP_TABLE[level]` and
    `level < 20`. Never recompute `level` from scratch (already-granted levels
    must not be re-applied).
  - Per level gained: `hit_points += max(1, hit_die_average(class) + mod(con))`.
  - ASI at levels 4/8/12/16/19: the ticket carries a flat `[AsiChoice; 10]`
    (2 slots per ASI level); each crossed ASI's two slots must sum to 2, and a
    stat may not exceed 20.
  - Level-up ⇒ full heal; otherwise `health = clamp(final_hp, 1, hit_points)`.
  - Caps: level 20, stats 20. Excess XP is kept but grants nothing.
- Helpers: `hit_die(class)` = Barbarian 12, Warrior 10, Monk/Thief/Druid 8,
  Wizard/Sorcerer 6; `hit_die_average = hit_die/2 + 1` (7/6/5/4);
  `starting_hit_points(class, con)`.
- `CompletionRecord` account (`[b"completion", character, adventure_id]`) with
  `accepts(revision, nonce)` — revision advances by exactly one, nonce strictly
  increases.

### `Character::create` — level-1 HP (implemented)

`health = hit_points = (hit_die_max(class) + mod(con)).max(1)` (replaces the
homebrew `10 + con`). Value change only; composes with the `inventory_v3`
character-layout break without a second migration.

### `CompletionTicket` (implemented)

```
CompletionTicket {
  version u8, character Pubkey, adventure_id [u8; 32], revision u64,
  xp_delta u32, final_hp u16, asi [AsiChoice; 10],
  inventory_delta Vec<InventoryDelta>,  // ignored here
  nonce u64, expiry i64
}
```

### `claim_adventure(adventure_id, ticket_bytes, signature)` (implemented)

`verify_ticket` (attester/version/expiry) → bind `ticket.character ==
character` and `ticket.adventure_id == adventure_id` → bind/initialise the
`CompletionRecord` → require `record.accepts(ticket.revision, ticket.nonce)` →
`evolution::apply_xp` → set HP (full heal on level-up, else clamp `final_hp`) →
advance `revision`/`nonce`. Inventory deltas are **not** applied. Accounts:
`player` (signer), `config`, `character` (`has_one = player`), `completion_record`
(`init_if_needed`), `system_program`.

## Off-chain — DB

Overlay tables (`AdventureOverlay`, `AdventureInventoryEntry`) and the lock are
[`inventory_v3`](./inventory_v3.plan.md)'s. This plan adds one table so XP cannot
drift:

```
AdventureEvent {
  id, walletPubkey, characterId, adventureId,
  kind AdventureEventKind (ActionSuccess | CombatVictory | StepArrival),
  ref String,            // stepId:actionId | encounter_id | step_id
  xpAwarded Int, hpDelta Int, createdAt
  @@unique([walletPubkey, characterId, adventureId, kind, ref])
}
```

`accrued_xp` is a cache of `SUM(AdventureEvent.xpAwarded)`; the unique key blocks
double-counting.

## Content (`src/server/content/`)

- `GameAction.xp?: number` — awarded on `success` (key `stepId:actionId`).
- `AdventureStep.xp?: number` — awarded once on first arrival.
- Monsters: existing `Monster.loot.xp` (source supplied separately) on `Victory`.

## Routes

- `POST .../advance` — on action success append `ActionSuccess`; on first arrival
  append `StepArrival`; for combat steps **ignore the client `success` flag**,
  read the on-chain `CombatSession` (status + `encounter_id`), append
  `CombatVictory` only on `Victory`. No client-supplied XP.
- `GET .../resolution` — preview: accrued XP, projected level/HP (backend mirrors
  the 5e curve), terminal status, ASI levels pending.
- `POST .../resolution/ticket` — require terminal or abandoned; `xp_delta` = full
  or `floor(accrued × 0.5)`; build+sign `CompletionTicket` (ASI from the player's
  picks).
- `POST .../resolution/confirm` — verify the tx and mark the run claimed.

`ABANDON_XP_FRACTION = 0.5` is a named constant.

## Frontend

- Terminal step renders a "Resolve adventure" panel: preview → ASI picker when
  levels are pending → submit `claim_adventure` (via `solana.service`) → level-up
  banner → confirmed.
- Account page shows cumulative XP against the next threshold.

## Testing

- **Rust (done):** XP table / incremental level loop (multi-level, cap 20);
  hit-die + con-mod HP (min 1); ASI split/cap/malformed; `CompletionRecord`
  revision+nonce; level-1 HP.
- **Shared golden fixtures (done):** `evolution-curve-golden.json` (Rust + TS) and
  `completion-ticket-golden.json` (bytes + keccak digest, Rust + TS).
- **TS integration (pending, localnet-mock):** play → win a fight → assert ledger
  rows + derived XP → `claim_adventure` → assert on-chain `experience`/`level`;
  replay rejected; abandon commits ×0.5.

## Sequence

1. ✅ `evolution.rs` + Rust tests + `evolution-curve-golden.json`.
2. ✅ `Character::create` level-1 HP.
3. ✅ `CompletionTicket` (`asi`, `adventure_id [u8;32]`) + TS encoder + golden fixture.
4. ✅ `claim_adventure` + `CompletionRecord` + guards.
5. `AdventureEvent` table + `advance` XP authoring (on-chain `CombatSession` read).
6. Resolution preview/ticket/confirm routes + frontend resolve/ASI UI.
7. Integration test + manual pass (win / death / abandon / replay).

## Open / TBD

- Action/step XP numbers (monster XP comes from a provided source; the rest TBD).
- Inventory deltas — ignored here; applied by [`inventory_v3`](./inventory_v3.plan.md).
- `ABANDON_XP_FRACTION = 0.5` is unvalidated.
- Ability score cap 20; Barbarian capstone (24) intentionally not modeled.
- Legacy story-dice `do_action` is **deprecated**, not hardened.
