import { expect } from "chai";
import * as THREE from "three";

import {
  buildTargetRotationsFromGeometry,
  createDiceGeometry,
  getFaceCentroid,
  getFaceCount,
  getFaceGroupUvBounds,
  getFaceLabelTransforms,
  getFaceNumbers,
  getFaceMaterialIndex,
  getFaceNormalForMaterialIndex,
  getFaceNumberForMaterialIndex,
  getMaterialCount,
  getRotatedFaceNormal,
} from "../src/lib/diceFaceGeometry";
import {
  DiceType,
  getDicePieces,
  getTargetRotation,
  getTargetRotations,
} from "../src/lib/diceGeometry";

const expectNormalFacingCamera = (normal: THREE.Vector3): void => {
  expect(normal.x).to.be.closeTo(0, 0.02);
  expect(normal.y).to.be.closeTo(0, 0.02);
  expect(normal.z).to.be.closeTo(1, 0.02);
};

describe("dice face geometry", () => {
  it("maps each dice type to the expected material slot count", () => {
    expect(getMaterialCount(DiceType.D2)).to.equal(3);
    expect(getMaterialCount(DiceType.D4)).to.equal(4);
    expect(getMaterialCount(DiceType.D6)).to.equal(6);
    expect(getMaterialCount(DiceType.D8)).to.equal(8);
    expect(getMaterialCount(DiceType.D10)).to.equal(10);
    expect(getMaterialCount(DiceType.D12)).to.equal(12);
    expect(getMaterialCount(DiceType.D20)).to.equal(20);
    expect(getMaterialCount(DiceType.D100)).to.equal(10);
  });

  it("maps numbered faces to material indices and back for D6", () => {
    expect(getFaceMaterialIndex(DiceType.D6, 1)).to.equal(4);
    expect(getFaceMaterialIndex(DiceType.D6, 6)).to.equal(5);
    expect(getFaceNumberForMaterialIndex(DiceType.D6, 4)).to.equal(1);
    expect(getFaceNumberForMaterialIndex(DiceType.D6, 5)).to.equal(6);
  });

  it("maps D2 caps to numbered faces and leaves the side unnumbered", () => {
    expect(getFaceMaterialIndex(DiceType.D2, 1)).to.equal(1);
    expect(getFaceMaterialIndex(DiceType.D2, 2)).to.equal(2);
    expect(getFaceNumberForMaterialIndex(DiceType.D2, 0)).to.equal(null);
    expect(getFaceNumberForMaterialIndex(DiceType.D2, 1)).to.equal(1);
  });

  it("creates grouped geometries for polyhedral dice", () => {
    for (const diceType of [
      DiceType.D4,
      DiceType.D8,
      DiceType.D10,
      DiceType.D12,
      DiceType.D20,
    ]) {
      const geometry = createDiceGeometry(diceType);

      expect(geometry.groups).to.have.length(getFaceCount(diceType));
      geometry.dispose();
    }
  });

  it("slices one group per face for the multi-triangle dice", () => {
    const d10 = createDiceGeometry(DiceType.D10);
    const d12 = createDiceGeometry(DiceType.D12);

    // A d10 kite is two triangles; a d12 pentagon is three.
    expect(d10.groups.every((group) => group.count === 6)).to.equal(true);
    expect(d12.groups.every((group) => group.count === 9)).to.equal(true);

    d10.dispose();
    d12.dispose();
  });

  it("keeps D6 face material indices aligned with landing rotations", () => {
    for (let face = 1; face <= 6; face += 1) {
      expect(getTargetRotation(DiceType.D6, face)).to.be.an("array");
      expect(getFaceMaterialIndex(DiceType.D6, face)).to.be.at.least(0);
      expect(getFaceMaterialIndex(DiceType.D6, face)).to.be.below(6);
    }
  });

  it("aligns every numbered face toward the camera for each dice type", () => {
    for (const diceType of [
      DiceType.D2,
      DiceType.D4,
      DiceType.D6,
      DiceType.D8,
      DiceType.D10,
      DiceType.D12,
      DiceType.D20,
    ]) {
      const geometry = createDiceGeometry(diceType);
      const rotations = buildTargetRotationsFromGeometry(diceType);

      for (const face of getFaceNumbers(diceType)) {
        const materialIndex = getFaceMaterialIndex(diceType, face);
        const localNormal = getFaceNormalForMaterialIndex(
          geometry,
          materialIndex
        );
        const rotatedNormal = getRotatedFaceNormal(
          localNormal,
          rotations[face]
        );

        expectNormalFacingCamera(rotatedNormal);
        expect(getTargetRotation(diceType, face)).to.deep.equal(
          rotations[face]
        );
      }

      geometry.dispose();
    }
  });

  it("maps planar UVs across each numbered polyhedral face", () => {
    for (const diceType of [
      DiceType.D4,
      DiceType.D8,
      DiceType.D10,
      DiceType.D12,
      DiceType.D20,
    ]) {
      const geometry = createDiceGeometry(diceType);

      for (const face of getFaceNumbers(diceType)) {
        const materialIndex = getFaceMaterialIndex(diceType, face);
        const bounds = getFaceGroupUvBounds(geometry, materialIndex);

        expect(bounds.minU).to.be.at.least(0);
        expect(bounds.maxU).to.be.at.most(1);
        expect(bounds.minV).to.be.at.least(0);
        expect(bounds.maxV).to.be.at.most(1);
        expect(bounds.maxU - bounds.minU).to.be.greaterThan(0.4);
        expect(bounds.maxV - bounds.minV).to.be.greaterThan(0.4);
        expect(bounds.centerU).to.be.closeTo(0.5, 0.25);
        expect(bounds.centerV).to.be.closeTo(0.5, 0.25);
      }

      geometry.dispose();
    }
  });

  it("maps planar UVs for D2 caps", () => {
    const geometry = createDiceGeometry(DiceType.D2);

    for (const materialIndex of [1, 2]) {
      const bounds = getFaceGroupUvBounds(geometry, materialIndex);

      expect(bounds.maxU - bounds.minU).to.be.greaterThan(0.4);
      expect(bounds.maxV - bounds.minV).to.be.greaterThan(0.4);
      expect(bounds.centerU).to.be.closeTo(0.5, 0.25);
      expect(bounds.centerV).to.be.closeTo(0.5, 0.25);
    }

    geometry.dispose();
  });
});

describe("dice face label transforms", () => {
  it("creates one transform per numbered face", () => {
    expect(getFaceLabelTransforms(createDiceGeometry(DiceType.D2), DiceType.D2)).to
      .have.length(2);
    expect(getFaceLabelTransforms(createDiceGeometry(DiceType.D4), DiceType.D4)).to
      .have.length(4);
    expect(getFaceLabelTransforms(createDiceGeometry(DiceType.D6), DiceType.D6)).to
      .have.length(6);
    expect(getFaceLabelTransforms(createDiceGeometry(DiceType.D8), DiceType.D8)).to
      .have.length(8);
    expect(getFaceLabelTransforms(createDiceGeometry(DiceType.D10), DiceType.D10)).to
      .have.length(10);
    expect(getFaceLabelTransforms(createDiceGeometry(DiceType.D12), DiceType.D12)).to
      .have.length(12);
    expect(getFaceLabelTransforms(createDiceGeometry(DiceType.D20), DiceType.D20)).to
      .have.length(20);
  });

  it("labels D100 percentile pieces with tens and units", () => {
    const geometry = createDiceGeometry(DiceType.D10);
    const [tens, units] = getDicePieces(DiceType.D100);

    const tensLabels = getFaceLabelTransforms(geometry, DiceType.D10, {
      labelMultiplier: tens.labelMultiplier,
      labelDigits: tens.labelDigits,
    }).map((transform) => transform.label);
    const unitsLabels = getFaceLabelTransforms(geometry, DiceType.D10, {
      labelMultiplier: units.labelMultiplier,
      labelDigits: units.labelDigits,
    }).map((transform) => transform.label);

    expect(tensLabels).to.deep.equal([
      "00",
      "10",
      "20",
      "30",
      "40",
      "50",
      "60",
      "70",
      "80",
      "90",
    ]);
    expect(unitsLabels).to.deep.equal([
      "00",
      "01",
      "02",
      "03",
      "04",
      "05",
      "06",
      "07",
      "08",
      "09",
    ]);

    expect(getTargetRotations(DiceType.D100, 37)).to.deep.equal([
      getTargetRotation(DiceType.D10, 3),
      getTargetRotation(DiceType.D10, 7),
    ]);

    geometry.dispose();
  });

  it("places label centroids on the face plane slightly above the surface", () => {
    const geometry = createDiceGeometry(DiceType.D6);
    const transforms = getFaceLabelTransforms(geometry, DiceType.D6);

    transforms.forEach((transform) => {
      const materialIndex = getFaceMaterialIndex(DiceType.D6, transform.faceNumber);
      const centroid = getFaceCentroid(geometry, materialIndex);
      const normal = getFaceNormalForMaterialIndex(geometry, materialIndex);
      const expected = centroid
        .clone()
        .add(normal.clone().multiplyScalar(0.025));
      const offset = transform.position.clone().sub(expected);

      expect(offset.length()).to.be.lessThan(0.001);
    });

    geometry.dispose();
  });
});
