## Learned User Preferences

- Use caveman mode (terse, no filler) when user attaches `/caveman` or requests it; persists until "stop caveman" or "normal mode"
- Use grill-me-with-docs (one question at a time with recommendations) when user attaches `/grill-me-with-docs`
- Do not create git commits unless explicitly asked
- Keep code changes minimal and focused; avoid unrelated refactors
- Keep Switchboard for randomness; do not switch to ORAO or other VRF providers unless asked
- When `NEXT_PUBLIC_SOLANA_CLUSTER=localnet`, use localnet only — no devnet RPC fallbacks and no secondary devnet env profile
- Question and avoid dead code and unexplained timing hacks (e.g., unused clients, hardcoded sleeps)
- Do not invent CLI flags or commands (e.g., `anchor localnet`); verify they exist and show concrete working usage, not just mentions
- Use theme colors from globals.css/Tailwind config; add new colors to theme if needed, never hardcode in components
- Resolve damage-type effects off-chain and sign the resolved effect on-chain, never the damage type

## Learned Workspace Facts

- `dnd_sol` is the public game surface (characters, actions); `dice_rolling` owns dice mechanics and Switchboard randomness validation
- Randomness uses Switchboard on-demand v3 (`switchboard-on-demand`), not Switchboard V2 and not ORAO; or for local dev tests simple `clock.get` call
- On-chain dice flow is two-phase (`commit_roll` then `reveal_roll`); frontend may wrap as one UX step via `performDiceAction`
- Use Anchor typed CPI from `dnd_sol` to `dice_rolling` (with `features = ["cpi"]`), not manual instruction bytes
- Crossbar docker (`docker/switchboard-crossbar.yml`) is the local oracle gateway; default RPC target is `http://host.docker.internal:8899`
- No manual Switchboard `.so` dump needed when using Anchor clone from devnet
- Shared `useAnchorProvider` hook (`src/hooks/useAnchorProvider.ts`) supplies Anchor and Switchboard SDK clients
- Dice results are 1-based (`1..=dice_size`)
- Adventure progress checkpoints live in a backend-owned SQLite local DB, not on-chain, keyed by wallet, character, and adventure
- Adventure start seed is generated in the Next.js backend; display the seed hash and derive fairness path hash as `hash(seed_salt_hash + adventure_id)`
- Spells are at-will cantrips (no slots/mana); character class gates the list — Wizard/Sorcerer/Druid cast, martial classes get none
- Spell attack bonus = proficiency + casting ability mod (Wizard INT, Sorcerer CHA, Druid WIS); main-hand still uses the older INT-for-all-casters shortcut
- Damage types/resistances resolve off-chain; only the resolved per-group `damage_multiplier` (percent: 0 immune / 50 resistant / 100 neutral / 200 vulnerable) goes on-chain in the signed `RoundPayload` (ADR 0009)
- On-chain `DamageRoll` carries `damage_multiplier: u16`; the tiers are 5e-pure (immune/resistant/vulnerable)
- Cantrip damage scales with character level (extra die at 5/11/17); the class gate for combat spells lives in `listPlayerAttacks`/`getPlayerAttack`
