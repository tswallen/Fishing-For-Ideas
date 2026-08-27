import * as THREE from 'three';

// Wave definition shared between the GPU ocean shader and the CPU height sampler
// (used for boat bob, bobber float, etc). Keep these in sync — the GLSL below is
// generated from the same numbers.
const WAVES = [
  // dirX, dirZ (unit), wavelength, amplitude, speed
  [1.0, 0.0, 42, 0.55, 0.9],
  [0.6, 0.8, 27, 0.35, 1.25],
  [-0.7, 0.6, 61, 0.7, 0.6],
  [0.2, -1.0, 18, 0.22, 1.7],
];

export function getWaveHeight(x, z, t, scale = 1) {
  let h = 0;
  for (const [dx, dz, wl, amp, sp] of WAVES) {
    const freq = (Math.PI * 2) / wl;
    h += amp * scale * Math.sin((dx * x + dz * z) * freq + t * sp);
  }
  return h;
}

function buildOceanGLSL() {
  // emit a GLSL array literal + loop-unrolled height/normal computation
  let consts = '';
  WAVES.forEach((w, i) => {
    const [dx, dz, wl, amp, sp] = w;
    const freq = (Math.PI * 2) / wl;
    consts += `  addWave(pos, t, vec2(${dx.toFixed(3)}, ${dz.toFixed(3)}), ${freq.toFixed(6)}, ${amp.toFixed(4)}, ${sp.toFixed(3)}, height, dHeight);\n`;
  });
  return consts;
}

const OCEAN_VERT = /* glsl */ `
uniform float uTime;
uniform float uWaveScale;
uniform vec2 uCenter;
varying vec3 vWorldPos;
varying vec3 vNormal;

void addWave(vec2 pos, float t, vec2 dir, float freq, float amp, float sp,
             inout float height, inout vec2 dHeight) {
  float phase = dot(dir, pos) * freq + t * sp;
  float s = sin(phase);
  float c = cos(phase);
  height += amp * s;
  dHeight += amp * freq * dir * c;
}

void main() {
  // world XZ of this vertex (plane is centred under the boat via uCenter)
  vec2 pos = position.xy + uCenter;
  float t = uTime;
  float height = 0.0;
  vec2 dHeight = vec2(0.0);
${buildOceanGLSL()}
  height *= uWaveScale;
  dHeight *= uWaveScale;

  vec3 worldPos = vec3(pos.x, height, pos.y);
  vWorldPos = worldPos;
  vNormal = normalize(vec3(-dHeight.x, 1.0, -dHeight.y));

  gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
}
`;

const OCEAN_FRAG = /* glsl */ `
precision highp float;
uniform vec3 uSunDir;
uniform vec3 uCamPos;
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uSky;
uniform vec3 uSunColor;
varying vec3 vWorldPos;
varying vec3 vNormal;

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCamPos - vWorldPos);

  float fres = pow(clamp(1.0 - max(dot(N, V), 0.0), 0.0, 1.0), 3.0);
  fres = mix(0.03, 1.0, fres);

  float facing = clamp(dot(N, vec3(0.0, 1.0, 0.0)), 0.0, 1.0);
  vec3 water = mix(uDeep, uShallow, pow(facing, 3.0) * 0.6 + 0.1);

  // specular sun glint
  vec3 H = normalize(uSunDir + V);
  float spec = pow(max(dot(N, H), 0.0), 120.0);

  vec3 col = mix(water, uSky, fres);
  col += uSunColor * spec * 1.4;

  // fade to sky colour at the far horizon to hide the plane edge
  float dist = length(vWorldPos.xz - uCamPos.xz);
  float horizon = smoothstep(700.0, 1500.0, dist);
  col = mix(col, uSky, horizon);

  gl_FragColor = vec4(col, 1.0);
}
`;

const SKY_FRAG = /* glsl */ `
precision highp float;
uniform vec3 uTop;
uniform vec3 uHorizon;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
varying vec3 vDir;

void main() {
  vec3 dir = normalize(vDir);
  float h = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 sky = mix(uHorizon, uTop, pow(h, 0.8));

  float sun = max(dot(dir, normalize(uSunDir)), 0.0);
  vec3 glow = uSunColor * pow(sun, 8.0) * 0.6;
  vec3 disc = uSunColor * smoothstep(0.9975, 0.9990, sun) * 2.0;

  gl_FragColor = vec4(sky + glow + disc, 1.0);
}
`;

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0);
  gl_Position = p.xyww; // force to far plane
}
`;

export class Environment {
  constructor(scene, palette = {}) {
    this.scene = scene;
    this.oceanSize = 3200;

    const sunDir = new THREE.Vector3(0.5, 0.72, 0.35).normalize();
    this.sunDir = sunDir;

    const deep = new THREE.Color(palette.deep ?? 0x0b3a54);
    const shallow = new THREE.Color(palette.shallow ?? 0x2a86a8);
    const sky = new THREE.Color(palette.sky ?? 0x9fc6dd);
    const sunColor = new THREE.Color(palette.sun ?? 0xffe7b0);
    const skyTop = new THREE.Color(palette.skyTop ?? 0x2f6ea0);

    // ---- Sky dome -----------------------------------------------------------
    this.skyUniforms = {
      uTop: { value: skyTop },
      uHorizon: { value: sky },
      uSunDir: { value: sunDir },
      uSunColor: { value: sunColor },
    };
    const skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
    });
    const sky_ = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), skyMat);
    sky_.frustumCulled = false;
    scene.add(sky_);
    this.skyMesh = sky_;

    // ---- Ocean --------------------------------------------------------------
    // A flat (un-rotated) plane: its local XY are treated as world XZ by the
    // vertex shader, which displaces height and computes worldPos directly, so
    // the mesh model matrix is intentionally not used for the water surface.
    const flat = new THREE.PlaneGeometry(this.oceanSize, this.oceanSize, 240, 240);
    this.oceanUniforms = {
      uTime: { value: 0 },
      uWaveScale: { value: 1 },
      uCenter: { value: new THREE.Vector2(0, 0) },
      uSunDir: { value: sunDir },
      uCamPos: { value: new THREE.Vector3() },
      uDeep: { value: deep },
      uShallow: { value: shallow },
      uSky: { value: sky },
      uSunColor: { value: sunColor },
    };
    const oceanMat = new THREE.ShaderMaterial({
      vertexShader: OCEAN_VERT,
      fragmentShader: OCEAN_FRAG,
      uniforms: this.oceanUniforms,
    });
    this.ocean = new THREE.Mesh(flat, oceanMat);
    this.ocean.frustumCulled = false;
    scene.add(this.ocean);

    // ---- Lights (so islands / boat use standard materials) ------------------
    const sun = new THREE.DirectionalLight(sunColor.getHex(), 2.1);
    sun.position.copy(sunDir).multiplyScalar(400);
    scene.add(sun);
    const hemi = new THREE.HemisphereLight(sky.getHex(), deep.getHex(), 0.75);
    scene.add(hemi);
    const ambient = new THREE.AmbientLight(0xffffff, 0.25);
    scene.add(ambient);
    this.sun = sun;

    // fog blends distant islands into the horizon colour
    scene.fog = new THREE.Fog(sky.getHex(), 900, 2100);
    this.baseFogColor = sky.clone();
    scene.background = sky.clone();

    this.waveScale = 1;
    this._targetWaveScale = 1;
    this._fogNear = scene.fog.near;
    this._fogFar = scene.fog.far;
    this._targetFogNear = scene.fog.near;
    this._targetFogFar = scene.fog.far;
  }

  // Translate the local weather sample into sea state + visibility targets.
  setConditions(weather) {
    const kind = weather?.kind;
    const inten = weather?.intensity ?? 0;
    let waveScale = 1;
    let fogNear = 900;
    let fogFar = 2100;
    if (kind === 'storm') {
      waveScale = 1 + 1.4 * inten;
      fogNear = 400;
      fogFar = 1300 - 300 * inten;
    } else if (kind === 'squall') {
      waveScale = 1 + 0.7 * inten;
      fogNear = 600;
      fogFar = 1600;
    } else if (kind === 'fog') {
      fogNear = 120;
      fogFar = 720 - 320 * inten;
    } else if (kind === 'sun') {
      waveScale = Math.max(0.55, 1 - 0.35 * inten);
    }
    this._targetWaveScale = waveScale;
    this._targetFogNear = fogNear;
    this._targetFogFar = fogFar;
  }

  update(dt, t, camera, boatPos) {
    const k = Math.min(1, dt * 1.5);
    this.waveScale += (this._targetWaveScale - this.waveScale) * k;
    this._fogNear += (this._targetFogNear - this._fogNear) * k;
    this._fogFar += (this._targetFogFar - this._fogFar) * k;
    this.scene.fog.near = this._fogNear;
    this.scene.fog.far = this._fogFar;
    this.oceanUniforms.uTime.value = t;
    this.oceanUniforms.uWaveScale.value = this.waveScale;
    this.oceanUniforms.uCamPos.value.copy(camera.position);
    // recentre the ocean patch under the boat so it reads as endless (uCenter
    // drives the shader directly; the mesh transform is unused for the surface)
    this.oceanUniforms.uCenter.value.set(Math.round(boatPos.x), Math.round(boatPos.z));
  }
}
