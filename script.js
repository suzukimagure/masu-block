// マスブロック — 8×8ブロックパズル
// ルール：3個ずつ出るピースを盤面に置き、縦か横の列がそろうと消える。
// 残りのピースがどこにも置けなくなったらゲームオーバー。

const SIZE = 8;
const BEST_KEY = "masu-block-best";

// ピースの形（X がブロック、. が空き）
const SHAPE_DEFS = [
  "X",
  "XX", "X\nX",
  "XXX", "X\nX\nX",
  "XXXX", "X\nX\nX\nX",
  "XXXXX", "X\nX\nX\nX\nX",
  "XX\nXX",
  "XXX\nXXX", "XX\nXX\nXX",
  "XXX\nXXX\nXXX",
  // 小さいL（4回転）
  "X.\nXX", ".X\nXX", "XX\nX.", "XX\n.X",
  // 大きいL（4回転）
  "X..\nX..\nXXX", "..X\n..X\nXXX", "XXX\nX..\nX..", "XXX\n..X\n..X",
  // T（4回転）
  "XXX\n.X.", ".X\nXX\n.X", ".X.\nXXX", "X.\nXX\nX.",
  // S / Z
  ".XX\nXX.", "X.\nXX\n.X", "XX.\n.XX", ".X\nXX\nX.",
  // 十字
  ".X.\nXXX\n.X.",
];

const COLORS = ["#ff5d5d", "#ffb340", "#ffd93d", "#6bcb77", "#4d96ff", "#9b5de5", "#f15bb5", "#00c2a8"];

function parseShape(def) {
  const rows = def.split("\n");
  const cells = [];
  rows.forEach((row, r) => {
    [...row].forEach((ch, c) => {
      if (ch === "X") cells.push([r, c]);
    });
  });
  return { cells, rows: rows.length, cols: Math.max(...rows.map((r) => r.length)) };
}

const SHAPES = SHAPE_DEFS.map(parseShape);

let board;       // SIZE×SIZE、色 or null
let tray;        // [{shape, color, used}]
let score;
let combo;       // 連続で列を消した回数
let locked;      // 消去アニメーション中は操作不可

const boardEl = document.getElementById("board");
const trayEl = document.getElementById("tray");
const scoreEl = document.getElementById("score");
const bestEl = document.getElementById("best");
const gameoverEl = document.getElementById("gameover");
const finalScoreEl = document.getElementById("final-score");

function randomPiece() {
  return {
    shape: SHAPES[Math.floor(Math.random() * SHAPES.length)],
    color: COLORS[Math.floor(Math.random() * COLORS.length)],
    used: false,
  };
}

function newGame() {
  board = Array.from({ length: SIZE }, () => Array(SIZE).fill(null));
  tray = [randomPiece(), randomPiece(), randomPiece()];
  score = 0;
  combo = 0;
  locked = false;
  gameoverEl.classList.add("hidden");
  render();
}

function canPlace(shape, row, col) {
  return shape.cells.every(([dr, dc]) => {
    const r = row + dr, c = col + dc;
    return r >= 0 && r < SIZE && c >= 0 && c < SIZE && board[r][c] === null;
  });
}

function fitsAnywhere(shape) {
  for (let r = 0; r < SIZE; r++)
    for (let c = 0; c < SIZE; c++)
      if (canPlace(shape, r, c)) return true;
  return false;
}

function render() {
  // 盤面
  boardEl.innerHTML = "";
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const cell = document.createElement("div");
      cell.className = "cell" + (board[r][c] ? " filled" : "");
      if (board[r][c]) cell.style.background = board[r][c];
      cell.dataset.row = r;
      cell.dataset.col = c;
      boardEl.appendChild(cell);
    }
  }
  // トレイ
  trayEl.innerHTML = "";
  tray.forEach((piece, i) => {
    const el = document.createElement("div");
    el.className = "piece" + (piece.used ? " used" : "");
    el.style.gridTemplateColumns = `repeat(${piece.shape.cols}, 22px)`;
    el.dataset.index = i;
    const filledSet = new Set(piece.shape.cells.map(([r, c]) => r + "," + c));
    for (let r = 0; r < piece.shape.rows; r++) {
      for (let c = 0; c < piece.shape.cols; c++) {
        const pc = document.createElement("div");
        const filled = filledSet.has(r + "," + c);
        pc.className = "pcell" + (filled ? "" : " empty");
        if (filled) pc.style.background = piece.color;
        el.appendChild(pc);
      }
    }
    if (!piece.used) el.addEventListener("pointerdown", (e) => startDrag(e, i, el));
    trayEl.appendChild(el);
  });
  // スコア
  scoreEl.textContent = score;
  bestEl.textContent = Math.max(score, Number(localStorage.getItem(BEST_KEY) || 0));
}

function boardGeometry() {
  const rect = boardEl.getBoundingClientRect();
  const padding = 6, gap = 3;
  const cell = (rect.width - padding * 2 - gap * (SIZE - 1)) / SIZE;
  return { rect, padding, gap, cell };
}

function clearPreview() {
  boardEl.querySelectorAll(".cell.preview").forEach((el) => {
    el.classList.remove("preview");
    const r = Number(el.dataset.row), c = Number(el.dataset.col);
    el.style.background = board[r][c] || "";
  });
}

function showPreview(shape, color, row, col) {
  clearPreview();
  if (!canPlace(shape, row, col)) return false;
  for (const [dr, dc] of shape.cells) {
    const el = boardEl.children[(row + dr) * SIZE + (col + dc)];
    el.classList.add("preview");
    el.style.background = color + "88"; // 半透明で重ねる
  }
  return true;
}

function startDrag(e, index, sourceEl) {
  if (locked) return;
  e.preventDefault();
  const piece = tray[index];
  const { cell, gap } = boardGeometry();

  // ドラッグ中のゴースト（盤面のマスと同じ大きさ）
  const ghost = document.createElement("div");
  ghost.className = "drag-ghost";
  ghost.style.gridTemplateColumns = `repeat(${piece.shape.cols}, ${cell}px)`;
  const filledSet = new Set(piece.shape.cells.map(([r, c]) => r + "," + c));
  for (let r = 0; r < piece.shape.rows; r++) {
    for (let c = 0; c < piece.shape.cols; c++) {
      const pc = document.createElement("div");
      const filled = filledSet.has(r + "," + c);
      pc.className = "pcell" + (filled ? "" : " empty");
      pc.style.width = cell + "px";
      pc.style.height = cell + "px";
      if (filled) pc.style.background = piece.color;
      ghost.appendChild(pc);
    }
  }
  document.body.appendChild(ghost);
  sourceEl.classList.add("dragging-source");

  const pieceW = piece.shape.cols * cell + (piece.shape.cols - 1) * gap;
  const pieceH = piece.shape.rows * cell + (piece.shape.rows - 1) * gap;
  const { rect, padding } = boardGeometry(); // ドラッグ中は盤面位置が変わらないので1回だけ測る
  let target = null; // {row, col} 置ける場合のみ
  let lastKey = "";  // プレビューを描き直すのは狙いのマスが変わったときだけ
  let rafId = 0;
  let pending = null;

  function applyMove(ev) {
    // 指の少し上にピースが出るようにする。移動は transform のみ（再レイアウトなし）
    const left = ev.clientX - pieceW / 2;
    const top = ev.clientY - pieceH - 36;
    ghost.style.transform = `translate3d(${left}px, ${top}px, 0)`;

    const col = Math.round((left - (rect.left + padding)) / (cell + gap));
    const row = Math.round((top - (rect.top + padding)) / (cell + gap));
    const key = row + "," + col;
    if (key !== lastKey) {
      lastKey = key;
      target = showPreview(piece.shape, piece.color, row, col) ? { row, col } : null;
    }
  }

  function move(ev) {
    // pointermove は画面の描画タイミングに合わせて間引く（端末負荷対策）
    pending = ev;
    if (!rafId) {
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        if (pending) applyMove(pending);
        pending = null;
      });
    }
  }

  function up() {
    document.removeEventListener("pointermove", move);
    document.removeEventListener("pointerup", up);
    document.removeEventListener("pointercancel", up);
    if (rafId) cancelAnimationFrame(rafId);
    if (pending) applyMove(pending); // 最後の位置を取りこぼさない
    ghost.remove();
    sourceEl.classList.remove("dragging-source");
    clearPreview();
    if (target) placePiece(index, target.row, target.col);
  }

  document.addEventListener("pointermove", move, { passive: true });
  document.addEventListener("pointerup", up);
  document.addEventListener("pointercancel", up);
  applyMove(e);
}

function placePiece(index, row, col) {
  const piece = tray[index];
  for (const [dr, dc] of piece.shape.cells) {
    board[row + dr][col + dc] = piece.color;
  }
  piece.used = true;
  score += piece.shape.cells.length;

  // そろった行・列を探す
  const fullRows = [], fullCols = [];
  for (let r = 0; r < SIZE; r++) if (board[r].every((v) => v !== null)) fullRows.push(r);
  for (let c = 0; c < SIZE; c++) if (board.every((rowArr) => rowArr[c] !== null)) fullCols.push(c);
  const lines = fullRows.length + fullCols.length;

  if (lines === 0) {
    combo = 0;
    afterPlacement();
    return;
  }

  combo += 1;
  score += 10 * lines * combo;
  locked = true;
  render();
  // 消えるマスにアニメーションを付けてから実際に消す
  const toClear = new Set();
  fullRows.forEach((r) => { for (let c = 0; c < SIZE; c++) toClear.add(r + "," + c); });
  fullCols.forEach((c) => { for (let r = 0; r < SIZE; r++) toClear.add(r + "," + c); });
  toClear.forEach((key) => {
    const [r, c] = key.split(",").map(Number);
    boardEl.children[r * SIZE + c].classList.add("clearing");
  });
  setTimeout(() => {
    toClear.forEach((key) => {
      const [r, c] = key.split(",").map(Number);
      board[r][c] = null;
    });
    locked = false;
    afterPlacement();
  }, 260);
}

function afterPlacement() {
  if (tray.every((p) => p.used)) {
    tray = [randomPiece(), randomPiece(), randomPiece()];
  }
  render();
  const alive = tray.some((p) => !p.used && fitsAnywhere(p.shape));
  if (!alive) {
    const best = Number(localStorage.getItem(BEST_KEY) || 0);
    if (score > best) localStorage.setItem(BEST_KEY, String(score));
    finalScoreEl.textContent = score;
    gameoverEl.classList.remove("hidden");
    render();
  }
}

document.getElementById("restart").addEventListener("click", newGame);
newGame();

// ---- PWA（ホーム画面追加・オフライン）----
// 登録は読み込み完了後に回し、ゲーム開始を邪魔しない
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  });
}

// インストール案内：Android/Chrome はボタン、iOS Safari は手順テキスト
(function setupInstall() {
  const btn = document.getElementById("install");
  const hint = document.getElementById("install-hint");
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true;
  if (standalone) return; // 既にアプリとして起動中

  let deferred = null;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e;
    btn.classList.remove("hidden");
  });
  btn.addEventListener("click", async () => {
    if (!deferred) return;
    deferred.prompt();
    await deferred.userChoice;
    deferred = null;
    btn.classList.add("hidden");
  });
  window.addEventListener("appinstalled", () => {
    btn.classList.add("hidden");
    hint.classList.add("hidden");
  });

  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const isSafari = /safari/i.test(navigator.userAgent) && !/crios|fxios|edgios/i.test(navigator.userAgent);
  if (isIOS && isSafari) hint.classList.remove("hidden");
})();
