/**
 * One-time program setup for the cluster in `SOLANA_RPC_URL`.
 *
 * Creates the config PDA and sets the attester. Both instructions are gated on
 * the program's live upgrade authority, so the wallet running this script must
 * be the program owner (the wallet that deployed it). Idempotent: whichever
 * step is already done is skipped.
 *
 * Usage:
 *   bun scripts/init-config.ts
 *
 * The attester key only signs tickets; it never owns the program. Rotate it
 * later with `set_attester` from the same upgrade authority.
 */

import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { AnchorProvider, Program, Wallet } from "@coral-xyz/anchor";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";

import {
	attesterPublicKey,
	getAttesterSecretKey,
} from "@/server/attestation/sign";

const rpcUrl = process.env.SOLANA_RPC_URL ?? "http://localhost:8899";
const walletPath =
	process.env.ANCHOR_WALLET ?? join(homedir(), ".config", "solana", "id.json");

const authority = Keypair.fromSecretKey(
	Uint8Array.from(JSON.parse(readFileSync(walletPath, "utf8"))),
);
const connection = new Connection(rpcUrl, "confirmed");
const provider = new AnchorProvider(connection, new Wallet(authority), {
	commitment: "confirmed",
});
const program: Program = new Program(
	JSON.parse(
		readFileSync(new URL("../src/idl/dnd_sol.json", import.meta.url), "utf8"),
	),
	provider,
);

const BPF_LOADER_UPGRADEABLE = new PublicKey(
	"BPFLoaderUpgradeab1e11111111111111111111111",
);

const configPda = PublicKey.findProgramAddressSync(
	[Buffer.from("config")],
	program.programId,
)[0];
const programDataPda = PublicKey.findProgramAddressSync(
	[program.programId.toBuffer()],
	BPF_LOADER_UPGRADEABLE,
)[0];

const attester = attesterPublicKey(getAttesterSecretKey());

const programData = await connection.getAccountInfo(programDataPda);
if (!programData) {
	throw new Error(
		`ProgramData not found at ${programDataPda.toBase58()}; deploy the program first.`,
	);
}
if (programData.data.readUInt32LE(0) !== 3) {
	throw new Error(
		`${programDataPda.toBase58()} is not a ProgramData account; redeploy the program.`,
	);
}
const upgradeAuthority =
	programData.data[12] === 1
		? new PublicKey(programData.data.subarray(13, 45))
		: null;
if (!upgradeAuthority || !upgradeAuthority.equals(authority.publicKey)) {
	throw new Error(
		`Wallet ${authority.publicKey.toBase58()} is not the program upgrade authority (${
			upgradeAuthority?.toBase58() ?? "none"
		}).`,
	);
}

const info = await connection.getAccountInfo(configPda);
if (!info) {
	console.log(`config PDA missing at ${configPda.toBase58()}; initializing…`);
	await program.methods
		.initialize()
		.accounts({
			payer: authority.publicKey,
			programData: programDataPda,
		})
		.rpc();
	console.log("initialized. authority =", authority.publicKey.toBase58());
} else {
	console.log("config PDA already initialized:", configPda.toBase58());
}

const config = await program.account.programConfig.fetch(configPda);
const current = Uint8Array.from(config.attester as ArrayLike<number>);
const matches =
	current.length === attester.length &&
	current.every((byte, index) => byte === attester[index]);

if (matches) {
	console.log("attester already up to date.");
} else {
	console.log("setting attester…");
	await program.methods
		.setAttester(Array.from(attester))
		.accounts({
			payer: authority.publicKey,
			programData: programDataPda,
		})
		.rpc();
	console.log("attester set.");
}

console.log("authority:", authority.publicKey.toBase58());
console.log("attester :", Buffer.from(attester).toString("hex"));
