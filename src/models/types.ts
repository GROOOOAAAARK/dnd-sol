// TODO: Split in different files
import type { DiceType } from "@/lib/diceTypes";

export enum DamageType {
	Acid = "acid",
	Bludgeoning = "bludgeoning",
	Cold = "cold",
	Fire = "fire",
	Force = "force",
	Lightning = "lightning",
	Necrotic = "necrotic",
	Piercing = "piercing",
	Poison = "poison",
	Psychic = "psychic",
	Radiant = "radiant",
	Slashing = "slashing",
	Thunder = "thunder",
}

// 5e-pure damage tiers. The value is the multiplier applied to damage of the
// listed types (a group not listed is neutral, i.e. 1).
export enum DamageModifierType {
	Immunity = 0,
	Resistance = 0.5,
	Vulnerable = 2,
}

export interface DamageModifier {
	type: DamageModifierType;
	damages: DamageType[];
}

export interface Damage {
	dice_roll: DiceRollInfos;
	damage_type: DamageType;
	damage_bonus?: number;
}

export interface DiceRollInfos {
	die: DiceType;
	num_die: number;
}

export enum AttackType {
	Melee = "Melee",
	Throw = "throw",
	Spell = "spell",
}

export interface Attack {
	id?: string;
	name: string;
	damages: Damage[];
	type: AttackType;
	/** Attack-roll bonus added to the d20 (the `+5` of `+5 (2d8+3)`). */
	to_hit?: number;
}

/**
 * A cantrip attack spell (`AttackType.Spell`). The class list gates who may
 * cast it; the backend resolves `damage_type` against the target's
 * `damage_modifiers` into an on-chain damage multiplier.
 */
export interface Spell {
	id: string;
	name: string;
	/** Caster classes that know this cantrip. */
	classes: CharacterClassValue[];
	damage_type: DamageType;
	/** Base damage at level 1; cantrips scale with character level. */
	dice_roll: DiceRollInfos;
}

// Character types
export interface CharacterStats {
	strength: number;
	dexterity: number;
	constitution: number;
	intelligence: number;
	wisdom: number;
	charisma: number;
	health?: number;
	hit_points?: number;
}

export const RULE_27_STATS = 27;
export const MIN_CHARACTER_STAT_VALUE = 8;
export const MAX_CHARACTER_STAT_VALUE = 15;

export function statsValue27RuleCost(stat_value: number): number {
	switch (stat_value) {
		case 8:
			return 0;
		case 9:
			return 1;
		case 10:
			return 2;
		case 11:
			return 3;
		case 12:
			return 4;
		case 13:
			return 5;
		case 14:
			return 7;
		case 15:
			return 9;
		// Should fail anyway, starting values should only be then ones set above
		default:
			return RULE_27_STATS;
	}
}

export const STARTING_STATS_VALUES = [8, 9, 10, 11, 12, 13, 14, 15];

export function areStatsRespecting27Rule(stats: CharacterStats): boolean {
	const sum =
		statsValue27RuleCost(stats.strength) +
		statsValue27RuleCost(stats.dexterity) +
		statsValue27RuleCost(stats.constitution) +
		statsValue27RuleCost(stats.intelligence) +
		statsValue27RuleCost(stats.wisdom) +
		statsValue27RuleCost(stats.charisma);

	return sum === RULE_27_STATS;
}

export enum CharacterRace {
	Human = "human",
	Elf = "elf",
	Dwarf = "dwarf",
	Halfling = "halfling",
	Tiefling = "tiefling",
	Githyanki = "githyanki",
	Orc = "orc",
	Dragonborn = "dragonborn",
}

export type CharacterRaceValue = `${CharacterRace}`;

export enum CharacterClass {
	Warrior = "warrior",
	Thief = "thief",
	Barbarian = "barbarian",
	Monk = "monk",
	Wizard = "wizard",
	Sorcerer = "sorcerer",
	Druid = "druid",
}

export type CharacterClassValue = `${CharacterClass}`;

export interface Character {
	id?: string; // Account PubKey
	name: string;
	character_class: CharacterClassValue;
	race: CharacterRaceValue;
	stats: CharacterStats;
	level?: number;
	experience?: number;
}

export interface MonsterStats extends CharacterStats {
	hit_points: number;
	armor_class: number;
}

export interface MoneyCount {
	PP: number;
	GP: number;
	EP: number;
	SP: number;
	CP: number;
}

export interface ItemLoot {
	item_id: string;
	loot_chance: number; // 0..1
}

export interface MonsterLoot {
	xp: number;
	items?: ItemLoot[];
	money?: MoneyCount;
}

export interface Monster {
	id?: string;
	name: string;
	monster_stats: MonsterStats;
	loot: MonsterLoot;
	attacks: Attack[];
	damage_modifiers: DamageModifier[];
}

// Adventure types
export interface Adventure {
	id: string;
	title: string;
	description: string;
	image?: string;
	level: number;
	first_step_id: string;
	/** XP granted when the adventure is resolved (claimed). */
	reward: { xp: number };
}

export type AdventureCheckpointStatus = "Active" | "Completed" | "Claimed";

export interface AdventureCheckpoint {
	wallet_pubkey: string;
	character_id: string;
	adventure_id: string;
	current_step_id: string;
	adventure_seed_hash: string;
	seed_salt_hash: string;
	adventure_path_hash: string;
	adventure_version_hash: string;
	save_revision: number;
	status: AdventureCheckpointStatus;
	started_at: string;
	updated_at: string;
	completed_at: string | null;
	claimed_at: string | null;
	claim_tx_sig: string | null;
}

export interface AdventureCheckpointIdentity {
	wallet_pubkey: string;
	character_id: string;
}

export interface StartAdventureCheckpointInput
	extends AdventureCheckpointIdentity {
	restart?: boolean;
}

export interface SaveAdventureCheckpointInput
	extends AdventureCheckpointIdentity {
	current_step_id: string;
}

export type CompleteAdventureCheckpointInput = AdventureCheckpointIdentity;

export type ResetAdventureCheckpointInput = AdventureCheckpointIdentity;

export interface AdventureCheckpointResponse {
	checkpoint: AdventureCheckpoint;
	currentStep: AdventureStep;
	compatible: true;
}

export interface IncompatibleAdventureCheckpointResponse {
	checkpoint: AdventureCheckpoint;
	currentStep: null;
	compatible: false;
	reason: "AdventureVersionChanged" | "StepNotFound";
}

export type CurrentAdventureCheckpointResponse =
	| AdventureCheckpointResponse
	| IncompatibleAdventureCheckpointResponse;

export interface DiceRollParams {
	sides: number;
	rolls: number;
	success_floor: number;
	bonus?: number;
}

// Game types

/*
 * @description: GameAction represents the possibilities
 * for a given adventure step
 * @attribute: requirements is here, it represents the static
 * conditions to perform the given action (character stats or items)
 * @attribute: if dice_roll_params is here, the player will need to perform
 * a dice roll and if the result is enough, the action will be a success. If not,
 * the action is a failure. In the future, a failure shoumld imply a malus (health points or else)
 */
export interface GameAction {
	id: string;
	title: string;
	description: string;
	success_next_step_id?: string;
	failure_next_step_id?: string;
	default_next_step_id?: string;
	/** XP granted when this action succeeds (once per run). */
	xp?: number;
	// Must stay quite open
	requirements?: {
		stats?: Partial<CharacterStats>;
		class?: CharacterClass;
		items?: string[];
	};
	dice_roll_params?: DiceRollParams;
}

export interface AdventureStep {
	id: string;
	adventureId: string;
	title: string;
	description: string;
	image?: string;
	actions: GameAction[];
	is_win_step?: boolean;
	is_death_step?: boolean;
	/** XP granted the first time the player arrives here. */
	xp?: number;
	/** Present when the step is a fight; `monster_id` is a monster nano uid. */
	combat?: { monster_id: string };
}

export interface DiceResult {
	raw_result: number;
	bonus: number;
	success: boolean;
	critical_success: boolean;
	critical_failure: boolean;
}

// Combat types
export interface CombatMonsterPreview {
	id: string;
	name: string;
	ac: number;
	hit_points: number;
	attacks: Attack[];
	loot: MonsterLoot;
}

export interface PlayerAttackDamage {
	die: DiceType;
	num_die: number;
	damage_bonus?: number;
	/** Present for spells; used to label the elemental type in the UI. */
	damage_type?: DamageType;
}

export interface PlayerAttackOption {
	id: string;
	label: string;
	type: AttackType;
	/** Attack bonus; the UI shows `d20 + to_hit` against the target AC. */
	to_hit: number;
	damages: PlayerAttackDamage[];
}

export interface EncounterResponse {
	encounter_id: string;
	nonce: string;
	expiry: number;
	/** Base64 signed `EncounterTicket`. */
	ticket: string;
	/** Base64 attester signature. */
	signature: string;
	playerAttacks: PlayerAttackOption[];
	monster: CombatMonsterPreview;
}

export interface RoundPayloadResponse {
	round: number;
	expiry: number;
	/** Base64 signed `RoundPayload`. */
	payload: string;
	/** Base64 attester signature. */
	signature: string;
}

// Adventure resolution (claim) types
export type AdventureEventKind =
	| "ActionSuccess"
	| "StepArrival"
	| "CombatVictory"
	| "AdventureCompleted";

export interface AdventureXpBreakdownEntry {
	kind: AdventureEventKind;
	ref: string;
	xp: number;
}

export interface AdventureResolutionPreview {
	eligible: boolean;
	/** Set when `eligible` is false. */
	reason?: string;
	status: AdventureCheckpointStatus;
	accrued_xp: number;
	breakdown: AdventureXpBreakdownEntry[];
	/** True when the claim would cross an ability-score-improvement level. */
	asi_pending: boolean;
	character: {
		level: number;
		experience: number;
		health: number;
		hit_points: number;
	};
	projected: {
		level: number;
		experience: number;
		levels_gained: number;
		/** HP after the claim (full heal if any level was gained). */
		health: number;
		hit_points: number;
	};
}

export interface SignedCompletionTicketResponse {
	/** Base64 signed `CompletionTicket`. */
	ticket: string;
	/** Base64 attester signature. */
	signature: string;
	preview: AdventureResolutionPreview;
}

export interface ConfirmAdventureResolutionInput
	extends AdventureCheckpointIdentity {
	tx_signature: string;
}
