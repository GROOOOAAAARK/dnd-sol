"use client";

import { Environment } from "@react-three/drei";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";

import { DiceFaceLabels } from "@/components/dice-face-labels";
import { useDicePbrAssets } from "@/hooks/useDiceMaterials";
import { createDiceGeometry } from "@/lib/diceFaceGeometry";
import {
	type DiceRotation,
	type DiceType,
	getRollTargetRotation,
} from "@/lib/diceGeometry";
import type { DiceSceneColors } from "@/lib/diceTextures";

export type CombatDiePhase = "idle" | "rolling" | "settling" | "landed";

interface CombatDieViewProps {
  die: DiceType;
  /** Face the die settles on; null while the roll is still unknown. */
  faceValue: number | null;
  phase: CombatDiePhase;
  onSettled?: () => void;
}

const SETTLE_DISTANCE = 0.012;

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

const CombatDieLights = ({
  colors,
  phase,
}: {
  colors: DiceSceneColors;
  phase: CombatDiePhase;
}) => {
  const directionalRef = useRef<THREE.DirectionalLight>(null);
  const pointRef = useRef<THREE.PointLight>(null);
  const isActive = phase === "rolling" || phase === "settling";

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

const CombatDieMesh = ({
  colors,
  die,
  faceValue,
  onSettled,
  phase,
}: {
  colors: DiceSceneColors;
  die: DiceType;
  faceValue: number | null;
  onSettled?: () => void;
  phase: CombatDiePhase;
}) => {
  const groupRef = useRef<THREE.Group>(null);
  const settledRef = useRef(false);
  const geometry = useMemo(() => createDiceGeometry(die), [die]);
  const target = useMemo<DiceRotation | null>(
    () => (faceValue === null ? null : getRollTargetRotation(die, faceValue)),
    [die, faceValue]
  );
  const { material, textures } = useDicePbrAssets();
  const isRolling = phase === "rolling";
  const isSettling = phase === "settling";

  useEffect(() => {
    settledRef.current = false;
  }, [target]);

  useEffect(
    () => () => {
      geometry.dispose();
    },
    [geometry]
  );

  useFrame((state, delta) => {
    const group = groupRef.current;

    if (!group) {
      return;
    }

    if (isRolling) {
      const elapsed = state.clock.elapsedTime;
      group.rotation.x += delta * (5.5 + Math.sin(elapsed * 3.1));
      group.rotation.y += delta * (7.25 + Math.cos(elapsed * 2.4));
      group.rotation.z += delta * (4.5 + Math.sin(elapsed * 4.7));
      group.position.y = Math.sin(elapsed * 9) * 0.12;
      return;
    }

    if (isSettling && target) {
      group.rotation.x = THREE.MathUtils.damp(group.rotation.x, target[0], 6, delta);
      group.rotation.y = THREE.MathUtils.damp(group.rotation.y, target[1], 6, delta);
      group.rotation.z = THREE.MathUtils.damp(group.rotation.z, target[2], 6, delta);
      group.position.y = THREE.MathUtils.damp(group.position.y, 0, 8, delta);

      const distance = Math.max(
        Math.abs(group.rotation.x - target[0]),
        Math.abs(group.rotation.y - target[1]),
        Math.abs(group.rotation.z - target[2])
      );

      if (distance < SETTLE_DISTANCE && !settledRef.current) {
        settledRef.current = true;
        group.rotation.set(target[0], target[1], target[2]);
        group.position.y = 0;
        onSettled?.();
      }
    }
  });

  return (
    <group ref={groupRef} scale={phase === "landed" ? 1.05 : 1}>
      <mesh castShadow receiveShadow geometry={geometry} material={material} />
      <DiceFaceLabels
        colors={colors}
        geometry={geometry}
        piece={{ die, labelMultiplier: 1, labelDigits: 1, offsetX: 0 }}
        textures={textures}
      />
    </group>
  );
};

export function CombatDieView({
  die,
  faceValue,
  onSettled,
  phase,
}: CombatDieViewProps) {
  const [colors, setColors] = useState<DiceSceneColors | null>(null);

  useEffect(() => {
    setColors(readThemeColors());
  }, []);

  return (
    <div
      className="pointer-events-none h-48 w-full select-none overflow-hidden rounded-xl border border-dice-modal-border bg-dice-modal/80"
      style={{ touchAction: "pan-y" }}
    >
      {colors ? (
        <Canvas
          camera={{ position: [0, 0, 5], fov: 45 }}
          shadows
          style={{ pointerEvents: "none" }}
        >
          <Environment preset="studio" environmentIntensity={0.85} />
          <CombatDieLights colors={colors} phase={phase} />
          <Suspense
            fallback={
              <mesh>
                <boxGeometry args={[1.65, 1.65, 1.65]} />
                <meshStandardMaterial color="#808080" wireframe />
              </mesh>
            }
          >
            <CombatDieMesh
              colors={colors}
              die={die}
              faceValue={faceValue}
              onSettled={onSettled}
              phase={phase}
            />
          </Suspense>
        </Canvas>
      ) : null}
    </div>
  );
}
