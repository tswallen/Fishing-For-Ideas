import * as THREE from 'three';

function hslColor({ h, s, l }) {
  const c = new THREE.Color();
  c.setHSL(h, s, l);
  return c;
}

// Low-poly 3D fish used for the "on the line" catch and for release splashes.
export function makeFishMesh(spec) {
  const g = new THREE.Group();
  const color = hslColor(spec.hsl);
  const belly = color.clone().lerp(new THREE.Color(0xffffff), 0.4);
  const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.1, flatShading: true });
  const finMat = new THREE.MeshStandardMaterial({
    color: color.clone().multiplyScalar(0.85),
    roughness: 0.6,
    side: THREE.DoubleSide,
    flatShading: true,
  });

  const body = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), bodyMat);
  body.scale.set(1.7, 1, 0.75);
  g.add(body);

  const bellyMesh = new THREE.Mesh(new THREE.SphereGeometry(0.85, 10, 8), new THREE.MeshStandardMaterial({ color: belly, roughness: 0.5, flatShading: true }));
  bellyMesh.scale.set(1.5, 0.6, 0.7);
  bellyMesh.position.y = -0.35;
  g.add(bellyMesh);

  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.9, 1.4, 4), finMat);
  tail.rotation.z = Math.PI / 2;
  tail.position.x = -2.1;
  tail.scale.set(1, 1, 0.25);
  g.add(tail);

  const dorsal = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.1, 4), finMat);
  dorsal.position.set(0.1, 0.9, 0);
  dorsal.scale.set(1.4, 1, 0.15);
  g.add(dorsal);

  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff });
  for (const side of [-1, 1]) {
    const white = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), whiteMat);
    white.position.set(1.15, 0.28, side * 0.5);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), eyeMat);
    pupil.position.set(1.28, 0.28, side * 0.55);
    g.add(white, pupil);
  }

  g.scale.setScalar(spec.size);
  return g;
}

// A flat SVG fish for the catch card, coloured exactly by the same spec.
export function fishSVG(spec) {
  const { h, s, l } = spec.hsl;
  const body = `hsl(${(h * 360).toFixed(0)}, ${(s * 100).toFixed(0)}%, ${(l * 100).toFixed(0)}%)`;
  const dark = `hsl(${(h * 360).toFixed(0)}, ${(s * 100).toFixed(0)}%, ${(l * 100 - 14).toFixed(0)}%)`;
  const belly = `hsl(${(h * 360).toFixed(0)}, ${(s * 60).toFixed(0)}%, ${(l * 100 + 16).toFixed(0)}%)`;
  // scale the drawing a touch with fish size
  const k = 0.82 + spec.ageNorm * 0.4;
  return `
    <svg viewBox="0 0 200 150" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="A fish">
      <g transform="translate(100 78) scale(${k.toFixed(2)}) translate(-100 -78)">
        <path d="M30 78 L70 55 L70 101 Z" fill="${dark}"/>
        <ellipse cx="118" cy="78" rx="60" ry="34" fill="${body}"/>
        <ellipse cx="118" cy="90" rx="52" ry="18" fill="${belly}" opacity="0.65"/>
        <path d="M118 44 Q130 30 150 40 Q138 48 130 52 Z" fill="${dark}"/>
        <circle cx="150" cy="72" r="8" fill="#fff"/>
        <circle cx="152" cy="72" r="4" fill="#12222c"/>
      </g>
    </svg>`;
}
