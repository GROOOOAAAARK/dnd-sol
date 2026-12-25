"use client";

import { HealthBar } from "@/components/health-bar";
import { Button } from "@/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardFooter,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
import {
	ABILITY_KEYS,
	ABILITY_LABELS,
	abilityModifier,
	armorClass,
	mainHandAttack,
	proficiencyBonus,
	spellAttack,
	xpProgress,
	type AbilityKey,
} from "@/lib/character";
import type { Character } from "@/models/types";
import { cn } from "@/lib/utils";

function signed(value: number): string {
	return value >= 0 ? `+${value}` : `${value}`;
}

function formatNumber(value: number): string {
	return value.toLocaleString("en-US");
}

/**
 * Character summary card. Shows the PDA fields (level, XP, HP, ability scores)
 * plus their 5e derivatives (AC, proficiency, attacks). Equipment/weight rows
 * arrive with the inventory subject.
 */
export function CharacterCard({
	character,
	onSelect,
	selected = false,
}: {
	character: Character;
	onSelect?: (character: Character) => void;
	selected?: boolean;
}) {
	const level = character.level ?? 1;
	const experience = character.experience ?? 0;
	const maxHp = character.stats.hit_points ?? 0;
	const currentHp = character.stats.health ?? maxHp;
	const armour = armorClass(character.character_class, character.stats);
	const proficiency = proficiencyBonus(level);
	const mainHand = mainHandAttack(character);
	const spell = spellAttack(character);
	const xp = xpProgress(experience, level);

	return (
		<Card
			className={cn(
				"overflow-hidden transition-shadow",
				selected && "ring-2 ring-primary",
			)}
		>
			<CardHeader className="bg-accent/50">
				<div className="flex items-start justify-between gap-3">
					<div>
						<CardTitle>{character.name}</CardTitle>
						<CardDescription className="capitalize">
							{character.race} · {character.character_class}
						</CardDescription>
					</div>
					<span className="rounded-full bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground">
						Lv {level}
					</span>
				</div>
			</CardHeader>

			<CardContent className="space-y-4 pt-6">
				<div className="flex items-end gap-4">
					<div className="flex-1">
						{maxHp > 0 ? (
							<HealthBar label="Hit points" current={currentHp} max={maxHp} />
						) : null}
					</div>
					<Vitals label="AC" value={String(armour)} />
					<Vitals label="Prof" value={signed(proficiency)} />
				</div>

				{xp ? (
					<div>
						<div className="mb-1 flex justify-between text-sm">
							<span>Experience</span>
							<span className="text-muted-foreground">
								{formatNumber(experience)} / {formatNumber(xp.next)} XP
							</span>
						</div>
						<div className="h-2 w-full overflow-hidden rounded-full bg-muted">
							<div
								className="h-full rounded-full bg-dice-gold transition-all"
								style={{ width: `${Math.round(xp.ratio * 100)}%` }}
							/>
						</div>
					</div>
				) : (
					<p className="text-sm text-muted-foreground">Max level reached</p>
				)}

				<div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
					<span>
						Main hand{" "}
						<span className="font-medium">{signed(mainHand.toHit)}</span> · 1d
						{mainHand.die}
					</span>
					{spell ? (
						<span>
							Spell <span className="font-medium">{signed(spell.toHit)}</span>{" "}
							· 1d{spell.die}
						</span>
					) : null}
				</div>

				<div className="grid grid-cols-3 gap-3">
					{ABILITY_KEYS.map((ability) => (
						<Ability
							key={ability}
							ability={ability}
							score={character.stats[ability]}
							highlighted={ability === mainHand.ability}
						/>
					))}
				</div>
			</CardContent>

			{onSelect ? (
				<CardFooter className="border-t border-accent bg-accent/20">
					<Button
						variant={selected ? "default" : "secondary"}
						className="w-full"
						onClick={() => onSelect(character)}
					>
						{selected ? "Selected" : "Select Character"}
					</Button>
				</CardFooter>
			) : null}
		</Card>
	);
}

function Vitals({ label, value }: { label: string; value: string }) {
	return (
		<div className="flex flex-col items-center leading-tight">
			<span className="text-lg font-semibold">{value}</span>
			<span className="text-xs uppercase tracking-wide text-muted-foreground">
				{label}
			</span>
		</div>
	);
}

function Ability({
	ability,
	score,
	highlighted,
}: {
	ability: AbilityKey;
	score: number;
	highlighted: boolean;
}) {
	return (
		<div
			className={cn(
				"rounded-md border border-accent px-2 py-1.5 text-center",
				highlighted && "border-primary/40 bg-accent/60",
			)}
		>
			<div className="text-xs text-muted-foreground">
				{ABILITY_LABELS[ability]}
			</div>
			<div className="font-medium">
				{score}{" "}
				<span className="text-muted-foreground">
					({signed(abilityModifier(score))})
				</span>
			</div>
		</div>
	);
}
