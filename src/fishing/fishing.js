import * as THREE from 'three';
import { getWaveHeight } from '../world/environment.js';
import { clamp } from '../util/math.js';

const MIN_CAST = 10;
const MAX_CAST = 44;
const BITE_WINDOW = 1.7; // seconds to react to a bite

export class Fishing {
  constructor(scene, camera, ideas, map, events = {}) {
    this.scene = scene;
    this.camera = camera;
    this.ideas = ideas;
    this.hotspots = map.hotspots ?? [];
    this.events = events;

    this.state = 'idle'; // idle | waiting | bite | caught
    this.timer = 0;
    this.biteAt = 0;
    this.target = new THREE.Vector3();

    // bobber
    const bob = new THREE.Group();
    const top = new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0xd23b2f, roughness: 0.5 }),
    );
    top.position.y = 0.25;
    const bottom = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0xf4ecd8, roughness: 0.5 }),
    );
    bottom.position.y = -0.2;
    bottom.scale.y = 0.7;
    bob.add(top, bottom);
    bob.visible = false;
    scene.add(bob);
    this.bobber = bob;

    // fishing line
    const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    this.line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0xf4ecd8, transparent: true, opacity: 0.5 }));
    this.line.visible = false;
    this.line.frustumCulled = false;
    scene.add(this.line);

    this._tmp = new THREE.Vector3();
    this._dir = new THREE.Vector3();
  }

  get casting() {
    return this.state !== 'idle' && this.state !== 'caught';
  }

  _hotspotFactor(x, z) {
    for (const h of this.hotspots) {
      if (Math.hypot(x - h.x, z - h.z) < h.radius) return 0.45; // bites come sooner
    }
    return 1;
  }

  cast(t) {
    if (this.state !== 'idle') return;
    // aim from the camera onto the water plane (y = 0)
    this.camera.getWorldDirection(this._dir);
    const cam = this.camera.getWorldPosition(this._tmp.clone());
    let px, pz;
    if (this._dir.y < -0.02) {
      const dist = -cam.y / this._dir.y;
      px = cam.x + this._dir.x * dist;
      pz = cam.z + this._dir.z * dist;
    } else {
      const hx = this._dir.x, hz = this._dir.z;
      const hl = Math.hypot(hx, hz) || 1;
      px = cam.x + (hx / hl) * 26;
      pz = cam.z + (hz / hl) * 26;
    }
    // clamp cast distance relative to the boat/camera
    let dx = px - cam.x;
    let dz = pz - cam.z;
    const d = Math.hypot(dx, dz) || 1;
    const cd = clamp(d, MIN_CAST, MAX_CAST);
    px = cam.x + (dx / d) * cd;
    pz = cam.z + (dz / d) * cd;

    this.target.set(px, 0, pz);
    this.bobber.visible = true;
    this.line.visible = true;
    this.state = 'waiting';
    this.timer = 0;
    const base = 2.6 + Math.random() * 4.5;
    this.biteAt = base * this._hotspotFactor(px, pz);
    this.events.onState?.('waiting');
  }

  // player pulled the line in (clicked)
  reel() {
    if (this.state === 'bite') {
      const spec = this.ideas.draw();
      this._end();
      this.state = 'caught';
      this.events.onCatch?.(spec);
    } else if (this.state === 'waiting') {
      this._end();
      this.events.onToast?.('Nothing biting — reeled in an empty hook.');
    }
  }

  // called by the game once the catch modal is resolved
  resolveCatch() {
    if (this.state === 'caught') this.state = 'idle';
  }

  _end() {
    this.bobber.visible = false;
    this.line.visible = false;
    this.state = 'idle';
    this.events.onState?.('idle');
  }

  update(dt, t) {
    if (!this.casting) return;
    this.timer += dt;

    // bite lifecycle
    if (this.state === 'waiting' && this.timer >= this.biteAt) {
      this.state = 'bite';
      this.biteTimer = 0;
      this.events.onState?.('bite');
      this.events.onToast?.('Something’s biting — reel it in!');
    } else if (this.state === 'bite') {
      this.biteTimer += dt;
      if (this.biteTimer > BITE_WINDOW) {
        this._end();
        this.events.onToast?.('The idea slipped off the hook.');
      }
    }

    // float the bobber on the waves, with a dip on the bite
    const waveY = getWaveHeight(this.target.x, this.target.z, t);
    let dip = Math.sin(t * 2) * 0.12;
    if (this.state === 'bite') dip = Math.sin(t * 22) * 0.5 - 0.35;
    this.bobber.position.set(this.target.x, waveY + dip + 0.2, this.target.z);

    // line from an approximate rod tip to the bobber
    const cam = this.camera.getWorldPosition(this._tmp.clone());
    this.camera.getWorldDirection(this._dir);
    const tip = cam.clone().addScaledVector(this._dir, 1.6);
    tip.y -= 0.5;
    const p = this.line.geometry.attributes.position;
    p.setXYZ(0, tip.x, tip.y, tip.z);
    p.setXYZ(1, this.bobber.position.x, this.bobber.position.y, this.bobber.position.z);
    p.needsUpdate = true;
  }
}
