"use client";

import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";

export type RollStep = {
	label: string;
	die: number;
	roll: number;
	bonus?: number;
	total?: number;
	outcome?: "hit" | "miss";
	crit?: boolean;
};

interface CombatRollOverlayProps {
	steps: RollStep[];
	onDone: () => void;
}

const REVEAL_INTERVAL_MS = 700;

export function CombatRollOverlay({ steps, onDone }: CombatRollOverlayProps) {
	const [revealed, setRevealed] = useState(1);

	useEffect(() => {
		if (revealed >= steps.length) {
			return;
		}

		const timer = setTimeout(
			() => setRevealed((count) => count + 1),
			REVEAL_INTERVAL_MS,
		);
		return () => clearTimeout(timer);
	}, [revealed, steps.length]);

	const isComplete = revealed >= steps.length;

	return (
		<div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur">
			<div className="w-full max-w-md rounded-lg border border-accent bg-card p-6">
				<h2 className="mb-4 text-xl font-semibold">Round resolution</h2>

				<ol className="space-y-3">
					{steps.slice(0, revealed).map((step, index) => (
						<li
							className="flex items-center justify-between rounded-md border border-border/50 px-3 py-2"
							key={`${step.label}-${index}`}
						>
							<span className="text-sm text-muted-foreground">
								{step.label}
							</span>
							<span className="flex items-center gap-2 font-mono">
								<span>
									d{step.die} → {step.roll}
									{step.bonus
										? ` ${step.bonus > 0 ? "+" : "−"} ${Math.abs(step.bonus)}`
										: ""}
								</span>
								{step.total !== undefined ? (
									<span className="font-semibold">= {step.total}</span>
								) : null}
								{step.outcome ? (
									<span
										className={
											step.outcome === "hit"
												? "text-primary"
												: "text-muted-foreground"
										}
									>
										{step.outcome === "hit" ? "hit" : "miss"}
										{step.crit ? " (crit)" : ""}
									</span>
								) : null}
							</span>
						</li>
					))}
				</ol>

				<div className="mt-6 flex justify-end">
					<Button disabled={!isComplete} onClick={onDone} type="button">
						{isComplete ? "Continue" : "Rolling…"}
					</Button>
				</div>
			</div>
		</div>
	);
}
