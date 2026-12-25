import type {
	Character,
	CharacterClassValue,
	CharacterStats,
} from "@/models/types";

/**
 * Client-safe 5e character rules, shared by the character card and the server
 * preview paths. The on-chain program is the source of truth
 * (`programs/dnd_sol/src/combat.rs` for combat math, `evolution.rs` for the XP
 * curve); keep this in step with it.
 */

/** Cumulative XP to reach each level (official 5e table); index 0 = level 1. */
export const XP_TABLE: readonly number[] = [
	0, 300, 900, 2700, 6500, 14000, 23000, 34000, 48000, 64000, 85000, 100000,
	120000, 140000, 165000, 195000, 225000, 265000, 305000, 355000,
];

export const MAX_LEVEL = 20;

export type AbilityKey =
	| "strength"
	| "dexterity"
	| "constitution"
	| "intelligence"
	| "wisdom"
	| "charisma";

/** Display order for the six ability scores. */
export const ABILITY_KEYS: readonly AbilityKey[] = [
	"strength",
	"dexterity",
	"constitution",
	"intelligence",
	"wisdom",
	"charisma",
];

export const ABILITY_LABELS: Record<AbilityKey, string> = {
	strength: "Strength",
	dexterity: "Dexterity",
	constitution: "Constitution",
	intelligence: "Intelligence",
	wisdom: "Wisdom",
	charisma: "Charisma",
};

/** Floored `(score - 10) / 2`, matching the Rust `ability_modifier`. */
export function abilityModifier(score: number): number {
	return Math.floor((score - 10) / 2);
}

/** Proficiency bonus by level (5e tiers of four). */
export function proficiencyBonus(level: number): number {
	return 2 + Math.floor((Math.max(level, 1) - 1) / 4);
}

/** Ability used for the class main-hand attack. */
export function attackAbilityKey(
	characterClass: CharacterClassValue,
): AbilityKey {
	switch (characterClass) {
		case "thief":
			return "dexterity";
		case "wizard":
		case "sorcerer":
		case "druid":
			return "intelligence";
		default:
			return "strength";
	}
}

/** Spellcasting ability by class: Wizard INT, Sorcerer CHA, Druid WIS. */
export function castingAbilityKey(
	characterClass: CharacterClassValue,
): AbilityKey {
	switch (characterClass) {
		case "wizard":
			return "intelligence";
		case "sorcerer":
			return "charisma";
		case "druid":
			return "wisdom";
		default:
			return "intelligence";
	}
}

export function isCaster(characterClass: CharacterClassValue): boolean {
	return (
		characterClass === "wizard" ||
		characterClass === "sorcerer" ||
		characterClass === "druid"
	);
}

/** Main-hand damage die per class. */
export function damageDie(characterClass: CharacterClassValue): number {
	if (isCaster(characterClass)) {
		return 4;
	}
	return characterClass === "barbarian" || characterClass === "warrior"
		? 8
		: 6;
}

/**
 * Unarmored AC from stats + class. Equipment/shield bonuses are not modeled
 * yet — mirrors `combat::armor_class`.
 */
export function armorClass(
	characterClass: CharacterClassValue,
	stats: CharacterStats,
): number {
	const dex = abilityModifier(stats.dexterity);
	const total =
		characterClass === "barbarian"
			? 10 + dex + abilityModifier(stats.constitution)
			: characterClass === "monk"
				? 10 + dex + abilityModifier(stats.wisdom)
				: 10 + dex;
	return Math.max(0, Math.min(255, total));
}

export type AttackSummary = {
	toHit: number;
	die: number;
	/** Ability the to-hit bonus is derived from. */
	ability: AbilityKey;
};

function levelOf(character: Character): number {
	return character.level ?? 1;
}

/** Main-hand attack: proficiency + attack ability modifier, one class die. */
export function mainHandAttack(character: Character): AttackSummary {
	const ability = attackAbilityKey(character.character_class);
	return {
		toHit:
			proficiencyBonus(levelOf(character)) +
			abilityModifier(character.stats[ability]),
		die: damageDie(character.character_class),
		ability,
	};
}

/** Spell attack for casters, otherwise `null`. */
export function spellAttack(character: Character): AttackSummary | null {
	if (!isCaster(character.character_class)) {
		return null;
	}
	const ability = castingAbilityKey(character.character_class);
	return {
		toHit:
			proficiencyBonus(levelOf(character)) +
			abilityModifier(character.stats[ability]),
		die: damageDie(character.character_class),
		ability,
	};
}

export type XpProgress = {
	experience: number;
	/** XP at which the current level began. */
	floor: number;
	/** XP required to reach the next level. */
	next: number;
	/** 0..1 progress within the current level. */
	ratio: number;
};

/** XP required to reach the next level, or `null` at the cap. */
export function xpToNextLevel(level: number): number | null {
	if (level >= MAX_LEVEL) {
		return null;
	}
	return XP_TABLE[level] ?? null;
}

export function xpProgress(
	experience: number,
	level: number,
): XpProgress | null {
	const next = xpToNextLevel(level);
	if (next === null) {
		return null;
	}
	const floor = XP_TABLE[Math.max(0, level - 1)] ?? 0;
	const span = Math.max(1, next - floor);
	return {
		experience,
		floor,
		next,
		ratio: Math.max(0, Math.min(1, (experience - floor) / span)),
	};
}
