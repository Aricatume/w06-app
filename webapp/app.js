/**
 * 2048 WebApp — UI Layer
 * Uses Game2048 engine from engine/2048-core.js
 * Handles: rendering, effects (particles, shake, combo, tribute), input, persistence
 */
(function () {
  "use strict";

  const byId = (id) => document.getElementById(id);
  const Game = window.Game2048;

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

  // Effect triggers called from move handlers
  function handleMergeEffects(mergedValues, centerX, centerY) {
    for (const value of mergedValues) {
      if (Game.checkFirstAppearance(gameState.effects, value)) {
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
    const tributeVal = Game.checkTribute(gameState.effects, maxVal);
    if (tributeVal) showTributeBanner(tributeVal);
  }

  // Tribute Banner
  function showTributeBanner(value) {
    const existing = document.getElementById("tribute-banner");
    if (existing) existing.remove();

    const banner = document.createElement("div");
    banner.id = "tribute-banner";
    banner.style.cssText = `
      position: fixed; bottom: 0; left: 0; right: 0; max-width: 480px; margin: 0 auto;
      background: linear-gradient(90deg, #1e293b, #0f172a); border-top: 1px solid #334155;
      padding: 8px 12px; display: flex; align-items: center; justify-content: space-between;
      z-index: 10001; box-shadow: 0 -4px 16px rgba(0,0,0,0.35); animation: slide-up 250ms ease-out;
    `;
    banner.innerHTML = `
      <span style="color:#e2e8f0;font-size:12px">Нравится 2048? Поддержи разработку — любой вклад помогает!</span>
      <button id="tribute-close" style="
        background:transparent;border:1px solid #475569;color:#94a3b8;width:24px;height:24px;
        border-radius:4px;cursor:pointer;font-size:16px;line-height:1;display:flex;align-items:center;justify-content:center;
        transition:background 150ms,border-color 150ms,color 150ms;
      ">×</button>
    `;
    document.body.appendChild(banner);

    if (!document.getElementById("tribute-style")) {
      const style = document.createElement("style");
      style.id = "tribute-style";
      style.textContent = `
        @keyframes slide-up { from { transform: translateY(100%); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
        @keyframes screen-wave { 0% { transform: scale(1); } 25% { transform: scale(1.015) rotate(0.3deg); } 50% { transform: scale(0.985) rotate(-0.3deg); } 75% { transform: scale(1.01) rotate(0.2deg); } 100% { transform: scale(1); } }
        #tribute-close:hover { background:#334155; border-color:#64748b; color:#f8fafc; }
        #tribute-close:active { transform: scale(0.95); }
        @supports (padding-top: env(safe-area-inset-top)) {
          #tribute-banner { padding-bottom: max(8px, env(safe-area-inset-bottom)); }
        }
      `;
      document.head.appendChild(style);
    }

    document.getElementById("tribute-close").addEventListener("click", () => {
      gameState.effects.tributeDismissed = true;
      banner.style.animation = "slide-up 250ms ease-in reverse";
      setTimeout(() => banner.remove(), 250);
    });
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
  function render2D() {
    const boardEl = byId("game-board");
    boardEl.className = "game-board grid-" + gameState.size;
    boardEl.innerHTML = "";
    for (let r = 0; r < gameState.size; r++) {
      for (let c = 0; c < gameState.size; c++) {
        const val = gameState.board[r][c];
        if (val === 0) {
          boardEl.insertAdjacentHTML("beforeend", '<div class="cell-empty"></div>');
        } else {
          boardEl.insertAdjacentHTML("beforeend", `<div class="tile" data-value="${val}">${val}</div>`);
        }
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
    const cyCos = Math.cos(gameState.cameraY), cySin = Math.sin(gameState.cameraY);
    const x1 = cx * cyCos - cz * cySin;
    const z1 = cx * cySin + cz * cyCos;
    const cxCos = Math.cos(gameState.cameraX), cxSin = Math.sin(gameState.cameraX);
    const y1 = cy * cxCos - z1 * cxSin;
    const z2 = cy * cxSin + z1 * cxCos;
    const f = 520, camDist = 7;
    const depth = z2 + camDist;
    const scale = (f / depth) * gameState.cameraZoom;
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

  function renderAll() {
    byId("spawn-formula").textContent = Game.spawnFormulaText(gameState.pool, gameState.fourChance);
    if (gameState.mode === "2d") {
      document.documentElement.classList.remove("no-scroll");
      document.body.classList.remove("no-scroll");
      byId("game-card").classList.remove("hidden");
      byId("game-board").classList.remove("hidden");
      byId("dir-panel-3d").classList.add("hidden");
      byId("cube-canvas").classList.add("hidden");
      render2D();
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
  function showFirstSession() {
    byId("cos-first-session").classList.remove("hidden");
    byId("cos-fs-step-1").classList.remove("hidden");
    byId("cos-fs-step-2").classList.add("hidden");
    byId("cos-fs-step-3").classList.add("hidden");
  }
  function hideFirstSession() { byId("cos-first-session").classList.add("hidden"); }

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
            gameState.mode = uiState.mode = "3d"; Game.switchMode(gameState, "3d"); saveState(); renderAll();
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
            byId("cos-fs-step-1").classList.add("hidden"); byId("cos-fs-step-2").classList.remove("hidden");
            break;
          case "btn-fs-next-2":
            byId("cos-fs-step-2").classList.add("hidden"); byId("cos-fs-step-3").classList.remove("hidden");
            break;
          case "btn-fs-close":
            uiState.firstSessionDone = true; saveState(); hideFirstSession();
            break;
          case "btn-cos-guide":
            byId("cos-first-session").classList.remove("hidden"); byId("cos-fs-step-1").classList.remove("hidden"); byId("cos-fs-step-2").classList.add("hidden"); byId("cos-fs-step-3").classList.add("hidden");
            break;
        }
      });
    }
  });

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
      handleMergeEffects(result.mergedValues, boardRect.left + boardRect.width / 2, boardRect.top + boardRect.height / 2);
      if (result.won) { byId("status-banner").classList.remove("hidden"); byId("status-text").textContent = "Собрана плитка 2048!"; byId("btn-continue").classList.remove("hidden"); }
      else if (result.gameOver) { byId("status-banner").classList.remove("hidden"); byId("status-text").textContent = "Ходов больше нет"; byId("btn-continue").classList.add("hidden"); }
      saveState(); renderAll();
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
  loadState();
  renderLoop();
  if (uiState.firstSessionDone) renderAll();
  else { renderAll(); showFirstSession(); }
})();