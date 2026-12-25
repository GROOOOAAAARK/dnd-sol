"use client";

import type {
	AdventureCheckpointIdentity,
	AdventureResolutionPreview,
	ConfirmAdventureResolutionInput,
	SignedCompletionTicketResponse,
} from "@/models/types";

export function useResolutionService() {
	const API_ENDPOINT = "/api/adventures";

	const getPreview = async (
		adventureId: string,
		identity: AdventureCheckpointIdentity
	): Promise<AdventureResolutionPreview | null> => {
		const query = new URLSearchParams({
			wallet_pubkey: identity.wallet_pubkey,
			character_id: identity.character_id,
		}).toString();
		const response = await fetch(
			`${API_ENDPOINT}/${adventureId}/resolution?${query}`,
			{ cache: "no-store" }
		);

		if (response.status === 404) {
			return null;
		}

		if (!response.ok) {
			throw new Error(
				await readError(response, "Failed to load the reward preview")
			);
		}

		return response.json();
	};

	const getTicket = async (
		adventureId: string,
		identity: AdventureCheckpointIdentity
	): Promise<SignedCompletionTicketResponse> => {
		const response = await fetch(
			`${API_ENDPOINT}/${adventureId}/resolution/ticket`,
			{
				body: JSON.stringify(identity),
				headers: { "Content-Type": "application/json" },
				method: "POST",
			}
		);

		if (!response.ok) {
			throw new Error(await readError(response, "Failed to sign the reward"));
		}

		return response.json();
	};

	const confirm = async (
		adventureId: string,
		input: ConfirmAdventureResolutionInput
	) => {
		const response = await fetch(
			`${API_ENDPOINT}/${adventureId}/resolution/confirm`,
			{
				body: JSON.stringify(input),
				headers: { "Content-Type": "application/json" },
				method: "POST",
			}
		);

		if (!response.ok) {
			throw new Error(await readError(response, "Failed to confirm the claim"));
		}

		return response.json();
	};

	return { getPreview, getTicket, confirm };
}

async function readError(
	response: Response,
	fallback: string
): Promise<string> {
	try {
		const body = await response.json();
		return typeof body?.error === "string" ? body.error : fallback;
	} catch {
		return fallback;
	}
}
