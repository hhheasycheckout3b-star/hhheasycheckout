// 1) 加在 js/05-sync-init.js 最上方（async function initApp() 之前）
if (typeof window.renderStockScreen !== "function") {
  window.renderStockScreen = function renderStockScreen() {
    const lbl = document.getElementById("stockDeptLabel");
    const body = document.getElementById("stockBodyContainer");
    if (lbl && typeof state !== "undefined") lbl.textContent = state.dept || "";
    if (!body || typeof state === "undefined") return;
    const showAll = Boolean(document.getElementById("chkStockShowAll")?.checked);
    const list = (state.catalog || []).filter((it) => showAll || (it.baselineQty ?? 0) > 0);
    body.innerHTML = list.length
      ? list.map((it) => `<div class="admin-card"><div class="admin-card-top"><span>${it.code} · ${it.name}</span><span>Baseline: ${it.baselineQty ?? 0}</span></div></div>`).join("")
      : `<div class="admin-card">尚未載入主檔基準，請按右上角 ↻ 重新同步。</div>`;
  };
}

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

function openLogModalWithHtml(title, html) {
  const titleEl = document.getElementById("itemLogModalTitle");
  const bodyEl = document.getElementById("itemLogModalBody");
  const backdropEl = document.getElementById("itemLogModal");
  if (titleEl) titleEl.textContent = title;
  if (bodyEl) bodyEl.innerHTML = html;
  if (backdropEl) backdropEl.classList.add("open");
}

function openRedboxPhotosModal() {
  const ward = state.adminSelectedWard || state.dept;
  const list = (state.redboxPhotos || []).filter(
    (p) => p.action !== "Admin_Ward_Supply" && (!ward || !p.ward || p.ward === ward)
  );
  const html = list.length
    ? list.map((p) => `
        <div class="log-entry-card">
          <div><strong>${p.date || ""} ${p.time || ""}</strong> · ${p.ward || ""} · ${p.action || ""}</div>
          ${p.dataUrl ? `<img class="photo-preview-img" src="${p.dataUrl}" alt="${p.photoRef || ""}" />` : `<div>${p.photoRef || ""}</div>`}
        </div>
      `).join("")
    : `<div class="log-entry-card">目前沒有紅箱相片紀錄。</div>`;
  openLogModalWithHtml(`紅箱相片（${ward}）`, html);
}

function openDispatchPhotosModal() {
  const ward = state.adminSelectedWard || state.dept;
  const list = (state.redboxPhotos || []).filter(
    (p) => p.action === "Admin_Ward_Supply" && (!ward || !p.ward || p.ward === ward)
  );
  const html = list.length
    ? list.map((p) => `
        <div class="log-entry-card">
          <div><strong>${p.date || ""} ${p.time || ""}</strong> · ${p.ward || ""} · 共 ${p.totalQty ?? ""} 件</div>
          ${p.dataUrl ? `<img class="photo-preview-img" src="${p.dataUrl}" alt="${p.photoRef || ""}" />` : `<div>${p.photoRef || ""}</div>`}
        </div>
      `).join("")
    : `<div class="log-entry-card">目前沒有送貨相片紀錄。</div>`;
  openLogModalWithHtml(`CSSD 送貨相片（${ward}）`, html);
}

function openYesterdayRequestsModal() {
  const ward = state.adminSelectedWard || state.dept;
  const yStr = typeof getYesterdayStr === "function" ? getYesterdayStr() : "";
  const list = (state.records || []).filter(
    (r) => r.action === "Request" && r.department === ward && (!yStr || r.recordDate === yStr)
  );
  const html = list.length
    ? list.map((r) => `
        <div class="log-entry-card">
          <strong>${r.itemCode}</strong> · ${r.recordDate} ${r.recordTime || ""} × ${r.quantity}（員工 ${r.staffId || "-"}）
        </div>
      `).join("")
    : `<div class="log-entry-card">${ward} 昨日（${yStr || "-"}）無 Request 紀錄。</div>`;
  openLogModalWithHtml(`昨日 Ward Request（${ward}）`, html);
}
