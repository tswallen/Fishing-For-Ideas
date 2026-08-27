import { clamp, lerp } from '../util/math.js';

const DAY = 86400000;
// age range over which fish grow / fade: 0 days .. this many days
const MAX_AGE_DAYS = 365 * 3;

// A tolerant CSV parser: handles quoted fields, embedded commas and quotes,
// and CRLF. Returns array of row objects keyed by header.
export function parseCSV(text) {
  const rows = [];
  let field = '';
  let record = [];
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      record.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      record.push(field);
      field = '';
      if (record.length > 1 || record[0] !== '') rows.push(record);
      record = [];
    } else {
      field += c;
    }
  }
  if (field !== '' || record.length) {
    record.push(field);
    rows.push(record);
  }
  if (!rows.length) return [];

  const header = rows[0].map((h) => h.trim().toLowerCase());
  return rows.slice(1).map((r) => {
    const obj = {};
    header.forEach((h, i) => (obj[h] = (r[i] ?? '').trim()));
    return obj;
  });
}

// simple string hash -> [0,1) for a stable per-idea hue
function hash01(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 100000) / 100000;
}

export class Ideas {
  constructor(csvText, now = Date.now()) {
    const raw = parseCSV(csvText);
    this.now = now;
    this.list = raw
      .filter((r) => (r.title ?? '').length > 0)
      .map((r) => {
        const title = r.title;
        const updatedStr = r.updated || r.date || r.published || '';
        let updated = Date.parse(updatedStr);
        if (Number.isNaN(updated)) updated = now; // undated -> treat as fresh
        return { title, updatedStr, updated };
      });
    if (!this.list.length) {
      this.list = [{ title: 'A blank page and an open sea', updatedStr: '', updated: now }];
    }
  }

  get count() {
    return this.list.length;
  }

  // Build the visual/gameplay spec for one idea, given its age.
  specFor(entry) {
    const ageDays = clamp((this.now - entry.updated) / DAY, 0, MAX_AGE_DAYS);
    const ageNorm = clamp(ageDays / MAX_AGE_DAYS, 0, 1); // 0 = fresh, 1 = ancient

    // newer fish are slightly smaller, older fish slightly bigger
    const size = lerp(0.72, 1.55, ageNorm);

    // colour: a stable hue per idea; older fish are less saturated & paler
    const hue = hash01(entry.title); // 0..1
    const saturation = lerp(0.85, 0.12, ageNorm);
    const lightness = lerp(0.5, 0.62, ageNorm);

    return {
      title: entry.title,
      updatedStr: entry.updatedStr,
      updated: entry.updated,
      ageDays: Math.round(ageDays),
      ageNorm,
      size,
      hsl: { h: hue, s: saturation, l: lightness },
      ageLabel: ageLabel(ageDays),
    };
  }

  // draw a random idea and return its spec
  draw() {
    const entry = this.list[Math.floor(Math.random() * this.list.length)];
    return this.specFor(entry);
  }
}

function ageLabel(days) {
  if (days < 1) return 'caught fresh today';
  if (days < 30) return `${Math.round(days)} days old`;
  if (days < 365) return `${Math.round(days / 30)} months old`;
  const y = days / 365;
  return `${y.toFixed(1)} years old`;
}
