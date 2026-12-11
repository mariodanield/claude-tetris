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
  // Delega en la skin activa (ver sección SKINS).
  const skin = SKINS[currentSkin];
  const a = alpha ?? 1;
  context.globalAlpha = a;
  skin.drawBlock(context, x * size, y * size, size, skin.colors[colorIndex] || COLORS[colorIndex], a);
  context.shadowBlur = 0;
  context.globalAlpha = 1;
}

function drawGrid() {
  ctx.strokeStyle = SKINS[currentSkin].grid || gridColor;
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
  paintBackground(ctx, canvas);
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
  paintBackground(nextCtx, nextCanvas);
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
  lastTime = performance.now();
  next = randomPiece();
  spawn();
  updateHUD();
  overlay.classList.add('hidden');
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

document.addEventListener('keydown', e => {
  if (e.target && e.target.tagName === 'SELECT') {
    // No robar teclas a un <select>, salvo P: suelta el foco y pausa.
    if (e.code !== 'KeyP') return;
    e.preventDefault();
    e.target.blur();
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
// SKINS: temas visuales de los bloques (independientes del modo claro/oscuro)
// Cada skin define:
//   colors    -> 9 colores indexados por tipo de pieza (0 = null, 8 = tuerca);
//                si falta un índice se usa COLORS como respaldo
//   boardBg   -> fondo del canvas, o null para usar el fondo CSS del tema
//   grid      -> color de la cuadrícula, o null para usar el del tema
//   drawBlock(context, px, py, size, color, alpha) -> pinta un bloque en px/py
// ============================================================

const skinSelect = document.getElementById('skin-select');

// Aclara (amt > 0) u oscurece (amt < 0) un color '#rrggbb'.
function shadeHex(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const target = amt < 0 ? 0 : 255;
  const k = Math.abs(amt);
  const mix = v => Math.round(v + (target - v) * k);
  const r = mix((n >> 16) & 255), g = mix((n >> 8) & 255), b = mix(n & 255);
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
}

// Rectángulo redondeado con arcTo (sin depender de ctx.roundRect nativo).
function roundRectPath(c, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

// Sombras precalculadas por color para la skin pixel art.
const pixelShadeCache = {};
function pixelShades(color) {
  if (!pixelShadeCache[color]) {
    pixelShadeCache[color] = {
      light: shadeHex(color, 0.45),
      mid: shadeHex(color, 0.2),
      dark: shadeHex(color, -0.4),
    };
  }
  return pixelShadeCache[color];
}

const SKINS = {
  retro: {
    colors: COLORS,
    boardBg: null,
    grid: null,
    drawBlock(c, px, py, s, color) {
      c.fillStyle = color;
      c.fillRect(px + 1, py + 1, s - 2, s - 2);
      c.fillStyle = highlightColor;
      c.fillRect(px + 1, py + 1, s - 2, 4);
    },
  },
  neon: {
    colors: [null, '#00f0ff', '#fff200', '#d000ff', '#39ff14', '#ff2050', '#2f6bff', '#ff8c00', '#e8e8ff'],
    boardBg: '#000000',
    grid: 'rgba(0, 240, 255, 0.08)',
    drawBlock(c, px, py, s, color) {
      // Marco luminoso con glow
      c.shadowColor = color;
      c.shadowBlur = 12;
      c.fillStyle = color;
      c.fillRect(px + 2, py + 2, s - 4, s - 4);
      c.shadowBlur = 0;
      // Núcleo oscuro para efecto "tubo de neón"
      c.fillStyle = 'rgba(0, 0, 0, 0.55)';
      c.fillRect(px + 5, py + 5, s - 10, s - 10);
      c.fillStyle = 'rgba(255, 255, 255, 0.6)';
      c.fillRect(px + 4, py + 3, s - 8, 1);
    },
  },
  pastel: {
    colors: [null, '#a0e7f0', '#fff1a8', '#d9b8f0', '#b8f0c2', '#f8b8c0', '#b8d4f8', '#ffd2a8', '#d4d8e0'],
    boardBg: null,
    grid: null,
    drawBlock(c, px, py, s, color) {
      const r = s * 0.25;
      roundRectPath(c, px + 1.5, py + 1.5, s - 3, s - 3, r);
      c.fillStyle = color;
      c.fill();
      c.strokeStyle = shadeHex(color, -0.25);
      c.lineWidth = 1;
      c.stroke();
      // Luz interior suave
      const g = c.createLinearGradient(0, py + 3, 0, py + s * 0.6);
      g.addColorStop(0, 'rgba(255, 255, 255, 0.6)');
      g.addColorStop(1, 'rgba(255, 255, 255, 0)');
      roundRectPath(c, px + 4, py + 3, s - 8, s * 0.5, r * 0.7);
      c.fillStyle = g;
      c.fill();
    },
  },
  pixel: {
    colors: [null, '#3cbcfc', '#f8b800', '#9878f8', '#58d854', '#e45c10', '#0078f8', '#fc7460', '#bcbcbc'],
    boardBg: null,
    grid: null,
    drawBlock(c, px, py, s, color) {
      const N = 5; // sub-píxeles por lado
      const sh = pixelShades(color);
      for (let j = 0; j < N; j++) {
        const y0 = py + Math.round(j * s / N), y1 = py + Math.round((j + 1) * s / N);
        for (let i = 0; i < N; i++) {
          const x0 = px + Math.round(i * s / N), x1 = px + Math.round((i + 1) * s / N);
          let fill = color;
          if (i === N - 1 || j === N - 1) fill = sh.dark;        // bisel abajo/derecha
          else if (i === 0 || j === 0) fill = sh.light;          // bisel arriba/izquierda
          else if ((i + 2 * j) % 3 === 0) fill = sh.mid;         // tramado determinista
          c.fillStyle = fill;
          c.fillRect(x0, y0, x1 - x0, y1 - y0);
        }
      }
    },
  },
};

let currentSkin = 'retro';

// Fondo del canvas: el de la skin si lo define, si no transparente (fondo CSS).
function paintBackground(context, cv) {
  const bg = SKINS[currentSkin].boardBg;
  if (bg) {
    context.fillStyle = bg;
    context.fillRect(0, 0, cv.width, cv.height);
  } else {
    context.clearRect(0, 0, cv.width, cv.height);
  }
}

function applySkin(name) {
  currentSkin = Object.prototype.hasOwnProperty.call(SKINS, name) ? name : 'retro';
  skinSelect.value = currentSkin;
  document.documentElement.setAttribute('data-skin', currentSkin);
  try { localStorage.setItem('skin', currentSkin); } catch (_) {}
  // El bucle está cancelado en pausa / game over: repintar a mano.
  if (board && current && next) {
    draw();
    drawNext();
  }
}

skinSelect.addEventListener('change', () => {
  applySkin(skinSelect.value);
  skinSelect.blur(); // las flechas y Espacio vuelven al juego
});
// Cerrar el desplegable con Escape/Enter sin cambiar de skin también devuelve el foco al juego.
skinSelect.addEventListener('keyup', e => {
  if (e.code === 'Escape' || e.code === 'Enter') skinSelect.blur();
});

let savedSkin = 'retro';
try { savedSkin = localStorage.getItem('skin') || 'retro'; } catch (_) {}
applySkin(savedSkin);

init();
