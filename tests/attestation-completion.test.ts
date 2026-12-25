import { expect } from "chai";

import { encodeCompletionTicket } from "../src/server/attestation/encode";
import { ticketDigest } from "../src/server/attestation/sign";
import fixture from "./fixtures/completion-ticket-golden.json";

function hexToBytes(hex: string): Uint8Array {
	const normalized = hex.startsWith("0x") ? hex.slice(2) : hex;
	return Uint8Array.from(
		normalized.match(/.{2}/g)!.map((pair) => parseInt(pair, 16))
	);
}

function toHex(bytes: Uint8Array): string {
	return Array.from(bytes)
		.map((byte) => byte.toString(16).padStart(2, "0"))
		.join("");
}

describe("completion ticket encoding", () => {
	it("matches the shared golden vector (bytes + keccak digest)", () => {
		const ticket = fixture.completionTicket;

		const bytes = encodeCompletionTicket({
			character: hexToBytes(ticket.character),
			adventureId: ticket.adventureId,
			revision: BigInt(ticket.revision),
			xpDelta: ticket.xpDelta,
			finalHp: ticket.finalHp,
			asi: ticket.asi,
			inventoryDelta: ticket.inventoryDelta,
			nonce: BigInt(ticket.nonce),
			expiry: BigInt(ticket.expiry_hex),
		});

		expect(toHex(bytes)).to.equal(ticket.bytes);
		expect(toHex(ticketDigest(bytes))).to.equal(ticket.digest);
	});
});
