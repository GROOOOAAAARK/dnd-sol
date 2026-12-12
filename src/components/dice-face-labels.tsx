"use client";

import { Text } from "@react-three/drei";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { getFaceLabelTransforms } from "@/lib/diceFaceGeometry";
import type { DicePiece } from "@/lib/diceGeometry";
import {
	DICE_ENV_MAP_INTENSITY,
	type DicePbrTextures,
	type DiceSceneColors,
	LABEL_OUTLINE_COLOR,
} from "@/lib/diceTextures";

interface DiceFaceLabelsProps {
	colors: DiceSceneColors;
	geometry: THREE.BufferGeometry;
	piece: DicePiece;
	textures: DicePbrTextures;
}

export function DiceFaceLabels({
	colors,
	geometry,
	piece,
	textures,
}: DiceFaceLabelsProps) {
	const labelMaterial = useMemo(() => {
		const gold = new THREE.Color(colors.gold);

		return new THREE.MeshStandardMaterial({
			map: textures.map,
			color: gold,
			normalMap: textures.normalMap,
			roughnessMap: textures.roughnessMap,
			metalnessMap: textures.metalnessMap,
			aoMap: textures.aoMap ?? undefined,
			metalness: 1,
			roughness: 1,
			envMapIntensity: DICE_ENV_MAP_INTENSITY,
			normalScale: new THREE.Vector2(1, -1),
		});
	}, [colors.gold, textures]);

	const labelTransforms = useMemo(
		() =>
			getFaceLabelTransforms(geometry, piece.die, {
				labelMultiplier: piece.labelMultiplier,
				labelDigits: piece.labelDigits,
			}),
		[geometry, piece],
	);

	useEffect(
		() => () => {
			labelMaterial.dispose();
		},
		[labelMaterial],
	);

	return (
		<>
			{labelTransforms.map((transform) => (
				<Text
					key={transform.label}
					anchorX="center"
					anchorY="middle"
					fontSize={transform.fontSize}
					material={labelMaterial}
					outlineColor={LABEL_OUTLINE_COLOR}
					outlineWidth={0.015}
					position={transform.position}
					quaternion={transform.quaternion}
				>
					{transform.label}
				</Text>
			))}
		</>
	);
}
