import { expect } from "chai";

import type { CharacterClassValue } from "../src/models/types";
import {
	abilityModifier,
	asiLevelsCrossed,
	hitDie,
	hitDieAverage,
	projectExperience,
	startingHitPoints,
	XP_TABLE,
} from "../src/server/content/evolution";
import fixture from "./fixtures/evolution-curve-golden.json";

describe("evolution curve (5e)", () => {
	it("matches the shared golden xp table", () => {
		expect([...XP_TABLE]).to.deep.equal(fixture.xpTable);
	});

	it("maps hit dice and per-level averages per class", () => {
		for (const [name, expected] of Object.entries(fixture.hitDice)) {
			const characterClass = name as CharacterClassValue;
			expect(hitDie(characterClass)).to.equal(expected.die);
			expect(hitDieAverage(characterClass)).to.equal(expected.average);
		}
	});

	it("computes level-1 hit points from the hit die and con modifier", () => {
		for (const entry of fixture.startingHitPoints) {
			expect(
				startingHitPoints(
					entry.class as CharacterClassValue,
					entry.constitution
				)
			).to.equal(entry.hitPoints);
		}

		expect(abilityModifier(1)).to.equal(-5);
		expect(abilityModifier(10)).to.equal(0);
		expect(abilityModifier(14)).to.equal(2);
	});

	it("projects experience into levels, one threshold at a time", () => {
		for (const entry of fixture.cases) {
			const projection = projectExperience(
				entry.level,
				entry.experience,
				entry.xpDelta
			);
			expect(projection.level).to.equal(entry.expectLevel);
			expect(projection.experience).to.equal(entry.expectExperience);
			expect(projection.levelsGained).to.equal(entry.expectLevelsGained);
		}
	});

	it("lists the ASI levels a jump crosses", () => {
		expect(asiLevelsCrossed(1, 4)).to.deep.equal([4]);
		expect(asiLevelsCrossed(1, 3)).to.deep.equal([]);
		expect(asiLevelsCrossed(3, 9)).to.deep.equal([4, 8]);
		expect(asiLevelsCrossed(18, 20)).to.deep.equal([19]);
	});
});
