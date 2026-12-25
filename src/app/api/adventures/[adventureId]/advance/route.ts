import { NextResponse } from "next/server";
import {
	badRequest,
	buildCurrentCheckpointResponse,
	getAdventureId,
	parseIdentity,
	readJsonBody,
	validateAdventure,
} from "@/app/api/adventures/[adventureId]/utils";
import type {
	AdventureCheckpointIdentity,
	AdventureStep,
	GameAction,
} from "@/models/types";
import { awardXp, type RunIdentity } from "@/server/adventure-events/events";
import { getAdventureCheckpointRepository } from "@/server/adventure-checkpoints/repository";
import { getCurrentCombatEncounter } from "@/server/combat/encounters";
import { getMonster } from "@/server/content/monsters";
import { getStep } from "@/server/content/steps";

export const runtime = "nodejs";

type AdvanceInput = AdventureCheckpointIdentity & {
	actionId: string;
	/** Whether the action succeeded (combat: Victory). Defaults to false. */
	success?: boolean;
};

export function resolveNextStepId(
	action: {
		success_next_step_id?: string;
		failure_next_step_id?: string;
		default_next_step_id?: string;
	},
	success: boolean
): string | undefined {
	return success
		? action.success_next_step_id ?? action.default_next_step_id
		: action.failure_next_step_id ?? action.default_next_step_id;
}

/** Server-side XP authoring for the step just resolved (append-only ledger). */
async function awardResolvedStepXp(
	run: RunIdentity,
	step: AdventureStep,
	action: GameAction,
	success: boolean
): Promise<void> {
	if (!success) {
		return;
	}

	if (step.combat) {
		const monster = getMonster(step.combat.monster_id);
		const encounter = await getCurrentCombatEncounter(run);
		const ref = encounter ? String(encounter.id) : `${step.id}:victory`;

		await awardXp({
			...run,
			kind: "CombatVictory",
			ref,
			xp: monster?.loot.xp ?? 0,
		});
		return;
	}

	if (action.xp) {
		await awardXp({
			...run,
			kind: "ActionSuccess",
			ref: `${step.id}:${action.id}`,
			xp: action.xp,
		});
	}
}

/**
 * Server-authoritative progression (CP1): the client says which action it took
 * and whether it succeeded; the server computes the next step and awards XP for
 * the action, the step arrival, the fight, and the adventure completion.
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

	const body = await readJsonBody<AdvanceInput>(request);
	const identity = parseIdentity(body);

	if (!identity || !body?.actionId) {
		return badRequest("wallet_pubkey, character_id and actionId are required");
	}

	const run: RunIdentity = { ...identity, adventure_id: adventureId };
	const repository = getAdventureCheckpointRepository();
	const checkpoint = await repository.getCheckpoint(run);

	if (!checkpoint || checkpoint.status === "Claimed") {
		return badRequest("No active adventure for this character");
	}

	const step = getStep(checkpoint.current_step_id);
	const action = step?.actions.find((entry) => entry.id === body.actionId);

	if (!step || !action) {
		return badRequest("Action does not belong to the current step");
	}

	const success = body.success === true;
	await awardResolvedStepXp(run, step, action, success);

	const nextStepId = resolveNextStepId(action, success);

	if (!nextStepId) {
		return badRequest("Action has no next step for this outcome");
	}

	const nextStep = getStep(nextStepId);

	if (nextStep?.xp) {
		await awardXp({
			...run,
			kind: "StepArrival",
			ref: nextStepId,
			xp: nextStep.xp,
		});
	}

	if (nextStep?.is_win_step) {
		await awardXp({
			...run,
			kind: "AdventureCompleted",
			ref: "completion",
			xp: adventure.reward.xp,
		});
	}

	const updated = await repository.updateCheckpointStep(run, nextStepId);

	return NextResponse.json(buildCurrentCheckpointResponse(updated));
}
