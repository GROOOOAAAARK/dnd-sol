import { expect } from "chai";

import {
	createMonsterId,
	getMonster,
	listMonsters,
} from "../src/server/content/monsters";

describe("monster nano ids", () => {
	it("derives a deterministic 21-character id from the name", () => {
		expect(createMonsterId("Mimic")).to.equal("gVJhLCg8hvsMR79w9lqf4");
		expect(createMonsterId("Zombie")).to.equal("pSsxevSVPBDyMYHE2Ih2-");
		expect(createMonsterId("IceToad")).to.equal("KELFz09lPsEKQH307C9J-");
		expect(createMonsterId("Mimic")).to.have.length(21);
	});

	it("registers every monster so its id resolves", () => {
		const names = listMonsters().map((monster) => monster.name);
		expect(names).to.include.members(["Mimic", "Zombie", "IceToad"]);

		expect(getMonster(createMonsterId("IceToad"))?.name).to.equal("IceToad");
	});
});
