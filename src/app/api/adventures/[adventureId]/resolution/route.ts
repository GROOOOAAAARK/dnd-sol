import { NextResponse } from "next/server";
import {
	badRequest,
	getAdventureId,
	parseIdentityFromSearchParams,
	validateAdventure,
} from "@/app/api/adventures/[adventureId]/utils";
import { buildResolutionPreview } from "@/server/adventures/resolution";
import { getAdventureCheckpointRepository } from "@/server/adventure-checkpoints/repository";

export const runtime = "nodejs";

/**
 * Previews the reward for a finished run: accrued XP and the projected
 * level/HP, plus whether the claim would cross an ASI level (blocked for now).
 */
export async function GET(
	request: Request,
	props: { params: Promise<{ adventureId: string }> }
) {
	const adventureId = await getAdventureId(props);
	const adventure = validateAdventure(adventureId);

	if (!adventure) {
		return NextResponse.json({ error: "Adventure not found" }, { status: 404 });
	}

	const identity = parseIdentityFromSearchParams(request);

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

	return NextResponse.json(preview);
}
