import { NextResponse } from "next/server";
import {
	badRequest,
	getAdventureId,
	parseIdentity,
	readJsonBody,
	validateAdventure,
} from "@/app/api/adventures/[adventureId]/utils";
import type { AdventureCheckpointIdentity } from "@/models/types";
import { buildResolutionPreview } from "@/server/adventures/resolution";
import { getAdventureCheckpointRepository } from "@/server/adventure-checkpoints/repository";
import {
	buildSignedCompletionTicket,
	getAttesterSecretKey,
} from "@/server/attestation";
import { adventureIdToBytes } from "@/server/attestation/encode";
import { COMPLETION_TTL_SECONDS } from "@/server/combat/constants";
import { getCompletionRecord } from "@/server/solana/completion";

export const runtime = "nodejs";

/**
 * Signs the `CompletionTicket` for a finished run. XP is the accrued ledger
 * total; inventory deltas are empty (the inventory subject owns loot/money).
 * Replay is blocked on-chain by the `CompletionRecord` revision + nonce.
 */
export async function POST(
	request: Request,
	props: { params: Promise<{ adventureId: string }> }
) {
	const adventureId = await getAdventureId(props);
	const adventure = validateAdventure(adventureId);

	if (!adventure) {
		return NextResponse.json({ error: "Adventure not found" }, { status: 404 });
	}

	const body = await readJsonBody<AdventureCheckpointIdentity>(request);
	const identity = parseIdentity(body);

	if (!identity) {
		return badRequest("wallet_pubkey and character_id are required");
	}

	const run = { ...identity, adventure_id: adventureId };
	const checkpoint = await getAdventureCheckpointRepository().getCheckpoint(
		run
	);

	if (!checkpoint) {
		return NextResponse.json(
			{ error: "Checkpoint not found" },
			{ status: 404 }
		);
	}

	const preview = await buildResolutionPreview(run, adventure, checkpoint);

	if (!preview.eligible) {
		return badRequest(preview.reason ?? "This adventure cannot be claimed yet");
	}

	if (preview.asi_pending) {
		return badRequest(
			"Ability score improvement selection isn't available yet."
		);
	}

	const adventureIdBytes = adventureIdToBytes(adventureId);
	const record = await getCompletionRecord(
		identity.character_id,
		adventureIdBytes
	);
	const revision = BigInt((record ? Number(record.revision) : 0) + 1);
	const nonce = BigInt(Date.now());
	const expiry = BigInt(Math.floor(Date.now() / 1000) + COMPLETION_TTL_SECONDS);

	const { ticketBytes, signature } = buildSignedCompletionTicket(
		{
			character: identity.character_id,
			adventureId,
			revision,
			xpDelta: preview.accrued_xp,
			finalHp: preview.character.health,
			asi: [],
			inventoryDelta: [],
			nonce,
			expiry,
		},
		getAttesterSecretKey()
	);

	return NextResponse.json({
		ticket: Buffer.from(ticketBytes).toString("base64"),
		signature: Buffer.from(signature).toString("base64"),
		preview,
	});
}
