import { expect } from "chai";

import {
	areStatsRespecting27Rule,
	type CharacterStats,
	RULE_27_STATS,
	statsValue27RuleCost,
} from "../src/models/types";

describe("character stats 27 rule", () => {
	it("maps each starting stat value to its point cost", () => {
		const costs: Record<number, number> = {
			8: 0,
			9: 1,
			10: 2,
			11: 3,
			12: 4,
			13: 5,
			14: 7,
			15: 9,
		};

		for (const [value, cost] of Object.entries(costs)) {
			expect(statsValue27RuleCost(Number(value))).to.equal(cost);
		}
	});

	it("accepts a set of stats whose costs total 27", () => {
		const stats: CharacterStats = {
			strength: 15,
			dexterity: 15,
			constitution: 14,
			intelligence: 10,
			wisdom: 8,
			charisma: 8,
		};

		const total = [
			stats.strength,
			stats.dexterity,
			stats.constitution,
			stats.intelligence,
			stats.wisdom,
			stats.charisma,
		].reduce((sum, value) => sum + statsValue27RuleCost(value), 0);

		expect(total).to.equal(RULE_27_STATS);
		expect(areStatsRespecting27Rule(stats)).to.equal(true);
	});

	it("rejects a set of stats whose costs do not total 27", () => {
		const stats: CharacterStats = {
			strength: 8,
			dexterity: 8,
			constitution: 8,
			intelligence: 8,
			wisdom: 8,
			charisma: 8,
		};

		expect(areStatsRespecting27Rule(stats)).to.equal(false);
	});
});
