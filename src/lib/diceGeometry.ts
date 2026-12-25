import {
	buildTargetRotationsFromGeometry,
	getFaceNumbers,
} from "@/lib/diceFaceGeometry";
import { type DiceRotation, DiceType } from "@/lib/diceTypes";

export { type DiceRotation, DiceType } from "@/lib/diceTypes";

export interface DicePiece {
	/** Shape used to render this die (D100 renders as two D10 pieces). */
	die: DiceType;
	/** Multiplies the face value (10 for a percentile tens die). */
	labelMultiplier: number;
	/** Zero-pads the face label (2 for percentile dice). */
	labelDigits: number;
	offsetX: number;
}

export interface DiceDefinition {
	type: DiceType;
	label: string;
	/** Shape face values: 1..sides, or 0..9 for D10-style dice. */
	faces: number[];
	/** Single-die rotation per face. D100 resolves through its pieces instead. */
	targetRotations: Record<number, DiceRotation>;
	/** One entry per rendered die. */
	pieces: DicePiece[];
}

const SINGLE_PIECE: Omit<DicePiece, "die"> = {
	labelMultiplier: 1,
	labelDigits: 1,
	offsetX: 0,
};

const buildDiceDefinition = (
	type: DiceType,
	label: string,
): DiceDefinition => ({
	type,
	label,
	faces: getFaceNumbers(type),
	targetRotations: buildTargetRotationsFromGeometry(type),
	pieces: [{ die: type, ...SINGLE_PIECE }],
});

const diceDefinitions: Record<DiceType, DiceDefinition> = {
	[DiceType.D2]: buildDiceDefinition(DiceType.D2, "D2"),
	[DiceType.D4]: buildDiceDefinition(DiceType.D4, "D4"),
	[DiceType.D6]: buildDiceDefinition(DiceType.D6, "D6"),
	[DiceType.D8]: buildDiceDefinition(DiceType.D8, "D8"),
	[DiceType.D10]: buildDiceDefinition(DiceType.D10, "D10"),
	[DiceType.D12]: buildDiceDefinition(DiceType.D12, "D12"),
	[DiceType.D20]: buildDiceDefinition(DiceType.D20, "D20"),
	// Percentile: two d10s, tens (00..90) and units (00..09). Roll outcomes stay
	// 1..100; the pieces settle on the digits of `raw % 100`.
	[DiceType.D100]: {
		type: DiceType.D100,
		label: "D100",
		faces: [...Array(100)].map((_, index) => index + 1),
		targetRotations: {},
		pieces: [
			{
				die: DiceType.D10,
				labelMultiplier: 10,
				labelDigits: 2,
				offsetX: -1.35,
			},
			{ die: DiceType.D10, labelMultiplier: 1, labelDigits: 2, offsetX: 1.35 },
		],
	},
};

export const isSupportedDiceSides = (type: number): boolean =>
	Object.values(DiceType).includes(type as DiceType);

export const getDiceDefinition = (type: DiceType): DiceDefinition =>
	diceDefinitions[type];

export const getDicePieces = (type: DiceType): DicePiece[] =>
	diceDefinitions[type].pieces;

export const getTargetRotation = (
	type: DiceType,
	face: number,
): DiceRotation => {
	const definition = getDiceDefinition(type);
	const rotation = definition.targetRotations[face];

	if (!rotation) {
		throw new Error(`Face ${face} is not valid for D${type}`);
	}

	return rotation;
};

/**
 * Landing rotation for the single die a roll reports. D10-style dice report
 * rolls 1..sides but are numbered `0..9`, so the raw result is mapped through
 * the piece definitions (`getTargetRotations`) rather than used as a face key.
 */
export const getRollTargetRotation = (
	type: DiceType,
	rawResult: number,
): DiceRotation => {
	const [rotation] = getTargetRotations(type, rawResult);

	if (!rotation) {
		throw new Error(`No landing rotation for D${type} result ${rawResult}`);
	}

	return rotation;
};

/** Shape face each piece settles on for a roll result. */
const getPieceFaces = (type: DiceType, rawResult: number): number[] => {
	if (type === DiceType.D100) {
		const value = rawResult % 100;
		return [Math.floor(value / 10), value % 10];
	}

	if (type === DiceType.D10) {
		return [rawResult % 10];
	}

	return [rawResult];
};

/** One landing rotation per rendered die (two for D100). */
export const getTargetRotations = (
	type: DiceType,
	rawResult: number,
): DiceRotation[] => {
	const faces = getPieceFaces(type, rawResult);

	return getDicePieces(type).map((piece, index) =>
		getTargetRotation(piece.die, faces[index]),
	);
};
