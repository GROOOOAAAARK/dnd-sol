/**
 * Prints the attester public key to configure on-chain via `set_attester`.
 * Run with `bun scripts/attester-pubkey.ts`.
 */
import {
	attesterPublicKey,
	getAttesterSecretKey,
} from "@/server/attestation/sign";

const publicKey = attesterPublicKey(getAttesterSecretKey());
const hex = Array.from(publicKey)
	.map((byte) => byte.toString(16).padStart(2, "0"))
	.join("");
const rustArray = `[${Array.from(publicKey).join(", ")}]`;

console.log("attester pubkey (hex):", hex);
console.log("set_attester arg:", rustArray);
