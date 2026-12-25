"use client";

import {
	BorshAccountsCoder,
	BorshCoder,
	Program,
	utils,
} from "@coral-xyz/anchor";
import { useAnchorWallet, useConnection } from "@solana/wallet-adapter-react";
import {
	PublicKey,
	SYSVAR_SLOT_HASHES_PUBKEY,
	SystemProgram,
	Transaction,
} from "@solana/web3.js";
import * as switchboard from "@switchboard-xyz/on-demand";
import bs58 from "bs58";
import { useMemo } from "react";
import { useAnchorProvider } from "@/hooks/useAnchorProvider";
import DiceRollIDL from "@/idl/dice_rolling.json";
import DndSolIDL from "@/idl/dnd_sol.json";
import {
	type AnchorCombatRoundResult,
	type AnchorCombatSession,
	type AnchorDiceResult,
	type AnchorDiceRollingState,
	anchorCombatRoundResultToModel,
	anchorCombatSessionToModel,
	anchorDiceResultToModel,
	anchorDiceRollingStateToDiceResult,
	type CombatRoundResult,
	type CombatSession,
	type RpcTransactionMetaWithReturn,
} from "@/models/solana_types";
import type {
	Character,
	CharacterClassValue,
	CharacterRaceValue,
	DiceResult,
} from "@/models/types";
import { useCharacterStore } from "@/stores/selectedCharacter.store";

const randomnessStorageKey = (characterId: string) =>
	`dnd-randomness:${characterId}`;
const REVEAL_RETRY_BACKOFF_MS = 1500;
const TX_RETURN_FETCH_ATTEMPTS = 5;
const TX_RETURN_FETCH_BACKOFF_MS = 300;
const LOCALNET_RANDOMNESS_PLACEHOLDER = "localnet-mock";
const isLocalnet = process.env.NEXT_PUBLIC_SOLANA_CLUSTER === "localnet";
const dndTypesCoder = new BorshCoder(DndSolIDL as any).types;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const assertValidDiceResult = (result: DiceResult, diceSize: number): void => {
	if (result.raw_result < 1 || result.raw_result > diceSize) {
		throw new Error(
			`Reveal returned invalid raw_result: ${result.raw_result} (expected 1..${diceSize})`,
		);
	}
};

export function useSolanaService() {
	const { connection } = useConnection();
	const wallet = useAnchorWallet();
	const provider = useAnchorProvider();
	const { selectedCharacter } = useCharacterStore();
	const dndSolProgramId = new PublicKey(
		process.env.NEXT_PUBLIC_DND_PROGRAM_ADDRESS!,
	);
	const diceRollingProgramId = new PublicKey(
		process.env.NEXT_PUBLIC_DICE_ROLLING_PROGRAM_ADDRESS!,
	);

	const program = useMemo(() => {
		if (!provider) return null;
		return new Program(DndSolIDL as any, provider);
	}, [provider]);

	const diceRollProgram = useMemo(() => {
		if (!provider) return null;
		return new Program(DiceRollIDL as any, provider);
	}, [provider]);

	const getDiceRollingStatePda = () => {
		if (!wallet) {
			throw new Error("Wallet not connected");
		}
		return PublicKey.findProgramAddressSync(
			[Buffer.from("dice_rolling"), wallet.publicKey.toBuffer()],
			diceRollingProgramId,
		)[0];
	};

	const ensureDiceRollingState = async () => {
		if (!wallet || !diceRollProgram) {
			throw new Error("Wallet not connected");
		}

		const diceRollingStatePda = getDiceRollingStatePda();
		const existing = await connection.getAccountInfo(diceRollingStatePda);
		if (existing) {
			return diceRollingStatePda;
		}

		await diceRollProgram.methods
			.initialize()
			.accounts({
				diceRolling: diceRollingStatePda,
				user: wallet.publicKey,
				systemProgram: SystemProgram.programId,
			})
			.rpc();

		return diceRollingStatePda;
	};

	const getSwitchboardContext = async () => {
		if (!provider) {
			throw new Error("Wallet not connected");
		}

		let switchboardProgramId: PublicKey;
		let queue: PublicKey;
		let randomnessGatewayUrl: string | undefined;

		switchboardProgramId = process.env.NEXT_PUBLIC_SWITCHBOARD_PROGRAM_ADDRESS
			? new PublicKey(process.env.NEXT_PUBLIC_SWITCHBOARD_PROGRAM_ADDRESS)
			: await switchboard.getProgramId(connection);
		queue = process.env.NEXT_PUBLIC_SWITCHBOARD_QUEUE_ADDRESS
			? new PublicKey(process.env.NEXT_PUBLIC_SWITCHBOARD_QUEUE_ADDRESS)
			: switchboard.ON_DEMAND_DEVNET_QUEUE;
		randomnessGatewayUrl = process.env.NEXT_PUBLIC_SWITCHBOARD_CROSSBAR_URL;

		const switchboardProgram =
			await switchboard.AnchorUtils.loadProgramFromProvider(
				provider,
				switchboardProgramId,
			);

		return {
			Randomness: switchboard.Randomness,
			queue,
			switchboardProgram,
			randomnessGatewayUrl,
		};
	};

	const buildRevealRandomnessIx = async (
		randomness: switchboard.Randomness,
		payer: PublicKey,
		randomnessGatewayUrl?: string,
	) => {
		if (!randomnessGatewayUrl) {
			return randomness.revealIx(payer);
		}

		const data = await randomness.loadData();
		const gateway = new switchboard.Gateway(randomnessGatewayUrl);
		const gatewayRevealResponse = await gateway.fetchRandomnessReveal({
			randomnessAccount: randomness.pubkey,
			slothash: bs58.encode(data.seedSlothash),
			slot: data.seedSlot.toNumber(),
			rpc: connection.rpcEndpoint,
		});
		const stats = PublicKey.findProgramAddressSync(
			[Buffer.from("OracleRandomnessStats"), data.oracle.toBuffer()],
			randomness.program.programId,
		)[0];

		return randomness.program.instruction.randomnessReveal(
			{
				signature: Buffer.from(gatewayRevealResponse.signature, "base64"),
				recoveryId: gatewayRevealResponse.recovery_id,
				value: gatewayRevealResponse.value,
			},
			{
				accounts: {
					randomness: randomness.pubkey,
					oracle: data.oracle,
					queue: data.queue,
					stats,
					authority: data.authority,
					payer,
					recentSlothashes: switchboard.SPL_SYSVAR_SLOT_HASHES_ID,
					systemProgram: SystemProgram.programId,
					rewardEscrow: switchboard.getAssociatedTokenAddressSync(
						switchboard.SOL_NATIVE_MINT,
						randomness.pubkey,
					),
					tokenProgram: switchboard.SPL_TOKEN_PROGRAM_ID,
					associatedTokenProgram:
						switchboard.SPL_ASSOCIATED_TOKEN_ACCOUNT_PROGRAM_ID,
					wrappedSolMint: switchboard.SOL_NATIVE_MINT,
					programState: switchboard.State.keyFromSeed(randomness.program),
				},
			},
		);
	};

	const persistRandomnessAccount = (
		characterId: string,
		randomnessAccount: string,
	) => {
		sessionStorage.setItem(
			randomnessStorageKey(characterId),
			randomnessAccount,
		);
	};

	const readRandomnessAccount = (characterId: string): string | null => {
		return sessionStorage.getItem(randomnessStorageKey(characterId));
	};

	const clearRandomnessAccount = (characterId: string) => {
		sessionStorage.removeItem(randomnessStorageKey(characterId));
	};

	const createCharacter = async (character: Character): Promise<void> => {
		if (!wallet || !program) {
			throw new Error("Wallet not connected");
		}

		const [characterAccountPda] = PublicKey.findProgramAddressSync(
			[
				Buffer.from("character"),
				wallet.publicKey.toBuffer(),
				Buffer.from(character.name),
			],
			dndSolProgramId,
		);

		await program.methods
			.createCharacter(
				character.name,
				character.character_class,
				character.race,
				character.stats.strength,
				character.stats.dexterity,
				character.stats.constitution,
				character.stats.intelligence,
				character.stats.wisdom,
				character.stats.charisma,
			)
			.accounts({
				player: wallet.publicKey,
				character: characterAccountPda,
				systemProgram: SystemProgram.programId,
			})
			.rpc();
	};

	const getCharacters = async (): Promise<Character[]> => {
		if (!wallet || !program) {
			throw new Error("Wallet not connected");
		}

		const coder = new BorshAccountsCoder(DndSolIDL as any);
		const accountsResponse = await connection.getProgramAccounts(
			dndSolProgramId,
			{
				commitment: "confirmed",
			},
		);

		const decodedCharacters = accountsResponse.map((accountInfo) => {
			try {
				const decoded = coder.decode(
					"CharacterAccount",
					accountInfo.account.data,
				);
				const player = decoded.player.toBase58();

				if (player !== wallet.publicKey.toBase58()) {
					return null;
				}

				const getEnumVariant = <T extends string>(enumObj: unknown): T => {
					if (typeof enumObj === "string") return enumObj as T;
					if (typeof enumObj === "object" && enumObj !== null) {
						const keys = Object.keys(enumObj);
						return (keys[0] ?? "") as T;
					}
					return String(enumObj) as T;
				};

				const character: Character = {
					id: accountInfo.pubkey.toString(),
					name: String(decoded.character.attributes.name),
					race: getEnumVariant<CharacterRaceValue>(
						decoded.character.attributes.race,
					),
					character_class: getEnumVariant<CharacterClassValue>(
						decoded.character.attributes.class,
					),
					level: Number(decoded.character.attributes.level),
					experience: Number(decoded.character.attributes.experience),
					stats: {
						strength: Number(decoded.character.stats.strength),
						dexterity: Number(decoded.character.stats.dexterity),
						constitution: Number(decoded.character.stats.constitution),
						intelligence: Number(decoded.character.stats.intelligence),
						wisdom: Number(decoded.character.stats.wisdom),
						charisma: Number(decoded.character.stats.charisma),
						health: Number(decoded.character.stats.health),
						hit_points: Number(decoded.character.stats.hit_points),
					},
				};

				return character;
			} catch (decodeError) {
				console.error("Failed to decode account:", decodeError);
				return null;
			}
		});

		return decodedCharacters.filter(
			(character): character is Character => character !== null,
		);
	};

	const doAction = async (
		diceSize: number,
		successFloor: number,
		bonus: number,
	): Promise<void> => {
		if (!wallet || !program || !provider) {
			throw new Error("Wallet not connected");
		}
		if (!selectedCharacter?.id) {
			throw new Error("No selected character");
		}

		const diceRollingStatePda = await ensureDiceRollingState();

		if (isLocalnet) {
			const actionIx = await program.methods
				.doAction(diceSize, successFloor, bonus)
				.accounts({
					player: wallet.publicKey,
					character: new PublicKey(selectedCharacter.id),
					diceRollingState: diceRollingStatePda,
					randomnessAccountData: SYSVAR_SLOT_HASHES_PUBKEY,
					diceRollingProgram: diceRollingProgramId,
				})
				.instruction();

			await provider.sendAndConfirm(new Transaction().add(actionIx), []);
			persistRandomnessAccount(
				selectedCharacter.id,
				LOCALNET_RANDOMNESS_PLACEHOLDER,
			);
			return;
		}

		const { Randomness, queue, switchboardProgram } =
			await getSwitchboardContext();
		const [randomness, randomnessKeypair, randomnessIxs] =
			await Randomness.createAndCommitIxs(
				switchboardProgram,
				queue,
				wallet.publicKey,
			);

		const actionIx = await program.methods
			.doAction(diceSize, successFloor, bonus)
			.accounts({
				player: wallet.publicKey,
				character: new PublicKey(selectedCharacter.id),
				diceRollingState: diceRollingStatePda,
				randomnessAccountData: randomness.pubkey,
				diceRollingProgram: diceRollingProgramId,
			})
			.instruction();

		await provider.sendAndConfirm(
			new Transaction().add(...randomnessIxs, actionIx),
			[randomnessKeypair],
		);

		persistRandomnessAccount(
			selectedCharacter.id,
			randomness.pubkey.toBase58(),
		);
	};

	const parseReturnFromTx = async <T>(
		signature: string,
		typeName: string,
	): Promise<T> => {
		const expectedProgramId = dndSolProgramId.toBase58();
		let lastError: Error | undefined;

		for (let attempt = 1; attempt <= TX_RETURN_FETCH_ATTEMPTS; attempt++) {
			const tx = await connection.getTransaction(signature, {
				commitment: "confirmed",
				maxSupportedTransactionVersion: 0,
			});

			if (tx?.meta?.err) {
				throw new Error(
					`Reveal transaction failed: ${JSON.stringify(tx.meta.err)}`,
				);
			}

			const returnData = (
				tx?.meta as RpcTransactionMetaWithReturn | null | undefined
			)?.returnData;
			if (returnData && returnData.programId === expectedProgramId) {
				const [payload] = returnData.data;
				const bytes = utils.bytes.base64.decode(payload);
				return dndTypesCoder.decode(typeName, bytes) as T;
			}

			// Fallback for RPCs that omit `meta.returnData` but keep the program
			// return in the logs: "Program return: <programId> <base64>".
			const returnPrefix = `Program return: ${expectedProgramId} `;
			const returnLog = (
				tx?.meta as RpcTransactionMetaWithReturn | null | undefined
			)?.logMessages?.find((line) => line.startsWith(returnPrefix));
			if (returnLog) {
				const payload = returnLog.slice(returnPrefix.length).trim();
				const bytes = utils.bytes.base64.decode(payload);
				return dndTypesCoder.decode(typeName, bytes) as T;
			}

			lastError = new Error("Reveal transaction return data not found");
			await sleep(TX_RETURN_FETCH_BACKOFF_MS);
		}

		throw lastError ?? new Error("Reveal transaction return data not found");
	};

	const parseRevealReturnFromTx = (signature: string) =>
		parseReturnFromTx<AnchorDiceResult>(signature, "DiceResult");

	const revealAccounts = (
		characterPk: PublicKey,
		diceRollingStatePda: PublicKey,
		randomnessAccountData: PublicKey,
	) => ({
		character: characterPk,
		player: wallet!.publicKey,
		diceRollingState: diceRollingStatePda,
		randomnessAccountData,
		diceRollingProgram: diceRollingProgramId,
	});

	const logDiceRollingStateDebug = async (
		diceRollingStatePda: PublicKey,
		instructionResult: DiceResult,
	) => {
		if (process.env.NODE_ENV === "production") {
			return;
		}

		const diceAccountInfo = await connection.getAccountInfo(
			diceRollingStatePda,
			"confirmed",
		);
		if (!diceAccountInfo) {
			console.debug("[dice] PDA not found for debug decode after reveal");
			return;
		}

		const pdaResult = decodeDiceRollingState(diceAccountInfo.data);
		console.debug("[dice] reveal instruction result:", instructionResult);
		console.debug("[dice] PDA decoded state:", pdaResult);
	};

	const revealActionResult = async (diceSize: number): Promise<DiceResult> => {
		if (!wallet || !program || !diceRollProgram || !provider) {
			throw new Error("Wallet not connected");
		}
		if (!selectedCharacter?.id) {
			throw new Error("No selected character");
		}

		const randomnessAccount = readRandomnessAccount(selectedCharacter.id);
		if (!randomnessAccount) {
			throw new Error("No pending randomness account for selected character");
		}

		const diceRollingStatePda = getDiceRollingStatePda();
		const characterPk = new PublicKey(selectedCharacter.id);

		if (isLocalnet) {
			const signature = await program.methods
				.revealActionResult()
				.accounts(
					revealAccounts(
						characterPk,
						diceRollingStatePda,
						SYSVAR_SLOT_HASHES_PUBKEY,
					),
				)
				.rpc();

			clearRandomnessAccount(selectedCharacter.id);

			const result = anchorDiceResultToModel(
				await parseRevealReturnFromTx(signature),
			);
			assertValidDiceResult(result, diceSize);
			await logDiceRollingStateDebug(diceRollingStatePda, result);
			return result;
		}

		const { Randomness, switchboardProgram, randomnessGatewayUrl } =
			await getSwitchboardContext();
		const randomness = new Randomness(
			switchboardProgram,
			new PublicKey(randomnessAccount),
		);

		let lastError: unknown;
		for (let attempt = 1; attempt <= 5; attempt++) {
			try {
				const revealRandomnessIx = await buildRevealRandomnessIx(
					randomness,
					wallet.publicKey,
					randomnessGatewayUrl,
				);
				const signature = await program.methods
					.revealActionResult()
					.accounts(
						revealAccounts(characterPk, diceRollingStatePda, randomness.pubkey),
					)
					.preInstructions([revealRandomnessIx])
					.rpc();

				clearRandomnessAccount(selectedCharacter.id);

				const result = anchorDiceResultToModel(
					await parseRevealReturnFromTx(signature),
				);
				assertValidDiceResult(result, diceSize);
				await logDiceRollingStateDebug(diceRollingStatePda, result);
				return result;
			} catch (error) {
				lastError = error;
				await sleep(REVEAL_RETRY_BACKOFF_MS);
			}
		}

		throw lastError;
	};

	const getConfigPda = () =>
		PublicKey.findProgramAddressSync(
			[Buffer.from("config")],
			dndSolProgramId,
		)[0];

	const getCombatSessionPda = (characterPk: PublicKey) =>
		PublicKey.findProgramAddressSync(
			[Buffer.from("combat"), characterPk.toBuffer()],
			dndSolProgramId,
		)[0];

	const combatAccounts = (
		characterPk: PublicKey,
		randomnessAccountData: PublicKey,
	) => ({
		player: wallet!.publicKey,
		config: getConfigPda(),
		character: characterPk,
		session: getCombatSessionPda(characterPk),
		diceRollingState: getDiceRollingStatePda(),
		randomnessAccountData,
		diceRollingProgram: diceRollingProgramId,
	});

	const startCombat = async (
		ticketBase64: string,
		signatureBase64: string,
	): Promise<void> => {
		if (!wallet || !program || !provider) {
			throw new Error("Wallet not connected");
		}
		if (!selectedCharacter?.id) {
			throw new Error("No selected character");
		}

		const characterPk = new PublicKey(selectedCharacter.id);

		await program.methods
			.startCombat(
				Buffer.from(ticketBase64, "base64"),
				Array.from(Buffer.from(signatureBase64, "base64")),
			)
			.accounts({
				player: wallet.publicKey,
				config: getConfigPda(),
				character: characterPk,
				session: getCombatSessionPda(characterPk),
				systemProgram: SystemProgram.programId,
			})
			.rpc();
	};

	const combatCommit = async (
		payloadBase64: string,
		signatureBase64: string,
	): Promise<void> => {
		if (!wallet || !program || !provider) {
			throw new Error("Wallet not connected");
		}
		if (!selectedCharacter?.id) {
			throw new Error("No selected character");
		}

		const characterPk = new PublicKey(selectedCharacter.id);
		await ensureDiceRollingState();

		const buildIx = (randomnessAccountData: PublicKey) =>
			program.methods
				.combatCommit(
					Buffer.from(payloadBase64, "base64"),
					Array.from(Buffer.from(signatureBase64, "base64")),
				)
				.accounts(combatAccounts(characterPk, randomnessAccountData))
				.instruction();

		if (isLocalnet) {
			await provider.sendAndConfirm(
				new Transaction().add(await buildIx(SYSVAR_SLOT_HASHES_PUBKEY)),
				[],
			);
			persistRandomnessAccount(
				selectedCharacter.id,
				LOCALNET_RANDOMNESS_PLACEHOLDER,
			);
			return;
		}

		const { Randomness, queue, switchboardProgram } =
			await getSwitchboardContext();
		const [randomness, randomnessKeypair, randomnessIxs] =
			await Randomness.createAndCommitIxs(
				switchboardProgram,
				queue,
				wallet.publicKey,
			);

		await provider.sendAndConfirm(
			new Transaction().add(...randomnessIxs, await buildIx(randomness.pubkey)),
			[randomnessKeypair],
		);

		persistRandomnessAccount(
			selectedCharacter.id,
			randomness.pubkey.toBase58(),
		);
	};

	const combatReveal = async (
		payloadBase64: string,
	): Promise<CombatRoundResult> => {
		if (!wallet || !program || !provider) {
			throw new Error("Wallet not connected");
		}
		if (!selectedCharacter?.id) {
			throw new Error("No selected character");
		}

		const characterPk = new PublicKey(selectedCharacter.id);
		const payloadBytes = Buffer.from(payloadBase64, "base64");

		if (isLocalnet) {
			const signature = await program.methods
				.combatReveal(payloadBytes)
				.accounts(combatAccounts(characterPk, SYSVAR_SLOT_HASHES_PUBKEY))
				.rpc();

			clearRandomnessAccount(selectedCharacter.id);

			const raw = await parseReturnFromTx<AnchorCombatRoundResult>(
				signature,
				"CombatRoundResult",
			);
			return anchorCombatRoundResultToModel(raw);
		}

		const randomnessAccount = readRandomnessAccount(selectedCharacter.id);
		if (!randomnessAccount) {
			throw new Error("No pending randomness account for selected character");
		}

		const { Randomness, switchboardProgram, randomnessGatewayUrl } =
			await getSwitchboardContext();
		const randomness = new Randomness(
			switchboardProgram,
			new PublicKey(randomnessAccount),
		);

		let lastError: unknown;
		for (let attempt = 1; attempt <= 5; attempt++) {
			try {
				const revealRandomnessIx = await buildRevealRandomnessIx(
					randomness,
					wallet.publicKey,
					randomnessGatewayUrl,
				);
				const signature = await program.methods
					.combatReveal(payloadBytes)
					.accounts(combatAccounts(characterPk, randomness.pubkey))
					.preInstructions([revealRandomnessIx])
					.rpc();

				clearRandomnessAccount(selectedCharacter.id);

				const raw = await parseReturnFromTx<AnchorCombatRoundResult>(
					signature,
					"CombatRoundResult",
				);
				return anchorCombatRoundResultToModel(raw);
			} catch (error) {
				lastError = error;
				await sleep(REVEAL_RETRY_BACKOFF_MS);
			}
		}

		throw lastError;
	};

	const getCombatSession = async (): Promise<CombatSession | null> => {
		if (!program || !selectedCharacter?.id) {
			return null;
		}

		const characterPk = new PublicKey(selectedCharacter.id);
		const account = await (program.account as any).combatSession.fetchNullable(
			getCombatSessionPda(characterPk),
		);

		return account
			? anchorCombatSessionToModel(account as AnchorCombatSession)
			: null;
	};

	/** Rust `[u8; 32]` adventure id: UTF-8, zero-padded (client-side). */
	const adventureIdToBytes = (adventureId: string): Uint8Array => {
		const encoded = new TextEncoder().encode(adventureId);

		if (encoded.length === 0 || encoded.length > 32) {
			throw new Error(`adventure id must be 1..32 bytes, got ${encoded.length}`);
		}

		const padded = new Uint8Array(32);
		padded.set(encoded);
		return padded;
	};

	const getCompletionRecordPda = (
		characterPk: PublicKey,
		adventureIdBytes: Uint8Array,
	) =>
		PublicKey.findProgramAddressSync(
			[
				Buffer.from("completion"),
				characterPk.toBuffer(),
				Buffer.from(adventureIdBytes),
			],
			dndSolProgramId,
		)[0];

	/** Submits the attester-signed completion ticket; returns the tx signature. */
	const claimAdventure = async (
		adventureId: string,
		ticketBase64: string,
		signatureBase64: string,
	): Promise<string> => {
		if (!wallet || !program || !provider) {
			throw new Error("Wallet not connected");
		}
		if (!selectedCharacter?.id) {
			throw new Error("No selected character");
		}

		const characterPk = new PublicKey(selectedCharacter.id);
		const adventureIdBytes = adventureIdToBytes(adventureId);

		return program.methods
			.claimAdventure(
				Array.from(adventureIdBytes),
				Buffer.from(ticketBase64, "base64"),
				Array.from(Buffer.from(signatureBase64, "base64")),
			)
			.accounts({
				player: wallet.publicKey,
				config: getConfigPda(),
				character: characterPk,
				completionRecord: getCompletionRecordPda(characterPk, adventureIdBytes),
				systemProgram: SystemProgram.programId,
			})
			.rpc();
	};

	/** Decode dice PDA account data — debug / inspection only; use instruction return for gameplay. */
	const decodeDiceRollingState = (data: Buffer): DiceResult => {
		const diceCoder = new BorshAccountsCoder(DiceRollIDL as any);
		const diceState = diceCoder.decode(
			"DiceRollingState",
			data,
		) as AnchorDiceRollingState;
		return anchorDiceRollingStateToDiceResult(diceState);
	};
	const performDiceAction = async (
		diceSize: number,
		successFloor: number,
		bonus: number,
	): Promise<DiceResult> => {
		await doAction(diceSize, successFloor, bonus);
		return revealActionResult(diceSize);
	};

	return {
		createCharacter,
		getCharacters,
		performDiceAction,
		startCombat,
		combatCommit,
		combatReveal,
		getCombatSession,
		claimAdventure,
	};
}
