import {
	FireBolt,
	PrimalSavagery,
	ProduceFlame,
	RayOfFrost,
	ShockingGrasp,
	ThornWhip,
} from "@/assets/mocks/spells";
import type { CharacterClassValue, Spell } from "@/models/types";

const SPELLS: Spell[] = [
	FireBolt,
	RayOfFrost,
	ShockingGrasp,
	ProduceFlame,
	ThornWhip,
	PrimalSavagery,
];

const SPELLS_BY_ID = new Map(SPELLS.map((spell) => [spell.id, spell]));

export function getSpell(spellId: string): Spell | null {
	return SPELLS_BY_ID.get(spellId) ?? null;
}

/** Cantrips a class can cast; empty for the martial classes. */
export function listSpellsForClass(
	characterClass: CharacterClassValue,
): Spell[] {
	return SPELLS.filter((spell) => spell.classes.includes(characterClass));
}
