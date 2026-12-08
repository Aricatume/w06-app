(function () {
  "use strict";
  const byId = (id) => document.getElementById(id);
  const firstView = byId("view-first-session");
  const coreView = byId("view-core");
  const feedback = byId("core-feedback");

  byId("btn-hero-start")?.addEventListener("click", () => {
    firstView?.classList.add("hidden");
    coreView?.classList.remove("hidden");
  });

  byId("btn-open-guide")?.addEventListener("click", () => {
    coreView?.classList.add("hidden");
    firstView?.classList.remove("hidden");
  });

  byId("btn-core-action")?.addEventListener("click", () => {
    if (feedback) {
      feedback.textContent = "Шаг выполнен: состояние сохранено локально.";
      feedback.classList.remove("hidden");
    }
  });
})();
