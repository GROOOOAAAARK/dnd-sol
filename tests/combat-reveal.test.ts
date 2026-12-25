import { expect } from "chai";

import { buildSteps, hpPatchForStep } from "../src/lib/combatReveal";
import { DiceType } from "../src/lib/diceTypes";
import type { CombatRoundResult } from "../src/models/solana_types";
import {
	AttackType,
	type Attack,
	DamageType,
	type PlayerAttackOption,
} from "../src/models/types";

const playerAttack: PlayerAttackOption = {
	id: "main-hand",
	label: "Main hand",
	type: AttackType.Melee,
	to_hit: 5,
	damages: [{ die: DiceType.D8, num_die: 1, damage_bonus: 0 }],
};

const monsterAttack: Attack = {
	name: "bite",
	type: AttackType.Melee,
	to_hit: 4,
	damages: [
		{
			damage_type: DamageType.Piercing,
			damage_bonus: 2,
			dice_roll: { die: DiceType.D6, num_die: 1 },
		},
	],
};

const result = (overrides: Partial<CombatRoundResult> = {}): CombatRoundResult => ({
	round: 1,
	player_hit: 15,
	player_hit_success: true,
	player_crit: false,
	player_damages: 6,
	monster_hit: 12,
	monster_hit_success: true,
	monster_damages: 4,
	monster_hp: 26,
	character_hp: 8,
	status: "inProgress",
	player_damage_dice: [6],
	monster_damage_dice: [4],
	...overrides,
});

describe("combat reveal sequencing", () => {
	it("orders the round: player check, player damage, monster check, monster damage", () => {
		const steps = buildSteps(result(), playerAttack, monsterAttack, 12);

		expect(steps.map((step) => step.title)).to.deep.equal([
			"Your attack",
			"Your damage",
			"Monster attack",
			"Monster damage",
		]);
		expect(steps.map((step) => step.owner)).to.deep.equal([
			"player",
			"player",
			"monster",
			"monster",
		]);
	});

	it("omits the damage step on a miss", () => {
		const steps = buildSteps(
			result({
				player_hit_success: false,
				player_damages: 0,
				player_damage_dice: [],
			}),
			playerAttack,
			monsterAttack,
			12,
		);

		expect(steps.map((step) => step.title)).to.deep.equal([
			"Your attack",
			"Monster attack",
			"Monster damage",
		]);
	});

	it("moves the monster's HP on the player's damage step and the character's on the monster's", () => {
		const round = result();
		const steps = buildSteps(round, playerAttack, monsterAttack, 12);

		// Check steps move neither bar.
		expect(hpPatchForStep(steps[0], round)).to.deep.equal({});
		expect(hpPatchForStep(steps[2], round)).to.deep.equal({});

		// The player's damage reveals the monster's new HP...
		expect(hpPatchForStep(steps[1], round)).to.deep.equal({ monsterHp: 26 });
		// ...and the monster's damage reveals the character's.
		expect(hpPatchForStep(steps[3], round)).to.deep.equal({ characterHp: 8 });
	});
});
