import { NextResponse } from "next/server";
import {
	badRequest,
	getAdventureId,
	parseIdentity,
	readJsonBody,
	validateAdventure,
} from "@/app/api/adventures/[adventureId]/utils";
import type { ConfirmAdventureResolutionInput } from "@/models/types";
import { getAdventureCheckpointRepository } from "@/server/adventure-checkpoints/repository";

export const runtime = "nodejs";

/**
 * Records that the on-chain `claim_adventure` succeeded: stores the tx signature
 * and marks the run `Claimed`.
 */
export async function POST(
	request: Request,
	props: { params: Promise<{ adventureId: string }> }
) {
	const adventureId = await getAdventureId(props);

	if (!validateAdventure(adventureId)) {
		return NextResponse.json({ error: "Adventure not found" }, { status: 404 });
	}

	const body = await readJsonBody<ConfirmAdventureResolutionInput>(request);
	const identity = parseIdentity(body);

	if (!identity || !body?.tx_signature) {
		return badRequest(
			"wallet_pubkey, character_id and tx_signature are required"
		);
	}

	const run = { ...identity, adventure_id: adventureId };
	const repository = getAdventureCheckpointRepository();
	const existing = await repository.getCheckpoint(run);

	if (!existing) {
		return NextResponse.json(
			{ error: "Checkpoint not found" },
			{ status: 404 }
		);
	}

	const checkpoint = await repository.claimCheckpoint(run, body.tx_signature);

	return NextResponse.json({ checkpoint });
}
