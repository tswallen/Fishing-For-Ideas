import { Game } from './game.js';
import { Ideas } from './fishing/ideas.js';
import { generateMap } from './world/mapGenerator.js';

const BASE = import.meta.env.BASE_URL;
const $status = document.getElementById('overlay-status');
const $start = document.getElementById('start-btn');
const $overlay = document.getElementById('overlay');

async function fetchText(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} -> ${res.status}`);
  return res.text();
}

// Query params let players share worlds:
//   ?seed=1234           generate a fresh map from a seed (client-side)
//   ?map=/maps/foo.json  load a specific map file
//   ?ideas=/data/x.csv   load a specific idea set
async function loadMap(params) {
  if (params.has('seed')) {
    const seed = parseInt(params.get('seed'), 10);
    return generateMap({ seed });
  }
  const url = params.get('map') || `${BASE}maps/default.json`;
  try {
    return JSON.parse(await fetchText(url));
  } catch (err) {
    console.warn('Map load failed, generating a random one:', err);
    return generateMap({});
  }
}

async function loadIdeas(params) {
  const url = params.get('ideas') || `${BASE}data/ideas.csv`;
  try {
    return new Ideas(await fetchText(url));
  } catch (err) {
    console.warn('Ideas CSV load failed, using a fallback set:', err);
    return new Ideas('title,updated\n"An idea that got away",2025-01-01\n');
  }
}

async function boot() {
  const params = new URLSearchParams(location.search);
  try {
    $status.textContent = 'Charting the waters…';
    const [map, ideas] = await Promise.all([loadMap(params), loadIdeas(params)]);

    $status.textContent = `Ready — "${map.name}" · ${ideas.count} ideas in the water`;
    const canvas = document.getElementById('scene');
    const game = new Game(canvas, map, ideas);
    window.__game = game; // handy for tinkering in the console

    $start.disabled = false;
    $start.addEventListener('click', () => {
      $overlay.style.display = 'none';
      game.start();
      canvas.requestPointerLock();
    });
  } catch (err) {
    console.error(err);
    $status.textContent = 'Something went wrong launching the game. Check the console.';
  }
}

boot();
