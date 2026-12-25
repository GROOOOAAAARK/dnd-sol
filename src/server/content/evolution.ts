import { abilityModifier, MAX_LEVEL, XP_TABLE } from "@/lib/character";
import type { CharacterClassValue } from "@/models/types";

/**
 * Off-chain mirror of `programs/dnd_sol/src/evolution.rs`. Used for previews and
 * requirement checks; the program is the source of truth. Keep it in lockstep via
 * `tests/fixtures/evolution-curve-golden.json`. The shared client-safe rules
 * (XP table, ability modifier, level cap) live in `@/lib/character`.
 */

export { abilityModifier, MAX_LEVEL, XP_TABLE };

export const MAX_ABILITY_SCORE = 20;

/** Levels that grant an Ability Score Improvement, in order. */
export const ASI_LEVELS: readonly number[] = [4, 8, 12, 16, 19];

const HIT_DIE: Record<CharacterClassValue, number> = {
	warrior: 10,
	thief: 8,
	barbarian: 12,
	monk: 8,
	wizard: 6,
	sorcerer: 6,
	druid: 8,
};

/** 5e hit die per class. */
export function hitDie(characterClass: CharacterClassValue): number {
	return HIT_DIE[characterClass];
}

/** 5e "fixed" hit points per level: `die / 2 + 1`. */
export function hitDieAverage(characterClass: CharacterClassValue): number {
	return Math.floor(hitDie(characterClass) / 2) + 1;
}

/** Level-1 HP: hit-die max + Constitution modifier, minimum 1. */
export function startingHitPoints(
	characterClass: CharacterClassValue,
	constitution: number
): number {
	return Math.max(1, hitDie(characterClass) + abilityModifier(constitution));
}

export type LevelProjection = {
	level: number;
	experience: number;
	levelsGained: number;
};

/**
 * Projects a character's level after `xpDelta`. Mirrors `evolution::apply_xp`:
 * levels are gained one at a time against the next threshold, never recomputed
 * from scratch.
 */
export function projectExperience(
	level: number,
	experience: number,
	xpDelta: number
): LevelProjection {
	let nextLevel = level;
	const nextExperience = experience + xpDelta;
	let levelsGained = 0;

	while (nextLevel < MAX_LEVEL && nextExperience >= XP_TABLE[nextLevel]) {
		nextLevel += 1;
		levelsGained += 1;
	}

	return { level: nextLevel, experience: nextExperience, levelsGained };
}

/** ASI levels strictly above `fromLevel` and up to `toLevel`, in order. */
export function asiLevelsCrossed(fromLevel: number, toLevel: number): number[] {
	return ASI_LEVELS.filter((level) => level > fromLevel && level <= toLevel);
}
