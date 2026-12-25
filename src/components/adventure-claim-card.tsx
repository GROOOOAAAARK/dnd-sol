"use client";

import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type {
	AdventureCheckpointIdentity,
	AdventureResolutionPreview,
} from "@/models/types";
import { useResolutionService } from "@/services/resolution.service";
import { useSolanaService } from "@/services/solana.service";

interface AdventureClaimCardProps {
	adventureId: string;
	identity: AdventureCheckpointIdentity;
}

/**
 * End-of-adventure resolution: previews the accrued XP, then signs and submits
 * the on-chain `claim_adventure` (XP → level/HP). Loot and money are not granted
 * here — that arrives with the inventory subject.
 */
export function AdventureClaimCard({
	adventureId,
	identity,
}: AdventureClaimCardProps) {
	const resolution = useResolutionService();
	const solana = useSolanaService();
	const [preview, setPreview] = useState<AdventureResolutionPreview | null>(
		null
	);
	const [loading, setLoading] = useState(true);
	const [claiming, setClaiming] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [claimed, setClaimed] = useState(false);

	useEffect(() => {
		let active = true;

		setLoading(true);
		setError(null);

		resolution
			.getPreview(adventureId, identity)
			.then((result) => {
				if (active) {
					setPreview(result);
				}
			})
			.catch((previewError) => {
				if (active) {
					setError(
						previewError instanceof Error
							? previewError.message
							: "Failed to load the reward preview"
					);
				}
			})
			.finally(() => {
				if (active) {
					setLoading(false);
				}
			});

		return () => {
			active = false;
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [adventureId, identity.character_id, identity.wallet_pubkey]);

	const claim = useCallback(async () => {
		setClaiming(true);
		setError(null);

		try {
			const { ticket, signature } = await resolution.getTicket(
				adventureId,
				identity
			);
			const txSignature = await solana.claimAdventure(
				adventureId,
				ticket,
				signature
			);
			await resolution.confirm(adventureId, {
				...identity,
				tx_signature: txSignature,
			});
			setClaimed(true);
		} catch (claimError) {
			setError(
				claimError instanceof Error ? claimError.message : "Claim failed"
			);
		} finally {
			setClaiming(false);
		}
	}, [adventureId, identity, resolution, solana]);

	if (loading) {
		return (
			<Card>
				<CardContent className="flex items-center justify-center gap-2 p-6">
					<Loader2 className="h-5 w-5 animate-spin" />
					<span>Preparing your reward…</span>
				</CardContent>
			</Card>
		);
	}

	if (claimed) {
		return (
			<Card>
				<CardContent className="space-y-4 p-6 text-center">
					<p className="text-lg font-semibold">Rewards claimed!</p>
					{preview ? (
						<p className="text-muted-foreground">
							+{preview.accrued_xp} XP
							{preview.projected.levels_gained > 0
								? ` · Level ${preview.character.level} → ${preview.projected.level}`
								: ""}
						</p>
					) : null}
					<Button asChild>
						<Link href="/adventures">Back to Adventures</Link>
					</Button>
				</CardContent>
			</Card>
		);
	}

	return (
		<Card>
			<CardContent className="space-y-4 p-6">
				<h2 className="text-xl font-semibold">Claim rewards</h2>

				{preview ? (
					<div className="space-y-1 text-sm">
						<div>
							Accrued experience:{" "}
							<span className="font-medium">{preview.accrued_xp} XP</span>
						</div>
						{preview.projected.levels_gained > 0 ? (
							<div>
								Level {preview.character.level} →{" "}
								<span className="font-medium">{preview.projected.level}</span>
							</div>
						) : null}
						<p className="text-muted-foreground">
							Items &amp; gold arrive with a later update.
						</p>
					</div>
				) : null}

				{preview && !preview.eligible && preview.reason ? (
					<p className="text-sm text-muted-foreground">{preview.reason}</p>
				) : null}

				{preview?.asi_pending ? (
					<p className="text-sm text-destructive">
						Ability score improvement selection isn&apos;t available yet — this
						claim is on hold.
					</p>
				) : null}

				{error ? <p className="text-sm text-destructive">{error}</p> : null}

				<Button
					disabled={
						!preview?.eligible || Boolean(preview?.asi_pending) || claiming
					}
					onClick={claim}
					type="button"
				>
					{claiming ? (
						<>
							<Loader2 className="mr-2 h-4 w-4 animate-spin" />
							Claiming…
						</>
					) : (
						"Claim rewards"
					)}
				</Button>
			</CardContent>
		</Card>
	);
}
