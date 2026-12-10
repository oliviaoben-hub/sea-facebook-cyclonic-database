/* =========================================================
   SEA Facebook Database — Cyclone view (prototype)
   Reads the same data/images.csv and data/comments.csv as the
   main site and arranges the archive as a tropical cyclone:
   a calm eye, spiral rain bands that turn slowly anticlockwise,
   images drawn inward along the bands, and comment images
   thrown outward as debris.
   ========================================================= */

// ---------- STORM SETTINGS: change these to change the feel ----------
const STORM = {
  arms: 4,              // number of spiral rain bands
  twist: 3,           // how tightly the bands curl (higher = more spiral)
  bandWidth: 0.3,       // how wide each band is (radians). Lower = sharper bands
  eye: 100,             // radius of the calm eye (px)
  spacing: 200,         // room per image; bigger = a wider, looser storm
  spin: 0.080,          // turning speed near the eye (radians per second)
  inflow: 9,            // how fast images drift inward along the bands (px per second)
  outflow: 6,           // how fast comment images drift outward (px per second)
  largest: 1.2,        // image size near the eyewall (1 = 170px)
  smallest: 0.5,       // image size at the outer edge
  tilt: 10              // random tilt of each image, in degrees
};

// ---------- FILTER SETTINGS: how matches are laid out when you search or filter ----------
// Matching images leave the rain bands and spread out evenly around the eye,
// so they don't pile on top of each other. Everything else moves out of the way.
const FOCUS = {
  size: 0.9,            // image size while filtered (1 = 170px)
  gap: 1.3,             // room around each image: 1 = edges touching, bigger = more space
  spin: 0.5             // how fast the group turns, compared with the storm (0 = still)
};


// ---------- BACKGROUND SETTINGS ----------
// Three layers, from the back: the blue grid, your map, then the storm.

// The grid: a pale blue sea with lines, like a chart.
// Use the same numbers as GRID SETTINGS in app.js and the two views match:
// when the page opens, the lines look exactly like the wall view's grid.
const GRID = {
  background: '#ffffff',   // the background colour (same as WALL_GRID in app.js)
  line: '#ffffff',         // the grid line colour (same colour = no visible lines)
  spacing: 20,            // distance between lines (same number as in app.js)
  thickness: 1,            // line thickness (same number as in app.js)
  speed: 0.45,             // the wall grid's speed in app.js; keeps the sizes matching
  show: true               // false = no grid, just the background colour
};

// Your map: put your file in the images folder and write its name below.
// Export it with a transparent background so the blue grid shows through
// around the land. If the file isn't there, only the grid shows.
const MAP = {
  file: 'images/cyclone-map.png',  // your map (PNG, JPG, WebP or SVG)
  width: 2400,          // how wide the map is drawn, in px (at normal zoom)
  x: 0,                 // move the map left (−) or right (+) so the eye sits where you want
  y: 0,                 // move the map up (−) or down (+)
  opacity: 1            // 1 = solid, 0.5 = half see-through
};


// ---------- EYE SETTINGS: your own logo in the centre of the storm ----------
// Put your logo in the images folder and write its name below. A PNG or SVG
// with a transparent background looks best. If the file isn't there, the eye
// stays a soft circle with the title in it.
const EYE = {
  logo: 'images/cyclone-logo.png',  // your logo (PNG, SVG, WebP or JPG)
  size: 4,              // 1 = fills the eye; 0.6 = smaller, 1.4 = bigger
  spin: true           // true = the logo turns slowly with the storm
};


// ---------- TRACK SETTINGS: the storm's path across the map ----------
// Points the eye travels through, in order, measured in px from the centre
// of the map (x: − is west/left, + is east/right; y: − is north/up, + is south/down).
// To find a spot: hold Alt (Option on a Mac) and click on the map. Its
// numbers appear at the top of the screen, ready to copy here.
const TRACK = {
  travel: false,     // false = the storm stays still, its eye in the centre of the screen.
                     // true = the storm travels along the points below
  points: [
    [1600, 450],     // forms over the open sea to the east
    [800, 250],
    [100, 50],       // crosses the islands
    [-600, -200],
    [-1300, -600]    // reaches the mainland and weakens
  ],
  speed: 22,         // px per second. 0 = the storm stays still
  fadeTime: 4,       // seconds to dissolve at the end and re-form at the start
  follow: false      // true = the view follows the storm and the map slides beneath it
};


// ---------- 1. Parts of the page ----------
const storm      = document.getElementById('storm');
const field      = document.getElementById('field');
const countText  = document.getElementById('count');
const searchBox  = document.getElementById('search');
const tagMenu    = document.getElementById('filter-tag');
const labelMenu  = document.getElementById('filter-label');
const collMenu   = document.getElementById('filter-collection');
// Tags, labels and collections can each hold several picks (see multi-filter.js)
[tagMenu, labelMenu, collMenu].forEach(MultiPick.setup);
const pauseBtn   = document.getElementById('pause');
const viewer     = document.getElementById('cy-viewer');
const eyeEl      = document.getElementById('eye');


// ---------- 2. Reading the spreadsheets (same as the main site) ----------
function parseCSV(text) {
  const rows = [];
  let row = [], cell = '', inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') { inQuotes = false; }
      else { cell += ch; }
    } else if (ch === '"') { inQuotes = true; }
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else { cell += ch; }
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  if (rows.length === 0) return [];
  const headers = rows.shift().map(h => h.trim().replace(/^﻿/, ''));
  return rows
    .filter(r => r.some(c => c.trim() !== ''))
    .map(r => { const o = {}; headers.forEach((h, i) => o[h] = (r[i] || '').trim()); return o; });
}
const splitList = v => v ? v.split(';').map(s => s.trim()).filter(Boolean) : [];

async function readCSV(path) {
  try {
    const res = await fetch(path);
    return res.ok ? parseCSV(await res.text()) : [];
  } catch (e) { return []; }
}

function formatDate(value) {
  const m = (value || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return value || '';
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return `${Number(m[3])} ${months[Number(m[2]) - 1]} ${m[1]}`;
}

// Repeatable random numbers, so the storm forms the same way each visit
function seeded(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return () => {
    h += 0x6D2B79F5;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}


// ---------- 3. The storm's contents ----------
let bits = [];          // every image in the storm (posts and debris)
let rMax = 600;         // outer edge of the storm
let focusEdge = 0;      // while filtering: the outer edge of the group of matches

async function load() {
  const [imageRows, commentRows] = await Promise.all([readCSV('data/images.csv'), readCSV('data/comments.csv')]);
  if (!imageRows.length) {
    countText.textContent = 'Error';
    field.innerHTML = '<p class="empty">Could not load data/images.csv. Open this page with Live Server.</p>';
    return;
  }

  const posts = imageRows.map(row => ({
    id: row['ID'] || row['Image'],
    title: row['Title'] || '', author: row['Author'] || '', date: row['Date'] || '',
    tags: splitList(row['Tags']), labels: splitList(row['Labels']),
    collections: splitList(row['Collection']),
    image: 'images/' + row['Image'], notes: row['Notes'] || '',
    comments: []
  }));
  const byId = new Map(posts.map(p => [p.id, p]));

  const debris = [];
  commentRows.forEach(row => {
    const post = byId.get(row['Image ID']);
    if (!post) return;
    const c = {
      id: row['Comment ID'] || '', replyTo: row['Reply To'] || '',
      name: row['Name'] || '', date: row['Date'] || '',
      text: row['Comment'] || '', translation: row['Translation'] || '',
      image: row['Comment Image'] ? 'images/comments/' + row['Comment Image'] : '',
      caption: row['Image Caption'] || '',
      tags: splitList(row['Image Tags']), labels: splitList(row['Image Labels']),
      collections: splitList(row['Image Collection']),
      post
    };
    post.comments.push(c);
    if (c.image) debris.push(c);
  });

  // Each post's searchable words include its comments
  posts.forEach(p => {
    p.words = [p.title, p.author, ...p.tags, ...p.labels, ...p.collections,
               ...p.comments.map(c => [c.name, c.text, c.translation].join(' '))].join(' ').toLowerCase();
  });
  debris.forEach(c => {
    c.words = [c.caption, c.name, c.text, c.translation, ...c.tags, ...c.labels, ...c.collections].join(' ').toLowerCase();
  });

  // The storm's size depends on how much it holds
  const total = posts.length + debris.length;
  rMax = STORM.eye + Math.sqrt(total * STORM.spacing * STORM.spacing / Math.PI) * 1.15;

  // Posts sit in the rain bands, denser towards the eyewall
  posts.forEach((p, i) => {
    const rand = seeded('post' + p.id + i);
    const u = Math.pow(rand(), 0.85);
    bits.push(makeBit({
      kind: 'post', data: p,
      arm: Math.floor(rand() * STORM.arms),
      offset: (rand() + rand() - 1) * STORM.bandWidth * 1.6,   // most images near the band's centre line
      r: STORM.eye + u * (rMax - STORM.eye),
      tilt: (rand() - 0.5) * 2 * STORM.tilt
    }));
  });

  // Comment images sit between the bands, in the outer part of the storm
  debris.forEach((c, i) => {
    const rand = seeded('debris' + (c.id || c.image) + i);
    bits.push(makeBit({
      kind: 'debris', data: c,
      arm: Math.floor(rand() * STORM.arms) + 0.5,       // halfway between two bands
      offset: (rand() - 0.5) * STORM.bandWidth * 2.5,
      r: STORM.eye + (0.35 + rand() * 0.65) * (rMax - STORM.eye),
      tilt: (rand() - 0.5) * 4 * STORM.tilt
    }));
  });

  fillMenu(tagMenu,   bits.flatMap(b => b.data.tags));
  fillMenu(labelMenu, bits.flatMap(b => b.data.labels));
  fillMenu(collMenu,  bits.flatMap(b => b.data.collections));

  addMap();
  addLogo();
  fitToScreen();
  applyFilters();
  loadAbout();
  requestAnimationFrame(frame);
}

// Draws the grid lines. When the page opens they're the same size on screen
// as the wall view's grid; zooming in or out then scales them with the map.
let gridZoom = 1;                   // the zoom when the page opened
function paintGrid() { gridZoom = zoom; }
function drawGrid(centreX, centreY) {
  const grid = document.querySelector('.storm-grid');
  if (!grid || !GRID.show) return;
  const gap = GRID.spacing * GRID.speed * (zoom / gridZoom);    // px on screen
  const thick = Math.max(1, Math.round(GRID.thickness * GRID.speed));
  if (grid.dataset.gap !== gap.toFixed(2)) {
    grid.dataset.gap = gap.toFixed(2);
    grid.style.backgroundImage =
      `linear-gradient(to right, ${GRID.line} ${thick}px, transparent ${thick}px), ` +
      `linear-gradient(to bottom, ${GRID.line} ${thick}px, transparent ${thick}px)`;
    grid.style.backgroundSize = `${gap}px ${gap}px`;
  }
  // a crossing sits at the centre of the map, so the grid moves with it
  grid.style.backgroundPosition = `${centreX % gap}px ${centreY % gap}px`;
}

// The map sits underneath the storm. It moves and zooms with the view,
// but doesn't spin: the storm turns over it, like a satellite picture.
function addMap() {
  // Layer 1: the blue grid. It moves and zooms with the view but doesn't spin.
  document.documentElement.style.setProperty('--sea', GRID.background);
  const grid = document.createElement('div');
  grid.className = 'storm-grid';
  grid.style.backgroundColor = GRID.background;
  document.body.prepend(grid);       // drawn at screen size, behind the storm

  // Layer 2: your map, on top of the grid
  if (!MAP.file) return;
  const map = document.createElement('img');
  map.className = 'storm-map';
  map.src = MAP.file;
  map.alt = '';
  map.draggable = false;
  map.style.width = MAP.width + 'px';
  map.style.opacity = MAP.opacity;
  map.style.transform = `translate(calc(-50% + ${MAP.x}px), calc(-50% + ${MAP.y}px))`;
  map.addEventListener('error', () => { map.remove(); fitToScreen(); });   // no map file yet: show nothing
  grid.after(map);
}

// Your logo in the eye. It only replaces the circle once the file has loaded,
// so a missing or misspelt file just leaves the circle and title as they were.
let eyeLogo = null;
function addLogo() {
  if (!EYE.logo) return;
  const img = document.createElement('img');
  img.className = 'eye-logo';
  img.alt = '';                      // the eye button already has a label
  img.draggable = false;
  img.addEventListener('load', () => {
    eyeEl.appendChild(img);
    eyeEl.classList.add('has-logo');
    eyeLogo = img;
  });
  img.src = EYE.logo;
}

// Builds the button for one image in the storm
function makeBit(b) {
  const el = document.createElement('button');
  el.className = 'bit' + (b.kind === 'debris' ? ' debris' : '');
  const img = document.createElement('img');
  img.src = b.kind === 'post' ? b.data.image : b.data.image;
  img.alt = b.kind === 'post' ? b.data.title : b.data.caption;
  img.draggable = false;
  img.loading = 'lazy';
  const cap = document.createElement('span');
  cap.className = 'cap';
  cap.textContent = b.kind === 'post' ? b.data.title
    : (b.data.caption || (b.data.name ? 'Image from ' + b.data.name : 'Image from a comment'));
  el.append(img, cap);
  el.addEventListener('click', () => { if (!moved) openViewer(b); });
  field.appendChild(el);
  return Object.assign(b, { el, shown: b.r, fade: 0, match: true, alpha: 0,
                            mix: 0, slot: 0, slotR: 0, slotA: 0 });
}

function fillMenu(menu, values) {
  [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b)).forEach(v => {
    const o = document.createElement('option');
    o.value = o.textContent = v;
    menu.appendChild(o);
  });
}


// ---------- 4. Filters: matches are pulled toward the eye ----------
function applyFilters() {
  const words = searchBox.value.toLowerCase().trim();
  // every picked tag, label and collection: an image must have ALL of them
  const tags = MultiPick.values(tagMenu), labels = MultiPick.values(labelMenu), colls = MultiPick.values(collMenu);
  const filtering = !!(words || tags.length || labels.length || colls.length);
  let n = 0;
  bits.forEach(b => {
    const d = b.data;
    b.match = tags.every(t => d.tags.includes(t)) &&
              labels.every(l => d.labels.includes(l)) &&
              colls.every(c => d.collections.includes(c)) &&
              (!words || words.split(/\s+/).every(w => d.words.includes(w)));
    b.pulled = filtering && b.match;
    b.el.classList.toggle('faded', !b.match);
    if (b.match) n++;
  });

  // Give every match its own spot, evenly spread around the eye like the
  // seeds of a sunflower, so each image has room. The images already
  // nearest the eye get the inner spots, so nothing travels far.
  const matches = bits.filter(b => b.pulled).sort((a, b) => a.shown - b.shown);
  const cell = 170 * FOCUS.size * FOCUS.gap;          // room for one image
  const inner = STORM.eye + cell * 0.6;               // first ring, just outside the eye
  matches.forEach((b, k) => {
    b.slot = k;
    b.slotR = Math.sqrt(inner * inner + k * cell * cell / Math.PI);
    b.slotA = k * 2.39996;                            // the golden angle, in radians
  });
  // Everything else is pushed out beyond the group
  focusEdge = matches.length ? matches[matches.length - 1].slotR + cell : 0;
  countText.textContent = filtering ? `${n} of ${bits.length} images` : `${bits.length} images`;
}
[searchBox].forEach(el => el.addEventListener('input', applyFilters));
[tagMenu, labelMenu, collMenu].forEach(el => el.addEventListener('change', applyFilters));


// ---------- 5. The motion ----------
let rot = 0;                     // how far the storm has turned
let speed = 1, speedTarget = 1;  // eases down when you hover or pause
let paused = false, hovering = false;
let panX = 0, panY = 0, zoom = 1;
let last = performance.now(), frameNo = 0;
let mapCentre = [0, 0];          // where the centre of the map is on screen
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

// Where the storm is along its track
let trackDist = 0, trackX = 0, trackY = 0, stormFade = 1, fadeClock = 0;
const legs = [];
let trackLength = 0;
TRACK.points.forEach((p, i) => {
  if (i === 0) return;
  const q = TRACK.points[i - 1];
  const len = Math.hypot(p[0] - q[0], p[1] - q[1]);
  legs.push({ from: q, to: p, len });
  trackLength += len;
});
function pointOnTrack(d) {
  if (!legs.length) return TRACK.points[0] || [0, 0];
  for (const leg of legs) {
    if (d <= leg.len) {
      const t = leg.len ? d / leg.len : 0;
      return [leg.from[0] + (leg.to[0] - leg.from[0]) * t, leg.from[1] + (leg.to[1] - leg.from[1]) * t];
    }
    d -= leg.len;
  }
  return legs[legs.length - 1].to;
}

function moveAlongTrack(dt) {
  if (!TRACK.travel) {                     // still: the eye sits in the centre of the screen
    trackX = trackY = 0;
    stormFade = 1;
    return;
  }
  if (!trackLength || TRACK.speed <= 0) {
    [trackX, trackY] = TRACK.points[0] || [0, 0];
    stormFade = 1;
    return;
  }
  if (trackDist < trackLength) {
    trackDist += TRACK.speed * speed * dt;
    // dissolve over the last stretch of the track
    const left = (trackLength - trackDist) / (TRACK.speed * TRACK.fadeTime);
    stormFade = Math.max(0, Math.min(1, left));
  } else {
    // end of the track: stay dissolved for a moment, then re-form at the start
    fadeClock += dt * speed;
    stormFade = 0;
    if (fadeClock > 1) { trackDist = 0; fadeClock = 0; }
  }
  if (trackDist < TRACK.speed * TRACK.fadeTime) {           // re-forming at the start
    stormFade = Math.min(stormFade, trackDist / (TRACK.speed * TRACK.fadeTime));
  }
  [trackX, trackY] = pointOnTrack(Math.min(trackDist, trackLength));
}

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  frameNo++;

  speedTarget = paused || reduceMotion.matches ? 0 : hovering ? 0.08 : 1;
  speed += (speedTarget - speed) * Math.min(1, dt * 3);
  if (speedTarget === 0 && speed < 0.003) speed = 0;   // come fully to rest

  // The whole storm turns anticlockwise (as typhoons do north of the equator)
  rot -= STORM.spin * speed * dt;
  // ...and travels along its track
  moveAlongTrack(dt);

  const span = rMax - STORM.eye;
  bits.forEach(b => {
    // Posts are drawn inward along their band and re-form at the edge;
    // comment images are thrown outward and re-form further in
    if (b.kind === 'post') {
      b.r -= STORM.inflow * speed * dt;
      if (b.r < STORM.eye * 0.8) b.r = rMax;
    } else {
      b.r += STORM.outflow * speed * dt;
      if (b.r > rMax * 1.08) b.r = STORM.eye + span * 0.35;
    }

    // Where it sits in the storm. While filtering, images that don't match
    // are pushed outward, beyond the group of matches.
    const pushOut = focusEdge ? Math.max(0, focusEdge - STORM.eye) : 0;
    const target = !b.match ? b.r + pushOut : b.r;
    b.shown += (target - b.shown) * Math.min(1, dt * 2.5);
    // 0 = in the rain bands, 1 = in its own spot in the filtered group
    b.mix += ((b.pulled ? 1 : 0) - b.mix) * Math.min(1, dt * 2.5);

    const r = b.shown;
    const t = Math.max(0, Math.min(1, (r - STORM.eye) / span));   // 0 at eyewall, 1 at the edge
    // Inner parts of the storm turn a little faster than the outer bands
    const swirl = rot * (1.25 - 0.45 * t);
    const angle = swirl + (b.arm / STORM.arms) * Math.PI * 2
                + STORM.twist * Math.log(Math.max(r, 1) / STORM.eye) + b.offset;
    let x = Math.cos(angle) * r, y = Math.sin(angle) * r;
    let size = STORM.largest - (STORM.largest - STORM.smallest) * t;
    // Glide between its place in the bands and its spot in the filtered group
    if (b.mix > 0.001) {
      const a2 = b.slotA + rot * FOCUS.spin;
      x += (Math.cos(a2) * b.slotR - x) * b.mix;
      y += (Math.sin(a2) * b.slotR - y) * b.mix;
      size += (FOCUS.size - size) * b.mix;
    }

    // Fade in at the outer edge, fade out into the eye
    let a = Math.min(1, (rMax * 1.05 - r) / (span * 0.12));
    a = Math.min(a, (r - STORM.eye * 0.8) / (STORM.eye * 0.35));   // dissolves into the eye
    a = Math.max(0, Math.min(1, a));
    if (b.pulled) a = 1;             // matches are always fully shown
    if (!b.match) a *= 0.12;
    b.alpha += (a - b.alpha) * Math.min(1, dt * 4);

    b.el.style.transform = `translate3d(${x + trackX}px, ${y + trackY}px, 0) rotate(${b.tilt}deg) scale(${size})`;
    b.el.style.opacity = (b.alpha * stormFade).toFixed(3);
    // how much this image is shrunk on screen, so its caption can stay a readable size
    b.el.style.setProperty('--shrink', (size * zoom).toFixed(3));
    b.el.style.visibility = stormFade < 0.02 ? 'hidden' : '';
    if (frameNo % 15 === 0) {
      // matches on top of everything else; otherwise inner images on top
      b.el.style.zIndex = b.pulled ? 3000 - b.slot : Math.round(1000 - r / 5);
    }
  });

  // The map's centre on screen. With "follow", the view keeps the storm in place
  // and the map slides underneath instead.
  let centreX = window.innerWidth / 2 + panX, centreY = window.innerHeight / 2 + panY;
  if (TRACK.follow) { centreX -= trackX * zoom; centreY -= trackY * zoom; }
  mapCentre = [centreX, centreY];
  field.style.transform = `translate3d(${centreX}px, ${centreY}px, 0) scale(${zoom})`;
  drawGrid(centreX, centreY);

  // The eye (and logo) grows and shrinks exactly with the storm when you zoom,
  // so it always stays in proportion to it
  const eyeSize = STORM.eye * 2 * zoom * 1.1;
  const eyeX = centreX + trackX * zoom, eyeY = centreY + trackY * zoom;
  eyeEl.style.width = eyeEl.style.height = eyeSize + 'px';
  eyeEl.style.transform = `translate3d(${eyeX - eyeSize / 2}px, ${eyeY - eyeSize / 2}px, 0)`;
  eyeEl.style.opacity = stormFade.toFixed(3);
  eyeEl.style.visibility = stormFade < 0.02 ? 'hidden' : '';
  if (eyeLogo) {
    eyeLogo.style.transform = `scale(${EYE.size})` + (EYE.spin ? ` rotate(${rot}rad)` : '');
  }
  requestAnimationFrame(frame);
}

// Start zoomed so the whole storm fits on screen
function fitToScreen() {
  // Fit the storm, plus the map if there is one and the storm travels across it
  const mapW = TRACK.travel && document.querySelector('.storm-map') ? MAP.width : 0;
  const across = Math.max(rMax * 1.8, mapW);
  const room = Math.min(window.innerWidth / across, (window.innerHeight - 140) / (rMax * 1.8));
  zoom = Math.max(0.15, Math.min(1, room));
  panX = panY = 0;
  paintGrid();
}

// Slow down while hovering an image, so it can be clicked
storm.addEventListener('pointerover', e => { hovering = !!e.target.closest('.bit'); });
storm.addEventListener('pointerleave', () => { hovering = false; });

pauseBtn.addEventListener('click', () => {
  paused = !paused;
  pauseBtn.textContent = paused ? 'Resume' : 'Pause';
});


// ---------- 6. Dragging and zooming the view ----------
let dragging = false, moved = false, lastX = 0, lastY = 0;
function startDrag(e) {
  if (e.button !== 0) return;
  if (e.altKey) { showSpot(e); return; }       // Alt-click: show map coordinates
  dragging = true; moved = false; lastX = e.clientX; lastY = e.clientY;
}
storm.addEventListener('pointerdown', startDrag);

// Alt / Option + click: shows where you clicked, in map numbers for TRACK.points
const spotNote = document.createElement('div');
spotNote.className = 'spot-note';
document.body.appendChild(spotNote);
function showSpot(e) {
  const x = Math.round((e.clientX - mapCentre[0]) / zoom);
  const y = Math.round((e.clientY - mapCentre[1]) / zoom);
  spotNote.textContent = `[${x}, ${y}]`;
  spotNote.classList.add('on');
  clearTimeout(showSpot.timer);
  showSpot.timer = setTimeout(() => spotNote.classList.remove('on'), 6000);
  if (navigator.clipboard) navigator.clipboard.writeText(`[${x}, ${y}],`).catch(() => {});
  moved = true;                                  // so it doesn't also open anything
  setTimeout(() => { moved = false; }, 0);
}
window.addEventListener('pointermove', e => {
  if (!dragging) return;
  const dx = e.clientX - lastX, dy = e.clientY - lastY;
  if (!moved && Math.hypot(dx, dy) < 4) return;
  moved = true;
  storm.classList.add('dragging');
  // Dragging slides the view, to look at the outskirts of the storm.
  // The storm itself stays put; reloading the page puts the eye back in the centre.
  panX += dx; panY += dy;
  lastX = e.clientX; lastY = e.clientY;
});
window.addEventListener('pointerup', () => {
  dragging = false;
  storm.classList.remove('dragging');
  setTimeout(() => { moved = false; }, 0);
});
// Scrolling zooms in and out, towards wherever the pointer is
function wheelZoom(e) {
  e.preventDefault();
  const cx = window.innerWidth / 2 + panX, cy = window.innerHeight / 2 + panY;
  const amount = Math.max(-40, Math.min(40, e.deltaY));
  const next = Math.max(0.2, Math.min(3, zoom * Math.exp(-amount * 0.005)));   // how far out (0.2) and in (3) you can go
  panX += (e.clientX - cx) * (1 - next / zoom);
  panY += (e.clientY - cy) * (1 - next / zoom);
  zoom = next;
}
storm.addEventListener('wheel', wheelZoom, { passive: false });
window.addEventListener('resize', () => fitToScreen());


// ---------- 7. The About panel (opened by the info button): text from index.html ----------
const eyeAbout = document.getElementById('eye-about');
async function loadAbout() {
  try {
    const html = await fetch('index.html').then(r => r.text());
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const about = doc.getElementById('about');
    const box = document.getElementById('eye-about-text');
    if (about) {
      about.querySelectorAll('p').forEach(p => box.appendChild(document.importNode(p, true)));
      const h = about.querySelector('h2');
      if (h) eyeAbout.querySelector('h2').textContent = h.textContent;
    }
  } catch (e) { /* no About text: the panel just shows the heading */ }
}


// ---------- 8. Pop-up for a clicked image ----------
function openViewer(b) {
  const d = b.data;
  const post = b.kind === 'post' ? d : d.post;
  document.getElementById('cy-image').src = d.image;
  document.getElementById('cy-image').alt = b.kind === 'post' ? d.title : d.caption;
  document.getElementById('cy-title').textContent = b.kind === 'post' ? d.title : (d.caption || 'Image from a comment');
  document.getElementById('cy-meta').textContent = b.kind === 'post'
    ? [d.author, d.date, d.collections.join(', '), d.notes].filter(Boolean).join(' · ')
    : [d.name, formatDate(d.date), 'from the post "' + post.title + '"'].filter(Boolean).join(' · ');

  const tags = document.getElementById('cy-tags');
  tags.innerHTML = '';
  [...d.tags, ...d.labels].forEach(w => {
    const s = document.createElement('span');
    s.className = 'tag'; s.textContent = w;
    tags.appendChild(s);
  });

  // The post's archived comments (for a comment image: the post it came from)
  const box = document.getElementById('cy-comments');
  box.innerHTML = '';
  const list = post.comments;
  box.hidden = list.length === 0;
  const ids = new Set(list.map(c => c.id));
  list.forEach(c => {
    const div = document.createElement('div');
    div.className = 'cy-comment' + (c.replyTo && ids.has(c.replyTo) ? ' reply' : '');
    if (c.name) { const n = document.createElement('b'); n.textContent = c.name; div.appendChild(n); }
    if (c.text) { const p = document.createElement('p'); p.textContent = c.text; div.appendChild(p); }
    if (c.translation) { const p = document.createElement('p'); p.className = 'tr'; p.textContent = c.translation; div.appendChild(p); }
    if (c.image) { const i = document.createElement('img'); i.src = c.image; i.alt = c.caption; div.appendChild(i); }
    if (c.date) { const s = document.createElement('small'); s.textContent = formatDate(c.date); div.appendChild(s); }
    box.appendChild(div);
  });

  viewer.showModal();
  viewer.querySelector('.cy-body').scrollTop = 0;
}
viewer.querySelector('.cy-close').addEventListener('click', () => viewer.close());
viewer.addEventListener('click', e => { if (e.target === viewer) viewer.close(); });

load();
