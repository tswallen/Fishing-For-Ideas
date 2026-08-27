import * as THREE from 'three';
import { DEG, smoothstep } from '../util/math.js';

const ZONE_STYLE = {
  wind: { color: 0x8fd6ff, label: 'Wind' },
  current: { color: 0x4fd6a0, label: 'Current' },
  weather: { color: 0xb9a7d6, label: 'Weather' },
};

const WEATHER_LABEL = {
  storm: 'Storm',
  fog: 'Fog Bank',
  sun: 'Sun Break',
  squall: 'Squall',
};

// direction (deg, blowing/flowing toward) -> unit XZ vector
function dirVec(deg) {
  const r = deg * DEG;
  return { x: Math.sin(r), z: -Math.cos(r) };
}

export class Zones {
  constructor(scene, map) {
    this.map = map;
    this.zones = map.zones ?? [];
    this.prevailingWind = map.wind ?? { direction: 0, strength: 8 };
    this.group = new THREE.Group();
    scene.add(this.group);

    for (const z of this.zones) this._buildVisual(z);

    this._buildRain();
  }

  _buildVisual(z) {
    const style = ZONE_STYLE[z.type] ?? ZONE_STYLE.weather;
    const g = new THREE.Group();
    g.position.set(z.x, 0, z.z);

    // flat translucent ring marking the zone footprint on the water
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(z.radius * 0.9, z.radius, 48),
      new THREE.MeshBasicMaterial({
        color: style.color,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.6;
    g.add(ring);
    z._ring = ring;

    // soft inner fill
    const fill = new THREE.Mesh(
      new THREE.CircleGeometry(z.radius, 48),
      new THREE.MeshBasicMaterial({
        color: style.color,
        transparent: true,
        opacity: 0.06,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    fill.rotation.x = -Math.PI / 2;
    fill.position.y = 0.5;
    g.add(fill);

    // direction arrow for wind / current zones
    if (z.type === 'wind' || z.type === 'current') {
      const arrow = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({ color: style.color, transparent: true, opacity: 0.6 });
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, z.radius * 0.7, 8), mat);
      shaft.rotation.z = Math.PI / 2;
      shaft.position.x = z.radius * 0.05;
      const head = new THREE.Mesh(new THREE.ConeGeometry(5, 12, 8), mat);
      head.rotation.z = -Math.PI / 2;
      head.position.x = z.radius * 0.4;
      arrow.add(shaft, head);
      arrow.position.y = 3;
      arrow.rotation.y = -z.direction * DEG + Math.PI / 2; // point toward flow direction
      g.add(arrow);
      z._arrow = arrow;
    }

    this.group.add(g);
    z._group = g;
  }

  _buildRain() {
    const n = 900;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 120;
      pos[i * 3 + 1] = Math.random() * 90;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 120;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xbcd2de,
      size: 0.5,
      transparent: true,
      opacity: 0.5,
    });
    this.rain = new THREE.Points(geo, mat);
    this.rain.visible = false;
    this.rain.frustumCulled = false;
    this.group.add(this.rain);
  }

  // Sample the environment at a world position.
  sample(x, z) {
    // wind: start from prevailing, override inside a wind zone (nearest wins)
    let windDir = this.prevailingWind.direction;
    let windStr = this.prevailingWind.strength;
    let cur = { x: 0, z: 0, strength: 0 };
    let weather = null;
    let activeZone = null;
    let bestWindD = Infinity;
    let bestWeatherI = 0;

    for (const zone of this.zones) {
      const d = Math.hypot(x - zone.x, z - zone.z);
      if (d > zone.radius) continue;
      const falloff = 1 - smoothstep(zone.radius * 0.6, zone.radius, d); // 1 at core -> 0 at edge
      if (zone.type === 'wind' && d < bestWindD) {
        bestWindD = d;
        windDir = zone.direction;
        windStr = this.prevailingWind.strength * (1 - falloff) + zone.strength * falloff;
        if (!activeZone) activeZone = zone;
      } else if (zone.type === 'current') {
        const v = dirVec(zone.direction);
        const s = zone.strength * falloff;
        cur.x += v.x * s;
        cur.z += v.z * s;
        cur.strength += s;
        if (!activeZone) activeZone = zone;
      } else if (zone.type === 'weather') {
        const inten = zone.intensity * falloff;
        if (inten > bestWeatherI) {
          bestWeatherI = inten;
          weather = { kind: zone.weather, intensity: inten };
          activeZone = zone;
        }
      }
    }

    const wv = dirVec(windDir);
    return {
      wind: { dir: windDir, strength: windStr, x: wv.x * windStr, z: wv.z * windStr },
      current: cur,
      weather,
      zone: activeZone,
    };
  }

  // Human-readable status for the HUD.
  describe(sampleResult) {
    const z = sampleResult.zone;
    if (!z) return { name: 'Open Water', detail: 'Prevailing winds' };
    const style = ZONE_STYLE[z.type];
    if (z.type === 'weather') {
      return {
        name: WEATHER_LABEL[z.weather] ?? 'Weather',
        detail: `Intensity ${(sampleResult.weather?.intensity ?? z.intensity).toFixed(2)}`,
      };
    }
    if (z.type === 'wind') {
      return { name: `${style.label} Zone`, detail: `${z.strength.toFixed(0)} kn shifting wind` };
    }
    return { name: `${style.label} Zone`, detail: `Drift ${z.strength.toFixed(1)} kn` };
  }

  update(dt, t, camera, weather) {
    // gently pulse zone rings
    for (const z of this.zones) {
      if (z._ring) z._ring.material.opacity = 0.2 + Math.sin(t * 1.5 + z.x) * 0.08 + 0.12;
    }
    // rain follows the camera when in stormy weather
    const stormy = weather && (weather.kind === 'storm' || weather.kind === 'squall');
    if (stormy) {
      this.rain.visible = true;
      this.rain.position.set(camera.position.x, 0, camera.position.z);
      const p = this.rain.geometry.attributes.position;
      const fall = (weather.kind === 'storm' ? 70 : 45) * dt;
      for (let i = 0; i < p.count; i++) {
        let y = p.getY(i) - fall;
        if (y < 0) y = 90;
        p.setY(i, y);
      }
      p.needsUpdate = true;
      this.rain.material.opacity = 0.5 * weather.intensity + 0.15;
    } else {
      this.rain.visible = false;
    }
  }
}
