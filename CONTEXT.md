# D&D Sol

A Solana D&D game. Characters and their stats live on-chain; combat resolves
on-chain from verifiable dice; content (monsters, spells, rewards) is authored
and signed by the backend.

## Language

**Character**:
An on-chain account with a class, race, stats, level and hit points.
_Avoid_: Hero, actor, avatar

**Character Class**:
The archetype that decides available spells and the combat stat tables
(attack ability, damage die, armor class).
_Avoid_: Job, role, profession

**Cantrip**:
A 0-level spell cast at will, with no spell slot or resource. Damage cantrips
scale with character level (extra die at 5 / 11 / 17).
_Avoid_: Spell (when a cantrip is meant), minor spell, at-will

**Spell**:
A named magical effect gated by the caster's class. Used in combat as a
**Spell Attack**, and out of combat as a story action.
_Avoid_: Magic, ability, power

**Spell Attack**:
A spell cast in combat that rolls to hit, using proficiency plus the caster's
spellcasting ability modifier (Wizard INT, Sorcerer CHA, Druid WIS).
_Avoid_: Magic attack, cast, bolt

**Damage Type**:
The elemental/physical label of a damage group (fire, cold, piercing, …). Lives
only in content; never stored on-chain.
_Avoid_: Element, damage kind

**Damage Modifier**:
A target's listed tier against a damage type: immune, resistant, or vulnerable.
_Avoid_: Resistance (when the tier is meant), affinity

**Damage Multiplier**:
The resolved per-group effect the program applies, in percent (`0` immune,
`50` resistant, `100` neutral, `200` vulnerable). What actually crosses the
wire.
_Avoid_: Damage modifier (content tier vs. resolved number)

**Encounter Ticket**:
The attester-signed message that starts a fight: monster identity and stats,
bound to a character, with a monotonic nonce.
_Avoid_: Fight ticket, monster ticket

**Round Payload**:
The attester-signed per-round message: the player's and the monster's attacks
(including resolved damage multipliers), hash-bound before the dice reveal.
_Avoid_: Turn payload, round message

**Combat Session**:
The on-chain `[b"combat", character]` PDA holding the current fight's HP, round,
status and committed payload hash.
_Avoid_: Battle state, fight account
