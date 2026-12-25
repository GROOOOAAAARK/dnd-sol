import type { Monster } from "@/models/types";

/**
 * Canonical on-chain message shapes. These mirror the Rust structs in
 * `programs/dnd_sol/src/attestation.rs` + `combat.rs` byte-for-byte; see
 * `encode.ts`.
 */

export const TICKET_VERSION = 1;

/** Nano default length; the session stores the id as a fixed-size array. */
export const MONSTER_ID_LEN = 21;

/** Must match the Rust `validate_limits` caps. */
export const MAX_DAMAGE_GROUPS = 4;
export const MAX_DICE_PER_GROUP = 12;
/** Highest resolved damage multiplier (percent): `200` = vulnerable. */
export const MAX_DAMAGE_MULTIPLIER = 200;

/**
 * Mirrors Rust `DamageRoll`. `damage_type` is intentionally absent on-chain;
 * `damage_multiplier` is the resolved elemental effect in percent (`0` immune,
 * `50` resistant, `100` neutral, `200` vulnerable).
 */
export type DamageRoll = {
	die: number;
	num_die: number;
	damage_bonus: number;
	damage_multiplier: number;
};

/**
 * Mirrors Rust `Attack`. `to_hit` is `Option<i8>` on-chain: omitted encodes as
 * `None` (treated as +0).
 */
export type AttackProfile = {
	to_hit?: number;
	damages: DamageRoll[];
};

export type EncounterTicketInput = {
	/** 32-byte pubkey, base58 string or raw bytes. */
	character: Uint8Array | string;
	encounterId: bigint;
	/** Monster nano uid (<= 21 chars). */
	monsterId: string;
	ac: number;
	hitPoints: number;
	nonce: bigint;
	/** Unix seconds. */
	expiry: bigint;
};

export type RoundPayloadInput = {
	character: Uint8Array | string;
	encounterId: bigint;
	round: number;
	player: AttackProfile;
	monster: AttackProfile;
	/** Unix seconds. */
	expiry: bigint;
};

export type EncounterTicketBuild = {
	character: string;
	monster: Monster;
	monsterId: string;
	encounterId: bigint;
	nonce: bigint;
	expiry: bigint;
};

export type SignedEncounterTicket = {
	ticketBytes: Uint8Array;
	signature: Uint8Array;
};

export type RoundPayloadBuild = {
	character: string;
	encounterId: bigint;
	round: number;
	player: AttackProfile;
	monster: AttackProfile;
	expiry: bigint;
};

export type SignedRoundPayload = {
	payloadBytes: Uint8Array;
	signature: Uint8Array;
};

export type CompletionTicketBuild = {
	character: string;
	adventureId: string;
	revision: bigint;
	xpDelta: number;
	finalHp: number;
	asi: AsiChoice[];
	inventoryDelta: InventoryDelta[];
	nonce: bigint;
	expiry: bigint;
};

export type SignedCompletionTicket = {
	ticketBytes: Uint8Array;
	signature: Uint8Array;
};

/** Ability Score Improvement slots carried by a `CompletionTicket`. */
export const ASI_LEVELS = [4, 8, 12, 16, 19] as const;
export const ASI_CHOICES_PER_LEVEL = 2;
export const ASI_SLOTS = ASI_LEVELS.length * ASI_CHOICES_PER_LEVEL;

/** Mirrors the Rust `AbilityIndex` enum (encoded as its `u8` variant). */
export const AbilityIndex = {
	Strength: 0,
	Dexterity: 1,
	Constitution: 2,
	Intelligence: 3,
	Wisdom: 4,
	Charisma: 5,
} as const;

export type AbilityIndexValue =
	(typeof AbilityIndex)[keyof typeof AbilityIndex];

/** One ASI slot: `+amount` to `ability` (`amount` 1 or 2, 0 = unused). */
export type AsiChoice = {
	ability: number;
	amount: number;
};

/** Mirrors Rust `InventoryDelta`; unused until the inventory subject lands. */
export type InventoryDelta = {
	item_id: number;
	quantity_delta: number;
};

export type CompletionTicketInput = {
	/** 32-byte pubkey, base58 string or raw bytes. */
	character: Uint8Array | string;
	/** Adventure id (UTF-8, zero-padded to 32 bytes on the wire). */
	adventureId: string;
	revision: bigint;
	xpDelta: number;
	finalHp: number;
	/** Padded to `ASI_SLOTS` by the encoder. */
	asi: AsiChoice[];
	inventoryDelta: InventoryDelta[];
	nonce: bigint;
	/** Unix seconds. */
	expiry: bigint;
};
