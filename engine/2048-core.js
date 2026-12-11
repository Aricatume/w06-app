/**
 * 2048 Core Game Engine
 * Pure logic, no DOM dependencies.
 * Exports: createGame, move, spawnTile, getState, resetGame, checkWin, checkGameOver
 */
(function (global) {
  "use strict";

  // ============================================================
  // UTILITIES
  // ============================================================
  function deepClone(arr) { return JSON.parse(JSON.stringify(arr)); }
  function shuffle(arr) { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; }

  // ============================================================
  // SPAWN DISTRIBUTION
  // ============================================================
  function getSpawnDistribution(pool, fourChance) {
    const fc = [0, 10, 25, 50].includes(Number(fourChance)) ? Number(fourChance) : 10;
    if (pool === "warmup") {
      const pct8 = 10;
      const pct4 = Math.round(90 * fc / 100);
      const pct2 = 90 - pct4;
      return [{ value: 2, pct: pct2 }, { value: 4, pct: pct4 }, { value: 8, pct: pct8 }].filter(d => d.pct > 0);
    }
    if (pool === "large") {
      const pct32 = 3, pct16 = 5, pct8 = 12;
      const pct4 = Math.round(80 * fc / 100);
      const pct2 = 80 - pct4;
      return [{ value: 2, pct: pct2 }, { value: 4, pct: pct4 }, { value: 8, pct: pct8 }, { value: 16, pct: pct16 }, { value: 32, pct: pct32 }].filter(d => d.pct > 0);
    }
    return [{ value: 2, pct: 100 - fc }, { value: 4, pct: fc }].filter(d => d.pct > 0);
  }

  function spawnFormulaText(pool, fourChance) {
    const dist = getSpawnDistribution(pool, fourChance);
    return "Распределение спавна: " + dist.map(d => d.value + " — " + d.pct + "%").join(", ");
  }

  // ============================================================
  // 2D BOARD LOGIC
  // ============================================================
  function createEmptyBoard(size) { return Array.from({ length: size }, () => Array(size).fill(0)); }

  function slideAndMergeLine(line) {
    const nonZero = line.filter(v => v > 0);
    const mergedValues = [];
    for (let i = 0; i < nonZero.length - 1; i++) {
      if (nonZero[i] === nonZero[i + 1]) {
        nonZero[i] *= 2;
        mergedValues.push(nonZero[i]);
        nonZero.splice(i + 1, 1);
      }
    }
    while (nonZero.length < line.length) nonZero.push(0);
    return { result: nonZero, mergedValues };
  }

  function moveBoard(board, direction) {
    const size = board.length;
    const newBoard = deepClone(board);
    let changed = false;
    const allMerged = [];

    if (direction === "left" || direction === "right") {
      for (let r = 0; r < size; r++) {
        const line = direction === "right" ? newBoard[r].slice().reverse() : newBoard[r].slice();
        const { result, mergedValues } = slideAndMergeLine(line);
        const final = direction === "right" ? result.reverse() : result;
        if (final.join(",") !== newBoard[r].join(",")) changed = true;
        newBoard[r] = final;
        allMerged.push(...mergedValues);
      }
    } else {
      for (let c = 0; c < size; c++) {
        const column = [];
        for (let r = 0; r < size; r++) column.push(newBoard[r][c]);
        const line = direction === "down" ? column.reverse() : column;
        const { result, mergedValues } = slideAndMergeLine(line);
        const final = direction === "down" ? result.reverse() : result;
        for (let r = 0; r < size; r++) newBoard[r][c] = final[r];
        if (final.join(",") !== column.join(",")) changed = true;
        allMerged.push(...mergedValues);
      }
    }
    return { board: newBoard, changed, mergedValues: allMerged };
  }

  function hasValidMoves(board) {
    const size = board.length;
    for (let r = 0; r < size; r++) for (let c = 0; c < size - 1; c++) if (board[r][c] && board[r][c] === board[r][c + 1]) return true;
    for (let c = 0; c < size; c++) for (let r = 0; r < size - 1; r++) if (board[r][c] && board[r][c] === board[r + 1][c]) return true;
    return false;
  }

  // ============================================================
  // 3D CUBE LOGIC
  // ============================================================
  function createEmptyCube(n) { return Array.from({ length: n }, () => Array.from({ length: n }, () => Array(n).fill(0))); }
  function createEmptyCubeAge(n) { return Array.from({ length: n }, () => Array.from({ length: n }, () => Array(n).fill(0))); }

  function slideAndMergeLine3D(line) {
    const nonZero = line.filter(v => v > 0);
    const mergedValues = [];
    for (let i = 0; i < nonZero.length - 1; i++) {
      if (nonZero[i] === nonZero[i + 1]) {
        nonZero[i] *= 2;
        mergedValues.push(nonZero[i]);
        nonZero.splice(i + 1, 1);
      }
    }
    while (nonZero.length < line.length) nonZero.push(0);
    return { result: nonZero, mergedValues };
  }

  function moveCube(cube, direction) {
    const n = cube.length;
    const newCube = deepClone(cube);
    let changed = false;
    const allMerged = [];

    const shift = (getLine, setLine) => {
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          const line = getLine(i, j);
          const orig = line.slice();
          const { result, mergedValues } = slideAndMergeLine3D(line);
          if (result.join(",") !== orig.join(",")) changed = true;
          setLine(i, j, result);
          allMerged.push(...mergedValues);
        }
      }
    };

    if (direction === "left" || direction === "right") {
      const rev = direction === "right";
      shift((y, z) => {
        const line = []; for (let x = 0; x < n; x++) line.push(newCube[x][y][z]); return rev ? line.reverse() : line;
      }, (y, z, res) => { for (let x = 0; x < n; x++) newCube[x][y][z] = rev ? res[n - 1 - x] : res[x]; });
    } else if (direction === "up" || direction === "down") {
      const rev = direction === "down";
      shift((x, z) => {
        const line = []; for (let y = 0; y < n; y++) line.push(newCube[x][y][z]); return rev ? line.reverse() : line;
      }, (x, z, res) => { for (let y = 0; y < n; y++) newCube[x][y][z] = rev ? res[n - 1 - y] : res[y]; });
    } else {
      const rev = direction === "toward";
      shift((x, y) => {
        const line = []; for (let z = 0; z < n; z++) line.push(newCube[x][y][z]); return rev ? line.reverse() : line;
      }, (x, y, res) => { for (let z = 0; z < n; z++) newCube[x][y][z] = rev ? res[n - 1 - z] : res[z]; });
    }
    return { cube: newCube, changed, mergedValues: allMerged };
  }

  function hasValidMoves3D(cube) {
    const n = cube.length;
    for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) for (let z = 0; z < n; z++) if (cube[x][y][z] === 0) return true;
    for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) for (let z = 0; z < n; z++) {
      const v = cube[x][y][z]; if (!v) continue;
      if (x + 1 < n && cube[x + 1][y][z] === v) return true;
      if (y + 1 < n && cube[x][y + 1][z] === v) return true;
      if (z + 1 < n && cube[x][y][z + 1] === v) return true;
    }
    return false;
  }

  function getCubeMax(cube) { return Math.max(...cube.flat().flat()); }

  // ============================================================
  // EFFECTS STATE (pure data, no DOM)
  // ============================================================
  function createEffectsState() {
    return {
      firstSeenNumbers: new Set(),
      lastMergeValue: 0,
      comboCount: 0,
      tributeShown: new Set(),
      tributeDismissed: false
    };
  }

  function resetEffectsState(effects) {
    effects.firstSeenNumbers.clear();
    effects.lastMergeValue = 0;
    effects.comboCount = 0;
    effects.tributeShown.clear();
    effects.tributeDismissed = false;
  }

  function checkFirstAppearance(effects, value) {
    if (effects.firstSeenNumbers.has(value)) return false;
    effects.firstSeenNumbers.add(value);
    return true;
  }

  function checkCombo(effects, mergedValue) {
    const chainValues = [4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048];
    const currentIndex = chainValues.indexOf(mergedValue);
    const lastIndex = chainValues.indexOf(effects.lastMergeValue);

    if (currentIndex > 0 && lastIndex === currentIndex - 1) {
      effects.comboCount++;
    } else {
      effects.comboCount = 1;
    }
    effects.lastMergeValue = mergedValue;
    return effects.comboCount >= 2 ? effects.comboCount : 0;
  }

  function checkTribute(effects, maxValue) {
    if (effects.tributeDismissed) return null;
    const triggers = [1024, 2048];
    for (const val of triggers) {
      if (maxValue >= val && !effects.tributeShown.has(val)) {
        effects.tributeShown.add(val);
        return val;
      }
    }
    return null;
  }

  // ============================================================
  // PUBLIC API
  // ============================================================
  function createGame(options = {}) {
    const { size = 4, pool = "classic", fourChance = 10, mode = "2d", cubeSize = 3 } = options;
    const state = {
      mode,
      size,
      pool,
      fourChance,
      board: createEmptyBoard(size),
      score: 0,
      best: 0,
      won: false,
      keepPlaying: false,
      undoSnapshot: null,
      cubeSize,
      cubeBoard: createEmptyCube(cubeSize),
      cubeTileAge: createEmptyCubeAge(cubeSize),
      cubeScore: 0,
      won3d: false,
      effects: createEffectsState()
    };
    // Стартовые плитки: без них доска пустая и любой ход даёт changed=false
    // (живой дефект: свайп и клавиатура «не работали»).
    if (mode === "3d") {
      spawnTile3D(state);
      spawnTile3D(state);
    } else {
      spawnTile(state);
      spawnTile(state);
    }
    return state;
  }

  function spawnTile(state) {
    const empty = [];
    for (let r = 0; r < state.size; r++) for (let c = 0; c < state.size; c++) if (state.board[r][c] === 0) empty.push({ r, c });
    if (empty.length === 0) return null;
    const dist = getSpawnDistribution(state.pool, state.fourChance);
    const roll = Math.random() * 100;
    let cum = 0, val = 2;
    for (const d of dist) { cum += d.pct; if (roll <= cum) { val = d.value; break; } }
    const { r, c } = empty[Math.floor(Math.random() * empty.length)];
    state.board[r][c] = val;
    return { r, c, value: val };
  }

  function spawnTile3D(state) {
    const n = state.cubeSize;
    const empty = [];
    for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) for (let z = 0; z < n; z++) if (state.cubeBoard[x][y][z] === 0) empty.push({ x, y, z });
    if (empty.length === 0) return null;
    const dist = getSpawnDistribution(state.pool, state.fourChance);
    const roll = Math.random() * 100;
    let cum = 0, val = 2;
    for (const d of dist) { cum += d.pct; if (roll <= cum) { val = d.value; break; } }
    const { x, y, z } = empty[Math.floor(Math.random() * empty.length)];
    state.cubeBoard[x][y][z] = val;
    state.cubeTileAge[x][y][z] = 0;
    return { x, y, z, value: val };
  }

  function makeMove(state, dir) {
    if (state.mode === "3d") return makeMove3D(state, dir);

    const oldBoard = deepClone(state.board);
    const oldScore = state.score;
    const oldWon = state.won;
    const oldKeep = state.keepPlaying;

    const { board, changed, mergedValues } = moveBoard(state.board, dir);
    if (!changed) return { changed: false };

    state.board = board;
    state.undoSnapshot = { board: oldBoard, score: oldScore, won: oldWon, keepPlaying: oldKeep };
    for (const v of mergedValues) state.score += v;
    state.best = Math.max(state.best, state.score);

    const newTile = spawnTile(state);
    const maxVal = Math.max(...state.board.flat());

    return {
      changed: true,
      mergedValues,
      newTile,
      maxVal,
      won: maxVal >= 2048 && !state.won && !state.keepPlaying,
      gameOver: maxVal < 2048 && !hasValidMoves(state.board)
    };
  }

  function makeMove3D(state, dir) {
    const oldCube = deepClone(state.cubeBoard);
    const oldScore = state.cubeScore;
    const oldWon = state.won3d;

    const { cube, changed, mergedValues } = moveCube(state.cubeBoard, dir);
    if (!changed) return { changed: false };

    state.cubeBoard = cube;
    state.undoSnapshot = { board3d: oldCube, score: oldScore, won: oldWon, keepPlaying: state.keepPlaying, mode: "3d", cubeSize: state.cubeSize };
    for (const v of mergedValues) state.cubeScore += v;
    state.best = Math.max(state.best, state.cubeScore);

    // Age tiles
    const n = state.cubeSize;
    for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) for (let z = 0; z < n; z++) {
      const val = state.cubeBoard[x][y][z];
      const oldVal = oldCube[x][y][z];
      if (val > 0) {
        if (val === oldVal) state.cubeTileAge[x][y][z] = Math.min(state.cubeTileAge[x][y][z] + 1, 12);
        else state.cubeTileAge[x][y][z] = 0;
      } else state.cubeTileAge[x][y][z] = 0;
    }

    const newTile = spawnTile3D(state);
    const maxVal = getCubeMax(state.cubeBoard);

    return {
      changed: true,
      mergedValues,
      newTile,
      maxVal,
      won: maxVal >= 2048 && !state.won3d,
      gameOver: maxVal < 2048 && !hasValidMoves3D(state.cubeBoard)
    };
  }

  function undoMove(state) {
    if (!state.undoSnapshot) return false;
    const snap = state.undoSnapshot;
    if (snap.mode === "3d") {
      state.cubeBoard = deepClone(snap.board3d);
      state.cubeScore = snap.score;
      state.won3d = snap.won;
    } else {
      state.board = deepClone(snap.board);
      state.score = snap.score;
      state.won = snap.won;
    }
    state.keepPlaying = snap.keepPlaying;
    state.undoSnapshot = null;
    return true;
  }

  function continueGame(state) {
    if (state.mode === "3d") state.won3d = false;
    else state.won = false;
    state.keepPlaying = true;
  }

  function newGame(state, newSize) {
    if (state.mode === "3d") {
      state.cubeSize = newSize;
      state.cubeBoard = createEmptyCube(newSize);
      state.cubeTileAge = createEmptyCubeAge(newSize);
      state.cubeScore = 0;
      state.won3d = false;
      spawnTile3D(state);
      spawnTile3D(state);
    } else {
      state.size = newSize;
      state.board = createEmptyBoard(newSize);
      state.score = 0;
      state.won = false;
      state.keepPlaying = false;
      spawnTile(state);
      spawnTile(state);
    }
    state.undoSnapshot = null;
    resetEffectsState(state.effects);
  }

  function switchMode(state, mode) {
    state.mode = mode;
    if (mode === "3d" && state.cubeBoard.flat().flat().every(v => v === 0)) {
      spawnTile3D(state);
      spawnTile3D(state);
    }
  }

  // Триггеры геймификации (чистая подача, не трогает правила ходов):
  // - saluteValue: первое появление НОВОГО максимума (8, 16, 32…), 0 — нет;
  // - fatalityMerges: 3+ слияний за один ход (2 не триггерит), 0 — нет;
  // - label: «Тройной удар!» / «Четверной удар!» / «Невероятный ход!».
  function getMoveEffectTriggers(result, effects) {
    if (!result || !result.changed) return { saluteValue: 0, fatalityMerges: 0, label: "" };
    const merges = (result.mergedValues || []).length;
    const maxVal = result.maxVal || 0;
    const seen = effects && effects.firstSeenNumbers ? effects.firstSeenNumbers : new Set();
    const prevMax = seen.size > 0 ? Math.max(...seen) : 0;
    const salute = maxVal >= 8 && !seen.has(maxVal) && maxVal > prevMax;
    return { saluteValue: salute ? maxVal : 0, fatalityMerges: merges >= 3 ? merges : 0, label: effectHitLabel(merges) };
  }

  // ── Политика очереди сцен (чистая; проигрыватель живёт в app.js) ──
  function effectHitLabel(merges) {
    if (merges >= 5) return "Невероятный ход!";
    if (merges === 4) return "Четверной удар!";
    return "Тройной удар!";
  }

  // FIFO, лимит 4; при переполнении две старейшие однотипные сцены
  // сливаются (у ударов суммируются слияния, у салютов — максимум значения);
  // без однотипной пары старейшая отбрасывается с dropNote.
  function effectQueuePush(queue, scene, limit) {
    const MAX = typeof limit === "number" && limit > 0 ? limit : 4;
    const out = { queue: (queue || []).slice(), dropNote: "", merged: false };
    if (out.queue.length >= MAX) {
      const first = out.queue[0];
      let secondIdx = -1;
      for (let i = 1; i < out.queue.length; i++) {
        if (out.queue[i].type === first.type) { secondIdx = i; break; }
      }
      if (secondIdx > 0) {
        const a = Object.assign({}, out.queue[0]);
        const b = out.queue[secondIdx];
        if (a.type === "hit") {
          a.merges += b.merges;
          a.label = effectHitLabel(a.merges);
        } else if (a.type === "salute") {
          a.value = Math.max(a.value || 0, b.value || 0);
        }
        out.queue = [a].concat(out.queue.slice(1, secondIdx)).concat(out.queue.slice(secondIdx + 1));
        out.merged = true;
      } else {
        out.queue = out.queue.slice(1);
        out.dropNote = "queue_full_drop_oldest";
      }
    }
    out.queue.push(scene);
    return out;
  }

  // Export
  global.Game2048 = {
    createGame,
    spawnTile,
    spawnTile3D,
    makeMove,
    makeMove3D,
    undoMove,
    continueGame,
    newGame,
    switchMode,
    getSpawnDistribution,
    spawnFormulaText,
    hasValidMoves,
    hasValidMoves3D,
    createEmptyBoard,
    createEmptyCube,
    createEmptyCubeAge,
    getCubeMax,
    getMoveEffectTriggers,
    effectHitLabel,
    effectQueuePush,
    checkFirstAppearance,
    checkCombo,
    checkTribute,
    resetEffectsState,
    // constants
    CHAIN_VALUES: [4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048],
    TILE_COLORS: { 2: "#e2e8f0", 4: "#cbd5e1", 8: "#fbbf24", 16: "#f59e0b", 32: "#fb923c", 64: "#fca5a5", 128: "#fde047", 256: "#facc15", 512: "#bef264", 1024: "#7dd3fc", 2048: "#d8b4fe" }
  };
})(typeof window !== "undefined" ? window : global);