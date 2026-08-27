import * as THREE from 'three';
import { getWaveHeight } from '../world/environment.js';
import { clamp, RAD, TAU, wrapAngle } from '../util/math.js';

// Tuning
const THRUST_K = 0.9;
const LINEAR_DRAG = 0.9;
const QUAD_DRAG = 0.02;
const MAX_TURN = 0.72; // rad/s at full rudder
const KNOTS_PER_UNIT = 4.2; // display scaling only

function pointOfSail(thetaDeg) {
  // theta = angle between the bow and the wind's SOURCE direction.
  // 0 = bow straight into wind (in irons); 180 = dead downwind.
  if (thetaDeg < 43) return 0; // no-go zone
  if (thetaDeg < 90) {
    const t = (thetaDeg - 43) / (90 - 43);
    return t * t * (3 - 2 * t); // close reach ramp
  }
  if (thetaDeg <= 150) return 1; // beam / broad reach — best
  return 1 - ((thetaDeg - 150) / 30) * 0.28; // running, slightly slower
}

function pointOfSailName(thetaDeg) {
  if (thetaDeg < 43) return 'In irons';
  if (thetaDeg < 70) return 'Close reach';
  if (thetaDeg < 110) return 'Beam reach';
  if (thetaDeg < 150) return 'Broad reach';
  return 'Running';
}

export class Boat {
  constructor(scene, spawn) {
    this.object = new THREE.Group();
    this.heading = (spawn?.heading ?? 0) * (Math.PI / 180);
    this.pos = new THREE.Vector3(spawn?.x ?? 0, 0, spawn?.z ?? 0);
    this.speed = 0;
    this.sailTrim = 0.6; // 0..1
    this.rudder = 0; // smoothed turn input
    this.telemetry = { thetaDeg: 90, pointName: 'Beam reach', efficiency: 0, windStr: 0 };

    this._buildModel();
    scene.add(this.object);

    // helm camera anchor (child of the boat so heading & bob carry the view)
    this.helm = new THREE.Object3D();
    this.helm.position.set(0, 3.15, 3.0);
    this.object.add(this.helm);
  }

  _buildModel() {
    const hullMat = new THREE.MeshStandardMaterial({ color: 0x7b4a26, roughness: 0.8 });
    const deckMat = new THREE.MeshStandardMaterial({ color: 0xb5893f, roughness: 0.7 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x5a3418, roughness: 0.8 });

    // Hull built from a tapered shape (bow at -Z)
    const hullShape = new THREE.Shape();
    hullShape.moveTo(0, -8); // bow tip
    hullShape.quadraticCurveTo(3.2, -3, 2.8, 2);
    hullShape.lineTo(2.4, 6); // stern corner
    hullShape.lineTo(-2.4, 6);
    hullShape.lineTo(-2.8, 2);
    hullShape.quadraticCurveTo(-3.2, -3, 0, -8);
    const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
      depth: 3,
      bevelEnabled: true,
      bevelThickness: 0.6,
      bevelSize: 0.6,
      bevelSegments: 2,
    });
    hullGeo.rotateX(Math.PI / 2);
    hullGeo.translate(0, -1.2, 0); // sit low in the water
    const hull = new THREE.Mesh(hullGeo, hullMat);
    this.object.add(hull);

    // Deck
    const deck = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.4, 13.6), deckMat);
    deck.position.set(0, 1.1, -1);
    this.object.add(deck);

    // Gunwale rails
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.9, 13.4), trimMat);
      rail.position.set(side * 2.7, 1.5, -1);
      this.object.add(rail);
    }

    // Mast + boom + sail
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 20, 10), trimMat);
    mast.position.set(0, 10, -1.5);
    this.object.add(mast);

    this.sailPivot = new THREE.Group();
    this.sailPivot.position.set(0, 2, -1.5);
    this.object.add(this.sailPivot);

    // build the mainsail as a plane; it is bellied dynamically each frame
    const sailGeo = new THREE.PlaneGeometry(7.5, 15, 8, 8);
    this.sailMat = new THREE.MeshStandardMaterial({
      color: 0xf3ecd8,
      roughness: 0.85,
      side: THREE.DoubleSide,
    });
    this.sail = new THREE.Mesh(sailGeo, this.sailMat);
    this.sail.position.set(-3.75, 7.5, 0); // hang aft of the mast
    this.sailPivot.add(this.sail);

    const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 7.5, 8), trimMat);
    boom.rotation.z = Math.PI / 2;
    boom.position.set(-3.75, 0.4, 0);
    this.sailPivot.add(boom);

    // Ship's wheel at the helm
    const wheelGroup = new THREE.Group();
    wheelGroup.position.set(0, 1.9, 1.6);
    wheelGroup.rotation.x = -0.5;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.09, 8, 24), trimMat);
    wheelGroup.add(rim);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.4, 10), hullMat);
    hub.rotation.x = Math.PI / 2;
    wheelGroup.add(hub);
    for (let i = 0; i < 6; i++) {
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.7, 6), trimMat);
      spoke.rotation.z = (i / 6) * TAU;
      wheelGroup.add(spoke);
    }
    this.wheel = wheelGroup;
    this.object.add(wheelGroup);

    // small bowsprit + flag
    const flag = new THREE.Mesh(
      new THREE.PlaneGeometry(2.2, 1.2),
      new THREE.MeshStandardMaterial({ color: 0xd9a441, side: THREE.DoubleSide }),
    );
    flag.position.set(0, 19, -1.5);
    this.flag = flag;
    this.object.add(flag);
  }

  setTurnInput(v) {
    this._turnInput = clamp(v, -1, 1);
  }
  adjustSail(delta) {
    this.sailTrim = clamp(this.sailTrim + delta, 0, 1);
  }

  update(dt, t, env, islands) {
    // ---- Wind relative to the bow -----------------------------------------
    const forward = new THREE.Vector2(Math.sin(this.heading), -Math.cos(this.heading));
    const windStr = env.wind.strength;
    // wind SOURCE direction (unit); wind.x/z is where it blows toward
    let fromLen = Math.hypot(env.wind.x, env.wind.z);
    const windFrom = new THREE.Vector2(-env.wind.x, -env.wind.z);
    if (fromLen > 1e-4) windFrom.multiplyScalar(1 / fromLen);
    const cosTheta = clamp(forward.dot(windFrom), -1, 1);
    const thetaDeg = Math.acos(cosTheta) * RAD;
    const eff = pointOfSail(thetaDeg);

    // ---- Speed -------------------------------------------------------------
    const thrust = windStr * eff * this.sailTrim * THRUST_K;
    const drag = LINEAR_DRAG * this.speed + QUAD_DRAG * this.speed * this.speed;
    this.speed += (thrust - drag) * dt;
    this.speed = Math.max(0, this.speed);

    // ---- Steering (rudder has inertia; more bite with speed) ---------------
    this.rudder += ((this._turnInput ?? 0) - this.rudder) * Math.min(1, dt * 4);
    const steerAuthority = 0.35 + Math.min(1, this.speed / 6) * 0.65;
    this.heading = wrapAngle(this.heading - this.rudder * MAX_TURN * steerAuthority * dt);

    // ---- Integrate position (heading + current drift) ----------------------
    const fx = Math.sin(this.heading);
    const fz = -Math.cos(this.heading);
    let nx = this.pos.x + fx * this.speed * dt + (env.current?.x ?? 0) * dt;
    let nz = this.pos.z + fz * this.speed * dt + (env.current?.z ?? 0) * dt;

    // ---- Island collision: slide along the shore --------------------------
    if (islands) {
      const hit = islands.collide(nx, nz, 6);
      if (hit) {
        nx = hit.island.x + hit.nx * hit.shore;
        nz = hit.island.z + hit.nz * hit.shore;
        this.speed *= 0.3; // grind to near-stop against land
      }
    }
    this.pos.x = nx;
    this.pos.z = nz;

    // ---- Bob & tilt on the waves ------------------------------------------
    const waveY = getWaveHeight(this.pos.x, this.pos.z, t, env.waveScale ?? 1);
    const e = 4;
    const hFwd = getWaveHeight(this.pos.x + fx * e, this.pos.z + fz * e, t, env.waveScale ?? 1);
    const hSide = getWaveHeight(this.pos.x + fz * e, this.pos.z - fx * e, t, env.waveScale ?? 1);
    const pitch = Math.atan2(hFwd - waveY, e) * 0.5;
    const roll = Math.atan2(hSide - waveY, e) * 0.5;

    this.object.position.set(this.pos.x, waveY, this.pos.z);
    this.object.rotation.set(pitch, this.heading, roll, 'YXZ');

    // ---- Visuals: wheel, sail fill, flag ----------------------------------
    this.wheel.rotation.y = this.rudder * 2.2;
    // boom swings to leeward; side determined by which way the wind crosses the bow
    const side = forward.x * windFrom.y - forward.y * windFrom.x; // cross product z
    const boomSwing = (0.2 + eff * 0.9) * (side >= 0 ? 1 : -1);
    this.sailPivot.rotation.y += (boomSwing - this.sailPivot.rotation.y) * Math.min(1, dt * 3);
    // belly the sail by trim & efficiency
    const belly = 0.4 + this.sailTrim * eff * 1.6;
    const sp = this.sail.geometry.attributes.position;
    for (let i = 0; i < sp.count; i++) {
      const x = sp.getX(i);
      const y = sp.getY(i);
      const shape = Math.cos((x / 7.5) * Math.PI) * Math.sin((y / 15 + 0.5) * Math.PI);
      sp.setZ(i, shape * belly * (side >= 0 ? 1 : -1));
    }
    sp.needsUpdate = true;
    this.flag.rotation.y = Math.PI + Math.atan2(env.wind.x, env.wind.z) - this.heading;

    this.telemetry = {
      thetaDeg,
      pointName: pointOfSailName(thetaDeg),
      efficiency: eff,
      windStr,
      knots: this.speed * KNOTS_PER_UNIT,
    };
  }
}
