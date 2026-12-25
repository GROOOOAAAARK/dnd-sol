import { DiceType } from "@/lib/diceTypes";
import type { CombatRoundResult } from "@/models/solana_types";
import type { Attack, PlayerAttackOption } from "@/models/types";

/**
 * The reveal sequence for one combat round: the player's attack, the player's
 * damage (on a hit), the monster's attack, then the monster's damage (on a hit).
 * One die is animated per step, and the HP a step causes is applied only once
 * that step's dice have settled — see `hpPatchForStep`.
 */

export interface DamageSpec {
	die: DiceType;
	numDie: number;
	bonus: number;
}

export type RollOwner = "player" | "monster";

export interface CheckStep {
	kind: "check";
	owner: RollOwner;
	title: string;
	die: DiceType;
	faceValue: number;
	bonus: number;
	success: boolean;
	crit: boolean;
	targetAc: number | null;
}

export interface DamageStep {
	kind: "damage";
	owner: RollOwner;
	title: string;
	die: DiceType;
	faceValue: number;
	specs: DamageSpec[];
	values: number[];
	total: number;
	crit: boolean;
}

export type RollStep = CheckStep | DamageStep;

export const damageSpecsFromOption = (
	option: PlayerAttackOption | undefined,
): DamageSpec[] =>
	(option?.damages ?? []).map((damage) => ({
		die: damage.die,
		numDie: damage.num_die,
		bonus: damage.damage_bonus ?? 0,
	}));

export const damageSpecsFromAttack = (
	attack: Attack | undefined,
): DamageSpec[] =>
	(attack?.damages ?? []).map((damage) => ({
		die: damage.dice_roll.die as DiceType,
		numDie: damage.dice_roll.num_die,
		bonus: damage.damage_bonus ?? 0,
	}));

/** One die per damage roll; only the first is animated. */
export const buildSteps = (
	result: CombatRoundResult,
	playerAttack: PlayerAttackOption | undefined,
	monsterAttack: Attack | undefined,
	monsterAc: number,
): RollStep[] => {
	const steps: RollStep[] = [];

	steps.push({
		kind: "check",
		owner: "player",
		title: "Your attack",
		die: DiceType.D20,
		faceValue: result.player_hit,
		bonus: playerAttack?.to_hit ?? 0,
		success: result.player_hit_success,
		crit: result.player_crit,
		targetAc: monsterAc,
	});

	const playerSpecs = damageSpecsFromOption(playerAttack);
	if (
		result.player_hit_success &&
		playerSpecs.length > 0 &&
		result.player_damage_dice.length > 0
	) {
		steps.push({
			kind: "damage",
			owner: "player",
			title: "Your damage",
			die: playerSpecs[0].die,
			faceValue: result.player_damage_dice[0],
			specs: playerSpecs,
			values: result.player_damage_dice,
			total: result.player_damages,
			crit: result.player_crit,
		});
	}

	const monsterSpecs = damageSpecsFromAttack(monsterAttack);
	steps.push({
		kind: "check",
		owner: "monster",
		title: "Monster attack",
		die: DiceType.D20,
		faceValue: result.monster_hit,
		bonus: monsterAttack?.to_hit ?? 0,
		success: result.monster_hit_success,
		crit: false,
		targetAc: null,
	});

	if (
		result.monster_hit_success &&
		monsterSpecs.length > 0 &&
		result.monster_damage_dice.length > 0
	) {
		steps.push({
			kind: "damage",
			owner: "monster",
			title: "Monster damage",
			die: monsterSpecs[0].die,
			faceValue: result.monster_damage_dice[0],
			specs: monsterSpecs,
			values: result.monster_damage_dice,
			total: result.monster_damages,
			crit: false,
		});
	}

	return steps;
};

/**
 * The session HP update a step causes when it lands. The player's damage moves
 * the monster's HP, the monster's damage moves the character's HP, and check
 * steps move neither — so each bar only updates after the dice that caused it
 * have settled.
 */
export const hpPatchForStep = (
	step: RollStep,
	round: CombatRoundResult,
): { monsterHp?: number; characterHp?: number } => {
	if (step.kind !== "damage") {
		return {};
	}

	return step.owner === "player"
		? { monsterHp: round.monster_hp }
		: { characterHp: round.character_hp };
};
