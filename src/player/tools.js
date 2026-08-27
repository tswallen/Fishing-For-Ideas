import * as THREE from 'three';

// Tool definitions. `steer` enables the wheel; `fov` overrides camera zoom;
// `chart` opens the map overlay. Viewmodels are attached to the camera so they
// ride in the player's hands.
export const TOOLS = [
  { id: 'wheel', name: 'Helm', icon: '☸', hint: 'A / D turn the wheel · W / S trim the sail', steer: true },
  { id: 'rod', name: 'Rod', icon: '🎣', hint: 'Click to cast · click again to reel in an idea', rod: true },
  { id: 'compass', name: 'Compass', icon: '🧭', hint: 'The needle always points north' },
  { id: 'spyglass', name: 'Spyglass', icon: '🔭', hint: 'Peer at distant shores', fov: 32 },
  { id: 'chart', name: 'Chart', icon: '🗺️', hint: 'Your position on the map', chart: true },
];

export class Tools {
  constructor(camera, onChange) {
    this.camera = camera;
    this.onChange = onChange;
    this.index = 0;
    this.models = {};

    this._buildRod();
    this._buildCompass();
    this._buildSpyglass();
    this._buildChart();

    this.select(0);
  }

  _mount(group) {
    group.traverse((o) => (o.frustumCulled = false));
    group.renderOrder = 999;
    this.camera.add(group);
    group.visible = false;
    return group;
  }

  _buildRod() {
    const g = new THREE.Group();
    const rodMat = new THREE.MeshStandardMaterial({ color: 0x5a3418, roughness: 0.6 });
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.03, 1.7, 8), rodMat);
    rod.position.set(0.1, -0.1, -0.6);
    rod.rotation.set(-1.1, 0.2, 0.35);
    const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.06, 12), new THREE.MeshStandardMaterial({ color: 0x9a9a9a, metalness: 0.6, roughness: 0.4 }));
    reel.rotation.z = Math.PI / 2;
    reel.position.set(0.16, -0.16, -0.42);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.22, 8), new THREE.MeshStandardMaterial({ color: 0x2a2a2a }));
    handle.position.set(0.17, -0.2, -0.36);
    handle.rotation.x = -1.1;
    g.add(rod, reel, handle);
    g.position.set(0.32, -0.28, 0);
    this.models.rod = this._mount(g);
  }

  _buildCompass() {
    const g = new THREE.Group();
    const case_ = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.17, 0.05, 24), new THREE.MeshStandardMaterial({ color: 0xb5791d, metalness: 0.5, roughness: 0.4 }));
    case_.rotation.x = Math.PI / 2;
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.14, 24), new THREE.MeshStandardMaterial({ color: 0xf4ecd8, roughness: 0.9 }));
    face.position.z = 0.026;
    const needleN = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.12, 4), new THREE.MeshStandardMaterial({ color: 0xb5533c }));
    needleN.position.set(0, 0.06, 0.03);
    const needleS = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.12, 4), new THREE.MeshStandardMaterial({ color: 0x223 }));
    needleS.rotation.z = Math.PI;
    needleS.position.set(0, -0.06, 0.03);
    this.compassNeedle = new THREE.Group();
    this.compassNeedle.add(needleN, needleS);
    g.add(case_, face, this.compassNeedle);
    g.position.set(0.25, -0.3, -0.7);
    g.rotation.x = -0.7;
    this.models.compass = this._mount(g);
  }

  _buildSpyglass() {
    const g = new THREE.Group();
    const brass = new THREE.MeshStandardMaterial({ color: 0xc9973b, metalness: 0.7, roughness: 0.3 });
    const t1 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.3, 16), brass);
    const t2 = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.3, 16), brass);
    t2.position.z = 0.28;
    const t3 = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.3, 16), brass);
    t3.position.z = 0.54;
    const grp = new THREE.Group();
    grp.add(t1, t2, t3);
    grp.rotation.x = Math.PI / 2;
    g.add(grp);
    g.position.set(0.12, -0.16, -0.4);
    this.models.spyglass = this._mount(g);
  }

  _buildChart() {
    const g = new THREE.Group();
    const paper = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.36), new THREE.MeshStandardMaterial({ color: 0xe6d8b8, roughness: 1, side: THREE.DoubleSide }));
    g.add(paper);
    g.position.set(0.2, -0.34, -0.65);
    g.rotation.set(-1.0, 0.2, 0.1);
    this.models.chart = this._mount(g);
  }

  get current() {
    return TOOLS[this.index];
  }

  select(i) {
    this.index = ((i % TOOLS.length) + TOOLS.length) % TOOLS.length;
    const cur = this.current;
    for (const t of TOOLS) {
      const m = this.models[t.id];
      if (m) m.visible = t.id === cur.id;
    }
    this.onChange?.(cur);
  }

  next() {
    this.select(this.index + 1);
  }
  prev() {
    this.select(this.index - 1);
  }

  update(dt, worldYaw, t) {
    // gentle idle sway on the held model
    const active = this.models[this.current.id];
    if (active) {
      active.rotation.z = Math.sin(t * 1.3) * 0.02;
      active.position.y = active.userData.baseY ?? (active.userData.baseY = active.position.y);
      active.position.y += Math.sin(t * 1.7) * 0.004;
    }
    // compass needle points to world north (-Z) regardless of where you face
    if (this.current.id === 'compass' && this.compassNeedle) {
      this.compassNeedle.rotation.z = worldYaw;
    }
  }
}
