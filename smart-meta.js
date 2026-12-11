/*
 * W06 (2048) — метаданные редизайна (чистый модуль, без DOM/сети).
 * Палитра плиток W01 (тёплая лесенка), рекомендации, трибьют.
 * Ink-контраст: все пары ≥3:1 (крупный жирный текст), кроме особых — ≥4.5:1.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CZ2048Meta = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // Тёплая лесенка: 2/4 тёплая бумага, 8 amber, 16/32 коралл, 64 глубокий
  // красный, 128 фиолет, 256 индиго, 512 cobalt, 1024 emerald, 2048 золото.
  const TILE_PALETTE = {
    "2": { bg: "#f4ecdd", ink: "#162038" },
    "4": { bg: "#e9dcc2", ink: "#162038" },
    "8": { bg: "#d97706", ink: "#1a1204" },
    "16": { bg: "#e2704f", ink: "#200b06" },
    "32": { bg: "#e05a47", ink: "#200b06" },
    "64": { bg: "#b23a48", ink: "#fff8f0" },
    "128": { bg: "#7c3aed", ink: "#fff8f0" },
    "256": { bg: "#4f46e5", ink: "#fff8f0" },
    "512": { bg: "#3778ff", ink: "#ffffff" }, // 3.95:1 — крупный жирный текст (≥14pt bold)
    "1024": { bg: "#0ea57a", ink: "#06251c" },
    "2048": { bg: "#d9a441", ink: "#221708" },
  };

  const TRIBUTE = {
    tg: "https://t.me/tribute/app?startapp=dUHt",
    web: "https://web.tribute.tg/d/UHt",
  };

  function tributeUrl(env) {
    return env === "tg" ? TRIBUTE.tg : TRIBUTE.web;
  }

  // Рекомендация по игровому состоянию (3 кейса: проигрыш, рекорд, ночь).
  function recommendFor(state) {
    const s = state || {};
    if (s.lost) {
      if (s.isNight) {
        return {
          id: "night",
          title: "Ночь. Всё сохранилось",
          text: "Уже поздно. Завтра продолжишь с того же места — прогресс хранится сам.",
          cta: "Спокойной ночи",
        };
      }
      if (!s.cubeTried) {
        return {
          id: "loss_cube",
          title: "Попробуй режим Куб",
          text: "Тот же 2048, но в трёх измерениях. Свежий взгляд на игру.",
          cta: "Понял(а)",
        };
      }
      return {
        id: "loss_goal",
        title: "Цель: первый раз 32",
        text: "Не спеши к 2048. Сначала собери 32 — это уже хорошая партия.",
        cta: "Понял(а)",
      };
    }
    return null;
  }

  // Поздравление с рекордом + следующая цель.
  function recordRec(maxVal) {
    return {
      id: "record",
      title: "Новый рекорд!",
      text: "Плитка " + maxVal + " впервые у тебя. Следующая цель — " + (maxVal * 2) + ".",
      cta: "Играть дальше",
    };
  }

  // Новая рекорд-веха (первое появление максимума ≥8): 8, 16, 32…
  function nextMilestone(seenMilestones, maxVal) {
    const seen = seenMilestones || [];
    if (maxVal >= 8 && seen.indexOf(maxVal) === -1) return maxVal;
    return 0;
  }

  return { TILE_PALETTE, TRIBUTE, tributeUrl, recommendFor, recordRec, nextMilestone };
});
