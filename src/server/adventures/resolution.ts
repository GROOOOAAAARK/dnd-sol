import type {
	Adventure,
	AdventureCheckpoint,
	AdventureResolutionPreview,
} from "@/models/types";
import { getRunXp, type RunIdentity } from "@/server/adventure-events/events";
import {
	abilityModifier,
	asiLevelsCrossed,
	hitDieAverage,
	projectExperience,
} from "@/server/content/evolution";
import { getStep } from "@/server/content/steps";
import { getOnChainCharacter } from "@/server/solana/character";

const EMPTY_CHARACTER = {
	level: 0,
	experience: 0,
	health: 0,
	hit_points: 0,
};

/**
 * Previews what resolving a run would grant: accrued XP (from the ledger), the
 * projected level/HP after the claim, and whether it would cross an ASI level
 * (which is not selectable yet, so the claim is blocked until it lands).
 */
export async function buildResolutionPreview(
	identity: RunIdentity,
	adventure: Adventure,
	checkpoint: AdventureCheckpoint
): Promise<AdventureResolutionPreview> {
	const { total, breakdown } = await getRunXp(identity);
	const step = getStep(checkpoint.current_step_id);
	const isTerminal = Boolean(step?.is_win_step);

	const base: AdventureResolutionPreview = {
		eligible: false,
		status: checkpoint.status,
		accrued_xp: total,
		breakdown,
		asi_pending: false,
		character: EMPTY_CHARACTER,
		projected: { ...EMPTY_CHARACTER, levels_gained: 0 },
	};

	if (checkpoint.status === "Claimed") {
		return { ...base, reason: "This adventure has already been claimed." };
	}

	if (!isTerminal) {
		return { ...base, reason: "This adventure is not finished yet." };
	}

	const character = await getOnChainCharacter(identity.character_id).catch(
		() => null
	);

	if (!character) {
		return { ...base, reason: "Character account is unavailable." };
	}

	const projection = projectExperience(
		character.level,
		character.experience,
		total
	);
	const conModifier = abilityModifier(character.stats.constitution);
	const perLevel = Math.max(
		1,
		hitDieAverage(character.characterClass) + conModifier
	);
	const hitPoints =
		character.stats.hit_points + projection.levelsGained * perLevel;
	const health =
		projection.levelsGained > 0 ? hitPoints : character.stats.health;

	return {
		eligible: total > 0,
		reason: total > 0 ? undefined : "No experience has been earned yet.",
		status: checkpoint.status,
		accrued_xp: total,
		breakdown,
		asi_pending: asiLevelsCrossed(character.level, projection.level).length > 0,
		character: {
			level: character.level,
			experience: character.experience,
			health: character.stats.health,
			hit_points: character.stats.hit_points,
		},
		projected: {
			level: projection.level,
			experience: projection.experience,
			levels_gained: projection.levelsGained,
			health,
			hit_points: hitPoints,
		},
	};
}
