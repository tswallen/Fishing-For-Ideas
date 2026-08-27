import * as THREE from 'three';
import { Environment } from './world/environment.js';
import { Islands } from './world/islands.js';
import { Zones } from './world/zones.js';
import { Boat } from './boat/boat.js';
import { Tools } from './player/tools.js';
import { Fishing } from './fishing/fishing.js';
import { HUD } from './ui/hud.js';
import { makeFishMesh } from './fishing/fish.js';
import { clamp, wrapAngle, headingToBearing } from './util/math.js';

const BASE_FOV = 68;
const LOOK_SENS = 0.0022;
const TRIM_RATE = 0.6; // sail trim per second while holding W/S

export class Game {
  constructor(canvas, map, ideas) {
    this.canvas = canvas;
    this.map = map;
    this.ideas = ideas;
    this.clock = new THREE.Clock();
    this.keys = new Set();
    this.look = { yaw: 0, pitch: -0.05 };
    this.locked = false;

    // ---- Renderer / scene / camera ----------------------------------------
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(BASE_FOV, window.innerWidth / window.innerHeight, 0.05, 4000);

    // ---- World ------------------------------------------------------------
    this.environment = new Environment(this.scene);
    this.islands = new Islands(this.scene, map);
    this.zones = new Zones(this.scene, map);
    this.boat = new Boat(this.scene, map.spawn);
    this.boat.helm.add(this.camera);

    // ---- Player -----------------------------------------------------------
    this.hud = new HUD(map);
    // Fishing must exist before Tools: constructing Tools fires an initial tool
    // selection, and _onToolChange reads this.fishing.
    this.fishing = new Fishing(this.scene, this.camera, ideas, map, {
      onCatch: (spec) => this._onCatch(spec),
      onToast: (m) => this.hud.toast(m),
      onState: () => {},
    });
    this.tools = new Tools(this.camera, (tool) => this._onToolChange(tool));

    this._caughtMesh = null;
    this._bindEvents();
    this.hud.setActiveTool(this.tools.current);
  }

  start() {
    this.hud.show();
    this.clock.start();
    this._loop();
  }

  // ---- Input --------------------------------------------------------------
  _bindEvents() {
    window.addEventListener('resize', () => this._onResize());

    this.canvas.addEventListener('mousedown', (e) => {
      if (!this.locked) {
        this.canvas.requestPointerLock();
        return;
      }
      if (this.hud.catchOpen || this.hud.journalOpen) return;
      if (this.tools.current.rod) {
        if (this.fishing.state === 'idle') this.fishing.cast(this.clock.elapsedTime);
        else this.fishing.reel();
      }
    });

    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.canvas;
    });

    document.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.look.yaw = wrapAngle(this.look.yaw - e.movementX * LOOK_SENS);
      this.look.pitch = clamp(this.look.pitch - e.movementY * LOOK_SENS, -1.2, 1.1);
    });

    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (e.deltaY > 0) this.tools.next();
      else this.tools.prev();
    }, { passive: false });

    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      // catch modal shortcuts
      if (this.hud.catchOpen && this.hud.handleCatchKey(k)) return;

      if (k >= '1' && k <= '5') {
        this.tools.select(parseInt(k, 10) - 1);
        return;
      }
      if (k === 'j') {
        const open = this.hud.toggleJournal();
        if (open && this.locked) document.exitPointerLock();
        return;
      }
      this.keys.add(k);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
  }

  _onResize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  _onToolChange(tool) {
    this.hud.setActiveTool(tool);
    // spyglass zoom
    const fov = tool.fov ?? BASE_FOV;
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
    // leaving the rod mid-cast reels in
    if (!tool.rod && this.fishing?.casting) this.fishing.reel();
  }

  _onCatch(spec) {
    // dangle the caught fish in front of the camera
    if (this._caughtMesh) this.camera.remove(this._caughtMesh);
    const mesh = makeFishMesh(spec);
    mesh.scale.multiplyScalar(0.16);
    mesh.position.set(0, -0.2, -1.3);
    mesh.rotation.set(0.2, -0.6, 0.3);
    this.camera.add(mesh);
    this._caughtMesh = mesh;

    if (this.locked) document.exitPointerLock();
    this.hud.showCatch(spec, {
      onKeep: () => this._resolveCatch(true),
      onRelease: () => this._resolveCatch(false),
    });
  }

  _resolveCatch(kept) {
    if (this._caughtMesh) {
      this.camera.remove(this._caughtMesh);
      this._caughtMesh = null;
    }
    this.fishing.resolveCatch();
    this.hud.toast(kept ? 'Idea kept in your journal.' : 'You tossed the idea back to sea.');
  }

  // ---- Frame --------------------------------------------------------------
  _loop() {
    requestAnimationFrame(() => this._loop());
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const t = this.clock.elapsedTime;

    // environmental sample at the boat
    const sample = this.zones.sample(this.boat.pos.x, this.boat.pos.z);
    this.environment.setConditions(sample.weather);

    // steering & sail trim only while holding the wheel
    if (this.tools.current.steer && this.locked) {
      let turn = 0;
      if (this.keys.has('a') || this.keys.has('arrowleft')) turn -= 1;
      if (this.keys.has('d') || this.keys.has('arrowright')) turn += 1;
      this.boat.setTurnInput(turn);
      if (this.keys.has('w') || this.keys.has('arrowup')) this.boat.adjustSail(TRIM_RATE * dt);
      if (this.keys.has('s') || this.keys.has('arrowdown')) this.boat.adjustSail(-TRIM_RATE * dt);
    } else {
      this.boat.setTurnInput(0);
    }

    const env = {
      wind: sample.wind,
      current: sample.current,
      waveScale: this.environment.waveScale,
    };
    this.boat.update(dt, t, env, this.islands);

    // camera look (local to the helm, which already carries boat heading + bob)
    this.camera.rotation.set(this.look.pitch, this.look.yaw, 0, 'YXZ');

    this.environment.update(dt, t, this.camera, this.boat.pos);
    this.zones.update(dt, t, this.camera, sample.weather);

    // keep world matrices current for casting rays & compass
    this.scene.updateMatrixWorld(true);

    this.fishing.update(dt, t);
    const worldYaw = this.boat.heading + this.look.yaw;
    this.tools.update(dt, worldYaw, t);

    this._updateHud(sample);
    this.renderer.render(this.scene, this.camera);
  }

  _updateHud(sample) {
    const tele = this.boat.telemetry;
    this.hud.updateNav({
      headingDeg: headingToBearing(this.boat.heading),
      knots: tele.knots ?? 0,
      windDeg: sample.wind.dir,
      windStr: sample.wind.strength,
      sailPct: this.boat.sailTrim * 100,
      pointName: tele.pointName,
    });
    this.hud.setZone(this.zones.describe(sample));
    if (this.tools.current.chart) this.hud.drawChart(this.boat);
  }
}
