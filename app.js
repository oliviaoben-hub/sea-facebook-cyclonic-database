/* =========================================================
   My Image Library — app.js
   Reads data/images.csv, builds the grid, and makes
   search, filters, sort and shuffle work.
   ========================================================= */

// ---------- 1. Find the parts of the page we need ----------
const grid             = document.getElementById('grid');
const countText        = document.getElementById('count');
const searchBox        = document.getElementById('search');
const tagMenu          = document.getElementById('filter-tag');
const labelMenu        = document.getElementById('filter-label');
const collectionMenu   = document.getElementById('filter-collection');
const sortMenu         = document.getElementById('sort');
const shuffleButton    = document.getElementById('shuffle');
const resetButton      = document.getElementById('reset');
const viewer           = document.getElementById('viewer');

// Tags, labels and collections can each hold several picks (see multi-filter.js)
[tagMenu, labelMenu, collectionMenu].forEach(MultiPick.setup);

// All images from the spreadsheet, and the order they're shown in
let allImages = [];
let shuffled = false;
let shownImages = [];   // the images currently in the grid, in order
let viewerIndex = 0;    // which of them is open in the pop-up
let commentsByImage = new Map();   // image ID → list of its archived comments
let allCommentImages = [];         // every comment that has an image attached


// ---------- 2. Read a CSV file into a list of rows ----------
// Handles commas and line breaks inside "quoted" cells,
// which spreadsheet apps add when a cell contains a comma.
function parseCSV(text) {
  const rows = [];
  let row = [], cell = '', inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }  // "" means a real quote mark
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

  if (rows.length === 0) return [];   // empty file

  // Turn rows into objects, using the first row as the column names
  const headers = rows.shift().map(h => h.trim().replace(/^﻿/, ''));
  return rows
    .filter(r => r.some(c => c.trim() !== ''))   // skip empty rows
    .map(r => {
      const obj = {};
      headers.forEach((h, i) => obj[h] = (r[i] || '').trim());
      return obj;
    });
}

// Split "a; b; c" into ["a", "b", "c"]
function splitList(value) {
  return value ? value.split(';').map(s => s.trim()).filter(Boolean) : [];
}


// ---------- 3. Load the spreadsheet ----------
async function loadImages() {
  // Opened by double-clicking instead of through Live Server
  if (location.protocol === 'file:') {
    showError('This page was opened as a file. In VS Code, right-click index.html → Open with Live Server.');
    return;
  }

  let response;
  try {
    response = await fetch('data/images.csv');
  } catch (error) {
    showError('Could not reach data/images.csv. Is Live Server still running?', error);
    return;
  }
  if (!response.ok) {
    showError(`data/images.csv was not found (error ${response.status}). Check there is a folder called "data" next to index.html, with a file called exactly "images.csv" inside it.`);
    return;
  }

  try {
    const rows = parseCSV(await response.text());

    // Check the spreadsheet has the column names the code expects
    const needed = ['Title', 'Author', 'Date', 'Tags', 'Labels', 'Collection', 'Image'];
    const found = rows.length ? Object.keys(rows[0]) : [];
    const missing = needed.filter(name => !found.includes(name));
    if (missing.length) {
      showError(`images.csv is missing these columns in its first row: ${missing.join(', ')}. ` +
                `The first row it found was: ${found.join(' | ') || '(empty)'}. ` +
                `If everything is in one column, re-save the file as "CSV UTF-8" (comma separated).`);
      return;
    }

    // Load the archived comments first (this is optional: no file = no comments)
    commentsByImage = await loadComments();

    allImages = rows.map(row => ({
      id:         row['ID'] || row['Image'],   // links the image to its comments
      title:      row['Title'] || '',
      author:     row['Author'] || '',
      date:       row['Date'] || '',           // e.g. 1968 or 1968-05-01
      tags:       splitList(row['Tags']),
      labels:     splitList(row['Labels']),
      collection: row['Collection'] || '',
      image:      'images/' + row['Image'],    // the file name in the images folder
      notes:      row['Notes'] || ''
    }));

    // Attach each image's comments, and the words in them for searching
    allImages.forEach(img => {
      img.comments = commentsByImage.get(img.id) || [];
      img.commentText = img.comments
        .map(c => [c.name, c.text, c.translation].join(' '))
        .join(' ');
      img.comments.forEach(c => { c.post = img; });   // each comment knows which post it's from
    });

    // Every comment that has an image. These appear in the grid as their
    // own thumbnails, marked with a comment icon.
    allCommentImages = allImages.flatMap(img => img.comments.filter(c => c.image));

    // The filter menus list tags, labels and collections from both
    // the archive images and the comment images
    fillMenu(tagMenu,        [...allImages.flatMap(img => img.tags),   ...allCommentImages.flatMap(c => c.imageTags)]);
    fillMenu(labelMenu,      [...allImages.flatMap(img => img.labels), ...allCommentImages.flatMap(c => c.imageLabels)]);
    fillMenu(collectionMenu, [...allImages.map(img => img.collection), ...allCommentImages.flatMap(c => c.imageCollections)]);
    showImages();
  } catch (error) {
    showError('Something went wrong reading images.csv: ' + error.message, error);
  }
}

// Read data/comments.csv and group the comments by image ID.
// Columns: Comment ID, Image ID, Reply To, Name, Date, Comment, Translation
async function loadComments() {
  const byImage = new Map();
  let response;
  try {
    response = await fetch('data/comments.csv');
  } catch (error) {
    return byImage;
  }
  if (!response.ok) return byImage;   // no comments file yet: that's fine

  parseCSV(await response.text()).forEach(row => {
    const imageId = row['Image ID'];
    if (!imageId || !(row['Comment'] || row['Translation'] || row['Comment Image'])) return;   // skip incomplete rows
    const comment = {
      id:          row['Comment ID'] || '',
      replyTo:     row['Reply To'] || '',
      name:        row['Name'] || '',
      date:        row['Date'] || '',
      text:        row['Comment'] || '',
      translation: row['Translation'] || '',
      // Optional image posted in the comment (file in images/comments/)
      image:       row['Comment Image'] ? 'images/comments/' + row['Comment Image'] : '',
      caption:     row['Image Caption'] || '',
      imageTags:   splitList(row['Image Tags']),
      imageLabels: splitList(row['Image Labels']),
      imageCollections: splitList(row['Image Collection'])
    };
    if (!byImage.has(imageId)) byImage.set(imageId, []);
    byImage.get(imageId).push(comment);
  });
  return byImage;
}

// Show a problem in red at the top of the page, and in the browser console
function showError(message, error) {
  countText.textContent = 'Error';
  countText.style.color = '#c0392b';
  grid.innerHTML = '';
  const box = document.createElement('p');
  box.className = 'empty';
  box.style.color = '#c0392b';
  box.textContent = message;
  grid.appendChild(box);
  if (error) console.error(error);
}

// Put every unique value into a dropdown menu, A–Z
function fillMenu(menu, values) {
  const unique = [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b));
  unique.forEach(value => {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = value;
    menu.appendChild(option);
  });
}


// ---------- 4. Work out which images to show ----------
// Returns two lists: the archive images, and the comment images,
// each already filtered.
function getVisibleImages() {
  const words      = searchBox.value.toLowerCase().trim();
  // every picked tag, label and collection: an image must have ALL of them
  const tags        = MultiPick.values(tagMenu);
  const labels      = MultiPick.values(labelMenu);
  const collections = MultiPick.values(collectionMenu);

  // FILTER: keep only images that match everything chosen
  let list = allImages.filter(img => {
    if (!tags.every(t => img.tags.includes(t))) return false;
    if (!labels.every(l => img.labels.includes(l))) return false;
    if (!collections.every(c => img.collection === c)) return false;
    if (words) {
      // SEARCH: look for the typed words in title, author, tags, labels and collection
      const haystack = [img.title, img.author, img.collection, ...img.tags, ...img.labels, img.commentText]
        .join(' ').toLowerCase();
      // every word typed must appear somewhere
      if (!words.split(/\s+/).every(w => haystack.includes(w))) return false;
    }
    return true;
  });

  // COMMENT IMAGES: shown in the grid alongside the archive images,
  // filtered by their own tags, labels, collections and caption
  let commentList = [];
  {
    commentList = allCommentImages.filter(c => {
      if (!tags.every(t => c.imageTags.includes(t))) return false;
      if (!labels.every(l => c.imageLabels.includes(l))) return false;
      if (!collections.every(k => c.imageCollections.includes(k))) return false;
      if (words) {
        const haystack = [c.caption, c.name, c.text, c.translation,
                          ...c.imageTags, ...c.imageLabels, ...c.imageCollections]
          .join(' ').toLowerCase();
        if (!words.split(/\s+/).every(w => haystack.includes(w))) return false;
      }
      return true;
    });
  }

  // SORT both lists the same way (comment images sort by caption and commenter)
  const mode = sortMenu.value;
  const byMode = (a, b) => {
    if (mode === 'newest') return b.date.localeCompare(a.date);
    if (mode === 'oldest') return a.date.localeCompare(b.date);
    if (mode === 'title')  return (a.title ?? a.caption).localeCompare(b.title ?? b.caption);
    if (mode === 'author') return (a.author ?? a.name).localeCompare(b.author ?? b.name);
    return 0;
  };
  list.sort(byMode);
  commentList.sort(byMode);

  return { list, commentList };
}

// Puts archive images and comment images into one grid order
function mixForGrid(list, commentList) {
  const items = [
    ...list.map(img => ({ type: 'post', item: img })),
    ...commentList.map(c => ({ type: 'comment', item: c }))
  ];
  if (shuffled) return shuffle(items);
  if (commentList.length === 0) return items;
  // keep the chosen sort order across both kinds
  const mode = sortMenu.value;
  const key = e => e.type === 'post'
    ? { date: e.item.date, title: e.item.title, author: e.item.author }
    : { date: e.item.date, title: e.item.caption, author: e.item.name };
  return items.sort((a, b) => {
    const A = key(a), B = key(b);
    if (mode === 'newest') return B.date.localeCompare(A.date);
    if (mode === 'oldest') return A.date.localeCompare(B.date);
    if (mode === 'title')  return A.title.localeCompare(B.title);
    if (mode === 'author') return A.author.localeCompare(B.author);
    return 0;
  });
}

// Fisher–Yates shuffle: a fair random order
function shuffle(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}


// ---------- 5. Draw the grid ----------
// Small speech-bubble icon that marks comment images in the grid
const COMMENT_ICON = `<svg class="comment-icon" width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z" stroke-linejoin="round"/></svg>`;

function showImages() {
  const { list, commentList } = getVisibleImages();
  const items = mixForGrid(list, commentList);
  // the archive images in grid order, for the pop-up's left/right arrows
  const gridPosts = items.filter(e => e.type === 'post').map(e => e.item);
  shownImages = gridPosts;
  grid.innerHTML = '';

  // Count archive images and comment images together
  const total = allImages.length + allCommentImages.length;
  const shown = list.length + commentList.length;
  countText.textContent = shown === total
    ? `${total} images`
    : `${shown} of ${total} images`;

  if (items.length === 0) {
    grid.innerHTML = '<p class="empty">No images match. Try another search.</p>';
    return;
  }

  // The big surface the images sit on, which moves when you drag
  // The blue grid, furthest back
  const sea = document.createElement('div');
  sea.className = 'wall-grid';
  grid.appendChild(sea);
  paintGrid(sea);

  // One surface per depth layer, back to front. Each moves at its own speed.
  const layers = WALL.layers.map((layer, n) => {
    const wall = document.createElement('div');
    wall.className = 'wall';
    wall.dataset.depth = layer.speed;
    wall.style.zIndex = n;
    grid.appendChild(wall);
    return wall;
  });
  const spots = layoutWall(items);

  items.forEach((entry, i) => {
    const card = document.createElement('button');
    if (entry.type === 'post') {
      const img = entry.item;
      card.className = 'card';
      card.innerHTML = `
        <img src="${img.image}" alt="${escapeText(img.title)}" loading="lazy">
        <p class="title">${escapeText(img.title)}</p>
        <p class="author">${escapeText(img.author)}</p>`;
      card.addEventListener('click', () => {
        shownImages = gridPosts;      // arrows move through the posts in the grid
        openViewer(gridPosts.indexOf(img));
      });
    } else {
      // A comment image: same card, marked with the comment icon
      const c = entry.item;
      const label = c.caption || (c.name ? 'Image from ' + c.name : 'Image from a comment');
      card.className = 'card comment-card';
      card.innerHTML = `
        <img src="${c.image}" alt="${escapeText(c.caption)}" loading="lazy">
        <p class="title">${COMMENT_ICON}${escapeText(label)}</p>`;
      card.addEventListener('click', () => openCommentImage(c));
    }

    // Place the card on the wall
    card.style.left = spots[i].x + 'px';
    card.style.top  = spots[i].y + 'px';
    card.style.setProperty('--size', spots[i].size + 'px');
    card.dataset.depth = WALL.layers[spots[i].layer].speed;
    const pic = card.querySelector('img');
    pic.draggable = false;
    pic.addEventListener('load', () => pic.classList.add('loaded'));
    layers[spots[i].layer].appendChild(card);
  });

  centreWall();
}

// ---------- 5b. The draggable wall ----------
// Its styles live in wall.css, loaded here so index.html doesn't need changing
const wallStyles = document.createElement('link');
wallStyles.rel = 'stylesheet';
wallStyles.href = 'wall.css';
document.head.appendChild(wallStyles);

// WALL SETTINGS: change these to change the feel
const WALL = {
  spacing: 300,          // distance between images within a layer (px). Bigger = more white space, less overlap
  minSize: 130,          // smallest image (px, its longest side)
  maxSize: 210,          // largest image
  scatter: 0.28,         // how far images wander from a neat grid (0 = neat, 0.4 = messy)
  friction: 0.94,        // how quickly a flick slows down (closer to 1 = glides longer)
  // DEPTH LAYERS, back to front. "speed" is how fast a layer moves when you drag
  // (1 = with your finger) and also how big it looks; "share" is the part of the
  // images it gets. Slower back layers make images slide past and overlap.
  layers: [
    { speed: 0.6, share: 0.40 },
    { speed: 0.8, share: 0.33 },
    { speed: 1.0, share: 0.27 }
  ],
  phone: { spacing: 210, minSize: 90, maxSize: 145 }   // used on small screens
};

// GRID SETTINGS: the blue grid behind the wall (the same look as the cyclone view)
const WALL_GRID = {
  background: '#ffffff',   // the background colour (same as GRID in cyclone.js)
  line: '#ffffff',         // the grid line colour (same colour = no visible lines)
  spacing: 20,            // distance between lines (px at normal zoom)
  thickness: 1,            // line thickness (px)
  speed: 0.45,             // moves slower than the back layer, so it feels furthest away
  show: true               // false = no grid lines, just the blue
};

let camX = 0, camY = 0;            // the point on the wall at the centre of the screen
let wallW = 0, wallH = 0;          // how big the front layer is
let zoom = 1;                      // 1 = normal size
let layoutSeed = 1;                // changes when you press Shuffle

// ZOOM SETTINGS
const ZOOM = { min: 0.3, max: 3, step: 1.25 };   // smallest, largest, and how much each +/− click zooms

// A repeatable "random" number from a piece of text, so the layout
// stays the same each time you load the page (until you shuffle)
function seededRandom(text) {
  let h = 2166136261 ^ layoutSeed;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return () => {
    h += 0x6D2B79F5;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Works out where each image goes. Images are shared out between the depth
// layers; inside each layer they sit on a loose grid, shaped like the screen,
// with every other row nudged sideways and each image moved a little at random.
// Positions are measured from the middle of the wall.
function layoutWall(items) {
  const small = window.innerWidth < 640;
  const spacing = small ? WALL.phone.spacing : WALL.spacing;
  const minSize = small ? WALL.phone.minSize : WALL.minSize;
  const maxSize = small ? WALL.phone.maxSize : WALL.maxSize;
  const ratio = window.innerWidth / window.innerHeight;

  // Overall size of the front layer, from how many images there are.
  // "spacing" applies inside each layer, so with three layers stacked the
  // wall is denser and images overlap as the layers slide past each other.
  const area = (items.length / WALL.layers.length) * spacing * spacing;
  wallW = Math.sqrt(area * ratio);
  wallH = area / wallW;

  // Decide which layer each image goes in, by the layer shares
  const layerOf = items.map((entry, i) => {
    const key = entry.type === 'post' ? entry.item.id : (entry.item.id || entry.item.image);
    const r = seededRandom('layer' + key + i)();
    let total = 0;
    for (let n = 0; n < WALL.layers.length; n++) {
      total += WALL.layers[n].share;
      if (r < total) return n;
    }
    return WALL.layers.length - 1;
  });

  const spots = new Array(items.length);
  WALL.layers.forEach((layer, n) => {
    const mine = items.map((e, i) => i).filter(i => layerOf[i] === n);
    if (!mine.length) return;
    // A slower layer looks smaller, so it's spread wider to fill the same screen area
    const w = wallW / layer.speed, h = wallH / layer.speed;
    const cell = Math.sqrt((w * h) / mine.length);
    const cols = Math.max(1, Math.round(w / cell));
    const rows = Math.ceil(mine.length / cols);
    mine.forEach((i, j) => {
      const entry = items[i];
      const key = entry.type === 'post' ? entry.item.id : (entry.item.id || entry.item.image);
      const rand = seededRandom(key + i);
      const col = j % cols, row = Math.floor(j / cols);
      const nudge = row % 2 ? cell / 2 : 0;
      spots[i] = {
        layer: n,
        x: (col + 0.5) * cell + nudge - (cols * cell) / 2 + (rand() - 0.5) * cell * WALL.scatter * 2,
        y: (row + 0.5) * cell - (rows * cell) / 2 + (rand() - 0.5) * cell * WALL.scatter * 2,
        size: Math.round(minSize + rand() * (maxSize - minSize))
      };
    });
  });
  return spots;
}

// Moves every layer to match the camera. Each layer moves at its own speed,
// which makes images slide past each other.
function moveWall() {
  // Don't let the camera wander off the edge of the wall
  camX = Math.min(wallW / 2, Math.max(-wallW / 2, camX));
  camY = Math.min(wallH / 2, Math.max(-wallH / 2, camY));
  const cx = window.innerWidth / 2, cy = window.innerHeight / 2;
  grid.querySelectorAll('.wall').forEach(wall => {
    const k = parseFloat(wall.dataset.depth) * zoom;
    wall.style.transform = `translate3d(${cx - camX * k}px, ${cy - camY * k}px, 0) scale(${k})`;
  });
  const sea = grid.querySelector('.wall-grid');
  if (sea) {
    const k = WALL_GRID.speed * zoom;
    sea.style.transform = `translate3d(${cx - camX * k}px, ${cy - camY * k}px, 0) scale(${k})`;
  }
}

// Draws the grid lines and sea colour
function paintGrid(sea) {
  document.documentElement.style.setProperty('--sea', WALL_GRID.background);
  sea.style.backgroundColor = WALL_GRID.background;
  if (!WALL_GRID.show) return;
  const line = `${WALL_GRID.line} 0 ${WALL_GRID.thickness}px, transparent ${WALL_GRID.thickness}px`;
  sea.style.backgroundImage =
    `repeating-linear-gradient(0deg, ${line} ${WALL_GRID.spacing}px), ` +
    `repeating-linear-gradient(90deg, ${line} ${WALL_GRID.spacing}px)`;
}

function centreWall() {
  camX = 0;
  camY = 0;
  moveWall();
}

// Zoom to a new level, keeping the point under (px, py) in the same place
// on screen, so you zoom into whatever you're pointing at
function zoomTo(newZoom, px = window.innerWidth / 2, py = window.innerHeight / 2) {
  newZoom = Math.min(ZOOM.max, Math.max(ZOOM.min, newZoom));
  const cx = window.innerWidth / 2, cy = window.innerHeight / 2;
  const pointX = camX + (px - cx) / zoom, pointY = camY + (py - cy) / zoom;
  zoom = newZoom;
  camX = pointX - (px - cx) / zoom;
  camY = pointY - (py - cy) / zoom;
  moveWall();
}

// --- Dragging ---
// Drag an image to move just that image; drag the empty space to move the
// whole wall (with a glide when you let go). Two fingers pinch to zoom.
let dragging = false, dragMoved = false;
let lastX = 0, lastY = 0, lastT = 0, speedX = 0, speedY = 0, glide = null;
let heldCard = null;      // the image being moved, if you grabbed one
let topLayer = 1;         // the last image moved sits on top of the others
const fingers = new Map();  // touch points currently on the screen
let pinchStart = null;

grid.addEventListener('pointerdown', e => {
  if (e.button !== 0) return;
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  cancelAnimationFrame(glide);

  if (fingers.size === 2) {
    // a second finger: stop dragging and start pinching
    if (heldCard) heldCard.classList.remove('lifted');
    heldCard = null;
    dragging = false;
    dragMoved = true;                                  // so lifting the fingers doesn't open an image
    const [a, b] = [...fingers.values()];
    pinchStart = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom };
    return;
  }
  if (fingers.size > 2) return;

  dragging = true;
  dragMoved = false;
  heldCard = e.target.closest('.card');
  lastX = e.clientX; lastY = e.clientY; lastT = performance.now();
  speedX = speedY = 0;
});

window.addEventListener('pointermove', e => {
  if (fingers.has(e.pointerId)) fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });

  if (pinchStart && fingers.size === 2) {
    const [a, b] = [...fingers.values()];
    const dist = Math.hypot(a.x - b.x, a.y - b.y);
    zoomTo(pinchStart.zoom * dist / pinchStart.dist, (a.x + b.x) / 2, (a.y + b.y) / 2);
    return;
  }

  if (!dragging) return;
  const dx = e.clientX - lastX, dy = e.clientY - lastY;
  const now = performance.now(), dt = Math.max(1, now - lastT);
  if (!dragMoved && Math.hypot(dx, dy) < 4) return;   // tiny movements still count as a click
  if (!dragMoved && heldCard) {
    heldCard.style.zIndex = ++topLayer;                // bring it to the front
    heldCard.classList.add('lifted');
  }
  dragMoved = true;
  grid.classList.add('dragging');
  lastX = e.clientX; lastY = e.clientY; lastT = now;

  if (heldCard) {
    // move just this image (divided by zoom so it stays under your pointer)
    const k = parseFloat(heldCard.dataset.depth) * zoom;
    heldCard.style.left = parseFloat(heldCard.style.left) + dx / k + 'px';
    heldCard.style.top  = parseFloat(heldCard.style.top)  + dy / k + 'px';
    return;
  }
  camX -= dx / zoom; camY -= dy / zoom;
  speedX = dx / dt; speedY = dy / dt;                  // pixels per millisecond
  moveWall();
});

const liftFinger = e => {
  fingers.delete(e.pointerId);
  if (fingers.size < 2) pinchStart = null;
  if (!dragging) return;
  dragging = false;
  grid.classList.remove('dragging');
  if (heldCard) {                                      // put the image down where it is
    heldCard.classList.remove('lifted');
    heldCard = null;
    return;
  }
  if (performance.now() - lastT > 80) return;          // held still before letting go: no glide
  let vx = speedX * 16, vy = speedY * 16;              // per frame
  const step = () => {
    vx *= WALL.friction; vy *= WALL.friction;
    camX -= vx / zoom; camY -= vy / zoom;
    moveWall();
    if (Math.abs(vx) > 0.1 || Math.abs(vy) > 0.1) glide = requestAnimationFrame(step);
  };
  glide = requestAnimationFrame(step);
};
window.addEventListener('pointerup', liftFinger);
window.addEventListener('pointercancel', liftFinger);

// A drag shouldn't also open the image you started on
grid.addEventListener('click', e => {
  if (dragMoved) { e.stopPropagation(); e.preventDefault(); dragMoved = false; }
}, true);

// Trackpad / mouse wheel moves the wall.
// Pinching on a trackpad, or Ctrl/Cmd + wheel, zooms.
grid.addEventListener('wheel', e => {
  e.preventDefault();
  cancelAnimationFrame(glide);
  if (e.ctrlKey || e.metaKey) {
    const amount = Math.max(-40, Math.min(40, e.deltaY));   // a mouse-wheel click zooms about 20%
    zoomTo(zoom * Math.exp(-amount * 0.005), e.clientX, e.clientY);
    return;
  }
  camX += e.deltaX / zoom;
  camY += e.deltaY / zoom;
  moveWall();
}, { passive: false });

// Safari's trackpad pinch
let gestureStartZoom = 1;
grid.addEventListener('gesturestart', e => { e.preventDefault(); gestureStartZoom = zoom; });
grid.addEventListener('gesturechange', e => {
  e.preventDefault();
  zoomTo(gestureStartZoom * e.scale, e.clientX, e.clientY);
});

// Keys (when no pop-up is open and you're not typing):
// arrows move the wall, + and − zoom, 0 resets the zoom
document.addEventListener('keydown', e => {
  if (viewer.open || commentViewer.open) return;
  if (e.target.matches('input, select, textarea')) return;
  if (e.key === '+' || e.key === '=') { e.preventDefault(); zoomTo(zoom * ZOOM.step); return; }
  if (e.key === '-' || e.key === '_') { e.preventDefault(); zoomTo(zoom / ZOOM.step); return; }
  if (e.key === '0') { e.preventDefault(); zoom = 1; centreWall(); return; }
  const keys = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
  if (!keys[e.key]) return;
  e.preventDefault();
  camX -= keys[e.key][0] * 120 / zoom;
  camY -= keys[e.key][1] * 120 / zoom;
  moveWall();
});

// Link to the cyclone view, built here so index.html doesn't need changing
const cycloneLink = document.createElement('a');
cycloneLink.className = 'glass view-switch';
cycloneLink.href = 'cyclone.html';
cycloneLink.textContent = 'Cyclone view';
document.body.appendChild(cycloneLink);

// Zoom buttons (− and +), built here so index.html doesn't need changing
const zoomControls = document.createElement('div');
zoomControls.className = 'zoom-controls';
zoomControls.innerHTML = `
  <button class="glass" data-zoom="out" aria-label="Zoom out">−</button>
  <button class="glass" data-zoom="in" aria-label="Zoom in">+</button>`;
document.body.appendChild(zoomControls);
zoomControls.addEventListener('click', e => {
  const button = e.target.closest('button');
  if (!button) return;
  zoomTo(button.dataset.zoom === 'in' ? zoom * ZOOM.step : zoom / ZOOM.step);
});

// Tabbing to an image with the keyboard brings it into the middle of the screen
grid.addEventListener('focusin', e => {
  const card = e.target.closest('.card');
  if (!card || !card.matches(':focus-visible')) return;
  camX = parseFloat(card.style.left);
  camY = parseFloat(card.style.top);
  moveWall();
});

// --- Slow drift when nobody is touching it ---
// DRIFT SETTINGS
const DRIFT = {
  speed: 14,        // pixels per second. 0 turns the drift off
  delay: 3,         // seconds of stillness before it starts drifting
  turn: 0.06        // how quickly the direction slowly changes
};

let lastActivity = performance.now();
let driftAngle = Math.random() * Math.PI * 2;
let driftLast = performance.now();
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

// Any touch, click, scroll or key press pauses the drift
['pointerdown', 'wheel', 'keydown'].forEach(type =>
  window.addEventListener(type, () => { lastActivity = performance.now(); }, true));

function drift(now) {
  const dt = Math.min(0.1, (now - driftLast) / 1000);   // seconds since the last frame
  driftLast = now;
  const idle = (now - lastActivity) / 1000 - DRIFT.delay;
  const paused = dragging || viewer.open || commentViewer.open ||
                 reduceMotion.matches || DRIFT.speed <= 0 || !grid.querySelector('.wall');

  if (!paused && idle > 0) {
    const ease = Math.min(1, idle / 2);                   // fades in over 2 seconds
    driftAngle += DRIFT.turn * dt;
    const step = DRIFT.speed * ease * dt / zoom;
    camX += Math.cos(driftAngle) * step;
    camY += Math.sin(driftAngle) * step;
    // turn back at the edges of the wall
    if (Math.abs(camX) >= wallW / 2) driftAngle = Math.PI - driftAngle;
    if (Math.abs(camY) >= wallH / 2) driftAngle = -driftAngle;
    moveWall();
  }
  requestAnimationFrame(drift);
}
requestAnimationFrame(drift);

// Re-arrange when the window changes size
let resizeTimer;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { if (allImages.length) showImages(); }, 200);
});

// Stops odd characters in your spreadsheet (like < or &) breaking the page
function escapeText(value) {
  const div = document.createElement('div');
  div.textContent = value || '';
  return div.innerHTML;
}


// ---------- 6. The pop-up viewer ----------
// Opens image number `index` from the grid (0 = the first one)
function openViewer(index) {
  viewerIndex = index;
  const img = shownImages[index];

  document.getElementById('viewer-image').src = img.image;
  document.getElementById('viewer-image').alt = img.title;
  document.getElementById('viewer-title').textContent = img.title;
  document.getElementById('viewer-meta').textContent =
    [img.author, img.date, img.collection, img.notes].filter(Boolean).join(' · ');

  // Tags you can click to filter by that tag
  const tagsBox = document.getElementById('viewer-tags');
  tagsBox.innerHTML = '';
  [...img.tags, ...img.labels].forEach(word => {
    const chip = document.createElement('span');
    chip.className = 'tag';
    chip.textContent = word;
    chip.addEventListener('click', () => {
      // adds to what's already picked, so it narrows the overlap further
      MultiPick.add(img.tags.includes(word) ? tagMenu : labelMenu, word);
      viewer.close();
      showImages();
    });
    tagsBox.appendChild(chip);
  });

  showComments(img.comments);
  document.querySelector('.viewer-body').scrollTop = 0;   // start at the top for each image

  // Show "3 / 24" and hide the arrows if there's only one image
  document.getElementById('viewer-position').textContent = `${index + 1} / ${shownImages.length}`;
  const onlyOne = shownImages.length < 2;
  document.getElementById('prev').hidden = onlyOne;
  document.getElementById('next').hidden = onlyOne;

  if (!viewer.open) viewer.showModal();
}

// ---------- 6b. The archived comments ----------
// Laid out like a Facebook thread, but read-only: no heading, no box, no buttons.
function showComments(comments) {
  const box = document.getElementById('viewer-comments');
  box.innerHTML = '';
  box.hidden = comments.length === 0;          // images with no comments show nothing
  if (comments.length === 0) return;

  // Work out which comments are replies to which
  const ids = new Set(comments.map(c => c.id).filter(Boolean));
  const repliesTo = new Map();
  const topLevel = [];
  comments.forEach(c => {
    if (c.replyTo && ids.has(c.replyTo)) {
      if (!repliesTo.has(c.replyTo)) repliesTo.set(c.replyTo, []);
      repliesTo.get(c.replyTo).push(c);
    } else {
      topLevel.push(c);                        // not a reply (or its parent is missing)
    }
  });

  // Build one comment, then its replies underneath it, indented
  function buildComment(c, depth) {
    const el = document.createElement('div');
    el.className = depth > 0 ? 'comment reply' : 'comment';

    const avatar = document.createElement('div');
    avatar.className = 'avatar';
    avatar.textContent = c.name ? c.name.trim().charAt(0).toUpperCase() : '';
    avatar.setAttribute('aria-hidden', 'true');

    const main = document.createElement('div');
    main.className = 'comment-main';

    const bubble = document.createElement('div');
    bubble.className = 'bubble';
    if (c.name) {
      const name = document.createElement('p');
      name.className = 'comment-name';
      name.textContent = c.name;
      bubble.appendChild(name);
    }
    if (c.text) {
      const text = document.createElement('p');
      text.className = 'comment-text';
      text.textContent = c.text;
      bubble.appendChild(text);
    }
    if (c.translation) {
      const tr = document.createElement('p');
      tr.className = 'comment-translation';
      tr.lang = 'en';
      tr.textContent = c.translation;
      bubble.appendChild(tr);
    }
    if (bubble.childElementCount) main.appendChild(bubble);

    // An image posted in the comment: a thumbnail that opens larger when clicked
    if (c.image) {
      const thumb = document.createElement('button');
      thumb.className = 'comment-image';
      thumb.setAttribute('aria-label', 'Open image' + (c.caption ? ': ' + c.caption : ''));
      const pic = document.createElement('img');
      pic.src = c.image;
      pic.alt = c.caption || '';
      pic.loading = 'lazy';
      thumb.appendChild(pic);
      thumb.addEventListener('click', () => openCommentImage(c));
      main.appendChild(thumb);
    }

    if (c.date) {
      const date = document.createElement('p');
      date.className = 'comment-date';
      date.textContent = formatDate(c.date);
      main.appendChild(date);
    }

    const replies = repliesTo.get(c.id) || [];
    if (replies.length) {
      const list = document.createElement('div');
      list.className = 'replies';
      replies.forEach(r => list.appendChild(buildComment(r, depth + 1)));
      main.appendChild(list);
    }

    el.append(avatar, main);
    return el;
  }

  topLevel.forEach(c => box.appendChild(buildComment(c, 0)));
}

// ---------- 6c. Enlarged comment images ----------
// A second pop-up that opens on top of the first, with the image,
// its caption, the commenter as author, and its tags.
// It's built here in code, so index.html doesn't need changing.
const commentViewer = document.createElement('dialog');
commentViewer.id = 'comment-image-viewer';
commentViewer.innerHTML = `
  <button class="ci-close" aria-label="Close">×</button>
  <img class="ci-image" alt="">
  <p class="ci-caption"></p>
  <p class="ci-author"></p>
  <p class="ci-tags"></p>
  <button class="ci-post-link"></button>`;
document.body.appendChild(commentViewer);

// Its styles live in their own file, comment-images.css, loaded here
const ciStyles = document.createElement('link');
ciStyles.rel = 'stylesheet';
ciStyles.href = 'comment-images.css';
document.head.appendChild(ciStyles);

function openCommentImage(c) {
  commentViewer.querySelector('.ci-image').src = c.image;
  commentViewer.querySelector('.ci-image').alt = c.caption || '';

  const caption = commentViewer.querySelector('.ci-caption');
  caption.textContent = c.caption;
  caption.hidden = !c.caption;

  const author = commentViewer.querySelector('.ci-author');
  author.textContent = [c.name, c.date ? formatDate(c.date) : ''].filter(Boolean).join(' · ');
  author.hidden = !author.textContent;

  // Tags and labels you can click to filter the archive by them,
  // the same way as on the archive images
  const tags = commentViewer.querySelector('.ci-tags');
  tags.innerHTML = '';
  const addChip = (word, menu) => {
    const chip = document.createElement('span');
    chip.className = 'tag';
    chip.textContent = word;
    chip.addEventListener('click', () => {
      MultiPick.add(menu, word);
      commentViewer.close();
      viewer.close();
      showImages();
    });
    tags.appendChild(chip);
  };
  c.imageTags.forEach(word => addChip(word, tagMenu));
  c.imageLabels.forEach(word => addChip(word, labelMenu));
  c.imageCollections.forEach(word => addChip(word, collectionMenu));
  tags.hidden = c.imageTags.length + c.imageLabels.length + c.imageCollections.length === 0;

  // "From the post: …" link, shown when opened from the grid
  const postLink = commentViewer.querySelector('.ci-post-link');
  postLink.hidden = viewer.open || !c.post;
  if (c.post) postLink.textContent = 'From the post: ' + c.post.title + ' →';
  postLink.onclick = () => {
    commentViewer.close();
    let index = shownImages.indexOf(c.post);
    if (index === -1) {               // the post itself isn't in the grid right now
      shownImages = [c.post];
      index = 0;
    }
    openViewer(index);
  };

  commentViewer.showModal();
}

commentViewer.querySelector('.ci-close').addEventListener('click', () => commentViewer.close());
commentViewer.addEventListener('click', e => { if (e.target === commentViewer) commentViewer.close(); });

// Turns 2019-03-02 into "2 Mar 2019". Anything else is shown as written.
function formatDate(value) {
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return value;
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return `${Number(m[3])} ${months[Number(m[2]) - 1]} ${m[1]}`;
}

// Move to the previous or next image. At the end it loops back to the start.
function stepViewer(direction) {
  const count = shownImages.length;
  openViewer((viewerIndex + direction + count) % count);
}

document.getElementById('prev').addEventListener('click', () => stepViewer(-1));
document.getElementById('next').addEventListener('click', () => stepViewer(1));

// Left and right arrow keys work too while the pop-up is open
document.addEventListener('keydown', e => {
  if (!viewer.open || commentViewer.open) return;   // arrows don't move the archive while a comment image is open
  if (e.key === 'ArrowLeft')  { e.preventDefault(); stepViewer(-1); }
  if (e.key === 'ArrowRight') { e.preventDefault(); stepViewer(1); }
});

document.getElementById('close').addEventListener('click', () => viewer.close());
viewer.addEventListener('click', e => { if (e.target === viewer) viewer.close(); }); // click outside to close


// When the About panel is open, a click outside it should only close
// the panel, not also open the image underneath.
const about = document.getElementById('about');
let closingAbout = false;
document.addEventListener('pointerdown', e => {
  closingAbout = about.matches(':popover-open') &&
                 !about.contains(e.target) &&
                 !e.target.closest('.site-title-button');
}, true);
document.addEventListener('click', e => {
  if (closingAbout) {
    e.stopPropagation();
    e.preventDefault();
    closingAbout = false;
  }
}, true);


// ---------- 7. Connect the controls ----------
searchBox.addEventListener('input', showImages);
tagMenu.addEventListener('change', showImages);
labelMenu.addEventListener('change', showImages);
collectionMenu.addEventListener('change', showImages);
sortMenu.addEventListener('change', () => { shuffled = false; showImages(); });
shuffleButton.addEventListener('click', () => {
  shuffled = true;
  layoutSeed = Math.floor(Math.random() * 1e9);   // a new scatter as well as a new order
  showImages();
});
resetButton.addEventListener('click', () => {
  searchBox.value = '';
  MultiPick.clear();
  sortMenu.value = 'newest';
  shuffled = false;
  showImages();
});

// Start!
loadImages();
