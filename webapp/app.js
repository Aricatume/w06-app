(function () {
  "use strict";

  const byId = (id) => document.getElementById(id);

  const state = {
    size: 4,
    board: [],
    score: 0,
    best: 0,
    pool: "classic",
    fourChance: 10,
    won: false,
    keepPlaying: false,
    undoSnapshot: null
  };

  function getSpawnDistribution(pool, fourChance) {
    const fc = [0, 10, 25, 50].includes(Number(fourChance)) ? Number(fourChance) : 10;
    if (pool === "warmup") {
      const pct8 = 10;
      const pct4 = Math.round(90 * fc / 100);
      const pct2 = 90 - pct4;
      return [{ value: 2, pct: pct2 }, { value: 4, pct: pct4 }, { value: 8, pct: pct8 }].filter(d => d.pct > 0);
    }
    if (pool === "large") {
      const pct32 = 3;
      const pct16 = 5;
      const pct8 = 12;
      const pct4 = Math.round(80 * fc / 100);
      const pct2 = 80 - pct4;
      return [{ value: 2, pct: pct2 }, { value: 4, pct: pct4 }, { value: 8, pct: pct8 }, { value: 16, pct: pct16 }, { value: 32, pct: pct32 }].filter(d => d.pct > 0);
    }
    const pct4 = fc;
    const pct2 = 100 - fc;
    return [{ value: 2, pct: pct2 }, { value: 4, pct: pct4 }].filter(d => d.pct > 0);
  }

  function saveState() {
    localStorage.setItem("2048-state", JSON.stringify(state));
  }

  function loadState() {
    try {
      const data = JSON.parse(localStorage.getItem("2048-state"));
      if (!data) throw new Error("No data");
      const validSizes = [3, 4, 5, 6];
      const validPools = ["classic", "warmup", "large"];
      const validFourChances = [0, 10, 25, 50];
      if (!validSizes.includes(data.size)) throw new Error("Invalid size");
      if (!validPools.includes(data.pool)) throw new Error("Invalid pool");
      if (!validFourChances.includes(data.fourChance)) throw new Error("Invalid fourChance");
      if (!Array.isArray(data.board) || data.board.length !== data.size) throw new Error("Invalid board rows");
      for (let r = 0; r < data.size; r++) {
        if (!Array.isArray(data.board[r]) || data.board[r].length !== data.size) throw new Error("Invalid board cols");
        for (let c = 0; c < data.size; c++) {
          if (typeof data.board[r][c] !== "number" || data.board[r][c] < 0) throw new Error("Invalid cell value");
        }
      }
      const hasAnyTile = data.board.flat().some(v => v > 0);
      if (!hasAnyTile) throw new Error("Empty board");
      Object.assign(state, data);
      byId("select-grid-size").value = data.size;
      byId("select-four-chance").value = data.fourChance;
      byId("select-spawn-pool").value = data.pool;
    } catch (e) {
      initNewGame(4);
    }
  }

  function initNewGame(size) {
    state.size = size;
    state.board = [];
    for (let r = 0; r < size; r++) {
      state.board[r] = [];
      for (let c = 0; c < size; c++) {
        state.board[r][c] = 0;
      }
    }
    state.score = 0;
    state.won = false;
    state.keepPlaying = false;
    state.undoSnapshot = null;
    spawnTile();
    spawnTile();
    saveState();
    render();
  }

  function spawnTile() {
    const emptyCells = [];
    for (let r = 0; r < state.size; r++) {
      for (let c = 0; c < state.size; c++) {
        if (state.board[r][c] === 0) emptyCells.push({ r, c });
      }
    }
    if (emptyCells.length === 0) return;
    const dist = getSpawnDistribution(state.pool, state.fourChance);
    const roll = Math.random() * 100;
    let cumulative = 0;
    let chosenValue = 2;
    for (const d of dist) {
      cumulative += d.pct;
      if (roll <= cumulative) {
        chosenValue = d.value;
        break;
      }
    }
    const idx = Math.floor(Math.random() * emptyCells.length);
    const cell = emptyCells[idx];
    state.board[cell.r][cell.c] = chosenValue;
    byId("spawn-formula").textContent = "Распределение спавна: " + dist.map(d => d.value + " — " + d.pct + "%").join(", ");
  }

  function hasValidMoves() {
    for (let r = 0; r < state.size; r++) {
      for (let c = 0; c < state.size - 1; c++) {
        if (state.board[r][c] === state.board[r][c + 1] && state.board[r][c] > 0) return true;
      }
    }
    for (let c = 0; c < state.size; c++) {
      for (let r = 0; r < state.size - 1; r++) {
        if (state.board[r][c] === state.board[r + 1][c] && state.board[r][c] > 0) return true;
      }
    }
    return false;
  }

  function slideAndMergeLine(line) {
    const nonZero = line.filter(v => v > 0);
    let mergedValue = 0;
    for (let i = 0; i < nonZero.length - 1; i++) {
      if (nonZero[i] === nonZero[i + 1]) {
        nonZero[i] = nonZero[i] * 2;
        mergedValue = nonZero[i];
        state.score += mergedValue;
        nonZero.splice(i + 1, 1);
      }
    }
    while (nonZero.length < state.size) {
      nonZero.push(0);
    }
    return { result: nonZero, mergedValue };
  }

  function moveLeft() {
    let changed = false;
    for (let r = 0; r < state.size; r++) {
      const orig = state.board[r].slice();
      const { result } = slideAndMergeLine(state.board[r]);
      state.board[r] = result;
      if (orig.join(",") !== state.board[r].join(",")) changed = true;
    }
    return changed;
  }

  function moveRight() {
    let changed = false;
    for (let r = 0; r < state.size; r++) {
      const orig = state.board[r].slice();
      const reversed = state.board[r].slice().reverse();
      const { result } = slideAndMergeLine(reversed);
      state.board[r] = result.slice().reverse();
      if (orig.join(",") !== state.board[r].join(",")) changed = true;
    }
    return changed;
  }

  function moveUp() {
    let changed = false;
    for (let c = 0; c < state.size; c++) {
      const column = [];
      for (let r = 0; r < state.size; r++) {
        column.push(state.board[r][c]);
      }
      const orig = column.slice();
      const { result } = slideAndMergeLine(column);
      for (let r = 0; r < state.size; r++) {
        state.board[r][c] = result[r];
      }
      if (orig.join(",") !== result.join(",")) changed = true;
    }
    return changed;
  }

  function moveDown() {
    let changed = false;
    for (let c = 0; c < state.size; c++) {
      const column = [];
      for (let r = 0; r < state.size; r++) {
        column.push(state.board[r][c]);
      }
      const orig = column.slice();
      const reversed = column.slice().reverse();
      const { result } = slideAndMergeLine(reversed);
      const final = result.slice().reverse();
      for (let r = 0; r < state.size; r++) {
        state.board[r][c] = final[r];
      }
      if (orig.join(",") !== final.join(",")) changed = true;
    }
    return changed;
  }

  function makeMove(dir) {
    const oldBoard = state.board.map(row => row.slice());
    const oldScore = state.score;
    const oldWon = state.won;
    const oldKeepPlaying = state.keepPlaying;

    let changed = false;
    if (dir === "left") changed = moveLeft();
    else if (dir === "right") changed = moveRight();
    else if (dir === "up") changed = moveUp();
    else if (dir === "down") changed = moveDown();

    if (changed) {
      state.undoSnapshot = { board: oldBoard, score: oldScore, won: oldWon, keepPlaying: oldKeepPlaying };
      state.best = Math.max(state.best, state.score);
      spawnTile();
      const maxVal = Math.max(...state.board.flat());
      if (maxVal >= 2048 && !state.won && !state.keepPlaying) {
        state.won = true;
        byId("status-banner").classList.remove("hidden");
        byId("status-text").textContent = "Собрана плитка 2048!";
        byId("btn-continue").classList.remove("hidden");
      } else if (!hasValidMoves()) {
        byId("status-banner").classList.remove("hidden");
        byId("status-text").textContent = "Ходов больше нет";
        byId("btn-continue").classList.add("hidden");
      }
      saveState();
      render();
    }
  }

  function undoMove() {
    if (!state.undoSnapshot) return;
    const snap = state.undoSnapshot;
    for (let r = 0; r < state.size; r++) {
      state.board[r] = snap.board[r].slice();
    }
    state.score = snap.score;
    state.won = snap.won;
    state.keepPlaying = snap.keepPlaying;
    state.undoSnapshot = null;
    byId("status-banner").classList.add("hidden");
    saveState();
    render();
  }

  function render() {
    const boardEl = byId("game-board");
    boardEl.className = "game-board grid-" + state.size;
    while (boardEl.firstChild) {
      boardEl.removeChild(boardEl.firstChild);
    }
    for (let r = 0; r < state.size; r++) {
      for (let c = 0; c < state.size; c++) {
        const val = state.board[r][c];
        if (val === 0) {
          const cell = document.createElement("div");
          cell.className = "cell-empty";
          boardEl.appendChild(cell);
        } else {
          const tile = document.createElement("div");
          tile.className = "tile";
          tile.setAttribute("data-value", val);
          tile.textContent = String(val);
          boardEl.appendChild(tile);
        }
      }
    }
    byId("score-value").textContent = state.score;
    byId("best-value").textContent = state.best;
    const maxVal = Math.max(...state.board.flat());
    if (maxVal >= 2048 || state.pool === "large") {
      byId("stage-badge").textContent = "S10+ Мастер комбинаторики";
    } else if (maxVal >= 128 || state.size !== 4 || state.pool !== "classic") {
      byId("stage-badge").textContent = "S3 Просторные сетки";
    } else {
      byId("stage-badge").textContent = "S0 Уютная классика";
    }
  }

  byId("select-grid-size")?.addEventListener("change", function () {
    initNewGame(Number(this.value));
  });

  byId("select-four-chance")?.addEventListener("change", function () {
    state.fourChance = Number(this.value);
    byId("spawn-formula").textContent = "Распределение спавна: " + getSpawnDistribution(state.pool, state.fourChance).map(d => d.value + " — " + d.pct + "%").join(", ");
  });

  byId("select-spawn-pool")?.addEventListener("change", function () {
    state.pool = this.value;
    byId("spawn-formula").textContent = "Распределение спавна: " + getSpawnDistribution(state.pool, state.fourChance).map(d => d.value + " — " + d.pct + "%").join(", ");
  });

  byId("btn-up")?.addEventListener("click", function () { makeMove("up"); });
  byId("btn-down")?.addEventListener("click", function () { makeMove("down"); });
  byId("btn-left")?.addEventListener("click", function () { makeMove("left"); });
  byId("btn-right")?.addEventListener("click", function () { makeMove("right"); });

  byId("btn-new-game")?.addEventListener("click", function () {
    byId("status-banner").classList.add("hidden");
    initNewGame(state.size);
  });

  byId("btn-undo")?.addEventListener("click", function () {
    undoMove();
  });

  byId("btn-continue")?.addEventListener("click", function () {
    state.keepPlaying = true;
    byId("status-banner").classList.add("hidden");
  });

  byId("btn-open-guide")?.addEventListener("click", function () {
    byId("guide-step-1").classList.remove("hidden");
    byId("guide-step-2").classList.add("hidden");
  });

  byId("btn-guide-next")?.addEventListener("click", function () {
    byId("guide-step-1").classList.add("hidden");
    byId("guide-step-2").classList.remove("hidden");
  });

  byId("btn-guide-close")?.addEventListener("click", function () {
    byId("guide-card").classList.add("hidden");
  });

  document.addEventListener("keydown", function (e) {
    if (e.target.tagName === "SELECT" || e.target.tagName === "INPUT") return;
    if (e.key === "ArrowUp" || e.key === "w") { e.preventDefault(); makeMove("up"); }
    else if (e.key === "ArrowDown" || e.key === "s") { e.preventDefault(); makeMove("down"); }
    else if (e.key === "ArrowLeft" || e.key === "a") { e.preventDefault(); makeMove("left"); }
    else if (e.key === "ArrowRight" || e.key === "d") { e.preventDefault(); makeMove("right"); }
  });

  let touchStartX = 0;
  let touchStartY = 0;
  byId("game-board")?.addEventListener("touchstart", function (e) {
    const touch = e.touches[0];
    touchStartX = touch.clientX;
    touchStartY = touch.clientY;
  });
  byId("game-board")?.addEventListener("touchend", function (e) {
    const touch = e.changedTouches[0];
    const dx = touch.clientX - touchStartX;
    const dy = touch.clientY - touchStartY;
    if (Math.abs(dx) > 24 || Math.abs(dy) > 24) {
      if (Math.abs(dx) > Math.abs(dy)) {
        if (dx > 0) makeMove("right");
        else makeMove("left");
      } else {
        if (dy > 0) makeMove("down");
        else makeMove("up");
      }
    }
  });

  loadState();
})();