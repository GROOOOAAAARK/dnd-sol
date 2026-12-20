import type { DiceType } from "@/lib/diceTypes";
import {
	AttackType,
	type CharacterClassValue,
	type DamageModifier,
	type PlayerAttackOption,
	type Spell,
} from "@/models/types";
import type { AttackProfile } from "@/server/attestation/types";
import {
	NEUTRAL_DAMAGE_MULTIPLIER,
	resolveDamageMultiplier,
} from "@/server/content/damage";
import { getSpell, listSpellsForClass } from "@/server/content/spells";
import type { OnChainCharacter } from "@/server/solana/character";

export const MAIN_HAND_ATTACK_ID = "main-hand";

/** Floored `(stat - 10) / 2`, same as the Rust `ability_modifier`. */
function abilityModifier(stat: number): number {
	return Math.floor((stat - 10) / 2);
}

function proficiency(level: number): number {
	return 2 + Math.floor((Math.max(level, 1) - 1) / 4);
}

function attackAbility(
	characterClass: CharacterClassValue,
	stats: OnChainCharacter["stats"]
): number {
	switch (characterClass) {
		case "thief":
			return stats.dexterity;
		case "wizard":
		case "sorcerer":
		case "druid":
			return stats.intelligence;
		default:
			return stats.strength;
	}
}

/** Spellcasting ability by class (5e): Wizard INT, Sorcerer CHA, Druid WIS. */
function castingAbility(
	characterClass: CharacterClassValue,
	stats: OnChainCharacter["stats"]
): number {
	switch (characterClass) {
		case "wizard":
			return stats.intelligence;
		case "sorcerer":
			return stats.charisma;
		case "druid":
			return stats.wisdom;
		default:
			return stats.intelligence;
	}
}

function damageDie(characterClass: CharacterClassValue): number {
	switch (characterClass) {
		case "barbarian":
		case "warrior":
			return 8;
		case "thief":
		case "monk":
			return 6;
		default:
			return 4;
	}
}

/** Cantrips gain an extra die at 5 / 11 / 17 (5e). */
function cantripDice(level: number, baseDice: number): number {
	const tier = level >= 17 ? 3 : level >= 11 ? 2 : level >= 5 ? 1 : 0;
	return baseDice + tier;
}

/** Class main hand: proficiency + ability mod to hit, one class die. Untyped → neutral. */
export function mainHandAttack(character: OnChainCharacter): AttackProfile {
	return {
		to_hit:
			proficiency(character.level) +
			abilityModifier(attackAbility(character.characterClass, character.stats)),
		damages: [
			{
				die: damageDie(character.characterClass),
				num_die: 1,
				damage_bonus: 0,
				damage_multiplier: NEUTRAL_DAMAGE_MULTIPLIER,
			},
		],
	};
}

/** Spell attack: proficiency + casting ability mod, one scaled cantrip die. */
function spellAttack(
	spell: Spell,
	character: OnChainCharacter,
	modifiers: DamageModifier[]
): AttackProfile {
	return {
		to_hit:
			proficiency(character.level) +
			abilityModifier(castingAbility(character.characterClass, character.stats)),
		damages: [
			{
				die: spell.dice_roll.die,
				num_die: cantripDice(character.level, spell.dice_roll.num_die),
				damage_bonus: 0,
				damage_multiplier: resolveDamageMultiplier(spell.damage_type, modifiers),
			},
		],
	};
}

/**
 * Attacks the UI may offer — the class main hand plus the class's cantrips
 * (martial classes get none). Carries the numbers so the client can render them
 * without duplicating the class tables; the backend re-validates every request.
 */
export function listPlayerAttacks(
	character: OnChainCharacter
): PlayerAttackOption[] {
	const main = mainHandAttack(character);

	const options: PlayerAttackOption[] = [
		{
			id: MAIN_HAND_ATTACK_ID,
			label: "Main hand",
			type: AttackType.Melee,
			to_hit: main.to_hit ?? 0,
			damages: main.damages.map((damage) => ({
				die: damage.die as DiceType,
				num_die: damage.num_die,
				damage_bonus: damage.damage_bonus,
			})),
		},
	];

	for (const spell of listSpellsForClass(character.characterClass)) {
		// Neutral here: the display doesn't need the target's resistance.
		const profile = spellAttack(spell, character, []);

		options.push({
			id: spell.id,
			label: spell.name,
			type: AttackType.Spell,
			to_hit: profile.to_hit ?? 0,
			damages: profile.damages.map((damage) => ({
				die: damage.die as DiceType,
				num_die: damage.num_die,
				damage_bonus: damage.damage_bonus,
				damage_type: spell.damage_type,
			})),
		});
	}

	return options;
}

/**
 * Resolve the signed attack profile for an attack id, with each damage group's
 * multiplier resolved against the target's modifiers. `null` when the character
 * may not use that attack (unknown id, or a spell outside their class).
 */
export function getPlayerAttack(
	attackId: string,
	character: OnChainCharacter,
	modifiers: DamageModifier[] = []
): AttackProfile | null {
	if (attackId === MAIN_HAND_ATTACK_ID) {
		return mainHandAttack(character);
	}

	const spell = getSpell(attackId);

	if (!spell || !spell.classes.includes(character.characterClass)) {
		return null;
	}

	return spellAttack(spell, character, modifiers);
}
