import { expect } from "chai";

import {
	type DamageModifier,
	DamageModifierType,
	DamageType,
} from "../src/models/types";
import { resolveDamageMultiplier } from "../src/server/content/damage";

describe("damage multiplier resolution", () => {
	const modifiers: DamageModifier[] = [
		{ type: DamageModifierType.Immunity, damages: [DamageType.Acid] },
		{ type: DamageModifierType.Resistance, damages: [DamageType.Fire] },
		{ type: DamageModifierType.Vulnerable, damages: [DamageType.Cold] },
	];

	it("maps the 5e tiers to percent", () => {
		expect(DamageModifierType.Immunity).to.equal(0);
		expect(DamageModifierType.Resistance).to.equal(0.5);
		expect(DamageModifierType.Vulnerable).to.equal(2);
	});

	it("resolves immune / resistant / vulnerable types", () => {
		expect(resolveDamageMultiplier(DamageType.Acid, modifiers)).to.equal(0);
		expect(resolveDamageMultiplier(DamageType.Fire, modifiers)).to.equal(50);
		expect(resolveDamageMultiplier(DamageType.Cold, modifiers)).to.equal(200);
	});

	it("defaults to neutral for unlisted or untyped damage", () => {
		expect(resolveDamageMultiplier(DamageType.Lightning, modifiers)).to.equal(
			100,
		);
		expect(resolveDamageMultiplier(undefined, modifiers)).to.equal(100);
		expect(resolveDamageMultiplier(DamageType.Acid, [])).to.equal(100);
	});
});
