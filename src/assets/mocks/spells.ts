import { DiceType } from "@/lib/diceTypes";
import { CharacterClass, DamageType, type Spell } from "@/models/types";

/**
 * Cantrip attack spells (5e, attack-roll only — save-based cantrips are
 * deferred). Each is at-will, has one elemental damage type, and is gated by
 * class. Dice scale with character level (see `player-attacks.ts`).
 */
const FireBolt: Spell = {
	id: "fire-bolt",
	name: "Fire Bolt",
	classes: [CharacterClass.Wizard, CharacterClass.Sorcerer],
	damage_type: DamageType.Fire,
	dice_roll: { die: DiceType.D10, num_die: 1 },
};

const RayOfFrost: Spell = {
	id: "ray-of-frost",
	name: "Ray of Frost",
	classes: [CharacterClass.Wizard, CharacterClass.Sorcerer],
	damage_type: DamageType.Cold,
	dice_roll: { die: DiceType.D8, num_die: 1 },
};

const ShockingGrasp: Spell = {
	id: "shocking-grasp",
	name: "Shocking Grasp",
	classes: [CharacterClass.Wizard, CharacterClass.Sorcerer],
	damage_type: DamageType.Lightning,
	dice_roll: { die: DiceType.D8, num_die: 1 },
};

const ProduceFlame: Spell = {
	id: "produce-flame",
	name: "Produce Flame",
	classes: [CharacterClass.Druid],
	damage_type: DamageType.Fire,
	dice_roll: { die: DiceType.D8, num_die: 1 },
};

const ThornWhip: Spell = {
	id: "thorn-whip",
	name: "Thorn Whip",
	classes: [CharacterClass.Druid],
	damage_type: DamageType.Piercing,
	dice_roll: { die: DiceType.D6, num_die: 1 },
};

const PrimalSavagery: Spell = {
	id: "primal-savagery",
	name: "Primal Savagery",
	classes: [CharacterClass.Druid],
	damage_type: DamageType.Acid,
	dice_roll: { die: DiceType.D10, num_die: 1 },
};

export {
	FireBolt,
	PrimalSavagery,
	ProduceFlame,
	RayOfFrost,
	ShockingGrasp,
	ThornWhip,
};
