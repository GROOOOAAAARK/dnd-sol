import type {
	AdventureCheckpointIdentity,
	AdventureEventKind,
	AdventureXpBreakdownEntry,
} from "@/models/types";
import { getPrismaClient } from "@/server/prisma/client";

export type RunIdentity = AdventureCheckpointIdentity & {
	adventure_id: string;
};

type AwardXpInput = RunIdentity & {
	kind: AdventureEventKind;
	ref: string;
	xp: number;
};

/**
 * Append an XP event. Keyed by `(wallet, character, adventure, kind, ref)` so an
 * action retried or a step revisited never awards twice.
 */
export async function awardXp(input: AwardXpInput): Promise<void> {
	if (input.xp <= 0) {
		return;
	}

	await getPrismaClient().adventureEvent.upsert({
		where: {
			walletPubkey_characterId_adventureId_kind_ref: {
				walletPubkey: input.wallet_pubkey,
				characterId: input.character_id,
				adventureId: input.adventure_id,
				kind: input.kind,
				ref: input.ref,
			},
		},
		create: {
			walletPubkey: input.wallet_pubkey,
			characterId: input.character_id,
			adventureId: input.adventure_id,
			kind: input.kind,
			ref: input.ref,
			xpAwarded: input.xp,
		},
		update: {},
	});
}

export async function getRunXp(
	identity: RunIdentity
): Promise<{ total: number; breakdown: AdventureXpBreakdownEntry[] }> {
	const rows = await getPrismaClient().adventureEvent.findMany({
		orderBy: { id: "asc" },
		where: {
			walletPubkey: identity.wallet_pubkey,
			characterId: identity.character_id,
			adventureId: identity.adventure_id,
		},
	});

	const breakdown: AdventureXpBreakdownEntry[] = rows.map((row) => ({
		kind: row.kind as AdventureEventKind,
		ref: row.ref,
		xp: row.xpAwarded,
	}));

	return {
		breakdown,
		total: breakdown.reduce((sum, entry) => sum + entry.xp, 0),
	};
}

/** Drops a run's XP events (used when an adventure is restarted). */
export async function clearRunXp(identity: RunIdentity): Promise<void> {
	await getPrismaClient().adventureEvent.deleteMany({
		where: {
			walletPubkey: identity.wallet_pubkey,
			characterId: identity.character_id,
			adventureId: identity.adventure_id,
		},
	});
}
