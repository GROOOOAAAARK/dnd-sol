import type { DamageModifier, DamageType } from "@/models/types";

/** Neutral multiplier (percent): no matching modifier, or an untyped group. */
export const NEUTRAL_DAMAGE_MULTIPLIER = 100;

/**
 * Resolve one damage group's elemental effect, in percent, against a target's
 * `damage_modifiers` (`0` immune, `50` resistant, `100` neutral, `200`
 * vulnerable). Unlisted types — and untyped groups — are neutral.
 *
 * This is the whole off-chain damage-type story: the number is what travels
 * on-chain, never the damage type.
 */
export function resolveDamageMultiplier(
	damageType: DamageType | undefined,
	modifiers: DamageModifier[] = [],
): number {
	if (!damageType) {
		return NEUTRAL_DAMAGE_MULTIPLIER;
	}

	for (const modifier of modifiers) {
		if (modifier.damages.includes(damageType)) {
			return Math.round(modifier.type * 100);
		}
	}

	return NEUTRAL_DAMAGE_MULTIPLIER;
}
