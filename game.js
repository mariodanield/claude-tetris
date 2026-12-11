'use strict';

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

const COLORS = [
  null,
  '#4dd0e1', // I - cyan
  '#ffd54f', // O - yellow
  '#ba68c8', // T - purple
  '#81c784', // S - green
  '#e57373', // Z - red
  '#90caf9', // J - pale blue
  '#ffb74d', // L - orange
  '#b0bec5', // N - tuerca (gris metálico)
];

const PIECES = [
  null,
  [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]], // I
  [[2,2],[2,2]],                               // O
  [[0,3,0],[3,3,3],[0,0,0]],                  // T
  [[0,4,4],[4,4,0],[0,0,0]],                  // S
  [[5,5,0],[0,5,5],[0,0,0]],                  // Z
  [[6,0,0],[6,6,6],[0,0,0]],                  // J
  [[0,0,7],[7,7,7],[0,0,0]],                  // L
  [[8,8,8],[8,0,8],[8,8,8]],                  // N - tuerca (reto: hueco central)
];

const LINE_SCORES = [0, 100, 300, 500, 800];

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const nextCanvas = document.getElementById('next-canvas');
const nextCtx = nextCanvas.getContext('2d');
const scoreEl = document.getElementById('score');
const linesEl = document.getElementById('lines');
const levelEl = document.getElementById('level');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayScore = document.getElementById('overlay-score');
const restartBtn = document.getElementById('restart-btn');

const themeToggle = document.getElementById('theme-toggle');

// Colores del canvas por tema (CSS no puede cambiarlos).
const THEMES = {
  dark:  { grid: '#22222e', highlight: 'rgba(255,255,255,0.12)', ghostAlpha: 0.2 },
  light: { grid: '#e1e3ec', highlight: 'rgba(255,255,255,0.35)', ghostAlpha: 0.4 },
};
let currentTheme = 'dark';
let gridColor = THEMES.dark.grid;
let highlightColor = THEMES.dark.highlight;
let ghostAlpha = THEMES.dark.ghostAlpha;

let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId;

function createBoard() {
  return Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
}

function randomPiece() {
  const type = Math.floor(Math.random() * (PIECES.length - 1)) + 1;
  const shape = PIECES[type].map(row => [...row]);
  return { type, shape, x: Math.floor(COLS / 2) - Math.floor(shape[0].length / 2), y: 0 };
}

function collide(shape, ox, oy) {
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (!shape[r][c]) continue;
      const nx = ox + c;
      const ny = oy + r;
      if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
      if (ny >= 0 && board[ny][nx]) return true;
    }
  }
  return false;
}

function rotateCW(shape) {
  const rows = shape.length, cols = shape[0].length;
  const result = Array.from({ length: cols }, () => new Array(rows).fill(0));
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      result[c][rows - 1 - r] = shape[r][c];
  return result;
}

function tryRotate() {
  const rotated = rotateCW(current.shape);
  const kicks = [0, -1, 1, -2, 2];
  for (const kick of kicks) {
    if (!collide(rotated, current.x + kick, current.y)) {
      current.shape = rotated;
      current.x += kick;
      return;
    }
  }
}

function merge() {
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        board[current.y + r][current.x + c] = current.shape[r][c];
}

function clearLines() {
  let cleared = 0;
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r].every(v => v !== 0)) {
      board.splice(r, 1);
      board.unshift(new Array(COLS).fill(0));
      cleared++;
      r++;
    }
  }
  if (cleared) {
    lines += cleared;
    score += (LINE_SCORES[cleared] || 0) * level;
    level = Math.floor(lines / 10) + 1;
    dropInterval = Math.max(100, 1000 - (level - 1) * 90);
    updateHUD();
  }
  // Combo: piezas consecutivas que limpian al menos una línea.
  combo = cleared ? combo + 1 : 0;
  maxCombo = Math.max(maxCombo, combo);
}

function ghostY() {
  let gy = current.y;
  while (!collide(current.shape, current.x, gy + 1)) gy++;
  return gy;
}

function hardDrop() {
  const gy = ghostY();
  score += (gy - current.y) * 2;
  current.y = gy;
  lockPiece();
}

function softDrop() {
  if (!collide(current.shape, current.x, current.y + 1)) {
    current.y++;
    score += 1;
    updateHUD();
  } else {
    lockPiece();
  }
}

function lockPiece() {
  merge();
  clearLines();
  spawn();
}

function spawn() {
  current = next;
  next = randomPiece();
  if (collide(current.shape, current.x, current.y)) {
    endGame();
  }
  drawNext();
}

function updateHUD() {
  scoreEl.textContent = score.toLocaleString();
  linesEl.textContent = lines;
  levelEl.textContent = level;
}

function drawBlock(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  const color = COLORS[colorIndex];
  context.globalAlpha = alpha ?? 1;
  context.fillStyle = color;
  context.fillRect(x * size + 1, y * size + 1, size - 2, size - 2);
  // highlight
  context.fillStyle = highlightColor;
  context.fillRect(x * size + 1, y * size + 1, size - 2, 4);
  context.globalAlpha = 1;
}

function drawGrid() {
  ctx.strokeStyle = gridColor;
  ctx.lineWidth = 0.5;
  for (let c = 1; c < COLS; c++) {
    ctx.beginPath();
    ctx.moveTo(c * BLOCK, 0);
    ctx.lineTo(c * BLOCK, ROWS * BLOCK);
    ctx.stroke();
  }
  for (let r = 1; r < ROWS; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * BLOCK);
    ctx.lineTo(COLS * BLOCK, r * BLOCK);
    ctx.stroke();
  }
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawGrid();

  // board
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      drawBlock(ctx, c, r, board[r][c], BLOCK);

  // ghost
  const gy = ghostY();
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        drawBlock(ctx, current.x + c, gy + r, current.shape[r][c], BLOCK, ghostAlpha);

  // current piece
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      drawBlock(ctx, current.x + c, current.y + r, current.shape[r][c], BLOCK);
}

function drawNext() {
  const NB = 30;
  nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
  const shape = next.shape;
  const offX = Math.floor((4 - shape[0].length) / 2);
  const offY = Math.floor((4 - shape.length) / 2);
  for (let r = 0; r < shape.length; r++)
    for (let c = 0; c < shape[r].length; c++)
      drawBlock(nextCtx, offX + c, offY + r, shape[r][c], NB);
}

function endGame() {
  gameOver = true;
  cancelAnimationFrame(animId);
  overlayTitle.textContent = 'GAME OVER';
  overlayScore.textContent = `Puntuación: ${score.toLocaleString()}`;
  overlay.classList.remove('hidden');
  handleGameOverRecords();
}

function togglePause() {
  if (gameOver) return;
  paused = !paused;
  if (!paused) {
    lastTime = performance.now();
    loop(lastTime);
  } else {
    cancelAnimationFrame(animId);
    overlayTitle.textContent = 'PAUSA';
    overlayScore.textContent = '';
    overlay.classList.remove('hidden');
  }
}

function loop(ts) {
  const dt = ts - lastTime;
  lastTime = ts;
  dropAccum += dt;
  if (dropAccum >= dropInterval) {
    dropAccum = 0;
    if (!collide(current.shape, current.x, current.y + 1)) {
      current.y++;
    } else {
      lockPiece();
    }
  }
  draw();
  if (gameOver) return; // endGame() se llamó dentro de este frame: no reprogramar el bucle
  animId = requestAnimationFrame(loop);
}

function init() {
  board = createBoard();
  score = 0;
  lines = 0;
  level = 1;
  paused = false;
  gameOver = false;
  dropInterval = 1000;
  dropAccum = 0;
  combo = 0;
  maxCombo = 0;
  resetRecordsUI();
  lastTime = performance.now();
  next = randomPiece();
  spawn();
  updateHUD();
  overlay.classList.add('hidden');
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

document.addEventListener('keydown', e => {
  if (isFormTarget(e.target)) return; // escribiendo un nombre o con un botón enfocado
  if (startScreenActive) {
    if (e.code === 'Enter' || e.code === 'NumpadEnter') { e.preventDefault(); startGame(); }
    return;
  }
  if (e.code === 'KeyP') { togglePause(); return; }
  if (paused || gameOver) return;
  switch (e.code) {
    case 'ArrowLeft':
      if (!collide(current.shape, current.x - 1, current.y)) current.x--;
      break;
    case 'ArrowRight':
      if (!collide(current.shape, current.x + 1, current.y)) current.x++;
      break;
    case 'ArrowDown':
      softDrop();
      break;
    case 'ArrowUp':
    case 'KeyX':
      tryRotate();
      break;
    case 'Space':
      e.preventDefault();
      hardDrop();
      break;
  }
  updateHUD();
});

restartBtn.addEventListener('click', init);

function applyTheme(theme) {
  currentTheme = theme === 'light' ? 'light' : 'dark';
  const t = THEMES[currentTheme];
  gridColor = t.grid;
  highlightColor = t.highlight;
  ghostAlpha = t.ghostAlpha;
  document.documentElement.setAttribute('data-theme', currentTheme);
  const isLight = currentTheme === 'light';
  themeToggle.textContent = isLight ? 'Modo oscuro' : 'Modo claro';
  themeToggle.setAttribute('aria-pressed', String(isLight));
  try { localStorage.setItem('theme', currentTheme); } catch (_) {}
  // El bucle está cancelado en pausa / game over: repintar a mano.
  if (board && current && next) {
    draw();
    drawNext();
  }
}

themeToggle.addEventListener('click', () => {
  applyTheme(currentTheme === 'dark' ? 'light' : 'dark');
  themeToggle.blur(); // evita que Espacio vuelva a activar el botón
});

let savedTheme = 'dark';
try { savedTheme = localStorage.getItem('theme') || 'dark'; } catch (_) {}
applyTheme(savedTheme);

// ============================================================
// Records locales (localStorage) y pantalla de inicio
// ============================================================
// 'records'     → top 5: [{ name, score, lines, level, combo, date }] por score desc.
// 'recordStats' → { bestCombo, maxLines } históricos (sobreviven aunque la
//                 entrada salga del top 5).
// 'lastName'    → último nombre usado, para prellenar el campo.

const RECORDS_KEY = 'records';
const RECORD_STATS_KEY = 'recordStats';
const LAST_NAME_KEY = 'lastName';
const MAX_RECORDS = 5;
const NAME_MAXLEN = 12;

const startScreen = document.getElementById('start-screen');
const playBtn = document.getElementById('play-btn');
const gameoverRecords = document.getElementById('gameover-records');
const gameoverRecordsPanel = document.getElementById('gameover-records-panel');
const overlayStats = document.getElementById('overlay-stats');
const newRecordBox = document.getElementById('new-record');
const recordNameInput = document.getElementById('record-name');
const saveRecordBtn = document.getElementById('save-record-btn');
const recordsPanels = document.querySelectorAll('.records-panel');

let combo = 0;              // piezas seguidas que limpian líneas
let maxCombo = 0;           // mejor combo de la partida actual
let startScreenActive = false;
let pendingRecord = null;   // nuevo récord a la espera del nombre
let highlightIndex = -1;    // fila recién guardada a resaltar
let recordFocusAt = 0;      // momento en que se enfocó el campo de nombre

// Recorta por puntos de código (no parte emojis por la mitad).
function clipName(str) {
  return Array.from(str).slice(0, NAME_MAXLEN).join('');
}

function isFormTarget(el) {
  return !!el && ['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON'].includes(el.tagName);
}

function toCount(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch (_) {
    return fallback;
  }
}

function writeJSON(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) {}
}

function sortRecords(list) {
  return list.sort((a, b) => b.score - a.score);
}

function loadRecords() {
  const data = readJSON(RECORDS_KEY, []);
  if (!Array.isArray(data)) return [];
  const list = data
    .filter(r => r && typeof r === 'object' && typeof r.name === 'string')
    .map(r => ({
      name: clipName(r.name),
      score: toCount(r.score),
      lines: toCount(r.lines),
      level: Math.max(1, toCount(r.level)),
      combo: toCount(r.combo),
      date: typeof r.date === 'string' ? r.date : '',
    }));
  return sortRecords(list).slice(0, MAX_RECORDS);
}

function loadStats() {
  const s = readJSON(RECORD_STATS_KEY, {});
  const stats = {
    bestCombo: toCount(s && s.bestCombo),
    maxLines: toCount(s && s.maxLines),
  };
  // Por si 'recordStats' falta o está corrupto: los records también cuentan.
  for (const r of loadRecords()) {
    stats.bestCombo = Math.max(stats.bestCombo, r.combo);
    stats.maxLines = Math.max(stats.maxLines, r.lines);
  }
  return stats;
}

function loadLastName() {
  try {
    const name = localStorage.getItem(LAST_NAME_KEY);
    return typeof name === 'string' ? clipName(name) : '';
  } catch (_) {
    return '';
  }
}

function qualifiesForTop(value) {
  if (value <= 0) return false;
  const list = loadRecords();
  return list.length < MAX_RECORDS || value > list[list.length - 1].score;
}

function clearAllRecords() {
  try {
    localStorage.removeItem(RECORDS_KEY);
    localStorage.removeItem(RECORD_STATS_KEY);
  } catch (_) {}
  highlightIndex = -1;
  renderRecords();
}

// ---- Render (solo DOM APIs / textContent: los nombres no pasan por innerHTML) ----

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function buildRecordsTable(list) {
  const table = el('table', 'records-table');
  const headRow = el('tr');
  for (const h of ['#', 'Nombre', 'Puntos', 'Líneas', 'Nivel', 'Combo']) headRow.appendChild(el('th', '', h));
  table.appendChild(el('thead')).appendChild(headRow);
  const tbody = table.appendChild(el('tbody'));
  list.forEach((r, i) => {
    const row = el('tr', i === highlightIndex ? 'record-highlight' : '');
    row.appendChild(el('td', '', String(i + 1)));
    row.appendChild(el('td', 'record-name', r.name));
    row.appendChild(el('td', '', r.score.toLocaleString()));
    row.appendChild(el('td', '', String(r.lines)));
    row.appendChild(el('td', '', String(r.level)));
    row.appendChild(el('td', '', String(r.combo)));
    tbody.appendChild(row);
  });
  return table;
}

function buildResetControls() {
  const box = el('div', 'records-reset');
  const showButton = () => {
    const btn = el('button', 'records-btn', 'Borrar records');
    btn.type = 'button';
    btn.addEventListener('click', () => {
      btn.blur();
      showConfirm();
    });
    box.replaceChildren(btn);
  };
  const showConfirm = () => {
    const yes = el('button', 'records-btn records-btn-danger', 'Sí');
    const no = el('button', 'records-btn', 'No');
    yes.type = no.type = 'button';
    yes.addEventListener('click', () => { yes.blur(); clearAllRecords(); });
    no.addEventListener('click', () => { no.blur(); showButton(); });
    box.replaceChildren(el('span', 'records-confirm', '¿Seguro?'), yes, no);
  };
  showButton();
  return box;
}

function renderRecords() {
  const list = loadRecords();
  const stats = loadStats();
  recordsPanels.forEach(panel => {
    const children = [el('p', 'label records-heading', 'RECORDS')];
    children.push(list.length ? buildRecordsTable(list) : el('p', 'records-empty', 'Sin records todavía'));
    children.push(el('p', 'records-stats', `Mejor combo: ${stats.bestCombo} · Líneas máx.: ${stats.maxLines}`));
    children.push(buildResetControls());
    panel.replaceChildren(...children);
  });
}

// ---- Game over ----

function handleGameOverRecords() {
  const stats = loadStats();
  writeJSON(RECORD_STATS_KEY, {
    bestCombo: Math.max(stats.bestCombo, maxCombo),
    maxLines: Math.max(stats.maxLines, lines),
  });
  overlayStats.textContent = `Líneas: ${lines} · Combo máx.: ${maxCombo}`;
  highlightIndex = -1;
  renderRecords();
  gameoverRecords.hidden = false;
  if (qualifiesForTop(score)) {
    pendingRecord = { score, lines, level, combo: maxCombo };
    newRecordBox.hidden = false;
    gameoverRecordsPanel.hidden = true; // la tabla se muestra tras guardar
    recordNameInput.value = loadLastName();
    recordNameInput.focus();
    recordFocusAt = performance.now();
  } else {
    pendingRecord = null;
    newRecordBox.hidden = true;
    gameoverRecordsPanel.hidden = false;
  }
}

function savePendingRecord() {
  if (!pendingRecord) return;
  const typed = clipName(recordNameInput.value.trim());
  const entry = { name: typed || 'Anónimo', ...pendingRecord, date: new Date().toISOString() };
  const top = sortRecords([...loadRecords(), entry]).slice(0, MAX_RECORDS);
  writeJSON(RECORDS_KEY, top);
  if (typed) {
    try { localStorage.setItem(LAST_NAME_KEY, typed); } catch (_) {}
  }
  pendingRecord = null;
  highlightIndex = top.indexOf(entry);
  recordNameInput.blur();
  newRecordBox.hidden = true;
  gameoverRecordsPanel.hidden = false;
  renderRecords();
}

function resetRecordsUI() {
  // Reiniciar sin pulsar Guardar no pierde el récord: se guarda con el nombre escrito.
  if (pendingRecord) savePendingRecord();
  pendingRecord = null;
  highlightIndex = -1;
  gameoverRecords.hidden = true;
  newRecordBox.hidden = true;
}

saveRecordBtn.addEventListener('click', () => {
  saveRecordBtn.blur();
  savePendingRecord();
});

recordNameInput.addEventListener('keydown', e => {
  if (e.repeat && e.code === 'Space') { e.preventDefault(); return; } // Espacio mantenido desde el hard drop
  if (e.code === 'Enter' || e.code === 'NumpadEnter') {
    e.preventDefault();
    // Ignora un Enter pulsado justo al terminar la partida (antes de poder escribir).
    if (!e.repeat && performance.now() - recordFocusAt > 400) savePendingRecord();
  }
});

restartBtn.addEventListener('click', () => restartBtn.blur());

// ---- Pantalla de inicio ----

function drawEmptyBoard() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawGrid();
  nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
}

function showStartScreen() {
  startScreenActive = true;
  drawEmptyBoard();
  renderRecords();
  startScreen.classList.remove('hidden');
}

function startGame() {
  if (!startScreenActive) return;
  startScreenActive = false;
  startScreen.classList.add('hidden');
  init();
}

playBtn.addEventListener('click', () => {
  playBtn.blur();
  startGame();
});

// El bucle aún no corre en la pantalla de inicio: repintar la rejilla al cambiar de tema.
themeToggle.addEventListener('click', () => {
  if (startScreenActive) drawEmptyBoard();
});

showStartScreen();
