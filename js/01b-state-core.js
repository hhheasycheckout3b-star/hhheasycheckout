// js/01b-state-core.js

function readLocalCache(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

const state = {
  empId: localStorage.getItem(CACHE_KEYS.empId) || "123456",
  dept: localStorage.getItem(CACHE_KEYS.wardDept) || FALLBACK_DEPTS[0],
  depts: FALLBACK_DEPTS.slice(),
  catalog: [],
  baselineMatrix: readLocalCache(CACHE_KEYS.baselineMatrix) || {},
  cssdBackupMap: readLocalCache(CACHE_KEYS.cssdBackupMap) || {},
  holidays: readLocalCache(CACHE_KEYS.holidays) || DEFAULT_HOLIDAYS.slice(),
  records: readLocalCache(CACHE_KEYS.records) || [],
  redboxPhotos: readLocalCache(CACHE_KEYS.photos) || [],
  lastSealMap: readLocalCache(CACHE_KEYS.lastSealMap) || {},
  reclaimWindowMap: readLocalCache(CACHE_KEYS.reclaimWindowMap) || {},
  redboxItems: [],
  findItems: [],
  bedsideActiveItems: [],
  opMode: "Takeout",
  opRows: [],
  reqNewRows: [],
  currentPhotoDataUrl: "",
  currentPhotoRef: "",
  dispatchPhotoDataUrl: "",
  dispatchPhotoRef: "",
  adminTab: "ward",
  adminSelectedWard: localStorage.getItem(CACHE_KEYS.wardDept) || FALLBACK_DEPTS[0],
  adminOnlyNeedOrRequest: true,
  adminTapCount: 0,
  adminTapTimer: null,
  reusableCarryOverMap: {},
  reusableFulfilledMap: {},
  requestCarryOverMap: {},
  requestFulfilledMap: {},
  tkohReturnedMap: {},
  tkohShortageCarryMap: {},
  wardRefilledLogMap: {},
  tkohRefilledLogMap: {},
  ...(readLocalCache(CACHE_KEYS.adminState) || {})
};

// 簽章相容包裝（等 02-ui-ops.js 載入後再包一層）
window.addEventListener("DOMContentLoaded", () => {
  const _saveLocal = saveLocalState;
  const _saveAdmin = saveAdminState;
  const _restoreWork = restoreActiveWorkStateForDept;
  const _fetchWard = fetchAndCacheWardData;
  const _postForm = postToGoogleForm;
  const _backupBase = getCssdBackupBaseline;
  const _backupStock = getCssdBackupCurrentStock;

  window.saveLocalState = (s = state) => _saveLocal(s);
  window.saveAdminState = (s = state) => _saveAdmin(s);
  window.restoreActiveWorkStateForDept = (deptOrState, maybeDept) =>
    typeof deptOrState === "string" ? _restoreWork(state, deptOrState) : _restoreWork(deptOrState, maybeDept);
  window.fetchAndCacheWardData = (deptOrState, maybeDept, force = false, hooks = {}) =>
    typeof deptOrState === "string"
      ? _fetchWard(state, deptOrState, Boolean(maybeDept), { onRender: renderHomeScreen, onBannerRefresh: refreshWorkdayBanner, ...hooks })
      : _fetchWard(deptOrState, maybeDept, force, hooks);
  window.postToGoogleForm = (a, b, c) =>
    c !== undefined ? _postForm(a, b, c) : _postForm(FORMS_CONFIG, a, b);
  window.getCssdBackupBaseline = (sOrCode, code) =>
    typeof sOrCode === "string" ? _backupBase(state, sOrCode) : _backupBase(sOrCode, code);
  window.getCssdBackupCurrentStock = (sOrCode, code) =>
    typeof sOrCode === "string" ? _backupStock(state, sOrCode) : _backupStock(sOrCode, code);

  initApp();
});

function navigateTo(screenId) {
  document.querySelectorAll(".screen").forEach((el) => el.classList.remove("active"));
  const target = document.getElementById(screenId);
  if (target) target.classList.add("active");
  if (screenId === "screen-home") renderHomeScreen();
  if (screenId === "screen-redbox") renderRedBoxScreen();
  if (screenId === "screen-admin") renderAdminScreen();
  if (screenId === "screen-stock") renderStockScreen();
}

function getWardLastSeal(ward) {
  return state.lastSealMap[ward] || null;
}

function hasActiveReclaimForWard(ward, nowDate = new Date()) {
  const info = getCurrentReclaimWindowInfo(nowDate, state.holidays);
  return Boolean(info.windowKey && state.reclaimWindowMap[ward] === info.windowKey);
}

function computeIndependentShiftcheckStats(ward) {
  const recs = state.records.filter((r) => r.department === ward && r.action === "Shiftcheck");
  const shiftcheckCount = recs.length;
  const activeShiftcheckQty = state.redboxItems
    .filter((x) => x.fromShiftcheck)
    .reduce((s, x) => s + (Number(x.lockedQty) || 0), 0);
  return { shiftcheckCount, activeShiftcheckQty };
}

function computeIndependentRedboxStats(ward) {
  const liveRedboxQty = state.redboxItems.reduce((s, x) => s + (Number(x.qty) || 0), 0);
  const lockedShiftQty = state.redboxItems
    .filter((x) => x.fromShiftcheck)
    .reduce((s, x) => s + (Number(x.lockedQty) || 0), 0);
  return { liveRedboxQty, lockedShiftQty };
}

function computeIndependentNeedStats(ward, item) {
  const key = wardItemKey(ward, item.code);
  const carry = Number(state.reusableCarryOverMap[key] || 0);
  const ful = Number(state.reusableFulfilledMap[key] || 0);
  return { needQty: Math.max(0, carry - ful) };
}

function getUnsealedWardsFromPrevWorkingDay() {
  const holidaySet = new Set(state.holidays);
  const today = getTodayStr();
  const isWorkday = isCssdWorkingDay(today, holidaySet);
  const prevDay = getPreviousCssdWorkingDay(today, holidaySet);
  const wards = state.depts.length ? state.depts : FALLBACK_DEPTS;
  const unsealed = wards.filter((w) => {
    if (/^(CSSD|CSSD BACKUP|BACKUP)$/i.test(w.trim())) return false;
    return !state.records.some((r) => r.department === w && r.action === "Reclaim" && r.recordDate === prevDay);
  });
  return { isWorkday, prevDay, unsealed };
}

function refreshWorkdayBanner() {
  const el = document.getElementById("workdayBanner");
  if (!el) return;
  const today = getTodayStr();
  const holidaySet = new Set(state.holidays);
  const openToday = isCssdWorkingDay(today, holidaySet);
  const nextDays = getNextCssdWorkingDays(today, holidaySet, 3).join("、");
  const lastSeal = getWardLastSeal(state.dept);
  const sealText = lastSeal
    ? `${lastSeal.action} @ ${lastSeal.date} ${lastSeal.time}`
    : "尚未封箱/Shiftcheck";
  el.innerHTML = `
    <div class="wb-line">${openToday ? "✓ 今日為 CSSD 工作天" : "⏸ 今日非 CSSD 工作天"}（${today}）· 近期：${nextDays || "-"}</div>
    <div class="wb-line">Ward 狀態：<span class="${lastSeal?.action === "Reclaim" ? "wb-sealed" : "wb-alert"}">${sealText}</span></div>
  `;
}

function renderWard5Numbers() {
  refreshWorkdayBanner();
}

function renderHomeScreen() {
  const empEl = document.getElementById("empInput");
  const deptEl = document.getElementById("deptName");
  if (empEl && document.activeElement !== empEl) empEl.value = state.empId || "";
  if (deptEl) deptEl.textContent = state.dept || FALLBACK_DEPTS[0];
  refreshWorkdayBanner();
}

function renderStockScreen() {
  const lbl = document.getElementById("stockDeptLabel");
  const body = document.getElementById("stockBodyContainer");
  if (lbl) lbl.textContent = state.dept;
  if (!body) return;
  const showAll = Boolean(document.getElementById("chkStockShowAll")?.checked);
  const list = state.catalog.filter((it) => showAll || (it.baselineQty ?? 0) > 0);
  body.innerHTML = list.length
    ? list.map((it) => `<div class="admin-card"><div class="admin-card-top"><span>${it.code} · ${it.name}</span><span>Baseline: ${it.baselineQty ?? 0}</span></div></div>`).join("")
    : `<div class="admin-card">尚未載入主檔基準，請按右上角 ↻ 重新同步。</div>`;
}

function openItemReclaimCycleLogModal(code) {
  const list = state.records.filter((r) => r.department === state.dept && r.itemCode === code).slice(0, 30);
  document.getElementById("itemLogModalTitle").textContent = `${state.dept} · ${code} 紀錄`;
  document.getElementById("itemLogModalBody").innerHTML = list.length
    ? list.map((r) => `<div class="log-entry-card"><strong>${r.action}</strong> · ${r.recordDate} ${r.recordTime} × ${r.quantity}（員工 ${r.staffId || "-"}）</div>`).join("")
    : `<div class="log-entry-card">尚無紀錄。</div>`;
  document.getElementById("itemLogModal").classList.add("open");
}

function openBedsideBedsModal(code, ward) {
  const beds = state.bedsideActiveItems.filter((x) => x.code === code);
  document.getElementById("itemLogModalTitle").textContent = `${ward} · ${code} Bedside 床號`;
  document.getElementById("itemLogModalBody").innerHTML = beds.length
    ? beds.map((b) => `<div class="log-entry-card">床號：<strong>${b.bedNo || "未填"}</strong> × ${b.qty}</div>`).join("")
    : `<div class="log-entry-card">目前無 Bedside 床號明細。</div>`;
  document.getElementById("itemLogModal").classList.add("open");
}

async function initApp() {
  const empInput = document.getElementById("empInput");
  if (empInput) {
    empInput.addEventListener("input", (e) => {
      state.empId = e.target.value.trim();
      saveLocalState();
    });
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
  document.getElementById("btnCloseLogModal")?.addEventListener("click", () => {
    document.getElementById("itemLogModal").classList.remove("open");
  });
  document.getElementById("btnGoTakeout")?.addEventListener("click", () => showToast("拿出物品畫面尚待補齊 03-core-screens.js"));
  document.getElementById("btnGoReturn")?.addEventListener("click", () => showToast("歸還物品畫面尚待補齊 03-core-screens.js"));
  document.getElementById("btnGoRequest")?.addEventListener("click", () => showToast("申請消耗品畫面尚待補齊 03-core-screens.js"));

  restoreActiveWorkStateForDept(state.dept);
  renderHomeScreen();
  await fetchAndCacheWardData(state.dept, false);
  await syncFromFormResponsesCsv({ silent: true });
  renderHomeScreen();
}
