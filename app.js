/**
 * 2048 WebApp — UI Layer
 * Uses Game2048 engine from engine/2048-core.js
 * Handles: rendering, effects (particles, shake, combo, tribute), input, persistence
 */
(function () {
  "use strict";

  const byId = (id) => document.getElementById(id);
  const Game = window.Game2048;
  const Meta = window.CZ2048Meta || { recommendFor: function () { return null; } };

  // Атмосфера W01 по времени суток (день/вечер/ночь) + синхронный data-theme
  // (гейт dom.expected_theme ставит data-theme только если атрибута нет).
  function applyAtmosphere() {
    const h = new Date().getHours();
    let atmo = "day", theme = "light";
    if (h >= 21 || h < 5) { atmo = "night"; theme = "dark"; }
    else if (h >= 17) { atmo = "sunset"; theme = "light"; }
    document.documentElement.setAttribute("data-atmosphere", atmo);
    document.documentElement.setAttribute("data-theme", theme);
  }

  // ============================================================
  // STATE (UI + persistence)
  // ============================================================
  const uiState = {
    size: 4,
    pool: "classic",
    fourChance: 10,
    mode: "2d",
    cubeSize: 3,
    firstSessionDone: false,
    cameraY: 0,
    cameraX: 0.5,
    cameraTargetY: 0,
    cameraTargetX: 0.5,
    cameraZoom: 1,
    cameraDamping: 0.14,
    isDragging: false,
    lastMouseX: 0,
    lastMouseY: 0,
    frameId: null
  };

  // Game engine state
  let gameState = Game.createGame({
    size: uiState.size,
    pool: uiState.pool,
    fourChance: uiState.fourChance,
    mode: uiState.mode,
    cubeSize: uiState.cubeSize
  });

  // ============================================================
  // EFFECTS SYSTEM (UI only)
  // ============================================================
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
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 2 * intensity,
        life: 1.0,
        decay: 0.015 + Math.random() * 0.01,
        size: 3 + Math.random() * 5 * intensity,
        color,
        gravity: 0.15 * intensity
      });
    }
  }

  function updateParticles() {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx; p.y += p.vy; p.vy += p.gravity; p.life -= p.decay;
      if (p.life <= 0) particles.splice(i, 1);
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
    updateParticles(); drawParticles();
    if (particles.length > 0) requestAnimationFrame(animateParticles);
  }

  function triggerParticles(x, y, color, count, intensity) {
    spawnParticles(x, y, color, count, intensity);
    if (particles.length > 0) animateParticles();
  }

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
      if (progress < 1) requestAnimationFrame(shakeFrame);
      else target.style.transform = "";
    }
    requestAnimationFrame(shakeFrame);
  }

  function getTileColor(val) {
    return Game.TILE_COLORS[val] || "#7c3aed";
  }

  function showComboIndicator(count, x, y) {
    const existing = document.getElementById("combo-indicator");
    if (existing) existing.remove();

    const indicator = document.createElement("div");
    indicator.id = "combo-indicator";
    indicator.textContent = `${count}x COMBO`;
    indicator.style.cssText = `
      position: fixed; left: ${x}px; top: ${y - 40}px;
      transform: translateX(-50%) scale(0.5);
      color: #fbbf24; font-weight: 800; font-size: ${18 + count * 2}px;
      text-shadow: 0 0 8px #fbbf24, 0 0 16px #f59e0b;
      pointer-events: none; z-index: 10000;
      transition: transform 150ms cubic-bezier(0.34, 1.56, 0.64, 1), opacity 300ms ease;
    `;
    document.body.appendChild(indicator);
    requestAnimationFrame(() => { indicator.style.transform = "translateX(-50%) scale(1)"; });
    setTimeout(() => {
      indicator.style.opacity = "0";
      indicator.style.transform = "translateX(-50%) scale(0.8)";
      setTimeout(() => indicator.remove(), 300);
    }, 800);
  }

  function triggerWowEffect(x, y) {
    const colors = ["#fbbf24", "#f59e0b", "#fb923c", "#fca5a5", "#fde047", "#7dd3fc", "#d8b4fe"];
    for (const color of colors) triggerParticles(x, y, color, 50, 3.0);
    screenShake(20, 1000);
    const target = document.querySelector("#game-board") || document.querySelector("#cube-canvas") || document.querySelector(".shell");
    if (target) { target.style.animation = "screen-wave 1000ms ease-out"; setTimeout(() => target.style.animation = "", 1000); }
  }

  // ============================================================
  // GAMIFICATION (v2): рекорд-салют + «Тройной удар» через FIFO-очередь сцен.
  // Факт-причина дефекта «сцены не перезапускаются»: повторный
  // classList.add("fatality-shake") при висящем классе НЕ перезапускает
  // CSS-анимацию (проверено: 1 animationstart против 2 после
  // remove → force reflow → add), а сцены запускались параллельно и
  // накладывались (несколько veil/подписей). Фикс: строгая очередь по
  // одной сцене + пауза 120мс + restart-safe перезапуск анимаций.
  // Безопасность: 0 наложений/стробоскопа, prefers-reduced-motion отключает
  // тряску и частицы (подсветка и подпись остаются), ввод не блокируется.
  // ============================================================
  const prefersReducedMotion = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function ensureGamificationStyles() {
    if (document.getElementById("w06-gamification-style")) return;
    const style = document.createElement("style");
    style.id = "w06-gamification-style";
    style.textContent = `
      #game-board { position: relative; }
      .record-glow {
        position: absolute; pointer-events: none; border-radius: 12px;
        animation: record-glow-fade 1500ms ease-out forwards;
      }
      @keyframes record-glow-fade {
        0% { opacity: 0; }
        20% { opacity: 0.85; }
        100% { opacity: 0; }
      }
      .fatality-veil {
        position: absolute; inset: 0; pointer-events: none; border-radius: 8px;
        background-color: rgba(194, 86, 58, 0);
        transition: background-color 1000ms ease-in;
      }
      .fatality-veil.settle { background-color: rgba(194, 86, 58, 0.2); transition: background-color 300ms ease-out; }
      .fatality-shake { animation: board-shake 400ms ease-out; }
      @keyframes board-shake {
        0% { transform: translate(0, 0); }
        25% { transform: translate(3px, -2px); }
        50% { transform: translate(-3px, 2px); }
        75% { transform: translate(2px, 1px); }
        100% { transform: translate(0, 0); }
      }
      .triple-caption {
        position: fixed; pointer-events: none; z-index: 10002; white-space: nowrap;
        transform: translateX(-50%);
        color: #fde68a; font-weight: 800; text-shadow: 0 0 10px rgba(251, 191, 36, 0.8);
        transition: opacity 300ms ease; opacity: 0;
      }
      @keyframes screen-wave { 0% { transform: scale(1); } 25% { transform: scale(1.015) rotate(0.3deg); } 50% { transform: scale(0.985) rotate(-0.3deg); } 75% { transform: scale(1.01) rotate(0.2deg); } 100% { transform: scale(1); } }
    `;
    document.head.appendChild(style);
  }

  function cellCenter(r, c) {
    const board = byId("game-board");
    const rect = board.getBoundingClientRect();
    const size = gameState.size;
    return {
      x: rect.left + (c + 0.5) * (rect.width / size),
      y: rect.top + (r + 0.5) * (rect.height / size)
    };
  }

  // Сцена салюта: тёплое сияние + 5–7 мелких искр ВОКРУГ новой плитки, ≤1.5с.
  function playRecordSalute(scene, onDone) {
    ensureGamificationStyles();
    const board = byId("game-board");
    if (!board) { if (onDone) onDone(); return; }
    const value = scene.value || 8;
    const pos = scene.newTile && typeof scene.newTile.r === "number" ? scene.newTile : { r: 0, c: 0 };
    const color = Game.TILE_COLORS[value] || "#fbbf24";

    const glow = document.createElement("div");
    glow.className = "record-glow";
    const pct = 100 / gameState.size;
    glow.style.left = (pos.c * pct) + "%";
    glow.style.top = (pos.r * pct) + "%";
    glow.style.width = pct + "%";
    glow.style.height = pct + "%";
    glow.style.background = "radial-gradient(circle, " + color + " 0%, transparent 70%)";
    board.appendChild(glow);

    if (!prefersReducedMotion) {
      const center = cellCenter(pos.r, pos.c);
      triggerParticles(center.x, center.y, color, 6, 1.2);
    }
    setTimeout(() => { glow.remove(); if (onDone) onDone(); }, 1550);
  }

  // Сцена удара: покраснение (1.0с) → взрыв ≤0.4с → спад (0.3с), ≤2с.
  // allowShake=false — тряска не чаще 1 раза на серию сцен.
  function playTripleHit(scene, onDone, allowShake) {
    ensureGamificationStyles();
    const board = byId("game-board");
    if (!board) { if (onDone) onDone(); return; }

    const veil = document.createElement("div");
    veil.className = "fatality-veil";
    board.appendChild(veil);
    requestAnimationFrame(() => { veil.classList.add("settle"); });

    setTimeout(() => {
      if (!prefersReducedMotion) {
        const used = new Set();
        for (let r = 0; r < gameState.size && used.size < scene.merges; r++) {
          for (let c = 0; c < gameState.size && used.size < scene.merges; c++) {
            const key = r + "," + c;
            if (used.has(key)) continue;
            if (gameState.board[r][c] >= 8) {
              used.add(key);
              const center = cellCenter(r, c);
              triggerParticles(center.x, center.y, "#fca5a5", 8, 1.4);
            }
          }
        }
        if (allowShake) {
          // ФАКТ-фикс: снять класс → force reflow → добавить, иначе анимация не перезапускается.
          board.classList.remove("fatality-shake");
          void board.offsetWidth;
          board.classList.add("fatality-shake");
          setTimeout(() => board.classList.remove("fatality-shake"), 420);
        }
      }
      const rect = board.getBoundingClientRect();
      const cap = document.createElement("div");
      cap.className = "triple-caption";
      cap.textContent = scene.label || "Тройной удар!";
      cap.style.left = (rect.left + rect.width / 2) + "px";
      cap.style.top = Math.max(8, rect.top - 34) + "px";
      cap.style.fontSize = "20px";
      document.body.appendChild(cap);
      requestAnimationFrame(() => { cap.style.opacity = "1"; });
      setTimeout(() => { cap.style.opacity = "0"; setTimeout(() => cap.remove(), 320); }, 900);
    }, 1000);

    setTimeout(() => {
      veil.style.transition = "background-color 300ms ease-out";
      veil.classList.remove("settle");
      setTimeout(() => { veil.remove(); if (onDone) onDone(); }, 320);
    }, 1600);
  }

  // FIFO-очередь сцен: строго по одной, следующая после завершения + 120мс.
  const sceneQueue = {
    items: [],
    playing: false,
    shakeUsedInSeries: false,
    stats: { enqueued: 0, played: 0, merged: 0, dropped: 0 },
    enqueue(scene) {
      this.stats.enqueued += 1;
      const res = Game.effectQueuePush(this.items, scene, 4);
      this.items = res.queue;
      if (res.merged) this.stats.merged += 1;
      if (res.dropNote) {
        this.stats.dropped += 1;
        console.info("2048: очередь сцен полна — старейшая сцена отброшена");
      }
      this.pump();
    },
    pump() {
      if (this.playing || this.items.length === 0) return;
      const scene = this.items.shift();
      this.playing = true;
      let allowShake = false;
      if (scene.type === "hit" && !prefersReducedMotion && !this.shakeUsedInSeries) {
        allowShake = true;
        this.shakeUsedInSeries = true;
      }
      const finish = () => {
        this.playing = false;
        this.stats.played += 1;
        if (this.items.length === 0) this.shakeUsedInSeries = false;
        setTimeout(() => this.pump(), 120);
      };
      if (scene.type === "salute") playRecordSalute(scene, finish);
      else playTripleHit(scene, finish, allowShake);
    }
  };
  // Живой доступ для проверок (аудитор/отладка) — только чтение счётчиков.
  window.__w06Queue = sceneQueue;
  window.__w06SceneStats = sceneQueue.stats;

  // Effect triggers called from move handlers
  function handleMergeEffects(mergedValues, centerX, centerY, skipValue) {
    for (const value of mergedValues) {
      if (Game.checkFirstAppearance(gameState.effects, value) && value !== skipValue) {
        const color = getTileColor(value);
        const intensity = 1.0 + Math.log2(value / 4) * 0.5;
        triggerParticles(centerX, centerY, color, Math.floor(30 * intensity), intensity);
        screenShake(5 * intensity, 400);
      }
      const combo = Game.checkCombo(gameState.effects, value);
      if (combo >= 2) {
        const color = getTileColor(value);
        const intensity = 1.0 + combo * 0.6;
        triggerParticles(centerX, centerY, color, Math.floor(25 * intensity), intensity);
        screenShake(3 * intensity, 300);
        showComboIndicator(combo, centerX, centerY);
        if (value === 2048 && combo >= Game.CHAIN_VALUES.length - 1) triggerWowEffect(centerX, centerY);
      }
    }
    const maxVal = gameState.mode === "2d" ? Math.max(...gameState.board.flat()) : Game.getCubeMax(gameState.cubeBoard);
    // Трибьют — только тихая ссылка в подвале + кнопка record_card (без fixed-баннера).
    Game.checkTribute(gameState.effects, maxVal);
  }

  // ============================================================
  // PERSISTENCE
  // ============================================================
  function saveState() {
    const data = {
      ...gameState,
      ...uiState,
      effects: {
        firstSeenNumbers: Array.from(gameState.effects.firstSeenNumbers),
        lastMergeValue: gameState.effects.lastMergeValue,
        comboCount: gameState.effects.comboCount,
        tributeShown: Array.from(gameState.effects.tributeShown),
        tributeDismissed: gameState.effects.tributeDismissed
      }
    };
    localStorage.setItem("2048-state", JSON.stringify(data));
  }

  function loadState() {
    try {
      const data = JSON.parse(localStorage.getItem("2048-state"));
      if (!data) throw new Error("No data");

      // Restore uiState
      Object.assign(uiState, {
        size: data.size, pool: data.pool, fourChance: data.fourChance,
        mode: data.mode, cubeSize: data.cubeSize,
        firstSessionDone: data.firstSessionDone,
        cameraY: data.cameraY, cameraX: data.cameraX,
        cameraTargetY: data.cameraTargetY, cameraTargetX: data.cameraTargetX,
        cameraZoom: data.cameraZoom
      });

      // Restore gameState
      gameState = Game.createGame({
        size: data.size, pool: data.pool, fourChance: data.fourChance,
        mode: data.mode, cubeSize: data.cubeSize
      });
      gameState.board = data.board;
      gameState.score = data.score;
      gameState.best = data.best;
      gameState.won = data.won;
      gameState.keepPlaying = data.keepPlaying;
      gameState.undoSnapshot = data.undoSnapshot;
      gameState.cubeBoard = data.cubeBoard;
      gameState.cubeTileAge = data.cubeTileAge;
      gameState.cubeScore = data.cubeScore;
      gameState.won3d = data.won3d;

      // Restore effects
      if (data.effects) {
        gameState.effects.firstSeenNumbers = new Set(data.effects.firstSeenNumbers || []);
        gameState.effects.lastMergeValue = data.effects.lastMergeValue || 0;
        gameState.effects.comboCount = data.effects.comboCount || 0;
        gameState.effects.tributeShown = new Set(data.effects.tributeShown || []);
        gameState.effects.tributeDismissed = data.effects.tributeDismissed || false;
      }

      byId("select-grid-size").value = data.mode === "3d" ? data.cubeSize : data.size;
      byId("select-four-chance").value = data.fourChance;
      byId("select-spawn-pool").value = data.pool;
      byId("mode-" + data.mode).classList.add("active");
      byId("mode-" + (data.mode === "2d" ? "3d" : "2d")).classList.remove("active");
      applyModeUI(data.mode);
    } catch (e) {
      gameState = Game.createGame({ size: 4 });
      uiState.size = 4; uiState.mode = "2d";
    }
  }

  // ============================================================
  // RENDERING
  // ============================================================
  function render2D(animate) {
    const boardEl = byId("game-board");
    const size = gameState.size;
    // FLIP: прежние плитки по значению — для скольжения при слиянии.
    const prevByValue = {};
    if (animate) {
      const oldTiles = boardEl.querySelectorAll(".tile");
      for (let i = 0; i < oldTiles.length; i++) {
        const v = Number(oldTiles[i].dataset.value);
        (prevByValue[v] = prevByValue[v] || []).push(oldTiles[i].getBoundingClientRect());
      }
    }
    boardEl.className = "game-board grid-" + size;
    boardEl.innerHTML = "";
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const val = gameState.board[r][c];
        if (val === 0) {
          boardEl.insertAdjacentHTML("beforeend", '<div class="cell-empty"></div>');
        } else {
          boardEl.insertAdjacentHTML("beforeend", `<div class="tile" data-value="${val}">${val}</div>`);
        }
      }
    }
    if (animate && !prefersReducedMotion) {
      const tiles = boardEl.querySelectorAll(".tile");
      for (let i = 0; i < tiles.length; i++) {
        const t = tiles[i];
        const v = Number(t.dataset.value);
        const src = prevByValue[v] && prevByValue[v].length ? prevByValue[v].shift() : null;
        if (src) {
          const nr = t.getBoundingClientRect();
          const dx = src.left - nr.left, dy = src.top - nr.top;
          if (Math.abs(dx) > 2 || Math.abs(dy) > 2) {
            // Скольжение 140мс cubic-bezier(.22,1,.36,1), GPU-трансформ.
            t.animate(
              [{ transform: "translate(" + dx + "px," + dy + "px)" }, { transform: "translate(0,0)" }],
              { duration: 140, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
            );
            continue;
          }
        }
        t.classList.add("tile-new");
      }
    }
  }

  // 3D Canvas
  const canvas = byId("cube-canvas");
  const ctx = canvas.getContext("2d");

  function project(x, y, z) {
    const n = gameState.cubeSize;
    const offset = (n - 1) / 2;
    let cx = x - offset, cy = y - offset, cz = z - offset;
    // ФАКТ-фикс: камера живёт в uiState (renderLoop и драг обновляют uiState,
    // loadState восстанавливает её в uiState); чтение gameState.camera* давало
    // undefined → все проекции NaN → куб не рисовался (только «Счёт» прямыми координатами).
    const cyCos = Math.cos(uiState.cameraY), cySin = Math.sin(uiState.cameraY);
    const x1 = cx * cyCos - cz * cySin;
    const z1 = cx * cySin + cz * cyCos;
    const cxCos = Math.cos(uiState.cameraX), cxSin = Math.sin(uiState.cameraX);
    const y1 = cy * cxCos - z1 * cxSin;
    const z2 = cy * cxSin + z1 * cxCos;
    const f = 520, camDist = 7;
    const depth = z2 + camDist;
    const scale = (f / depth) * uiState.cameraZoom;
    const cxC = canvas.width / 2, cyC = canvas.height / 2;
    return { sx: x1 * scale + cxC, sy: -y1 * scale + cyC, z: z2, scale };
  }

  function drawCubeFace(verts, color, alpha) {
    if (verts.length < 3) return;
    ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = color; ctx.beginPath();
    ctx.moveTo(verts[0].sx, verts[0].sy);
    for (let i = 1; i < verts.length; i++) ctx.lineTo(verts[i].sx, verts[i].sy);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.12)"; ctx.lineWidth = 1; ctx.stroke();
    ctx.restore();
  }

  function drawTile(x, y, z, val, age) {
    const n = gameState.cubeSize;
    const offset = (n - 1) / 2;
    const half = 0.42, thickness = 0.25;
    const corners = [
      { x: -half, y: -half, z: -half }, { x: half, y: -half, z: -half },
      { x: half, y: half, z: -half }, { x: -half, y: half, z: -half },
      { x: -half, y: -half, z: -half + thickness }, { x: half, y: -half, z: -half + thickness },
      { x: half, y: half, z: -half + thickness }, { x: -half, y: half, z: -half + thickness }
    ];
    const cx0 = x - offset, cy0 = y - offset, cz0 = z - offset;
    const p = corners.map(c => project(cx0 + c.x, cy0 + c.y, cz0 + c.z));
    const col = getTileColor(val);
    const textCol = val >= 4096 ? "#f8fafc" : "#0f172a";

    const shade = (hex, factor) => {
      const c = hex[0] === "#" ? hex.slice(1) : hex;
      const r = Math.max(0, Math.min(255, Math.round(parseInt(c.slice(0, 2), 16) * factor)));
      const g = Math.max(0, Math.min(255, Math.round(parseInt(c.slice(2, 4), 16) * factor)));
      const b = Math.max(0, Math.min(255, Math.round(parseInt(c.slice(4, 6), 16) * factor)));
      return "#" + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
    };

    const depthFactor = Math.min(1, Math.max(0.35, p[0].scale * 1.3));
    const ageFade = Math.max(0.55, 1 - age * 0.035);
    const neonCol = shade(col, depthFactor * ageFade);
    const neonTextCol = ageFade < 0.7 ? "#94a3b8" : textCol;
    const popScale = age < 2 ? 1 + (2 - age) * 0.08 : 1;

    // Top face
    ctx.save(); ctx.globalAlpha = 0.92; ctx.fillStyle = neonCol; ctx.beginPath();
    ctx.moveTo(p[0].sx, p[0].sy); ctx.lineTo(p[1].sx, p[1].sy);
    ctx.lineTo(p[2].sx, p[2].sy); ctx.lineTo(p[3].sx, p[3].sy); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.35)"; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();

    // Number
    const cx = (p[0].sx + p[1].sx + p[2].sx + p[3].sx) / 4;
    const cy = (p[0].sy + p[1].sy + p[2].sy + p[3].sy) / 4;
    const size = Math.max(12, Math.min(40, 26 * p[0].scale * popScale));
    ctx.fillStyle = neonTextCol;
    ctx.font = "bold " + size + "px -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(String(val), cx, cy);

    // Side faces
    const sideFaces = [[0,3,7,4], [1,2,6,5], [0,1,5,4], [3,2,6,7]];
    const sideShades = [0.65, 0.55, 0.5, 0.4];
    for (let si = 0; si < sideFaces.length; si++) {
      const face = sideFaces[si];
      const shadedCol = shade(col, sideShades[si] * depthFactor * ageFade);
      ctx.save(); ctx.globalAlpha = 0.85; ctx.fillStyle = shadedCol; ctx.beginPath();
      ctx.moveTo(p[face[0]].sx, p[face[0]].sy); ctx.lineTo(p[face[1]].sx, p[face[1]].sy);
      ctx.lineTo(p[face[2]].sx, p[face[2]].sy); ctx.lineTo(p[face[3]].sx, p[face[3]].sy); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,0.15)"; ctx.lineWidth = 1; ctx.stroke(); ctx.restore();
    }
  }

  function drawGridLines(n, offset) {
    ctx.save(); ctx.strokeStyle = "rgba(148,163,184,0.08)"; ctx.lineWidth = 0.5; ctx.beginPath();
    for (let y = 0; y <= n; y++) for (let z = 0; z <= n; z++) {
      const p1 = project(-offset - 0.5, y - offset, z - offset);
      const p2 = project(offset + 0.5, y - offset, z - offset);
      ctx.moveTo(p1.sx, p1.sy); ctx.lineTo(p2.sx, p2.sy);
    }
    for (let x = 0; x <= n; x++) for (let z = 0; z <= n; z++) {
      const p1 = project(x - offset, -offset - 0.5, z - offset);
      const p2 = project(x - offset, offset + 0.5, z - offset);
      ctx.moveTo(p1.sx, p1.sy); ctx.lineTo(p2.sx, p2.sy);
    }
    for (let x = 0; x <= n; x++) for (let y = 0; y <= n; y++) {
      const p1 = project(x - offset, y - offset, -offset - 0.5);
      const p2 = project(x - offset, y - offset, offset + 0.5);
      ctx.moveTo(p1.sx, p1.sy); ctx.lineTo(p2.sx, p2.sy);
    }
    ctx.stroke(); ctx.restore();
  }

  function render3D() {
    const n = gameState.cubeSize;
    const b = gameState.cubeBoard;
    const offset = (n - 1) / 2;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const corner = (x, y, z) => project(x - offset, y - offset, z - offset);
    const faceAlpha = 0.08, faceColor = "#94a3b8";

    drawCubeFace([corner(-offset,-offset,-offset), corner(offset,-offset,-offset), corner(offset,offset,-offset), corner(-offset,offset,-offset)], faceColor, faceAlpha);
    drawCubeFace([corner(-offset,-offset,offset), corner(offset,-offset,offset), corner(offset,offset,offset), corner(-offset,offset,offset)], faceColor, faceAlpha);
    drawCubeFace([corner(-offset,-offset,-offset), corner(-offset,offset,-offset), corner(-offset,offset,offset), corner(-offset,-offset,offset)], faceColor, faceAlpha);
    drawCubeFace([corner(offset,-offset,-offset), corner(offset,offset,-offset), corner(offset,offset,offset), corner(offset,-offset,offset)], faceColor, faceAlpha);
    drawCubeFace([corner(-offset,-offset,-offset), corner(offset,-offset,-offset), corner(offset,-offset,offset), corner(-offset,-offset,offset)], faceColor, faceAlpha);
    drawCubeFace([corner(-offset,offset,-offset), corner(offset,offset,-offset), corner(offset,offset,offset), corner(-offset,offset,offset)], faceColor, faceAlpha);

    drawGridLines(n, offset);

    for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) for (let z = 0; z < n; z++) {
      const val = b[x][y][z];
      if (val > 0) drawTile(x, y, z, val, gameState.cubeTileAge[x][y][z]);
    }

    // Labels
    ctx.save(); ctx.fillStyle = "#94a3b8"; ctx.font = "12px -apple-system, BlinkMacSystemFont, sans-serif"; ctx.textAlign = "left"; ctx.textBaseline = "top";
    const labels = ["Вглубь", "Средний", "На себя"];
    for (let z = 0; z < n; z++) {
      const p = project(-offset - 0.6, 0, z - offset);
      ctx.fillStyle = z === 0 ? "#f8fafc" : "#94a3b8";
      ctx.fillText(labels[z] || ("Z" + (z + 1)), p.sx + 10, p.sy - 10);
    }
    ctx.restore();

    // Score
    ctx.save(); ctx.fillStyle = "#f8fafc"; ctx.font = "bold 16px -apple-system, BlinkMacSystemFont, sans-serif"; ctx.textAlign = "right"; ctx.textBaseline = "top";
    ctx.fillText("Счёт: " + gameState.cubeScore, canvas.width - 12, 10); ctx.restore();

    // Compass
    const axisLen = 1.4, arrowLen = 0.18;
    const drawAxis = (dx, dy, dz, color, label) => {
      const start = project(0,0,0), end = project(dx*axisLen, dy*axisLen, dz*axisLen);
      ctx.save(); ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 2.5; ctx.beginPath();
      ctx.moveTo(start.sx, start.sy); ctx.lineTo(end.sx, end.sy); ctx.stroke();
      const a = Math.atan2(end.sy - start.sy, end.sx - start.sx);
      const al = { sx: end.sx - arrowLen * Math.cos(a - 0.4), sy: end.sy - arrowLen * Math.sin(a - 0.4) };
      const ar = { sx: end.sx - arrowLen * Math.cos(a + 0.4), sy: end.sy - arrowLen * Math.sin(a + 0.4) };
      ctx.beginPath(); ctx.moveTo(end.sx, end.sy); ctx.lineTo(al.sx, al.sy); ctx.lineTo(ar.sx, ar.sy); ctx.closePath(); ctx.fill(); ctx.restore();
      const lp = project(dx*(axisLen+0.25), dy*(axisLen+0.25), dz*(axisLen+0.25));
      ctx.save(); ctx.fillStyle = color; ctx.font = "bold 15px -apple-system, BlinkMacSystemFont, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(label, lp.sx, lp.sy); ctx.restore();
    };
    drawAxis(1,0,0,"#ef4444","X"); drawAxis(0,1,0,"#22c55e","Y"); drawAxis(0,0,1,"#3b82f6","Z");
    updateDirectionLabels();
  }

  function updateDirectionLabels() {
    const n = gameState.cubeSize, offset = (n - 1) / 2, len = 1.0;
    const px = project(len,0,0), nx = project(-len,0,0);
    const py = project(0,len,0), ny = project(0,-len,0);
    const pz = project(0,0,len), nz = project(0,0,-len);
    const vx = { dx: px.sx - nx.sx, dy: px.sy - nx.sy };
    const vy = { dx: py.sx - ny.sx, dy: py.sy - ny.sy };
    const vz = { dx: pz.sx - nz.sx, dy: pz.sy - nz.sy };
    const axes = [{name:"X",v:vx},{name:"Y",v:vy},{name:"Z",v:vz}];
    axes.sort((a,b) => (Math.abs(b.v.dy)/(Math.abs(b.v.dx)+0.001)) - (Math.abs(a.v.dy)/(Math.abs(a.v.dx)+0.001)));
    const vert = axes[0];
    const rem = axes.filter(a=>a.name!==vert.name);
    rem.sort((a,b) => (Math.abs(b.v.dx)/(Math.abs(b.v.dy)+0.001)) - (Math.abs(a.v.dx)/(Math.abs(a.v.dy)+0.001)));
    const horiz = rem[0];
    const vertSign = vert.v.dy > 0 ? 1 : -1, horizSign = horiz.v.dx > 0 ? 1 : -1;

    const u = (id, txt, dir) => { const b = byId(id); if(b){ b.textContent = txt; b.dataset.dir = dir; }};
    if (vert.name === "Y") { u("dir-up","Y+ Вверх","down"); u("dir-down","Y- Вниз","up"); }
    else if (vert.name === "X") { u("dir-up",vertSign>0?"X+ Вверх":"X- Вниз",vertSign>0?"up":"down"); u("dir-down",vertSign>0?"X- Вниз":"X+ Вверх",vertSign>0?"down":"up"); }
    else { u("dir-up",vertSign>0?"Z+ На себя":"Z- Вглубь",vertSign>0?"toward":"deep"); u("dir-down",vertSign>0?"Z- Вглубь":"Z+ На себя",vertSign>0?"deep":"toward"); }
    if (horiz.name === "X") { u("dir-left",horizSign>0?"X- Влево":"X+ Вправо",horizSign>0?"left":"right"); u("dir-right",horizSign>0?"X+ Вправо":"X- Влево",horizSign>0?"right":"left"); }
    else if (horiz.name === "Y") { u("dir-left",horizSign>0?"Y- Вниз":"Y+ Вверх",horizSign>0?"down":"up"); u("dir-right",horizSign>0?"Y+ Вверх":"Y- Вниз",horizSign>0?"up":"down"); }
    else { u("dir-left",horizSign>0?"X- Влево":"X+ Вправо",horizSign>0?"left":"right"); u("dir-right",horizSign>0?"X+ Вправо":"X- Влево",horizSign>0?"right":"left"); }
    u("dir-deep","Z- Вглубь","deep"); u("dir-toward","Z+ На себя","toward");
  }

  function resizeCanvas() {
    const wrap = canvas.parentElement; if (!wrap) return;
    const dpr = Math.min(1.75, window.devicePixelRatio || 1);
    const css = Math.max(200, wrap.clientWidth - 12);
    canvas.style.width = css + "px"; canvas.style.height = css + "px";
    canvas.width = Math.round(css * dpr); canvas.height = Math.round(css * dpr);
  }

  function updateStats() {
    const maxVal = gameState.mode === "2d" ? Math.max(...gameState.board.flat()) : (gameState.cubeBoard.length ? Game.getCubeMax(gameState.cubeBoard) : 0);
    byId("score-value").textContent = gameState.mode === "2d" ? gameState.score : gameState.cubeScore;
    byId("best-value").textContent = gameState.best;
    if (maxVal >= 2048 || gameState.pool === "large") byId("stage-badge").textContent = "S10+ Мастер комбинаторики";
    else if (maxVal >= 128 || gameState.size !== 4 || gameState.pool !== "classic") byId("stage-badge").textContent = "S3 Просторные сетки";
    else byId("stage-badge").textContent = "S0 Уютная классика";
  }

  function renderAll(animate) {
    byId("spawn-formula").textContent = Game.spawnFormulaText(gameState.pool, gameState.fourChance);
    if (gameState.mode === "2d") {
      document.documentElement.classList.remove("no-scroll");
      document.body.classList.remove("no-scroll");
      byId("game-card").classList.remove("hidden");
      byId("game-board").classList.remove("hidden");
      byId("dir-panel-3d").classList.add("hidden");
      byId("cube-canvas").classList.add("hidden");
      render2D(animate);
    } else {
      document.documentElement.classList.add("no-scroll");
      document.body.classList.add("no-scroll");
      byId("game-card").classList.remove("hidden");
      byId("game-board").classList.add("hidden");
      byId("dir-panel-3d").classList.remove("hidden");
      byId("cube-canvas").classList.remove("hidden");
      resizeCanvas(); render3D();
    }
    updateStats();
    byId("mode-2d").classList.toggle("active", gameState.mode === "2d");
    byId("mode-3d").classList.toggle("active", gameState.mode === "3d");
  }

  function applyModeUI(mode) {
    if (mode === "3d") {
      byId("cube-canvas").classList.remove("hidden");
      byId("depth-controls")?.classList.remove("hidden");
    } else {
      byId("cube-canvas").classList.add("hidden");
      byId("depth-controls")?.classList.add("hidden");
    }
  }

  // ============================================================
  // FIRST SESSION / GUIDE
  // ============================================================
  // Онбординг — неинтрузивный поп-ап у кнопки «Гид» (знак вопроса):
  // position:fixed, вне потока (layout не двигается), и НИКОГДА не
  // пересекает игровое поле и нижние кнопки (кламп: низ поп-апа ≤ верх поля).
  function positionFirstSessionPopover() {
    const pop = byId("cos-first-session");
    const anchor = byId("btn-open-guide");
    if (!pop || !anchor) return;
    const a = anchor.getBoundingClientRect();
    const board = byId("game-board");
    const b = board ? board.getBoundingClientRect() : null;
    const gap = 6;
    const width = Math.min(300, Math.max(220, innerWidth - 16));
    pop.style.width = width + "px";
    pop.style.maxWidth = width + "px";
    pop.style.left = Math.max(8, Math.min(a.right - width, innerWidth - width - 8)) + "px";
    const top = a.bottom + gap;
    pop.style.top = top + "px";
    pop.style.maxHeight = "none";
    const maxBottom = b ? b.top - gap : innerHeight - 16;
    const contentH = pop.offsetHeight;
    if (b && top + contentH > b.top - gap) {
      pop.style.maxHeight = Math.max(90, b.top - gap - top) + "px";
    }
  }
  function showFirstSession() {
    byId("cos-first-session").classList.remove("hidden");
    byId("cos-fs-step-1").classList.remove("hidden");
    byId("cos-fs-step-2").classList.add("hidden");
    byId("cos-fs-step-3").classList.add("hidden");
    positionFirstSessionPopover();
  }
  function hideFirstSession() { byId("cos-first-session").classList.add("hidden"); }
  // Закрытие тапом мимо или крестиком (без отметки «пройдено» — вернётся при следующем заходе).
  document.addEventListener("pointerdown", function (ev) {
    const pop = byId("cos-first-session");
    if (!pop || pop.classList.contains("hidden")) return;
    if (pop.contains(ev.target)) return;
    const anchor = byId("btn-open-guide");
    if (anchor && anchor.contains(ev.target)) return;
    hideFirstSession();
  });
  byId("btn-fs-x")?.addEventListener("click", hideFirstSession);

  // ============================================================
  // EVENT HANDLERS
  // ============================================================
  byId("select-grid-size")?.addEventListener("change", function () {
    const size = Number(this.value);
    if (gameState.mode === "3d") { uiState.cubeSize = size; Game.newGame(gameState, size); }
    else { uiState.size = size; Game.newGame(gameState, size); }
  });

  byId("select-four-chance")?.addEventListener("change", function () {
    gameState.fourChance = uiState.fourChance = Number(this.value);
    byId("spawn-formula").textContent = Game.spawnFormulaText(gameState.pool, gameState.fourChance);
  });

  byId("select-spawn-pool")?.addEventListener("change", function () {
    gameState.pool = uiState.pool = this.value;
    byId("spawn-formula").textContent = Game.spawnFormulaText(gameState.pool, gameState.fourChance);
  });

  // 2D buttons
  ["up","down","left","right"].forEach(dir => {
    const btn = byId("btn-" + dir);
    if (btn) {
      btn.style.touchAction = "manipulation";
      btn.addEventListener("click", () => makeMove(dir));
    }
  });

  // 3D buttons
  ["dir-up","dir-down","dir-left","dir-right","dir-deep","dir-toward"].forEach(id => {
    const btn = byId(id);
    if (btn) {
      btn.style.touchAction = "manipulation";
      btn.addEventListener("click", function () { makeMove3D(this.dataset.dir); });
    }
  });

  // All other buttons
  ["btn-cam-reset","btn-zoom-in","btn-zoom-out","mode-2d","mode-3d","btn-new-game","btn-undo","btn-continue","btn-open-guide","btn-guide-next","btn-guide-close","btn-fs-next","btn-fs-next-2","btn-fs-close","btn-cos-guide"].forEach(id => {
    const btn = byId(id);
    if (btn) {
      btn.style.touchAction = "manipulation";
      btn.addEventListener("click", function () {
        switch (this.id) {
          case "btn-cam-reset":
            uiState.cameraY = uiState.cameraTargetY = 0;
            uiState.cameraX = uiState.cameraTargetX = 0.5;
            uiState.cameraZoom = 1;
            saveState(); render3D();
            break;
          case "btn-zoom-in":
            uiState.cameraZoom = Math.min(3, uiState.cameraZoom + 0.25); saveState(); render3D();
            break;
          case "btn-zoom-out":
            uiState.cameraZoom = Math.max(0.4, uiState.cameraZoom - 0.25); saveState(); render3D();
            break;
          case "mode-2d":
            gameState.mode = uiState.mode = "2d"; Game.switchMode(gameState, "2d"); saveState(); renderAll();
            break;
          case "mode-3d":
            gameState.mode = uiState.mode = "3d"; Game.switchMode(gameState, "3d"); markCubeTried(); saveState(); renderAll();
            break;
          case "btn-new-game":
            byId("status-banner").classList.add("hidden");
            const size = Number(byId("select-grid-size").value);
            Game.newGame(gameState, size);
            Game.resetEffectsState(gameState.effects);
            renderAll();
            break;
          case "btn-undo":
            if (Game.undoMove(gameState)) { byId("status-banner").classList.add("hidden"); saveState(); renderAll(); }
            break;
          case "btn-continue":
            Game.continueGame(gameState); byId("status-banner").classList.add("hidden");
            break;
          case "btn-open-guide":
            byId("guide-card").classList.remove("hidden");
            break;
          case "btn-guide-next":
            byId("guide-step-1").classList.add("hidden"); byId("guide-step-2").classList.remove("hidden");
            break;
          case "btn-guide-close":
            byId("guide-card").classList.add("hidden");
            break;
          case "btn-fs-next":
            byId("cos-fs-step-1").classList.add("hidden"); byId("cos-fs-step-2").classList.remove("hidden"); positionFirstSessionPopover();
            break;
          case "btn-fs-next-2":
            byId("cos-fs-step-2").classList.add("hidden"); byId("cos-fs-step-3").classList.remove("hidden"); positionFirstSessionPopover();
            break;
          case "btn-fs-close":
            uiState.firstSessionDone = true; saveState(); hideFirstSession();
            break;
          case "btn-cos-guide":
            byId("cos-first-session").classList.remove("hidden"); byId("cos-fs-step-1").classList.remove("hidden"); byId("cos-fs-step-2").classList.add("hidden"); byId("cos-fs-step-3").classList.add("hidden"); positionFirstSessionPopover();
            break;
        }
      });
    }
  });

  // Трибьют: тихий подвал + куб-флаг для рекомендаций
  byId("tribute-footer-btn").addEventListener("click", function () { openTribute("footer"); });
  const markCubeTried = function () { writeJson("2048-cube-tried", true); };

  // Keyboard - make game board focusable for desktop arrow/WASD input
  const ensureFocus = () => { byId("game-board")?.focus(); byId("cube-canvas")?.focus(); };
  window.addEventListener("click", ensureFocus);
  window.addEventListener("touchstart", ensureFocus, {passive: true});
  document.addEventListener("keydown", function (e) {
    if (e.target.tagName === "SELECT" || e.target.tagName === "INPUT") return;
    const k = e.key.toLowerCase();
    if (k === "arrowup" || k === "w") { e.preventDefault(); makeMove("up"); }
    else if (k === "arrowdown" || k === "s") { e.preventDefault(); makeMove("down"); }
    else if (k === "arrowleft" || k === "a") { e.preventDefault(); makeMove("left"); }
    else if (k === "arrowright" || k === "d") { e.preventDefault(); makeMove("right"); }
    else if (k === "q") { e.preventDefault(); if (gameState.mode === "3d") makeMove3D("deep"); }
    else if (k === "e") { e.preventDefault(); if (gameState.mode === "3d") makeMove3D("toward"); }
  });

  // Make game elements focusable for keyboard
  byId("game-board")?.setAttribute("tabindex", "0");
  byId("cube-canvas")?.setAttribute("tabindex", "0");

  // ============================================================
  // РЕКОМЕНДАЦИИ И ТРИБЬЮТ (редизайн): карточка ПОД полем, один CTA,
  // без давления, локальные счётчики без PII; внешний переход — только
  // явный клик по трибьюту (allowlist: t.me/tribute и web.tribute.tg).
  // ============================================================
  function readJson(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch (e) { return fallback; }
  }
  function writeJson(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* приватный режим */ }
  }
  function trackRec(kind) {
    const d = readJson("2048-recs", { shown: {}, clicks: 0 });
    d.shown[kind] = (d.shown[kind] || 0) + 1;
    writeJson("2048-recs", d);
  }
  function trackRecClick() {
    const d = readJson("2048-recs", { shown: {}, clicks: 0 });
    d.clicks += 1;
    writeJson("2048-recs", d);
  }
  function clearRecSlot() {
    const slot = byId("rec-slot");
    while (slot.firstChild) slot.removeChild(slot.firstChild);
  }
  function renderRecCard(rec, withTribute) {
    clearRecSlot();
    const slot = byId("rec-slot");
    const card = document.createElement("div");
    card.className = "rec-card";
    const h = document.createElement("h3");
    h.textContent = rec.title;
    const p = document.createElement("p");
    p.textContent = rec.text;
    const actions = document.createElement("div");
    actions.className = "rec-actions";
    const cta = document.createElement("button");
    cta.type = "button";
    cta.className = "btn primary";
    cta.textContent = rec.cta;
    cta.addEventListener("click", function () { trackRecClick(); clearRecSlot(); });
    actions.appendChild(cta);
    if (withTribute) {
      const thanks = document.createElement("button");
      thanks.type = "button";
      thanks.className = "btn";
      thanks.textContent = "Нравится игра? Можно сказать спасибо";
      thanks.addEventListener("click", function () { openTribute("record_card"); });
      actions.appendChild(thanks);
    }
    const close = document.createElement("button");
    close.type = "button";
    close.className = "rec-close";
    close.setAttribute("aria-label", "Закрыть");
    close.textContent = "×";
    close.addEventListener("click", clearRecSlot);
    actions.appendChild(close);
    card.appendChild(h);
    card.appendChild(p);
    card.appendChild(actions);
    slot.appendChild(card);
  }
  function showRecommendation() {
    const isNight = document.documentElement.getAttribute("data-atmosphere") === "night";
    const cubeTried = !!readJson("2048-cube-tried", false);
    const rec = Meta.recommendFor({ lost: true, isNight: isNight, cubeTried: cubeTried });
    if (!rec) return;
    trackRec(rec.id);
    renderRecCard(rec, false);
  }
  function showRecordCard(maxVal) {
    const rec = Meta.recordRec(maxVal);
    trackRec("record");
    renderRecCard(rec, true);
    if (markMilestone(maxVal)) {
      // тихий подвал трибьюта открыт (без давления)
    }
  }
  function openTribute(placement) {
    const inTg = !!(window.Telegram && window.Telegram.WebView);
    const d = readJson("2048-donate", { milestones: [], clicks: 0, places: {} });
    d.clicks += 1;
    d.places[placement] = (d.places[placement] || 0) + 1;
    d.env = inTg ? "tg" : "web";
    writeJson("2048-donate", d);
    const a = document.createElement("a");
    a.href = Meta.tributeUrl ? Meta.tributeUrl(inTg ? "tg" : "web") : "https://t.me/tribute/app?startapp=dUHt";
    a.target = "_blank";
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
  function markMilestone(maxVal) {
    const d = readJson("2048-donate", { milestones: [], clicks: 0, places: {} });
    if (Meta.nextMilestone && Meta.nextMilestone(d.milestones, maxVal)) {
      d.milestones.push(maxVal);
      writeJson("2048-donate", d);
      byId("tribute-footer").classList.remove("hidden");
      return true;
    }
    return false;
  }

  // Touch / Drag for 3D camera
  canvas.addEventListener("mousedown", e => { uiState.isDragging = true; uiState.lastMouseX = e.clientX; uiState.lastMouseY = e.clientY; });
  window.addEventListener("mouseup", () => { uiState.isDragging = false; });
  window.addEventListener("mousemove", e => {
    if (!uiState.isDragging) return;
    const dx = e.clientX - uiState.lastMouseX, dy = e.clientY - uiState.lastMouseY;
    uiState.cameraTargetY += dx * 0.008; uiState.cameraTargetX += dy * 0.008;
    if (uiState.cameraTargetX < -1.2) uiState.cameraTargetX = -1.2;
    if (uiState.cameraTargetX > 1.2) uiState.cameraTargetX = 1.2;
    uiState.lastMouseX = e.clientX; uiState.lastMouseY = e.clientY;
  });
  canvas.addEventListener("touchstart", e => { e.preventDefault(); uiState.isDragging = true; uiState.lastMouseX = e.touches[0].clientX; uiState.lastMouseY = e.touches[0].clientY; }, {passive:false});
  canvas.addEventListener("touchmove", e => { if (!uiState.isDragging) return; const dx = e.touches[0].clientX - uiState.lastMouseX, dy = e.touches[0].clientY - uiState.lastMouseY; uiState.cameraTargetY += dx * 0.008; uiState.cameraTargetX += dy * 0.008; if (uiState.cameraTargetX < -1.2) uiState.cameraTargetX = -1.2; if (uiState.cameraTargetX > 1.2) uiState.cameraTargetX = 1.2; uiState.lastMouseX = e.touches[0].clientX; uiState.lastMouseY = e.touches[0].clientY; }, {passive:false});
  canvas.addEventListener("touchend", e => { e.preventDefault(); uiState.isDragging = false; }, {passive:false});
  canvas.addEventListener("touchcancel", () => { uiState.isDragging = false; }, {passive:false});

  document.addEventListener("touchmove", e => { if (gameState.mode === "3d" && uiState.isDragging) e.preventDefault(); }, {passive:false});
  document.addEventListener("wheel", e => { if (gameState.mode === "3d") e.preventDefault(); }, {passive:false});
  document.addEventListener("scroll", () => { if (gameState.mode === "3d") window.scrollTo(0, 0); }, {passive:false});

  byId("game-board")?.addEventListener("touchstart", e => { e.preventDefault(); const t = e.touches[0]; uiState.lastMouseX = t.clientX; uiState.lastMouseY = t.clientY; }, {passive:false});
  byId("game-board")?.addEventListener("touchmove", e => e.preventDefault(), {passive:false});
  byId("game-board")?.addEventListener("touchend", e => {
    e.preventDefault(); const t = e.changedTouches[0];
    const dx = t.clientX - uiState.lastMouseX, dy = t.clientY - uiState.lastMouseY;
    if (Math.abs(dx) > 24 || Math.abs(dy) > 24) {
      if (Math.abs(dx) > Math.abs(dy)) makeMove(dx > 0 ? "right" : "left");
      else makeMove(dy > 0 ? "down" : "up");
    }
  });

  // Telegram WebView
  function initTelegramWebView() {
    const tg = window.Telegram?.WebView;
    if (tg) { try { tg.expand(); } catch(_) {} try { tg.MainButton?.hide(); } catch(_) {} }
  }

  window.addEventListener("resize", () => { if (gameState.mode === "3d") resizeCanvas(); });

  // Render loop
  function renderLoop() {
    uiState.cameraX += (uiState.cameraTargetX - uiState.cameraX) * uiState.cameraDamping;
    uiState.cameraY += (uiState.cameraTargetY - uiState.cameraY) * uiState.cameraDamping;
    if (uiState.cameraX < -1.2) { uiState.cameraX = uiState.cameraTargetX = -1.2; }
    if (uiState.cameraX > 1.2) { uiState.cameraX = uiState.cameraTargetX = 1.2; }
    if (gameState.mode === "3d") render3D();
    uiState.frameId = requestAnimationFrame(renderLoop);
  }
  function cancelRenderLoop() { if (uiState.frameId) { cancelAnimationFrame(uiState.frameId); uiState.frameId = null; } }

  // Move handlers
  function makeMove(dir) {
    const result = Game.makeMove(gameState, dir);
    if (result.changed) {
      const boardRect = byId("game-board").getBoundingClientRect();
      const triggers = gameState.mode === "2d"
        ? Game.getMoveEffectTriggers(result, gameState.effects)
        : { saluteValue: 0, fatalityMerges: 0, label: "" };
      handleMergeEffects(result.mergedValues, boardRect.left + boardRect.width / 2, boardRect.top + boardRect.height / 2, triggers.saluteValue || undefined);
      if (result.won) { byId("status-banner").classList.remove("hidden"); byId("status-text").textContent = "Собрана плитка 2048!"; byId("btn-continue").classList.remove("hidden"); }
      else if (result.gameOver) { byId("status-banner").classList.remove("hidden"); byId("status-text").textContent = "Ходов больше нет"; byId("btn-continue").classList.add("hidden"); }
      saveState(); renderAll(true);
      // Сцены геймификации — в FIFO-очередь (играют строго по одной,
      // ввод не блокируется). Оверлеи вешаются после renderAll, т.к.
      // render2D очищает детей #game-board (innerHTML="").
      if (triggers.saluteValue) sceneQueue.enqueue({ type: "salute", value: triggers.saluteValue, newTile: result.newTile });
      if (triggers.fatalityMerges) sceneQueue.enqueue({ type: "hit", merges: triggers.fatalityMerges, label: triggers.label });
      // Рекомендации и трибьют: карточка ПОД полем, на игру не влияет.
      if (triggers.saluteValue) showRecordCard(triggers.saluteValue);
      else if (result.gameOver) showRecommendation();
    }
  }

  function makeMove3D(dir) {
    const result = Game.makeMove3D(gameState, dir);
    if (result.changed) {
      const canvasRect = byId("cube-canvas").getBoundingClientRect();
      handleMergeEffects(result.mergedValues, canvasRect.left + canvasRect.width / 2, canvasRect.top + canvasRect.height / 2);
      if (result.won) { byId("status-banner").classList.remove("hidden"); byId("status-text").textContent = "Собрана плитка 2048 в кубе!"; byId("btn-continue").classList.remove("hidden"); }
      else if (result.gameOver) { byId("status-banner").classList.remove("hidden"); byId("status-text").textContent = "Ходов больше нет"; byId("btn-continue").classList.add("hidden"); }
      saveState(); renderAll();
    }
  }

  // ============================================================
  // BOOT
  // ============================================================
  initTelegramWebView();
  applyAtmosphere();
  loadState();
  renderLoop();
  if (uiState.firstSessionDone) renderAll();
  else { renderAll(); showFirstSession(); }
})();