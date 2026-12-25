import { BorshAccountsCoder } from "@coral-xyz/anchor";
import { Connection, PublicKey } from "@solana/web3.js";

import { localnet } from "@/config/chains";
import DndSolIDL from "@/idl/dnd_sol.json";

export type OnChainCompletionRecord = {
	revision: bigint;
	lastNonce: bigint;
};

const coder = new BorshAccountsCoder(DndSolIDL as never);

function rpcUrl(): string {
	return process.env.SOLANA_RPC_URL ?? localnet;
}

function programId(): PublicKey {
	const address =
		process.env.NEXT_PUBLIC_DND_PROGRAM_ADDRESS ??
		(DndSolIDL as { address: string }).address;

	return new PublicKey(address);
}

/**
 * Reads the `CompletionRecord` PDA for a `(character, adventure)` pair, or null
 * when the pair has never been claimed. Used to pick the next ticket revision.
 */
export async function getCompletionRecord(
	characterPubkey: string,
	adventureIdBytes: Uint8Array
): Promise<OnChainCompletionRecord | null> {
	const [pda] = PublicKey.findProgramAddressSync(
		[
			Buffer.from("completion"),
			new PublicKey(characterPubkey).toBuffer(),
			Buffer.from(adventureIdBytes),
		],
		programId()
	);

	const connection = new Connection(rpcUrl(), "confirmed");
	const accountInfo = await connection.getAccountInfo(pda, "confirmed");

	if (!accountInfo) {
		return null;
	}

	const decoded = coder.decode("CompletionRecord", accountInfo.data);

	return {
		revision: BigInt(decoded.revision.toString()),
		lastNonce: BigInt(decoded.last_nonce.toString()),
	};
}
