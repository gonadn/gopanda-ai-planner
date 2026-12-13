import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { buildManualRoom, buildModel, manualGeometry } from "../src/geometry";
import { buildScene, floorMesh } from "../src/three/buildScene";
import { initialOrbit, orbitPosition, PHI_MAX, PHI_MIN, projectLabels, rotateOrbit, zoomOrbit } from "../src/three/orbit";

const model = () => buildModel(manualGeometry([buildManualRoom({ id: "r", name: "Bad", lengthMm: 4000, widthMm: 3000, heightMm: 2500, doors: [{ widthMm: 900, heightMm: 2100 }] }).room], { model: "", os: "", appVersion: "" }));

test("three scene: one mesh per box, world-space wall boxes match the shared builder", () => {
  const spec = model();
  const group = buildScene(spec);
  const meshes = group.children.filter((c) => (c as THREE.Mesh).isMesh);
  assert.equal(meshes.length, spec.boxes.length + spec.floors.length);
  group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(group.getObjectByName("wall:r-w0#0")!);
  // first piece of wall 0 runs along x at z = 0 (thickness 0.1 centred on the line)
  assert.ok(Math.abs(box.min.z + 0.05) < 1e-6 && Math.abs(box.max.z - 0.05) < 1e-6);
  assert.ok(Math.abs(box.min.y) < 1e-9 && Math.abs(box.max.y - 2.5) < 1e-9);
  // a rotated wall (wall 1 along +z at x = 4) has its length along z
  const w1 = new THREE.Box3().setFromObject(group.getObjectByName("wall:r-w1#0")!);
  assert.ok(Math.abs(w1.max.x - 4.05) < 1e-6);
  assert.ok(w1.max.z - w1.min.z > 0.5);
});

test("floor mesh lies in y = level with the polygon's x/z extent", () => {
  const mesh = floorMesh([[0, 0], [4, 0], [4, 3], [0, 3]], 0, new THREE.MeshBasicMaterial());
  mesh.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(mesh);
  assert.ok(Math.abs(b.min.x) < 1e-9 && Math.abs(b.max.x - 4) < 1e-9);
  assert.ok(Math.abs(b.min.z) < 1e-9 && Math.abs(b.max.z - 3) < 1e-9);
  assert.ok(Math.abs(b.max.y) < 1e-9);
});

test("orbit: limits, zoom, label projection inside the viewport", () => {
  const spec = model();
  const o = initialOrbit(spec);
  const p = orbitPosition(o);
  assert.ok(p[1] > o.target[1], "camera starts above the model");
  assert.equal(rotateOrbit(o, 0, -100000).phi, PHI_MAX);
  assert.equal(rotateOrbit(o, 0, 100000).phi, PHI_MIN);
  assert.equal(zoomOrbit(o, 2).radius, o.radius / 2);
  assert.equal(zoomOrbit(o, 0).radius, o.radius);
  const labels = projectLabels(spec.labels, o, 400, 600);
  assert.equal(labels.length, 4);
  for (const l of labels) assert.ok(l.x > 0 && l.x < 400 && l.y > 0 && l.y < 600, JSON.stringify(l));
  assert.deepEqual(projectLabels(spec.labels, o, 0, 0), []);
});
