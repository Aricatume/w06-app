(function () {
  "use strict";

  const byId = (id) => document.getElementById(id);

  /* ========================================================================
     STATE
     ======================================================================== */
  const state = {
    size: 4,
    board: [],
    score: 0,
    best: 0,
    pool: "classic",
    fourChance: 10,
    won: false,
    keepPlaying: false,
    undoSnapshot: null,
    mode: "2d",          // "2d" | "3d"
    cubeSize: 3,         // 2, 3, 4
    cubeBoard: [],       // 3D array [x][y][z]
    cubeScore: 0,
    won3d: false,
    firstSessionDone: false,
    cameraY: 0,          // rotation around Y (radians)
    cameraX: 0.5,        // rotation around X (radians)
    isDragging: false,
    lastMouseX: 0,
    lastMouseY: 0,
    // Effects system state
    firstSeenNumbers: new Set(),
    lastMergeValue: 0,
    comboCount: 0,
    tributeShown: new Set(),
    tributeDismissed: false
  };

  /* ========================================================================
     EFFECTS SYSTEM (particles, screen shake, combo, tribute banner)
     ======================================================================== */

  // Particle system on canvas overlay
  const effectsCanvas = document.createElement("canvas");
  effectsCanvas.id = "effects-canvas";
  effectsCanvas.style.cssText = "position:fixed;top:0;left:0;width:100%;height:100%;pointer-events:none;z-index:9999;";
  document.body.appendChild(effectsCanvas);
  const effectsCtx = effectsCanvas.getContext("2d");

  function resizeEffectsCanvas() {
    effectsCanvas.width = window.innerWidth;
    effectsCanvas.height = window.innerHeight;
  }
  window.addEventListener("resize", resizeEffectsCanvas);
  resizeEffectsCanvas();

  const particles = [];

  function spawnParticles(x, y, color, count, intensity) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = (0.5 + Math.random() * 1.5) * intensity;
      particles.push({
        x: x,
        y: y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 2 * intensity,
        life: 1.0,
        decay: 0.015 + Math.random() * 0.01,
        size: 3 + Math.random() * 5 * intensity,
        color: color,
        gravity: 0.15 * intensity
      });
    }
  }

  function updateParticles() {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += p.gravity;
      p.life -= p.decay;
      if (p.life <= 0) {
        particles.splice(i, 1);
      }
    }
  }

  function drawParticles() {
    effectsCtx.clearRect(0, 0, effectsCanvas.width, effectsCanvas.height);
    for (const p of particles) {
      const alpha = Math.max(0, p.life);
      effectsCtx.globalAlpha = alpha;
      effectsCtx.fillStyle = p.color;
      effectsCtx.beginPath();
      effectsCtx.arc(p.x, p.y, Math.max(1, p.size * alpha), 0, Math.PI * 2);
      effectsCtx.fill();
    }
    effectsCtx.globalAlpha = 1.0;
  }

  function animateParticles() {
    updateParticles();
    drawParticles();
    if (particles.length > 0) {
      requestAnimationFrame(animateParticles);
    }
  }

  function triggerParticles(x, y, color, count, intensity) {
    spawnParticles(x, y, color, count, intensity);
    if (particles.length > 0) {
      animateParticles();
    }
  }

  // Screen shake via CSS transform on game board (not shell, to avoid flex conflicts)
  function screenShake(intensity, duration) {
    const target = document.querySelector("#game-board") || document.querySelector("#cube-canvas") || document.querySelector(".shell");
    if (!target) return;
    const start = performance.now();
    function shakeFrame(now) {
      const elapsed = now - start;
      const progress = Math.min(1, elapsed / duration);
      const currentIntensity = intensity * (1 - progress);
      const offsetX = (Math.random() - 0.5) * currentIntensity * 2;
      const offsetY = (Math.random() - 0.5) * currentIntensity * 2;
      target.style.transform = `translate(${offsetX}px, ${offsetY}px)`;
      if (progress < 1) {
        requestAnimationFrame(shakeFrame);
      } else {
        target.style.transform = "";
      }
    }
    requestAnimationFrame(shakeFrame);
  }

  // Get tile color for particles
  function getTileColor(val) {
    const map = {
      2: "#e2e8f0", 4: "#cbd5e1", 8: "#fbbf24", 16: "#f59e0b",
      32: "#fb923c", 64: "#fca5a5", 128: "#fde047", 256: "#facc15",
      512: "#bef264", 1024: "#7dd3fc", 2048: "#d8b4fe"
    };
    return map[val] || "#7c3aed";
  }

  // First Appearance Effect
  function triggerFirstAppearance(value, centerX, centerY) {
    if (state.firstSeenNumbers.has(value)) return;
    state.firstSeenNumbers.add(value);
    const color = getTileColor(value);
    const intensity = 1.0 + Math.log2(value / 4) * 0.5;
    triggerParticles(centerX, centerY, color, Math.floor(30 * intensity), intensity);
    screenShake(5 * intensity, 400);
  }

  // Chain Merge Combo
  function triggerComboEffect(mergedValue, centerX, centerY) {
    const chainValues = [4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048];
    const currentIndex = chainValues.indexOf(mergedValue);
    const lastIndex = chainValues.indexOf(state.lastMergeValue);

    if (currentIndex > 0 && lastIndex === currentIndex - 1) {
      state.comboCount++;
    } else {
      state.comboCount = 1;
    }
    state.lastMergeValue = mergedValue;

    if (state.comboCount >= 2) {
      const color = getTileColor(mergedValue);
      const intensity = 1.0 + state.comboCount * 0.6;
      const particleCount = Math.floor(25 * intensity);
      triggerParticles(centerX, centerY, color, particleCount, intensity);
      screenShake(3 * intensity, 300);

      // Show combo indicator
      showComboIndicator(state.comboCount, centerX, centerY);

      // Full chain to 2048 = Wow effect
      if (mergedValue === 2048 && state.comboCount >= chainValues.length - 1) {
        triggerWowEffect(centerX, centerY);
      }
    } else {
      // Chain broken, reset combo
      state.comboCount = 1;
    }
  }

  function showComboIndicator(count, x, y) {
    // Remove existing combo indicator
    const existing = document.getElementById("combo-indicator");
    if (existing) existing.remove();

    const indicator = document.createElement("div");
    indicator.id = "combo-indicator";
    indicator.textContent = `${count}x COMBO`;
    indicator.style.cssText = `
      position: fixed;
      left: ${x}px;
      top: ${y - 40}px;
      transform: translateX(-50%) scale(0.5);
      color: #fbbf24;
      font-weight: 800;
      font-size: ${18 + count * 2}px;
      text-shadow: 0 0 8px #fbbf24, 0 0 16px #f59e0b;
      pointer-events: none;
      z-index: 10000;
      transition: transform 150ms cubic-bezier(0.34, 1.56, 0.64, 1), opacity 300ms ease;
    `;
    document.body.appendChild(indicator);
    requestAnimationFrame(() => {
      indicator.style.transform = "translateX(-50%) scale(1)";
    });
    setTimeout(() => {
      indicator.style.opacity = "0";
      indicator.style.transform = "translateX(-50%) scale(0.8)";
      setTimeout(() => indicator.remove(), 300);
    }, 800);
  }

  function triggerWowEffect(x, y) {
    // Maximum salute + screen wave
    const colors = ["#fbbf24", "#f59e0b", "#fb923c", "#fca5a5", "#fde047", "#7dd3fc", "#d8b4fe"];
    for (const color of colors) {
      triggerParticles(x, y, color, 50, 3.0);
    }
    screenShake(20, 1000);

    // Screen wave effect
    const target = document.querySelector("#game-board") || document.querySelector("#cube-canvas") || document.querySelector(".shell");
    if (target) {
      target.style.animation = "screen-wave 1000ms ease-out";
      setTimeout(() => { target.style.animation = ""; }, 1000);
    }
  }

  // Tribute Banner
  function checkTributeBanner(maxValue) {
    if (state.tributeDismissed) return;
    const triggers = [1024, 2048];
    for (const val of triggers) {
      if (maxValue >= val && !state.tributeShown.has(val)) {
        state.tributeShown.add(val);
        showTributeBanner(val);
        break;
      }
    }
  }

  function showTributeBanner(value) {
    // Remove existing banner
    const existing = document.getElementById("tribute-banner");
    if (existing) existing.remove();

    const banner = document.createElement("div");
    banner.id = "tribute-banner";
    banner.style.cssText = `
      position: fixed;
      bottom: 0;
      left: 0;
      right: 0;
      background: linear-gradient(90deg, #1e293b, #0f172a);
      border-top: 1px solid #334155;
      padding: 12px 16px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      z-index: 10001;
      box-shadow: 0 -4px 20px rgba(0,0,0,0.4);
      animation: slide-up 300ms ease-out;
    `;
    banner.innerHTML = `
      <span style="color: #e2e8f0; font-size: 14px;">Нравится 2048? Поддержи разработку — любой вклад помогает!</span>
      <button id="tribute-close" style="
        background: transparent;
        border: 1px solid #475569;
        color: #94a3b8;
        width: 28px;
        height: 28px;
        border-radius: 6px;
        cursor: pointer;
        font-size: 18px;
        line-height: 1;
        display: flex;
        align-items: center;
        justify-content: center;
        transition: background 150ms, border-color 150ms, color 150ms;
      ">×</button>
    `;
    document.body.appendChild(banner);

    // Add slide-up animation if not exists
    if (!document.getElementById("tribute-style")) {
      const style = document.createElement("style");
      style.id = "tribute-style";
      style.textContent = `
        @keyframes slide-up {
          from { transform: translateY(100%); opacity: 0; }
          to { transform: translateY(0); opacity: 1; }
        }
        @keyframes screen-wave {
          0% { transform: scale(1); }
          25% { transform: scale(1.02) rotate(0.5deg); }
          50% { transform: scale(0.98) rotate(-0.5deg); }
          75% { transform: scale(1.01) rotate(0.3deg); }
          100% { transform: scale(1); }
        }
        #tribute-close:hover { background: #334155; border-color: #64748b; color: #f8fafc; }
        #tribute-close:active { transform: scale(0.95); }
      `;
      document.head.appendChild(style);
    }

    document.getElementById("tribute-close").addEventListener("click", () => {
      state.tributeDismissed = true;
      banner.style.animation = "slide-up 300ms ease-in reverse";
      setTimeout(() => banner.remove(), 300);
    });
  }

  // Reset effects state on new game
  function resetEffectsState() {
    state.firstSeenNumbers.clear();
    state.lastMergeValue = 0;
    state.comboCount = 0;
    state.tributeShown.clear();
    state.tributeDismissed = false;
    particles.length = 0;
    effectsCtx.clearRect(0, 0, effectsCanvas.width, effectsCanvas.height);
    const existingBanner = document.getElementById("tribute-banner");
    if (existingBanner) existingBanner.remove();
    const existingCombo = document.getElementById("combo-indicator");
    if (existingCombo) existingCombo.remove();
  }

  /* ========================================================================
     SPAWN DISTRIBUTION (single source of weights, honest probability string)
     ======================================================================== */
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

  function spawnFormulaText() {
    const dist = getSpawnDistribution(state.pool, state.fourChance);
    return "Распределение спавна: " + dist.map(function (d) { return d.value + " — " + d.pct + "%"; }).join(", ");
  }

  /* ========================================================================
     PERSISTENCE (localStorage)
     ======================================================================== */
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
      const validModes = ["2d", "3d"];
      const validCubeSizes = [2, 3, 4];
      if (!validSizes.includes(data.size)) throw new Error("Invalid size");
      if (!validPools.includes(data.pool)) throw new Error("Invalid pool");
      if (!validFourChances.includes(data.fourChance)) throw new Error("Invalid fourChance");
      if (!validModes.includes(data.mode)) throw new Error("Invalid mode");
      if (!validCubeSizes.includes(data.cubeSize)) throw new Error("Invalid cubeSize");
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
      if (state.mode === "3d") {
        if (!Array.isArray(state.cubeBoard) || state.cubeBoard.length !== state.cubeSize) state.cubeBoard = initCubeBoard(state.cubeSize);
        if (typeof state.cubeScore !== "number") state.cubeScore = 0;
        if (typeof state.won3d !== "boolean") state.won3d = false;
        const hasAnyCubeTile = state.cubeBoard.flat().flat().some(v => v > 0);
        if (!hasAnyCubeTile) {
          spawnTile3D();
          spawnTile3D();
        }
      }
      byId("select-grid-size").value = data.size;
      byId("select-four-chance").value = data.fourChance;
      byId("select-spawn-pool").value = data.pool;
      byId("mode-" + data.mode).classList.add("active");
      byId("mode-" + (data.mode === "2d" ? "3d" : "2d")).classList.remove("active");
      applyModeUI(data.mode);
    } catch (e) {
      initNewGame(4);
    }
  }

  /* ========================================================================
     2D GAME LOGIC (existing, preserved)
     ======================================================================== */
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
    resetEffectsState();
    spawnTile();
    spawnTile();
    saveState();
    renderAll();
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
    byId("spawn-formula").textContent = spawnFormulaText();
  }

  function hasValidMoves2D() {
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
    const mergedValues = [];
    for (let i = 0; i < nonZero.length - 1; i++) {
      if (nonZero[i] === nonZero[i + 1]) {
        nonZero[i] = nonZero[i] * 2;
        mergedValues.push(nonZero[i]);
        state.score += nonZero[i];
        nonZero.splice(i + 1, 1);
      }
    }
    while (nonZero.length < state.size) {
      nonZero.push(0);
    }
    return { result: nonZero, mergedValues };
  }

  function moveLeft() {
    let changed = false;
    const allMergedValues = [];
    for (let r = 0; r < state.size; r++) {
      const orig = state.board[r].slice();
      const { result, mergedValues } = slideAndMergeLine(state.board[r]);
      state.board[r] = result;
      if (orig.join(",") !== state.board[r].join(",")) changed = true;
      allMergedValues.push(...mergedValues);
    }
    return { changed, mergedValues: allMergedValues };
  }

  function moveRight() {
    let changed = false;
    const allMergedValues = [];
    for (let r = 0; r < state.size; r++) {
      const orig = state.board[r].slice();
      const reversed = state.board[r].slice().reverse();
      const { result, mergedValues } = slideAndMergeLine(reversed);
      state.board[r] = result.slice().reverse();
      if (orig.join(",") !== state.board[r].join(",")) changed = true;
      allMergedValues.push(...mergedValues);
    }
    return { changed, mergedValues: allMergedValues };
  }

  function moveUp() {
    let changed = false;
    const allMergedValues = [];
    for (let c = 0; c < state.size; c++) {
      const column = [];
      for (let r = 0; r < state.size; r++) {
        column.push(state.board[r][c]);
      }
      const orig = column.slice();
      const { result, mergedValues } = slideAndMergeLine(column);
      for (let r = 0; r < state.size; r++) {
        state.board[r][c] = result[r];
      }
      if (orig.join(",") !== result.join(",")) changed = true;
      allMergedValues.push(...mergedValues);
    }
    return { changed, mergedValues: allMergedValues };
  }

  function moveDown() {
    let changed = false;
    const allMergedValues = [];
    for (let c = 0; c < state.size; c++) {
      const column = [];
      for (let r = 0; r < state.size; r++) {
        column.push(state.board[r][c]);
      }
      const orig = column.slice();
      const reversed = column.slice().reverse();
      const { result, mergedValues } = slideAndMergeLine(reversed);
      const final = result.slice().reverse();
      for (let r = 0; r < state.size; r++) {
        state.board[r][c] = final[r];
      }
      if (orig.join(",") !== final.join(",")) changed = true;
      allMergedValues.push(...mergedValues);
    }
    return { changed, mergedValues: allMergedValues };
  }

  function makeMove(dir) {
    if (state.mode === "3d") {
      makeMove3D(dir);
      return;
    }
    const oldBoard = state.board.map(row => row.slice());
    const oldScore = state.score;
    const oldWon = state.won;
    const oldKeepPlaying = state.keepPlaying;
    let moveResult = { changed: false, mergedValues: [] };
    if (dir === "left") moveResult = moveLeft();
    else if (dir === "right") moveResult = moveRight();
    else if (dir === "up") moveResult = moveUp();
    else if (dir === "down") moveResult = moveDown();
    if (moveResult.changed) {
      state.undoSnapshot = { board: oldBoard, score: oldScore, won: oldWon, keepPlaying: oldKeepPlaying };
      state.best = Math.max(state.best, state.score);

      // Trigger merge effects for each merged value
      const boardRect = byId("game-board").getBoundingClientRect();
      const centerX = boardRect.left + boardRect.width / 2;
      const centerY = boardRect.top + boardRect.height / 2;
      for (const mergedValue of moveResult.mergedValues) {
        triggerFirstAppearance(mergedValue, centerX, centerY);
        triggerComboEffect(mergedValue, centerX, centerY);
      }

      spawnTile();
      const maxVal = Math.max(...state.board.flat());
      checkTributeBanner(maxVal);
      if (maxVal >= 2048 && !state.won && !state.keepPlaying) {
        state.won = true;
        byId("status-banner").classList.remove("hidden");
        byId("status-text").textContent = "Собрана плитка 2048!";
        byId("btn-continue").classList.remove("hidden");
      } else if (!hasValidMoves2D()) {
        byId("status-banner").classList.remove("hidden");
        byId("status-text").textContent = "Ходов больше нет";
        byId("btn-continue").classList.add("hidden");
      }
      saveState();
      renderAll();
    }
  }

  function undoMove() {
    if (!state.undoSnapshot) return;
    const snap = state.undoSnapshot;
    if (snap.mode === "3d") {
      state.cubeBoard = JSON.parse(JSON.stringify(snap.board3d));
      state.cubeScore = snap.score;
      state.won3d = snap.won;
    } else {
      for (let r = 0; r < state.size; r++) {
        state.board[r] = snap.board[r].slice();
      }
      state.score = snap.score;
      state.won = snap.won;
    }
    state.keepPlaying = snap.keepPlaying;
    state.undoSnapshot = null;
    byId("status-banner").classList.add("hidden");
    saveState();
    renderAll();
  }

  /* ========================================================================
     3D CUBE GAME LOGIC
     ======================================================================== */
  function initCubeBoard(n) {
    const b = [];
    for (let x = 0; x < n; x++) {
      b[x] = [];
      for (let y = 0; y < n; y++) {
        b[x][y] = [];
        for (let z = 0; z < n; z++) {
          b[x][y][z] = 0;
        }
      }
    }
    return b;
  }

  function initNewGame3D(n) {
    state.mode = "3d";
    state.cubeSize = n;
    state.cubeBoard = initCubeBoard(n);
    state.cubeScore = 0;
    state.won3d = false;
    state.undoSnapshot = null;
    resetEffectsState();
    spawnTile3D();
    spawnTile3D();
    saveState();
    renderAll();
  }

  function spawnTile3D() {
    const n = state.cubeSize;
    const empty = [];
    for (let x = 0; x < n; x++) {
      for (let y = 0; y < n; y++) {
        for (let z = 0; z < n; z++) {
          if (state.cubeBoard[x][y][z] === 0) empty.push({ x, y, z });
        }
      }
    }
    if (empty.length === 0) return;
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
    const idx = Math.floor(Math.random() * empty.length);
    const cell = empty[idx];
    state.cubeBoard[cell.x][cell.y][cell.z] = chosenValue;
    byId("spawn-formula").textContent = spawnFormulaText();
  }

  function slideAndMergeLine3D(line) {
    const nonZero = line.filter(v => v > 0);
    const mergedValues = [];
    for (let i = 0; i < nonZero.length - 1; i++) {
      if (nonZero[i] === nonZero[i + 1]) {
        nonZero[i] = nonZero[i] * 2;
        mergedValues.push(nonZero[i]);
        state.cubeScore += nonZero[i];
        nonZero.splice(i + 1, 1);
      }
    }
    while (nonZero.length < line.length) {
      nonZero.push(0);
    }
    return { result: nonZero, mergedValues };
  }

  function hasValidMoves3D() {
    const n = state.cubeSize;
    const b = state.cubeBoard;
    for (let x = 0; x < n; x++) {
      for (let y = 0; y < n; y++) {
        for (let z = 0; z < n; z++) {
          if (b[x][y][z] === 0) return true;
        }
      }
    }
    for (let x = 0; x < n; x++) {
      for (let y = 0; y < n; y++) {
        for (let z = 0; z < n; z++) {
          const v = b[x][y][z];
          if (v === 0) continue;
          if (x + 1 < n && b[x + 1][y][z] === v) return true;
          if (y + 1 < n && b[x][y + 1][z] === v) return true;
          if (z + 1 < n && b[x][y][z + 1] === v) return true;
        }
      }
    }
    return false;
  }

  function shiftX(dir) {
    const n = state.cubeSize;
    const b = state.cubeBoard;
    let changed = false;
    const allMergedValues = [];
    for (let y = 0; y < n; y++) {
      for (let z = 0; z < n; z++) {
        const line = [];
        for (let x = 0; x < n; x++) line.push(b[x][y][z]);
        const orig = line.slice();
        let result, mergedValues;
        if (dir === "left") {
          ({ result, mergedValues } = slideAndMergeLine3D(line));
        } else {
          const rev = line.slice().reverse();
          ({ result, mergedValues } = slideAndMergeLine3D(rev));
          result = result.slice().reverse();
        }
        for (let x = 0; x < n; x++) {
          if (b[x][y][z] !== result[x]) changed = true;
          b[x][y][z] = result[x];
        }
        allMergedValues.push(...mergedValues);
      }
    }
    return { changed, mergedValues: allMergedValues };
  }

  function shiftY(dir) {
    const n = state.cubeSize;
    const b = state.cubeBoard;
    let changed = false;
    const allMergedValues = [];
    for (let x = 0; x < n; x++) {
      for (let z = 0; z < n; z++) {
        const line = [];
        for (let y = 0; y < n; y++) line.push(b[x][y][z]);
        const orig = line.slice();
        let result, mergedValues;
        if (dir === "up") {
          ({ result, mergedValues } = slideAndMergeLine3D(line));
        } else {
          const rev = line.slice().reverse();
          ({ result, mergedValues } = slideAndMergeLine3D(rev));
          result = result.slice().reverse();
        }
        for (let y = 0; y < n; y++) {
          if (b[x][y][z] !== result[y]) changed = true;
          b[x][y][z] = result[y];
        }
        allMergedValues.push(...mergedValues);
      }
    }
    return { changed, mergedValues: allMergedValues };
  }

  function shiftZ(dir) {
    const n = state.cubeSize;
    const b = state.cubeBoard;
    let changed = false;
    const allMergedValues = [];
    for (let x = 0; x < n; x++) {
      for (let y = 0; y < n; y++) {
        const line = [];
        for (let z = 0; z < n; z++) line.push(b[x][y][z]);
        const orig = line.slice();
        let result, mergedValues;
        if (dir === "deep") {
          ({ result, mergedValues } = slideAndMergeLine3D(line));
        } else {
          const rev = line.slice().reverse();
          ({ result, mergedValues } = slideAndMergeLine3D(rev));
          result = result.slice().reverse();
        }
        for (let z = 0; z < n; z++) {
          if (b[x][y][z] !== result[z]) changed = true;
          b[x][y][z] = result[z];
        }
        allMergedValues.push(...mergedValues);
      }
    }
    return { changed, mergedValues: allMergedValues };
  }

  function makeMove3D(dir) {
    const oldBoard = JSON.parse(JSON.stringify(state.cubeBoard));
    const oldScore = state.cubeScore;
    const oldWon = state.won3d;
    let moveResult = { changed: false, mergedValues: [] };
    if (dir === "left") moveResult = shiftX("left");
    else if (dir === "right") moveResult = shiftX("right");
    else if (dir === "up") moveResult = shiftY("up");
    else if (dir === "down") moveResult = shiftY("down");
    else if (dir === "deep") moveResult = shiftZ("deep");
    else if (dir === "toward") moveResult = shiftZ("toward");
    if (moveResult.changed) {
      state.undoSnapshot = { board3d: oldBoard, score: oldScore, won: oldWon, keepPlaying: state.keepPlaying, mode: "3d", cubeSize: state.cubeSize };
      state.best = Math.max(state.best, state.cubeScore);

      // Trigger merge effects for each merged value
      const canvas = byId("cube-canvas");
      const canvasRect = canvas.getBoundingClientRect();
      const centerX = canvasRect.left + canvasRect.width / 2;
      const centerY = canvasRect.top + canvasRect.height / 2;
      for (const mergedValue of moveResult.mergedValues) {
        triggerFirstAppearance(mergedValue, centerX, centerY);
        triggerComboEffect(mergedValue, centerX, centerY);
      }

      spawnTile3D();
      const maxVal = Math.max(...state.cubeBoard.flat().flat());
      checkTributeBanner(maxVal);
      if (maxVal >= 2048 && !state.won3d) {
        state.won3d = true;
        byId("status-banner").classList.remove("hidden");
        byId("status-text").textContent = "Собрана плитка 2048 в кубе!";
        byId("btn-continue").classList.remove("hidden");
      } else if (!hasValidMoves3D()) {
        byId("status-banner").classList.remove("hidden");
        byId("status-text").textContent = "Ходов больше нет";
        byId("btn-continue").classList.add("hidden");
      }
      saveState();
      renderAll();
    }
  }

  /* ========================================================================
     RENDER (2D board + 3D canvas)
     ======================================================================== */
  function render2D() {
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

  }

  /* ---- 3D canvas ---- */
  const canvas = byId("cube-canvas");
  const ctx = canvas.getContext("2d");

  function project(x, y, z) {
    const n = state.cubeSize;
    const offset = (n - 1) / 2;
    let cx = x - offset;
    let cy = y - offset;
    let cz = z - offset;
    const cyCos = Math.cos(state.cameraY);
    const cySin = Math.sin(state.cameraY);
    const x1 = cx * cyCos - cz * cySin;
    const z1 = cx * cySin + cz * cyCos;
    const cxCos = Math.cos(state.cameraX);
    const cxSin = Math.sin(state.cameraX);
    const y1 = cy * cxCos - z1 * cxSin;
    const z2 = cy * cxSin + z1 * cxCos;
    const f = 520;
    const camDist = 7;
    const depth = z2 + camDist;
    const scale = f / depth;
    const cxCanvas = canvas.width / 2;
    const cyCanvas = canvas.height / 2;
    return {
      sx: x1 * scale + cxCanvas,
      sy: -y1 * scale + cyCanvas,
      z: z2,
      scale: scale
    };
  }

  function drawCubeFace(verts, color, alpha) {
    if (verts.length < 3) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(verts[0].sx, verts[0].sy);
    for (let i = 1; i < verts.length; i++) {
      ctx.lineTo(verts[i].sx, verts[i].sy);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  function drawTile(x, y, z, val) {
    const offset = (n - 1) / 2;
    const half = 0.42;
    const thickness = 0.25;
    const p = [];
    const corners = [
      { x: -half, y: -half, z: -half },
      { x: half, y: -half, z: -half },
      { x: half, y: half, z: -half },
      { x: -half, y: half, z: -half },
      { x: -half, y: -half, z: -half + thickness },
      { x: half, y: -half, z: -half + thickness },
      { x: half, y: half, z: -half + thickness },
      { x: -half, y: half, z: -half + thickness }
    ];
    const cx0 = x - offset;
    const cy0 = y - offset;
    const cz0 = z - offset;
    for (const c of corners) {
      p.push(project(cx0 + c.x, cy0 + c.y, cz0 + c.z));
    }
    const col = tileColor(val);
    const textCol = val >= 4096 ? "#f8fafc" : "#0f172a";

    const shadeColor = (hex, factor) => {
      const c = hex.charAt(0) === "#" ? hex.substring(1) : hex;
      const r = Math.max(0, Math.min(255, Math.round(parseInt(c.substring(0, 2), 16) * factor)));
      const g = Math.max(0, Math.min(255, Math.round(parseInt(c.substring(2, 4), 16) * factor)));
      const b = Math.max(0, Math.min(255, Math.round(parseInt(c.substring(4, 6), 16) * factor)));
      return "#" + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
    };

    ctx.save();
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(p[0].sx, p[0].sy);
    ctx.lineTo(p[1].sx, p[1].sy);
    ctx.lineTo(p[2].sx, p[2].sy);
    ctx.lineTo(p[3].sx, p[3].sy);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    const cx = (p[0].sx + p[1].sx + p[2].sx + p[3].sx) / 4;
    const cy = (p[0].sy + p[1].sy + p[2].sy + p[3].sy) / 4;
    const size = Math.max(12, Math.min(40, 26 * p[0].scale));
    ctx.fillStyle = textCol;
    ctx.font = "bold " + size + "px -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(val), cx, cy);

    const sideFaces = [
      [0, 3, 7, 4],
      [1, 2, 6, 5],
      [0, 1, 5, 4],
      [3, 2, 6, 7]
    ];
    const sideShades = [0.65, 0.55, 0.5, 0.4];

    for (let si = 0; si < sideFaces.length; si++) {
      const face = sideFaces[si];
      const shadedCol = shadeColor(col, sideShades[si]);
      ctx.save();
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = shadedCol;
      ctx.beginPath();
      ctx.moveTo(p[face[0]].sx, p[face[0]].sy);
      ctx.lineTo(p[face[1]].sx, p[face[1]].sy);
      ctx.lineTo(p[face[2]].sx, p[face[2]].sy);
      ctx.lineTo(p[face[3]].sx, p[face[3]].sy);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,0.15)";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }
  }

  // Отрисовка объёмной сетки между ячейками куба
  function drawGridLines(n, offset, corner) {
    ctx.save();
    ctx.strokeStyle = "rgba(148, 163, 184, 0.3)";
    ctx.lineWidth = 1;
    ctx.beginPath();

    // Линии вдоль оси X (для каждой pary Y,Z)
    for (let y = 0; y <= n; y++) {
      for (let z = 0; z <= n; z++) {
        const p1 = project(-offset - 0.5, y - offset, z - offset);
        const p2 = project(offset + 0.5, y - offset, z - offset);
        ctx.moveTo(p1.sx, p1.sy);
        ctx.lineTo(p2.sx, p2.sy);
      }
    }

    // Линии вдоль оси Y (для каждой pary X,Z)
    for (let x = 0; x <= n; x++) {
      for (let z = 0; z <= n; z++) {
        const p1 = project(x - offset, -offset - 0.5, z - offset);
        const p2 = project(x - offset, offset + 0.5, z - offset);
        ctx.moveTo(p1.sx, p1.sy);
        ctx.lineTo(p2.sx, p2.sy);
      }
    }

    // Линии вдоль оси Z (для каждой pary X,Y)
    for (let x = 0; x <= n; x++) {
      for (let y = 0; y <= n; y++) {
        const p1 = project(x - offset, y - offset, -offset - 0.5);
        const p2 = project(x - offset, y - offset, offset + 0.5);
        ctx.moveTo(p1.sx, p1.sy);
        ctx.lineTo(p2.sx, p2.sy);
      }
    }

    ctx.stroke();
    ctx.restore();
  }

  function tileColor(val) {
    const map = {
      2: "#e2e8f0", 4: "#cbd5e1", 8: "#fbbf24", 16: "#f59e0b",
      32: "#fb923c", 64: "#fca5a5", 128: "#fde047", 256: "#facc15",
      512: "#bef264", 1024: "#7dd3fc", 2048: "#d8b4fe"
    };
    if (map[val]) return map[val];
    return "#7c3aed";
  }

  function render3D() {
    const n = state.cubeSize;
    const b = state.cubeBoard;
    const offset = (n - 1) / 2;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const faceAlpha = 0.08;
    const faceColor = "#94a3b8";

    const corner = (x, y, z) => project(x - offset, y - offset, z - offset);

    drawCubeFace([
      corner(-offset, -offset, -offset),
      corner(offset, -offset, -offset),
      corner(offset, offset, -offset),
      corner(-offset, offset, -offset)
    ], faceColor, faceAlpha);

    drawCubeFace([
      corner(-offset, -offset, offset),
      corner(offset, -offset, offset),
      corner(offset, offset, offset),
      corner(-offset, offset, offset)
    ], faceColor, faceAlpha);

    drawCubeFace([
      corner(-offset, -offset, -offset),
      corner(-offset, offset, -offset),
      corner(-offset, offset, offset),
      corner(-offset, -offset, offset)
    ], faceColor, faceAlpha);

    drawCubeFace([
      corner(offset, -offset, -offset),
      corner(offset, offset, -offset),
      corner(offset, offset, offset),
      corner(offset, -offset, offset)
    ], faceColor, faceAlpha);

    drawCubeFace([
      corner(-offset, -offset, -offset),
      corner(offset, -offset, -offset),
      corner(offset, -offset, offset),
      corner(-offset, -offset, offset)
    ], faceColor, faceAlpha);

    drawCubeFace([
      corner(-offset, offset, -offset),
      corner(offset, offset, -offset),
      corner(offset, offset, offset),
      corner(-offset, offset, offset)
    ], faceColor, faceAlpha);

    // Отрисовка объёмной сетки между ячейками
    drawGridLines(n, offset, corner);

    for (let x = 0; x < n; x++) {
      for (let y = 0; y < n; y++) {
        for (let z = 0; z < n; z++) {
          const val = b[x][y][z];
          if (val > 0) {
            drawTile(x, y, z, val);
          }
        }
      }
    }

    ctx.save();
    ctx.fillStyle = "#94a3b8";
    ctx.font = "12px -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    const labels = ["Вглубь", "Средний", "На себя"];
    for (let z = 0; z < n; z++) {
      const p = project(-offset - 0.6, 0, z - offset);
      ctx.fillStyle = z === 0 ? "#f8fafc" : "#94a3b8";
      ctx.fillText(labels[z] || ("Z" + (z + 1)), p.sx + 10, p.sy - 10);
    }
    ctx.restore();

    ctx.save();
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 16px -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "top";
    ctx.fillText("Счёт: " + state.cubeScore, canvas.width - 12, 10);
    ctx.restore();

    // Compass: объёмные 3D-оси из центра куба через перспективную проекцию
    const axisLen = 1.4;
    const arrowLen = 0.18;
    const drawAxis = (dx, dy, dz, color, label) => {
      const start = project(0, 0, 0);
      const end = project(dx * axisLen, dy * axisLen, dz * axisLen);
      // Основная линия оси
      ctx.save();
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(start.sx, start.sy);
      ctx.lineTo(end.sx, end.sy);
      ctx.stroke();

      // Стрелка на конце (треугольник, перпендикулярный оси)
      const arrowAngle = Math.atan2(end.sy - start.sy, end.sx - start.sx);
      const arrowLeft = {
        sx: end.sx - arrowLen * Math.cos(arrowAngle - 0.4),
        sy: end.sy - arrowLen * Math.sin(arrowAngle - 0.4)
      };
      const arrowRight = {
        sx: end.sx - arrowLen * Math.cos(arrowAngle + 0.4),
        sy: end.sy - arrowLen * Math.sin(arrowAngle + 0.4)
      };
      ctx.beginPath();
      ctx.moveTo(end.sx, end.sy);
      ctx.lineTo(arrowLeft.sx, arrowLeft.sy);
      ctx.lineTo(arrowRight.sx, arrowRight.sy);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Подпись ligeramente за концом оси
      const labelPos = project(dx * (axisLen + 0.25), dy * (axisLen + 0.25), dz * (axisLen + 0.25));
      ctx.save();
      ctx.fillStyle = color;
      ctx.font = "bold 15px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, labelPos.sx, labelPos.sy);
      ctx.restore();
    };

    drawAxis(1, 0, 0, "#ef4444", "X"); // X - красная
    drawAxis(0, 1, 0, "#22c55e", "Y"); // Y - зелёная
    drawAxis(0, 0, 1, "#3b82f6", "Z"); // Z - синяя

    // Отображение координат камеры на экране
    ctx.save();
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 14px -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText("Камера X: " + state.cameraY.toFixed(2), 10, 10);
    ctx.fillText("Камера Y: " + state.cameraX.toFixed(2), 10, 30);
    ctx.fillText("Размер куба: " + n + "³", 10, 50);
    ctx.restore();
  }

  function updateStats() {
    const maxVal = state.mode === "2d" ? Math.max(...state.board.flat()) : (state.cubeBoard.length ? Math.max(...state.cubeBoard.flat().flat()) : 0);
    byId("score-value").textContent = state.mode === "2d" ? state.score : state.cubeScore;
    byId("best-value").textContent = state.best;
    if (maxVal >= 2048 || state.pool === "large") {
      byId("stage-badge").textContent = "S10+ Мастер комбинаторики";
    } else if (maxVal >= 128 || state.size !== 4 || state.pool !== "classic") {
      byId("stage-badge").textContent = "S3 Просторные сетки";
    } else {
      byId("stage-badge").textContent = "S0 Уютная классика";
    }
  }

  function renderAll() {
    byId("spawn-formula").textContent = spawnFormulaText();
    if (state.mode === "2d") {
      byId("game-card").classList.remove("hidden");
      byId("game-board").classList.remove("hidden");
      byId("dir-panel-3d").classList.add("hidden");
      byId("cube-canvas").classList.add("hidden");
      render2D();
    } else {
      byId("game-card").classList.remove("hidden");
      byId("game-board").classList.add("hidden");
      byId("dir-panel-3d").classList.remove("hidden");
      byId("cube-canvas").classList.remove("hidden");
      render3D();
    }
    updateStats();
    updateModeButtons();
  }

  function updateModeButtons() {
    byId("mode-2d").classList.toggle("active", state.mode === "2d");
    byId("mode-3d").classList.toggle("active", state.mode === "3d");
  }

  function applyModeUI(mode) {
    if (mode === "3d") {
      byId("mode-3d").classList.add("active");
      byId("mode-2d").classList.remove("active");
      byId("cube-canvas").classList.remove("hidden");
      byId("depth-controls").classList.remove("hidden");
    } else {
      byId("mode-2d").classList.add("active");
      byId("mode-3d").classList.remove("active");
      byId("cube-canvas").classList.add("hidden");
      byId("depth-controls").classList.add("hidden");
    }
  }

  /* ========================================================================
     FIRST SESSION (2 steps, plain language, no party reset)
     ======================================================================== */
  function showFirstSession() {
    byId("cos-first-session").classList.remove("hidden");
    byId("cos-fs-step-1").classList.remove("hidden");
    byId("cos-fs-step-2").classList.add("hidden");
  }

  function hideFirstSession() {
    byId("cos-first-session").classList.add("hidden");
  }

  function switchTo3D() {
    if (state.cubeBoard.length === 0) {
      initNewGame3D(state.cubeSize);
    } else {
      state.mode = "3d";
      saveState();
      renderAll();
    }
  }

  /* ========================================================================
     EVENT LISTENERS (no inline handlers, addEventListener only)
     ======================================================================== */
  byId("select-grid-size")?.addEventListener("change", function () {
    state.mode = "2d";
    initNewGame(Number(this.value));
  });

  byId("select-four-chance")?.addEventListener("change", function () {
    state.fourChance = Number(this.value);
    byId("spawn-formula").textContent = spawnFormulaText();
  });

  byId("select-spawn-pool")?.addEventListener("change", function () {
    state.pool = this.value;
    byId("spawn-formula").textContent = spawnFormulaText();
  });

  byId("btn-up")?.addEventListener("click", function () { makeMove("up"); });
  byId("btn-down")?.addEventListener("click", function () { makeMove("down"); });
  byId("btn-left")?.addEventListener("click", function () { makeMove("left"); });
  byId("btn-right")?.addEventListener("click", function () { makeMove("right"); });

  // 3D direction panel buttons
  byId("dir-up")?.addEventListener("click", function () { makeMove3D("up"); });
  byId("dir-down")?.addEventListener("click", function () { makeMove3D("down"); });
  byId("dir-left")?.addEventListener("click", function () { makeMove3D("left"); });
  byId("dir-right")?.addEventListener("click", function () { makeMove3D("right"); });
  byId("dir-deep")?.addEventListener("click", function () { makeMove3D("deep"); });
  byId("dir-toward")?.addEventListener("click", function () { makeMove3D("toward"); });

  byId("btn-cam-reset")?.addEventListener("click", function () {
    state.cameraY = 0;
    state.cameraX = 0;
    saveState();
    render3D();
  });

  byId("mode-2d")?.addEventListener("click", function () {
    state.mode = "2d";
    saveState();
    renderAll();
  });
  byId("mode-3d")?.addEventListener("click", function () {
    if (state.mode !== "3d" && state.cubeBoard.length === 0) {
      initNewGame3D(state.cubeSize);
    } else {
      state.mode = "3d";
      saveState();
      renderAll();
    }
  });

  byId("btn-new-game")?.addEventListener("click", function () {
    byId("status-banner").classList.add("hidden");
    if (state.mode === "3d") {
      initNewGame3D(state.cubeSize);
    } else {
      initNewGame(state.size);
    }
  });

  byId("btn-undo")?.addEventListener("click", function () {
    undoMove();
  });

  byId("btn-continue")?.addEventListener("click", function () {
    if (state.mode === "3d") {
      state.won3d = false;
      state.keepPlaying = true;
    } else {
      state.keepPlaying = true;
    }
    byId("status-banner").classList.add("hidden");
  });

  byId("btn-open-guide")?.addEventListener("click", function () {
    byId("guide-card").classList.remove("hidden");
  });

  byId("btn-guide-next")?.addEventListener("click", function () {
    byId("guide-step-1").classList.add("hidden");
    byId("guide-step-2").classList.remove("hidden");
  });

  byId("btn-guide-close")?.addEventListener("click", function () {
    byId("guide-card").classList.add("hidden");
  });

  byId("btn-fs-next")?.addEventListener("click", function () {
    byId("cos-fs-step-1").classList.add("hidden");
    byId("cos-fs-step-2").classList.remove("hidden");
  });

  byId("btn-fs-close")?.addEventListener("click", function () {
    state.firstSessionDone = true;
    saveState();
    hideFirstSession();
    switchTo3D();
  });

  document.addEventListener("keydown", function (e) {
    if (e.target.tagName === "SELECT" || e.target.tagName === "INPUT") return;
    const key = e.key.toLowerCase();
    if (key === "arrowup" || key === "w") { e.preventDefault(); makeMove("up"); }
    else if (key === "arrowdown" || key === "s") { e.preventDefault(); makeMove("down"); }
    else if (key === "arrowleft" || key === "a") { e.preventDefault(); makeMove("left"); }
    else if (key === "arrowright" || key === "d") { e.preventDefault(); makeMove("right"); }
    else if (key === "q") { e.preventDefault(); if (state.mode === "3d") { makeMove("deep"); } }
    else if (key === "e") { e.preventDefault(); if (state.mode === "3d") { makeMove("toward"); } }
  });

  canvas.addEventListener("mousedown", function (e) {
    state.isDragging = true;
    state.lastMouseX = e.clientX;
    state.lastMouseY = e.clientY;
  });
  window.addEventListener("mouseup", function () {
    state.isDragging = false;
  });
  window.addEventListener("mousemove", function (e) {
    if (!state.isDragging) return;
    const dx = e.clientX - state.lastMouseX;
    const dy = e.clientY - state.lastMouseY;
    state.cameraY += dx * 0.008;
    state.cameraX += dy * 0.008;
    if (state.cameraX < -1.2) state.cameraX = -1.2;
    if (state.cameraX > 1.2) state.cameraX = 1.2;
    state.lastMouseX = e.clientX;
    state.lastMouseY = e.clientY;
    if (state.mode === "3d") render3D();
  });

  canvas.addEventListener("touchstart", function (e) {
    state.isDragging = true;
    state.lastMouseX = e.touches[0].clientX;
    state.lastMouseY = e.touches[0].clientY;
  });
  canvas.addEventListener("touchmove", function (e) {
    if (!state.isDragging) return;
    const dx = e.touches[0].clientX - state.lastMouseX;
    const dy = e.touches[0].clientY - state.lastMouseY;
    state.cameraY += dx * 0.008;
    state.cameraX += dy * 0.008;
    if (state.cameraX < -1.2) state.cameraX = -1.2;
    if (state.cameraX > 1.2) state.cameraX = 1.2;
    state.lastMouseX = e.touches[0].clientX;
    state.lastMouseY = e.touches[0].clientY;
    if (state.mode === "3d") render3D();
  });
  canvas.addEventListener("touchend", function () {
    state.isDragging = false;
  });

  byId("game-board")?.addEventListener("touchstart", function (e) {
    const touch = e.touches[0];
    state.lastMouseX = touch.clientX;
    state.lastMouseY = touch.clientY;
  });
  byId("game-board")?.addEventListener("touchend", function (e) {
    const touch = e.changedTouches[0];
    const dx = touch.clientX - state.lastMouseX;
    const dy = touch.clientY - state.lastMouseY;
    if (Math.abs(dx) > 24 || Math.abs(dy) > 24) {
      if (Math.abs(dx) > Math.abs(dy)) {
        if (dx > 0) makeMove("right"); else makeMove("left");
      } else {
        if (dy > 0) makeMove("down"); else makeMove("up");
      }
    }
  });

  /* ========================================================================
     BOOT
     ======================================================================== */
  loadState();
  if (state.firstSessionDone) {
    renderAll();
  } else {
    renderAll();
    showFirstSession();
  }
})();
