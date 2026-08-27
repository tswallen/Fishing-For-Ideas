import { TOOLS } from '../player/tools.js';
import { fishSVG } from '../fishing/fish.js';
import { bearingToCardinal, DEG } from '../util/math.js';

export class HUD {
  constructor(map) {
    this.map = map;
    this.$hud = document.getElementById('hud');
    this.$reticle = document.getElementById('reticle');
    this.$heading = document.getElementById('heading-val');
    this.$speed = document.getElementById('speed-val');
    this.$wind = document.getElementById('wind-val');
    this.$sail = document.getElementById('sail-val');
    this.$point = document.getElementById('point-val');
    this.$zoneName = document.getElementById('zone-name');
    this.$zoneDetail = document.getElementById('zone-detail');
    this.$toolbelt = document.getElementById('toolbelt');
    this.$hint = document.getElementById('hint');
    this.compass = document.getElementById('compass');
    this.compassCtx = this.compass.getContext('2d');

    this.$catchModal = document.getElementById('catch-modal');
    this.$catchVis = document.getElementById('catch-fish-vis');
    this.$catchIdea = document.getElementById('catch-idea');
    this.$catchMeta = document.getElementById('catch-meta');
    this.$keep = document.getElementById('keep-btn');
    this.$release = document.getElementById('release-btn');

    this.$journal = document.getElementById('journal');
    this.$journalList = document.getElementById('journal-list');
    document.getElementById('journal-close').addEventListener('click', () => this.toggleJournal(false));

    this.kept = [];

    this._buildToolbelt();
    this._buildToast();
    this._buildChart();
  }

  show() {
    this.$hud.classList.remove('hidden');
  }

  _buildToolbelt() {
    this.$toolbelt.innerHTML = '';
    this.chips = {};
    TOOLS.forEach((t, i) => {
      const el = document.createElement('div');
      el.className = 'tool-chip';
      el.innerHTML = `<span class="icon">${t.icon}</span>${t.name}<span class="key">${i + 1}</span>`;
      this.$toolbelt.appendChild(el);
      this.chips[t.id] = el;
    });
  }

  _buildToast() {
    this.$toast = document.createElement('div');
    this.$toast.id = 'toast';
    this.$hud.appendChild(this.$toast);
    this._toastTimer = null;
  }

  _buildChart() {
    this.$chart = document.createElement('canvas');
    this.$chart.id = 'chart-overlay';
    this.$chart.width = 420;
    this.$chart.height = 420;
    Object.assign(this.$chart.style, {
      position: 'absolute',
      left: '50%',
      top: '50%',
      transform: 'translate(-50%, -50%)',
      background: 'rgba(20, 34, 48, 0.82)',
      border: '1px solid rgba(217,164,65,0.5)',
      borderRadius: '10px',
      display: 'none',
    });
    this.$hud.appendChild(this.$chart);
    this.chartCtx = this.$chart.getContext('2d');
  }

  toast(msg) {
    this.$toast.textContent = msg;
    this.$toast.classList.add('show');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => this.$toast.classList.remove('show'), 2600);
  }

  setActiveTool(tool) {
    for (const id in this.chips) this.chips[id].classList.toggle('active', id === tool.id);
    this.$hint.textContent = tool.hint;
    const reticleOn = tool.rod || tool.fov;
    this.$reticle.classList.toggle('active', !!reticleOn);
    this.$chart.style.display = tool.chart ? 'block' : 'none';
  }

  updateNav({ headingDeg, knots, windDeg, windStr, sailPct, pointName }) {
    this.$heading.textContent = `${headingDeg.toFixed(0)}°`;
    this.$speed.textContent = `${knots.toFixed(1)} kn`;
    this.$wind.textContent = `${bearingToCardinal(windDeg)} ${windStr.toFixed(0)} kn`;
    this.$sail.textContent = `${sailPct.toFixed(0)}%`;
    this.$point.textContent = pointName;
    this._drawCompass(headingDeg, windDeg);
  }

  setZone({ name, detail }) {
    this.$zoneName.textContent = name;
    this.$zoneDetail.textContent = detail;
  }

  _drawCompass(headingDeg, windDeg) {
    const ctx = this.compassCtx;
    const w = this.compass.width;
    const r = w / 2 - 8;
    const cx = w / 2;
    const cy = w / 2;
    ctx.clearRect(0, 0, w, w);

    // dial background
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(10,22,34,0.6)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(217,164,65,0.7)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-headingDeg * DEG); // rotate the world so the bow points up

    const marks = [
      ['N', 0, '#d9a441'],
      ['E', 90, '#f4ecd8'],
      ['S', 180, '#f4ecd8'],
      ['W', 270, '#f4ecd8'],
    ];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 13px Trebuchet MS, sans-serif';
    for (const [label, deg, color] of marks) {
      const a = deg * DEG - Math.PI / 2;
      const mx = Math.cos(a) * (r - 14);
      const my = Math.sin(a) * (r - 14);
      ctx.fillStyle = color;
      ctx.fillText(label, mx, my);
    }

    // wind arrow (points the way the wind blows), in world space
    const wa = windDeg * DEG - Math.PI / 2;
    ctx.strokeStyle = '#8fd6ff';
    ctx.fillStyle = '#8fd6ff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-Math.cos(wa) * (r - 30), -Math.sin(wa) * (r - 30));
    ctx.lineTo(Math.cos(wa) * (r - 30), Math.sin(wa) * (r - 30));
    ctx.stroke();
    ctx.beginPath();
    const hx = Math.cos(wa) * (r - 30);
    const hy = Math.sin(wa) * (r - 30);
    ctx.arc(hx, hy, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // fixed boat pointer (always up = bow)
    ctx.fillStyle = '#f4ecd8';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 10);
    ctx.lineTo(cx - 6, cy + 8);
    ctx.lineTo(cx + 6, cy + 8);
    ctx.closePath();
    ctx.fill();
  }

  // ---- Catch modal --------------------------------------------------------
  showCatch(spec, { onKeep, onRelease }) {
    this.$catchVis.innerHTML = fishSVG(spec);
    this.$catchIdea.textContent = spec.title;
    const dateTxt = spec.updatedStr ? `Updated ${spec.updatedStr} · ` : '';
    this.$catchMeta.textContent = `${dateTxt}${spec.ageLabel} · ${sizeWord(spec.size)}`;
    this.$catchModal.classList.remove('hidden');

    const keep = () => {
      cleanup();
      this.addJournal(spec);
      onKeep?.();
    };
    const release = () => {
      cleanup();
      onRelease?.();
    };
    const cleanup = () => {
      this.$catchModal.classList.add('hidden');
      this.$keep.removeEventListener('click', keep);
      this.$release.removeEventListener('click', release);
      this._catchKeys = null;
    };
    this.$keep.addEventListener('click', keep);
    this.$release.addEventListener('click', release);
    this._catchKeys = { keep, release };
  }

  handleCatchKey(k) {
    if (!this._catchKeys) return false;
    if (k === 'k') {
      this._catchKeys.keep();
      return true;
    }
    if (k === 'r') {
      this._catchKeys.release();
      return true;
    }
    return false;
  }

  get catchOpen() {
    return !!this._catchKeys;
  }

  addJournal(spec) {
    this.kept.push(spec);
    this._renderJournal();
  }

  _renderJournal() {
    this.$journalList.innerHTML = '';
    if (!this.kept.length) {
      const li = document.createElement('li');
      li.className = 'empty';
      li.textContent = 'No ideas kept yet — cast a line.';
      this.$journalList.appendChild(li);
      return;
    }
    for (const s of [...this.kept].reverse()) {
      const li = document.createElement('li');
      const idea = document.createElement('span');
      idea.className = 'idea';
      idea.textContent = s.title;
      const age = document.createElement('span');
      age.className = 'age';
      age.textContent = s.ageLabel;
      li.append(idea, age);
      this.$journalList.appendChild(li);
    }
  }

  toggleJournal(force) {
    const show = force ?? this.$journal.classList.contains('hidden');
    if (show) this._renderJournal();
    this.$journal.classList.toggle('hidden', !show);
    return show;
  }

  get journalOpen() {
    return !this.$journal.classList.contains('hidden');
  }

  // ---- Chart overlay ------------------------------------------------------
  drawChart(boat) {
    if (this.$chart.style.display === 'none') return;
    const ctx = this.chartCtx;
    const S = this.$chart.width;
    const pad = 24;
    const world = this.map.size;
    const scale = (S - pad * 2) / world;
    const toX = (x) => pad + (x + world / 2) * scale;
    const toY = (z) => pad + (z + world / 2) * scale;

    ctx.clearRect(0, 0, S, S);
    ctx.fillStyle = 'rgba(20,70,100,0.35)';
    ctx.fillRect(pad, pad, S - pad * 2, S - pad * 2);
    ctx.strokeStyle = 'rgba(217,164,65,0.5)';
    ctx.strokeRect(pad, pad, S - pad * 2, S - pad * 2);

    // zones
    for (const z of this.map.zones) {
      const col = z.type === 'wind' ? '143,214,255' : z.type === 'current' ? '79,214,160' : '185,167,214';
      ctx.fillStyle = `rgba(${col},0.18)`;
      ctx.beginPath();
      ctx.arc(toX(z.x), toY(z.z), z.radius * scale, 0, Math.PI * 2);
      ctx.fill();
    }
    // hotspots
    ctx.fillStyle = 'rgba(217,164,65,0.14)';
    for (const h of this.map.hotspots) {
      ctx.beginPath();
      ctx.arc(toX(h.x), toY(h.z), h.radius * scale, 0, Math.PI * 2);
      ctx.fill();
    }
    // islands
    for (const isl of this.map.islands) {
      ctx.fillStyle = '#6a8b4a';
      ctx.beginPath();
      ctx.arc(toX(isl.x), toY(isl.z), Math.max(3, isl.radius * scale), 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(217,196,138,0.8)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    // boat marker
    const bx = toX(boat.pos.x);
    const by = toY(boat.pos.z);
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(boat.heading);
    ctx.fillStyle = '#d9a441';
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(-5, 6);
    ctx.lineTo(5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // title
    ctx.fillStyle = '#f4ecd8';
    ctx.font = 'bold 14px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(this.map.name, S / 2, 16);
  }
}

function sizeWord(size) {
  if (size < 0.9) return 'a small, fresh catch';
  if (size < 1.15) return 'a fair-sized fish';
  if (size < 1.4) return 'a big old fish';
  return 'a hefty, ancient specimen';
}
