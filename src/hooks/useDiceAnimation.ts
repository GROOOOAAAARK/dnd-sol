"use client";

import { useCallback, useState } from "react";

import {
	type DiceRotation,
	type DiceType,
	getTargetRotations,
} from "@/lib/diceGeometry";
import type { DiceResult } from "@/models/types";

export type DiceAnimationPhase =
	| "idle"
	| "rolling"
	| "settling"
	| "landed"
	| "error";

interface UseDiceAnimationParams {
	diceType: DiceType;
	roll: () => Promise<DiceResult>;
}

interface DiceAnimationState {
	phase: DiceAnimationPhase;
	result: DiceResult | null;
	error: string | null;
	targetRotations: DiceRotation[] | null;
}

const getErrorMessage = (error: unknown): string =>
	error instanceof Error ? error.message : "Dice roll failed";

export function useDiceAnimation({ diceType, roll }: UseDiceAnimationParams) {
	const [state, setState] = useState<DiceAnimationState>({
		phase: "idle",
		result: null,
		error: null,
		targetRotations: null,
	});

	const startRoll = useCallback(async () => {
		setState({
			phase: "rolling",
			result: null,
			error: null,
			targetRotations: null,
		});

		try {
			const result = await roll();
			const targetRotations = getTargetRotations(diceType, result.raw_result);

			setState({
				phase: "settling",
				result,
				error: null,
				targetRotations,
			});
		} catch (error) {
			setState({
				phase: "error",
				result: null,
				error: getErrorMessage(error),
				targetRotations: null,
			});
		}
	}, [diceType, roll]);

	const completeSettle = useCallback(() => {
		setState((current) =>
			current.phase === "settling"
				? {
						...current,
						phase: "landed",
					}
				: current,
		);
	}, []);

	const reset = useCallback(() => {
		setState({
			phase: "idle",
			result: null,
			error: null,
			targetRotations: null,
		});
	}, []);

	return {
		...state,
		completeSettle,
		reset,
		startRoll,
	};
}
