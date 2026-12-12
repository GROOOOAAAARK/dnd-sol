"use client";

import { Environment } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";

import { DiceFaceLabels } from "@/components/dice-face-labels";
import type { DiceAnimationPhase } from "@/hooks/useDiceAnimation";
import { useDicePbrAssets } from "@/hooks/useDiceMaterials";
import { createDiceGeometry } from "@/lib/diceFaceGeometry";
import {
	type DiceRotation,
	type DiceType,
	getDicePieces,
} from "@/lib/diceGeometry";
import type { DiceSceneColors } from "@/lib/diceTextures";

interface DiceSceneProps {
	diceType: DiceType;
	phase: DiceAnimationPhase;
	/** One landing rotation per rendered die (two for D100). */
	targetRotations: DiceRotation[] | null;
	onRoll: () => void;
	onSettled: () => void;
	disabled?: boolean;
}

interface DiceMeshProps extends DiceSceneProps {
	colors: DiceSceneColors;
}

const cssHsl = (value: string): string => {
	const [hue, saturation, lightness] = value.trim().split(/\s+/);

	return `hsl(${hue}, ${saturation}, ${lightness})`;
};

const readThemeColors = (): DiceSceneColors => {
	const styles = getComputedStyle(document.documentElement);

	return {
		gold: cssHsl(styles.getPropertyValue("--dice-gold")),
		foreground: cssHsl(styles.getPropertyValue("--dice-modal-foreground")),
		glow: cssHsl(styles.getPropertyValue("--dice-glow")),
		border: cssHsl(styles.getPropertyValue("--dice-modal-border")),
	};
};

const isActiveRollPhase = (phase: DiceAnimationPhase): boolean =>
	phase === "rolling" || phase === "settling";

const DiceLights = ({
	colors,
	phase,
}: {
	colors: DiceSceneColors;
	phase: DiceAnimationPhase;
}) => {
	const directionalRef = useRef<THREE.DirectionalLight>(null);
	const pointRef = useRef<THREE.PointLight>(null);
	const isActive = isActiveRollPhase(phase);

	useFrame((state) => {
		const pulse = isActive
			? 0.35 + Math.sin(state.clock.elapsedTime * 8) * 0.15
			: 0;

		if (directionalRef.current) {
			directionalRef.current.intensity = 1.8 + pulse;
		}

		if (pointRef.current) {
			pointRef.current.intensity = 1.4 + pulse;
		}
	});

	return (
		<>
			<ambientLight color={colors.foreground} intensity={0.35} />
			<directionalLight
				ref={directionalRef}
				color={colors.glow}
				intensity={1.8}
				position={[3, 4, 5]}
				castShadow
			/>
			<pointLight
				ref={pointRef}
				color="#ffffff"
				intensity={1.4}
				position={[-3, -2, 3]}
			/>
		</>
	);
};

const DiceMesh = ({
	colors,
	diceType,
	disabled,
	onRoll,
	onSettled,
	phase,
	targetRotations,
}: DiceMeshProps) => {
	const pieces = useMemo(() => getDicePieces(diceType), [diceType]);
	const geometries = useMemo(
		() => pieces.map((piece) => createDiceGeometry(piece.die)),
		[pieces],
	);
	const groupRefs = useRef<(THREE.Group | null)[]>([]);
	const settledRef = useRef(false);
	const { material, textures } = useDicePbrAssets();
	const isRolling = phase === "rolling";
	const isSettling = phase === "settling";

	useEffect(() => {
		settledRef.current = false;
	}, [targetRotations]);

	useEffect(
		() => () => {
			geometries.forEach((geometry) => geometry.dispose());
		},
		[geometries],
	);

	useFrame((state, delta) => {
		const groups = pieces
			.map((_, index) => groupRefs.current[index])
			.filter((group): group is THREE.Group => group !== null);

		if (groups.length === 0) {
			return;
		}

		if (isRolling) {
			const elapsed = state.clock.elapsedTime;

			groups.forEach((group) => {
				group.rotation.x += delta * (5.5 + Math.sin(elapsed * 3.1));
				group.rotation.y += delta * (7.25 + Math.cos(elapsed * 2.4));
				group.rotation.z += delta * (4.5 + Math.sin(elapsed * 4.7));
				group.position.y = Math.sin(elapsed * 9) * 0.12;
			});
			return;
		}

		if (isSettling && targetRotations) {
			let maxDistance = 0;

			groups.forEach((group, index) => {
				const target = targetRotations[index];

				if (!target) {
					return;
				}

				group.rotation.x = THREE.MathUtils.damp(
					group.rotation.x,
					target[0],
					6,
					delta,
				);
				group.rotation.y = THREE.MathUtils.damp(
					group.rotation.y,
					target[1],
					6,
					delta,
				);
				group.rotation.z = THREE.MathUtils.damp(
					group.rotation.z,
					target[2],
					6,
					delta,
				);
				group.position.y = THREE.MathUtils.damp(group.position.y, 0, 8, delta);

				maxDistance = Math.max(
					maxDistance,
					Math.abs(group.rotation.x - target[0]),
					Math.abs(group.rotation.y - target[1]),
					Math.abs(group.rotation.z - target[2]),
				);
			});

			if (maxDistance < 0.012 && !settledRef.current) {
				settledRef.current = true;

				groups.forEach((group, index) => {
					const target = targetRotations[index];

					if (!target) {
						return;
					}

					group.rotation.set(target[0], target[1], target[2]);
					group.position.y = 0;
				});

				onSettled();
			}
		}
	});

	return (
		<group
			scale={phase === "landed" ? 1.05 : 1}
			onClick={(event) => {
				event.stopPropagation();
				if (!disabled && phase === "idle") {
					onRoll();
				}
			}}
		>
			{pieces.map((piece, index) => (
				<group
					key={`${piece.die}-${index}`}
					ref={(node) => {
						groupRefs.current[index] = node;
					}}
					position={[piece.offsetX, 0, 0]}
				>
					<mesh
						castShadow
						receiveShadow
						geometry={geometries[index]}
						material={material}
					/>
					<DiceFaceLabels
						colors={colors}
						geometry={geometries[index]}
						piece={piece}
						textures={textures}
					/>
				</group>
			))}
		</group>
	);
};

const DiceSceneFallback = ({
	diceType,
	disabled,
	onRoll,
	phase,
}: Pick<DiceSceneProps, "diceType" | "disabled" | "onRoll" | "phase">) => (
	<button
		type="button"
		className="flex h-72 w-full items-center justify-center rounded-xl border border-dice-modal-border bg-dice-modal text-dice-modal-foreground"
		onClick={onRoll}
		disabled={disabled || phase !== "idle"}
	>
		Roll D{diceType}
	</button>
);

export function DiceScene(props: DiceSceneProps) {
	const [colors, setColors] = useState<DiceSceneColors | null>(null);

	useEffect(() => {
		setColors(readThemeColors());
	}, []);

	if (!colors) {
		return (
			<DiceSceneFallback
				diceType={props.diceType}
				disabled={props.disabled}
				onRoll={props.onRoll}
				phase={props.phase}
			/>
		);
	}

	return (
		<div className="h-72 w-full overflow-hidden rounded-xl border border-dice-modal-border bg-dice-modal/80">
			<Canvas shadows camera={{ position: [0, 0, 5], fov: 45 }}>
				<Environment preset="studio" environmentIntensity={0.85} />
				<DiceLights colors={colors} phase={props.phase} />
				<Suspense
					fallback={
						<mesh>
							<boxGeometry args={[1.65, 1.65, 1.65]} />
							<meshStandardMaterial color="#808080" wireframe />
						</mesh>
					}
				>
					<DiceMesh colors={colors} {...props} />
				</Suspense>
			</Canvas>
		</div>
	);
}
