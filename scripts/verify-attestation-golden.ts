/**
 * Golden-vector self-check: the TS encoders must produce the exact bytes and
 * keccak digests the Rust program does for the same messages. Run with
 * `bun scripts/verify-attestation-golden.ts`.
 */

import {
	encodeCompletionTicket,
	encodeEncounterTicket,
	encodeRoundPayload,
} from "@/server/attestation/encode";
import { ticketDigest } from "@/server/attestation/sign";
import completionFixture from "../tests/fixtures/completion-ticket-golden.json";
import fixture from "../tests/fixtures/encounter-ticket-golden.json";

function hexToBytes(hex: string): Uint8Array {
	const normalized = hex.startsWith("0x") ? hex.slice(2) : hex;
	return Uint8Array.from(
		normalized.match(/.{2}/g)!.map((pair) => parseInt(pair, 16)),
	);
}

function toHex(bytes: Uint8Array): string {
	return Array.from(bytes)
		.map((byte) => byte.toString(16).padStart(2, "0"))
		.join("");
}

function check(
	label: string,
	bytes: Uint8Array,
	expected: { bytes: string; digest: string },
) {
	const bytesHex = toHex(bytes);
	const digestHex = toHex(ticketDigest(bytes));

	if (bytesHex !== expected.bytes) {
		console.error(`${label} bytes mismatch`);
		console.error("  expected", expected.bytes);
		console.error("  actual  ", bytesHex);
		process.exit(1);
	}

	if (digestHex !== expected.digest) {
		console.error(`${label} digest mismatch`);
		console.error("  expected", expected.digest);
		console.error("  actual  ", digestHex);
		process.exit(1);
	}
}

const encounter = fixture.encounterTicket;
check(
	"encounterTicket",
	encodeEncounterTicket({
		character: hexToBytes(encounter.character),
		encounterId: BigInt(encounter.encounterId),
		monsterId: encounter.monsterId,
		ac: encounter.ac,
		hitPoints: encounter.hitPoints,
		nonce: BigInt(encounter.nonce),
		expiry: BigInt(encounter.expiry_hex),
	}),
	encounter,
);

const round = fixture.roundPayload;
check(
	"roundPayload",
	encodeRoundPayload({
		character: hexToBytes(round.character),
		encounterId: BigInt(round.encounterId),
		round: round.round,
		player: round.player,
		monster: round.monster,
		expiry: BigInt(round.expiry_hex),
	}),
	round,
);

const completion = completionFixture.completionTicket;
check(
	"completionTicket",
	encodeCompletionTicket({
		character: hexToBytes(completion.character),
		adventureId: completion.adventureId,
		revision: BigInt(completion.revision),
		xpDelta: completion.xpDelta,
		finalHp: completion.finalHp,
		asi: completion.asi,
		inventoryDelta: completion.inventoryDelta,
		nonce: BigInt(completion.nonce),
		expiry: BigInt(completion.expiry_hex),
	}),
	completion,
);

console.log("attestation golden vectors OK");
