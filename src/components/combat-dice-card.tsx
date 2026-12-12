"use client";

import { Backpack, Loader2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import {
	type CombatDiePhase,
	CombatDieView,
} from "@/components/combat-die-view";
import { HealthBar } from "@/components/health-bar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DiceType } from "@/lib/diceGeometry";
import type { CombatRoundResult, CombatSession } from "@/models/solana_types";
import type {
	AdventureCheckpointIdentity,
	AdventureStep,
	Attack,
	EncounterResponse,
	PlayerAttackOption,
} from "@/models/types";
import { useCombatService } from "@/services/combat.service";
import { useSolanaService } from "@/services/solana.service";
import { useCharacterStore } from "@/stores/selectedCharacter.store";

interface CombatDiceCardProps {
	adventureId: string;
	identity: AdventureCheckpointIdentity;
	step: AdventureStep;
	/** Called once the fight is terminal; `true` on Victory. */
	onResolved: (success: boolean) => void;
}

type Phase = "loading" | "idle" | "rolling" | "replay" | "landed" | "terminal";

/** How long the die tumbles before it starts settling, and the beat between steps. */
const ROLL_MS = 700;
const BEAT_MS = 500;

interface DamageSpec {
	die: DiceType;
	numDie: number;
	bonus: number;
}

interface CheckStep {
	kind: "check";
	title: string;
	die: DiceType;
	faceValue: number;
	bonus: number;
	success: boolean;
	crit: boolean;
	targetAc: number | null;
}

interface DamageStep {
	kind: "damage";
	title: string;
	die: DiceType;
	faceValue: number;
	specs: DamageSpec[];
	values: number[];
	total: number;
	crit: boolean;
}

type RollStep = CheckStep | DamageStep;

const damageSpecsFromOption = (
	option: PlayerAttackOption | undefined,
): DamageSpec[] =>
	(option?.damages ?? []).map((damage) => ({
		die: damage.die,
		numDie: damage.num_die,
		bonus: damage.damage_bonus ?? 0,
	}));

const damageSpecsFromAttack = (attack: Attack | undefined): DamageSpec[] =>
	(attack?.damages ?? []).map((damage) => ({
		die: damage.dice_roll.die as DiceType,
		numDie: damage.dice_roll.num_die,
		bonus: damage.damage_bonus ?? 0,
	}));

/** One die per damage roll; only the first is animated. */
const buildSteps = (
	result: CombatRoundResult,
	playerAttack: PlayerAttackOption | undefined,
	monsterAttack: Attack | undefined,
	monsterAc: number,
): RollStep[] => {
	const steps: RollStep[] = [];

	steps.push({
		kind: "check",
		title: "Your attack",
		die: DiceType.D20,
		faceValue: result.player_hit,
		bonus: playerAttack?.to_hit ?? 0,
		success: result.player_hit_success,
		crit: result.player_crit,
		targetAc: monsterAc,
	});

	const playerSpecs = damageSpecsFromOption(playerAttack);
	if (
		result.player_hit_success &&
		playerSpecs.length > 0 &&
		result.player_damage_dice.length > 0
	) {
		steps.push({
			kind: "damage",
			title: "Your damage",
			die: playerSpecs[0].die,
			faceValue: result.player_damage_dice[0],
			specs: playerSpecs,
			values: result.player_damage_dice,
			total: result.player_damages,
			crit: result.player_crit,
		});
	}

	const monsterSpecs = damageSpecsFromAttack(monsterAttack);
	steps.push({
		kind: "check",
		title: "Monster attack",
		die: DiceType.D20,
		faceValue: result.monster_hit,
		bonus: monsterAttack?.to_hit ?? 0,
		success: result.monster_hit_success,
		crit: false,
		targetAc: null,
	});

	if (
		result.monster_hit_success &&
		monsterSpecs.length > 0 &&
		result.monster_damage_dice.length > 0
	) {
		steps.push({
			kind: "damage",
			title: "Monster damage",
			die: monsterSpecs[0].die,
			faceValue: result.monster_damage_dice[0],
			specs: monsterSpecs,
			values: result.monster_damage_dice,
			total: result.monster_damages,
			crit: false,
		});
	}

	return steps;
};

const signed = (value: number): string =>
	value === 0 ? "" : ` ${value > 0 ? "+" : "−"} ${Math.abs(value)}`;

export function CombatDiceCard({
	adventureId,
	identity,
	step,
	onResolved,
}: CombatDiceCardProps) {
	const solana = useSolanaService();
	const combat = useCombatService();
	const character = useCharacterStore((state) => state.selectedCharacter);

	const [encounter, setEncounter] = useState<EncounterResponse | null>(null);
	const [session, setSession] = useState<CombatSession | null>(null);
	const [attackId, setAttackId] = useState("main-hand");
	const [phase, setPhase] = useState<Phase>("loading");
	const [result, setResult] = useState<CombatRoundResult | null>(null);
	const [stepIndex, setStepIndex] = useState(0);
	const [diePhase, setDiePhase] = useState<CombatDiePhase>("rolling");
	const [error, setError] = useState<string | null>(null);
	const [log, setLog] = useState<string[]>([]);
	const [reloadToken, setReloadToken] = useState(0);

	const playerMaxHp = character?.stats.hit_points ?? 0;
	const monsterAttack = encounter?.monster.attacks[0];
	const playerAttack = encounter?.playerAttacks.find(
		(attack) => attack.id === attackId,
	);

	const steps = useMemo<RollStep[]>(
		() =>
			result
				? buildSteps(
						result,
						playerAttack,
						monsterAttack,
						encounter?.monster.ac ?? 0,
					)
				: [],
		[encounter?.monster.ac, monsterAttack, playerAttack, result],
	);

	const activeStep =
		phase === "replay" || phase === "landed" ? steps[stepIndex] : undefined;

	const reload = useCallback(() => {
		setEncounter(null);
		setSession(null);
		setReloadToken((token) => token + 1);
	}, []);

	useEffect(() => {
		let active = true;

		const load = async () => {
			setPhase("loading");
			setError(null);
			try {
				const current = await combat.getCurrentEncounter(adventureId, identity);
				const existing = await solana.getCombatSession();

				const canResume =
					Boolean(current) &&
					Boolean(existing) &&
					existing?.status === "inProgress" &&
					existing?.encounterId === current?.encounter_id;

				let nextEncounter = canResume ? current : null;

				if (!nextEncounter) {
					nextEncounter = await combat.startEncounter(adventureId, identity);

					if (nextEncounter) {
						await solana.startCombat(
							nextEncounter.ticket,
							nextEncounter.signature,
						);
					}
				}

				if (!active) {
					return;
				}

				if (!nextEncounter) {
					setError("No encounter could be created for this step.");
					setPhase("idle");
					return;
				}

				setEncounter(nextEncounter);
				setAttackId(nextEncounter.playerAttacks[0]?.id ?? "main-hand");

				const fresh = await solana.getCombatSession();

				if (active) {
					setSession(fresh);
					setPhase("idle");
				}
			} catch (loadError) {
				if (active) {
					setError(
						loadError instanceof Error
							? loadError.message
							: "Failed to start the fight",
					);
					setPhase("idle");
				}
			}
		};

		load();

		return () => {
			active = false;
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [adventureId, identity.character_id, step.id, reloadToken]);

	const rollRound = useCallback(async () => {
		if (!session || !encounter) {
			return;
		}

		setPhase("rolling");
		setError(null);
		setResult(null);
		setStepIndex(0);
		setDiePhase("rolling");

		try {
			const signed = await combat.getRoundPayload(
				adventureId,
				identity,
				session.round,
				attackId,
			);

			await solana.combatCommit(signed.payload, signed.signature);
			const round = await solana.combatReveal(signed.payload);

			setResult(round);
			setLog((entries) => [
				`Round ${round.round}: you dealt ${round.player_damages}, took ${round.monster_damages}`,
				...entries,
			]);
			setSession((previous) =>
				previous
					? {
							...previous,
							monsterHp: round.monster_hp,
							characterHp: round.character_hp,
							round: round.round + (round.status === "inProgress" ? 1 : 0),
							status: round.status,
						}
					: previous,
			);
			setPhase("replay");
		} catch (rollError) {
			setError(rollError instanceof Error ? rollError.message : "Round failed");
			try {
				const fresh = await solana.getCombatSession();
				if (fresh) {
					setSession(fresh);
				}
			} catch {
				// Keep the last known session if the resync fails.
			}
			setPhase("idle");
		}
	}, [adventureId, attackId, combat, encounter, identity, session, solana]);

	// Each replay step tumbles for ROLL_MS, then settles on its real face.
	useEffect(() => {
		if (phase !== "replay") {
			return;
		}

		setDiePhase("rolling");
		const timer = setTimeout(() => setDiePhase("settling"), ROLL_MS);

		return () => clearTimeout(timer);
	}, [phase, stepIndex]);

	// Once a step lands, show its result, then advance.
	useEffect(() => {
		if (phase !== "replay" || diePhase !== "landed") {
			return;
		}

		const timer = setTimeout(() => {
			if (stepIndex + 1 < steps.length) {
				setStepIndex(stepIndex + 1);
			} else {
				setPhase("landed");
			}
		}, BEAT_MS);

		return () => clearTimeout(timer);
	}, [diePhase, phase, stepIndex, steps.length]);

	const handleSettled = useCallback(() => {
		setDiePhase((current) => (current === "settling" ? "landed" : current));
	}, []);

	const finishRound = useCallback(() => {
		if (!result) {
			setPhase("idle");
			return;
		}

		if (result.status === "inProgress") {
			setResult(null);
			setStepIndex(0);
			setPhase("idle");
			return;
		}

		setPhase("terminal");
		onResolved(result.status === "victory");
	}, [onResolved, result]);

	if (phase === "loading") {
		return (
			<Card>
				<CardContent className="flex items-center justify-center gap-2 p-8">
					<Loader2 className="h-5 w-5 animate-spin" />
					<span>Preparing the encounter…</span>
				</CardContent>
			</Card>
		);
	}

	if (!encounter) {
		return (
			<Card>
				<CardContent className="flex flex-col items-center gap-4 p-8 text-center">
					<p className="text-sm text-destructive">
						{error ?? "Unable to start the encounter."}
					</p>
					<Button onClick={reload} type="button" variant="outline">
						Retry
					</Button>
				</CardContent>
			</Card>
		);
	}

	const isRolling = phase === "rolling";
	const isReplay = phase === "replay";
	const showDieView = isRolling || isReplay || phase === "landed";
	const dieViewDie = isRolling
		? DiceType.D20
		: (activeStep?.die ?? DiceType.D20);
	const dieViewFace = isRolling ? null : (activeStep?.faceValue ?? null);
	const dieViewPhase: CombatDiePhase = isRolling
		? "rolling"
		: activeStep
			? diePhase
			: "idle";
	const visibleSteps = isRolling
		? 0
		: phase === "landed"
			? steps.length
			: stepIndex + 1;

	return (
		<Card>
			<CardContent className="space-y-6 p-6">
				<div className="flex items-center justify-between">
					<h2 className="text-xl font-semibold">{encounter.monster.name}</h2>
					<span className="text-sm text-muted-foreground">
						AC {encounter.monster.ac} · Round {session?.round ?? 1}
					</span>
				</div>

				<div className="grid gap-3 sm:grid-cols-2">
					<HealthBar
						label="You"
						current={session?.characterHp ?? 0}
						max={playerMaxHp}
					/>
					<HealthBar
						label={encounter.monster.name}
						current={session?.monsterHp ?? 0}
						max={encounter.monster.hit_points}
					/>
				</div>

				{error ? <p className="text-sm text-destructive">{error}</p> : null}

				{showDieView ? (
					<div className="space-y-3">
						<div className="text-sm font-medium text-muted-foreground">
							{isRolling ? "Rolling…" : (activeStep?.title ?? "")}
						</div>
						<CombatDieView
							die={dieViewDie}
							faceValue={dieViewFace}
							onSettled={handleSettled}
							phase={dieViewPhase}
						/>
						<ol className="space-y-2">
							{steps.slice(0, visibleSteps).map((entry, index) => (
								<li
									className="flex items-center justify-between gap-3 rounded-md border border-border/50 px-3 py-2 text-sm"
									key={index}
								>
									<span className="text-muted-foreground">{entry.title}</span>
									{index < stepIndex ||
									diePhase === "landed" ||
									phase === "landed" ? (
										<RollStepText step={entry} />
									) : (
										<span className="text-muted-foreground">…</span>
									)}
								</li>
							))}
						</ol>
					</div>
				) : null}

				{phase === "terminal" ? (
					<p className="text-lg font-semibold">
						{session?.status === "victory"
							? "Victory!"
							: session?.status === "draw"
								? "Draw"
								: "Defeat"}
					</p>
				) : null}

				{phase === "idle" ? (
					<div className="space-y-4">
						<div className="space-y-2">
							<div className="text-sm font-medium">Choose your attack</div>
							<div className="flex flex-wrap gap-2">
								{encounter.playerAttacks.map((attack) => (
									<Button
										key={attack.id}
										onClick={() => setAttackId(attack.id)}
										type="button"
										variant={attackId === attack.id ? "default" : "outline"}
									>
										{attack.label}
									</Button>
								))}
								<Button disabled type="button" variant="outline">
									<Backpack className="mr-2 h-4 w-4" />
									Use item
								</Button>
							</div>
						</div>

						<Button onClick={rollRound} type="button">
							Attack
						</Button>
					</div>
				) : null}

				{isRolling || isReplay ? (
					<Button disabled type="button" variant="outline">
						<Loader2 className="mr-2 h-4 w-4 animate-spin" />
						Resolving…
					</Button>
				) : null}

				{phase === "landed" ? (
					<Button onClick={finishRound} type="button">
						Continue
					</Button>
				) : null}

				{log.length > 0 ? (
					<div className="space-y-1 text-sm text-muted-foreground">
						{log.map((entry, index) => (
							<div key={index}>{entry}</div>
						))}
					</div>
				) : null}
			</CardContent>
		</Card>
	);
}

function RollStepText({ step }: { step: RollStep }) {
	if (step.kind === "check") {
		const total = step.faceValue + step.bonus;
		const target = step.targetAc !== null ? ` vs AC ${step.targetAc}` : "";

		return (
			<span className="flex items-center gap-3 font-mono">
				<span>
					d20 {step.faceValue}
					{signed(step.bonus)} = {total}
					{target}
				</span>
				<span
					className={step.success ? "text-primary" : "text-muted-foreground"}
				>
					{step.success ? "hit" : "miss"}
					{step.crit ? " (critical!)" : ""}
				</span>
			</span>
		);
	}

	let cursor = 0;
	const groups = step.specs.map((spec) => {
		const values = step.values.slice(cursor, cursor + spec.numDie);
		cursor += spec.numDie;
		return { ...spec, values };
	});

	return (
		<span className="flex flex-wrap items-center justify-end gap-3 font-mono">
			{groups.map((group, index) => (
				<span key={index}>
					{group.numDie}d{group.die}
					{signed(group.bonus)} → {group.values.join(", ")}
				</span>
			))}
			<span className="font-semibold">
				= {step.total}
				{step.crit ? " (×2)" : ""}
			</span>
		</span>
	);
}
