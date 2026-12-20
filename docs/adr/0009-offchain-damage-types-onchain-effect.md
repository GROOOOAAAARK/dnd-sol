# Damage types resolve off-chain; only the resolved effect goes on-chain

Status: accepted

Each damage group carries a `damage_type` in content, but the on-chain
`DamageRoll` stores only a **resolved multiplier** in percent (`0` immune, `50`
resistant, `100` neutral, `200` vulnerable). The backend matches the type
against the target's `damage_modifiers` and signs the number.

## Context

Combat resolves on-chain from committed randomness, but all content — including
a monster's resistances — is backend-authored and backend-signed
([ADR 0001](./0001-backend-attested-content.md),
[ADR 0004](./0004-attestation-authority.md),
[ADR 0005](./0005-combat-authority-controls.md)). Putting a damage-type table
in the program would duplicate content authority and pin a growing taxonomy
(13 damage types × N monsters) into a struct the program must keep in sync.

The multiplier must be applied on-chain, not baked into `damage_bonus` or the
dice: the dice are rolled on-chain from the committed raw, so the scaling has to
happen where the roll is resolved. The effect is fixed in the attester-signed
`RoundPayload`, hash-bound at `combat_commit` before the reveal, so it cannot be
gamed after seeing a roll.

This supersedes the _on-chain_ damage-type + resistance-table approach sketched
in [`combat-content_v2`](../plans/combat-content_v2.plan.md).

## Decision

- `DamageRoll` gains `damage_multiplier: u16` (percent). The program applies it
  per group: `(bonus + Σdice) * multiplier / 100`, floored, never negative.
- Tiers are 5e-pure: immune `0`, resistant `50`, vulnerable `200`; anything
  unlisted is neutral `100`.
- The min-1 guarantee holds for any connected non-immune hit; a fully immune
  attack (every group multiplier `0`) deals `0`.
- The backend resolves the multiplier in `src/server/content/damage.ts` and
  probes it into the signed payload; the damage type never crosses the wire.

## Considered options

- **Damage type + resistance table on-chain** — more on-chain work and a second
  source of content truth.
- **Bake the effect into dice/bonus off-chain** — impossible; dice roll on-chain.
- **Chosen: resolve off-chain, sign the per-group multiplier.**

## Consequences

- Content (types, resistances) can change without a program upgrade.
- Canonical encoding gained a `u16` per group — golden vectors updated.
- Players carry no `damage_modifiers` yet, so monster attacks resolve neutral;
  player resistance arrives with inventory/equipment.
