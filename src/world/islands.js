import * as THREE from 'three';
import { makeRng } from './mapGenerator.js';

const SAND = new THREE.Color(0xd9c48a);
const GRASS = new THREE.Color(0x5a8a44);
const ROCK = new THREE.Color(0x7d7365);

// analytic island surface height (matches the mesh profile closely enough to
// plant trees on the slope)
function surfaceHeight(r, radius, height) {
  const n = Math.max(0, 1 - Math.pow(r / radius, 1.6));
  return height * n;
}

function buildTerrain(island) {
  const rng = makeRng(island.seed);
  const R = island.radius;
  const H = island.height;
  const rings = 10;
  const seg = 20;

  const positions = [];
  const colors = [];
  const indices = [];

  // radial grid of vertices
  for (let ri = 0; ri <= rings; ri++) {
    const rr = (ri / rings) * R * 1.08; // extend a touch past radius for the beach
    for (let si = 0; si <= seg; si++) {
      const ang = (si / seg) * Math.PI * 2;
      // per-vertex noise so islands aren't perfect cones
      const noise = (rng() - 0.5) * H * 0.12 * (ri / rings);
      const wobble = 1 + (rng() - 0.5) * 0.12;
      const x = Math.cos(ang) * rr * wobble;
      const z = Math.sin(ang) * rr * wobble;
      let y = surfaceHeight(rr, R, H) + noise;
      if (rr > R) y = Math.min(y, 0.6); // flatten the beach skirt toward the water
      y = Math.max(y, -1.5);
      positions.push(x, y, z);

      const c = new THREE.Color();
      const hy = y / Math.max(H, 1);
      if (rr > R * 0.86 || y < 1.2) c.copy(SAND);
      else if (hy > 0.62) c.copy(ROCK).lerp(GRASS, Math.random() * 0.3);
      else c.copy(GRASS);
      // subtle shading variance
      c.multiplyScalar(0.9 + rng() * 0.2);
      colors.push(c.r, c.g, c.b);
    }
  }

  const stride = seg + 1;
  for (let ri = 0; ri < rings; ri++) {
    for (let si = 0; si < seg; si++) {
      const a = ri * stride + si;
      const b = a + stride;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.95,
    metalness: 0,
  });
  return new THREE.Mesh(geo, mat);
}

let sharedTree = null;
function treeTemplate() {
  if (sharedTree) return sharedTree;
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.5, 0.8, 4, 6),
    new THREE.MeshStandardMaterial({ color: 0x6b4a2b, roughness: 1 }),
  );
  trunk.position.y = 2;
  const foliageMat = new THREE.MeshStandardMaterial({ color: 0x3f6f34, roughness: 1, flatShading: true });
  const f1 = new THREE.Mesh(new THREE.ConeGeometry(3, 5, 7), foliageMat);
  f1.position.y = 6;
  const f2 = new THREE.Mesh(new THREE.ConeGeometry(2.2, 4, 7), foliageMat);
  f2.position.y = 8.5;
  g.add(trunk, f1, f2);
  sharedTree = g;
  return g;
}

function plantTrees(island, group) {
  const rng = makeRng(island.seed ^ 0x9e3779b9);
  const count = island.trees ?? 0;
  const scaleBase = Math.min(1.4, 0.5 + island.height / 90);
  for (let i = 0; i < count; i++) {
    const r = (0.15 + rng() * 0.55) * island.radius;
    const ang = rng() * Math.PI * 2;
    const y = surfaceHeight(r, island.radius, island.height);
    if (y < island.height * 0.15) continue; // don't plant in the surf
    const tree = treeTemplate().clone();
    const s = scaleBase * (0.7 + rng() * 0.6);
    tree.scale.setScalar(s);
    tree.position.set(Math.cos(ang) * r, y - 1, Math.sin(ang) * r);
    tree.rotation.y = rng() * Math.PI * 2;
    group.add(tree);
  }
}

export class Islands {
  constructor(scene, map) {
    this.map = map;
    this.group = new THREE.Group();
    this.list = [];
    for (const island of map.islands) {
      const g = new THREE.Group();
      g.position.set(island.x, 0, island.z);
      g.add(buildTerrain(island));
      plantTrees(island, g);
      this.group.add(g);
      this.list.push(island);
    }
    scene.add(this.group);
  }

  // returns the nearest island whose collision radius the point is inside, else null
  collide(x, z, boatRadius = 6) {
    for (const isl of this.list) {
      const d = Math.hypot(x - isl.x, z - isl.z);
      const shore = isl.radius * 0.92 + boatRadius;
      if (d < shore) {
        return { island: isl, dist: d, shore, nx: (x - isl.x) / (d || 1), nz: (z - isl.z) / (d || 1) };
      }
    }
    return null;
  }

  nearest(x, z) {
    let best = null;
    let bestD = Infinity;
    for (const isl of this.list) {
      const d = Math.hypot(x - isl.x, z - isl.z) - isl.radius;
      if (d < bestD) {
        bestD = d;
        best = isl;
      }
    }
    return best ? { island: best, dist: bestD } : null;
  }
}
