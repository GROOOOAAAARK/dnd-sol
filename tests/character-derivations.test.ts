import { expect } from "chai";

import type { Character, CharacterStats } from "../src/models/types";
import {
	armorClass,
	damageDie,
	mainHandAttack,
	proficiencyBonus,
	spellAttack,
	xpProgress,
	xpToNextLevel,
} from "../src/lib/character";

function stats(overrides: Partial<CharacterStats> = {}): CharacterStats {
	return {
		strength: 10,
		dexterity: 10,
		constitution: 10,
		intelligence: 10,
		wisdom: 10,
		charisma: 10,
		...overrides,
	};
}

function character(overrides: Partial<Character> = {}): Character {
	return {
		name: "Test",
		character_class: "warrior",
		race: "human",
		level: 1,
		experience: 0,
		stats: stats(),
		...overrides,
	};
}

describe("character derivations (5e)", () => {
	it("computes unarmored AC by class", () => {
		expect(armorClass("warrior", stats({ dexterity: 14 }))).to.equal(12);
		expect(
			armorClass("barbarian", stats({ dexterity: 14, constitution: 16 })),
		).to.equal(15);
		expect(armorClass("monk", stats({ dexterity: 14, wisdom: 18 }))).to.equal(
			16,
		);
	});

	it("scales proficiency in tiers of four levels", () => {
		expect(proficiencyBonus(1)).to.equal(2);
		expect(proficiencyBonus(5)).to.equal(3);
		expect(proficiencyBonus(9)).to.equal(4);
		expect(proficiencyBonus(13)).to.equal(5);
		expect(proficiencyBonus(17)).to.equal(6);
	});

	it("derives the main-hand attack from class + level", () => {
		const fighter = character({ level: 1, stats: stats({ strength: 14 }) });
		expect(mainHandAttack(fighter)).to.deep.equal({
			toHit: 4,
			die: 8,
			ability: "strength",
		});

		const rogue = character({
			character_class: "thief",
			level: 5,
			stats: stats({ dexterity: 16 }),
		});
		expect(mainHandAttack(rogue)).to.deep.equal({
			toHit: 6,
			die: 6,
			ability: "dexterity",
		});
	});

	it("only casters get a spell attack, on their casting ability", () => {
		expect(spellAttack(character({ character_class: "warrior" }))).to.be.null;

		const wizard = character({
			character_class: "wizard",
			level: 1,
			stats: stats({ intelligence: 16 }),
		});
		expect(spellAttack(wizard)).to.deep.equal({
			toHit: 5,
			die: 4,
			ability: "intelligence",
		});

		const sorcerer = character({
			character_class: "sorcerer",
			stats: stats({ charisma: 18 }),
		});
		expect(spellAttack(sorcerer)?.ability).to.equal("charisma");
	});

	it("reports the damage die per class", () => {
		expect(damageDie("warrior")).to.equal(8);
		expect(damageDie("monk")).to.equal(6);
		expect(damageDie("wizard")).to.equal(4);
	});

	it("computes XP progress within the current level", () => {
		expect(xpToNextLevel(1)).to.equal(300);
		expect(xpToNextLevel(19)).to.equal(355000);
		expect(xpToNextLevel(20)).to.be.null;

		const progress = xpProgress(150, 1);
		expect(progress).to.not.be.null;
		expect(progress?.floor).to.equal(0);
		expect(progress?.next).to.equal(300);
		expect(progress?.ratio).to.equal(0.5);

		expect(xpProgress(355000, 20)).to.be.null;
	});
});
