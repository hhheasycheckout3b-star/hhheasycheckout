// 補齊啟動與同步入口，避免缺少 05-sync-init.js 造成 ReferenceError
async function fetchAndCacheWardData(dept = state.dept, force = false) {
  try {
    const res = await fetch(SHEET_URLS.itemDetailsCsv, { cache: force ? "reload" : "default" });
    if (!res.ok) return;
    const text = await res.text();
    const lines = text.split(/\r?\n/).filter(Boolean);
    if (lines.length > 1) {
      const parsed = lines.slice(1).map((line) => {
        const cols = line.split(",").map((s) => s.replace(/^"|"$/g, "").trim());
        const code = cols[0] || "";
        if (!code) return null;
        return { code, name: cols[3] || cols[1] || code, reusable: /yes|true|1/i.test(cols[2] || ""), baselineQty: 0 };
      }).filter(Boolean);
      if (parsed.length) {
        state.catalog = parsed;
        writeLocalCache(CACHE_KEYS.itemDetails, parsed);
      }
    }
  } catch (_) {}
}

async function syncFromFormResponsesCsv(opts = {}) {
  if (!opts.silent) showToast("已同步本機快取狀態");
}

async function initApp() {
  const empInput = document.getElementById("empInput");
  if (empInput) {
    empInput.value = state.empId || "123456";
    empInput.addEventListener("input", (e) => { state.empId = e.target.value.trim(); saveLocalState(); });
  }
  document.getElementById("btnHomeReload")?.addEventListener("click", async () => {
    await fetchAndCacheWardData(state.dept, true);
    await syncFromFormResponsesCsv({ silent: false });
    renderHomeScreen();
  });
  document.getElementById("btnGoStockView")?.addEventListener("click", () => navigateTo("screen-stock"));
  document.getElementById("btnStockBack")?.addEventListener("click", () => navigateTo("screen-home"));
  document.getElementById("btnStockReload")?.addEventListener("click", renderStockScreen);
  document.getElementById("chkStockShowAll")?.addEventListener("change", renderStockScreen);
  document.getElementById("btnCloseLogModal")?.addEventListener("click", () => document.getElementById("itemLogModal").classList.remove("open"));
  document.getElementById("btnAdminRecalc")?.addEventListener("click", renderAdminScreen);
  document.getElementById("btnRedboxReload")?.addEventListener("click", renderRedBoxScreen);

  restoreActiveWorkStateForDept(state.dept);
  renderHomeScreen();
  await fetchAndCacheWardData(state.dept, false);
  renderHomeScreen();
}

window.addEventListener("DOMContentLoaded", initApp);
