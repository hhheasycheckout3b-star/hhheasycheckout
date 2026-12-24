// 合併 01b 與 02 的單一 state 核心（移除重複宣告）
function formatDateYMD(dateObj) {
  return `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, "0")}-${String(dateObj.getDate()).padStart(2, "0")}`;
}
function addDaysYMD(ymdStr, deltaDays) {
  const [y, m, d] = ymdStr.split("-").map(Number);
  return formatDateYMD(new Date(y, m - 1, d + deltaDays));
}
function getTodayStr() { return formatDateYMD(new Date()); }
function getYesterdayStr() { return addDaysYMD(getTodayStr(), -1); }
function getTomorrowStr() { return addDaysYMD(getTodayStr(), 1); }
function getDateTimeParts() {
  const now = new Date();
  return {
    recordDate: formatDateYMD(now),
    recordTime: `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}:${String(now.getSeconds()).padStart(2, "0")}`
  };
}
function isCssdWorkingDay(ymdStr, holidaySet) {
  if (!ymdStr || holidaySet.has(ymdStr)) return false;
  const parts = ymdStr.split("-").map(Number);
  return parts.length === 3 ? new Date(parts[0], parts[1] - 1, parts[2]).getDay() !== 0 : true;
}
function getPreviousCssdWorkingDay(fromYmd, holidaySet) {
  const [y, m, d] = fromYmd.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  for (let i = 1; i <= 14; i++) {
    dt.setDate(dt.getDate() - 1);
    const cand = formatDateYMD(dt);
    if (isCssdWorkingDay(cand, holidaySet)) return cand;
  }
  return getYesterdayStr();
}
function getNextCssdWorkingDays(fromYmd, holidaySet, count = 3) {
  const [y, m, d] = fromYmd.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  const days = [];
  for (let i = 0; i < 14 && days.length < count; i++) {
    const ymd = formatDateYMD(dt);
    if (isCssdWorkingDay(ymd, holidaySet)) days.push(ymd.slice(5));
    dt.setDate(dt.getDate() + 1);
  }
  return days;
}
function readLocalCache(key) {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : null; } catch (_) { return null; }
}
function writeLocalCache(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) {}
}
function wardItemKey(ward, code) { return `${ward}::${code}`; }

const savedAdmin = readLocalCache(CACHE_KEYS.adminState) || {};
const state = {
  opMode: "Takeout",
  empId: localStorage.getItem(CACHE_KEYS.empId) || "123456",
  dept: localStorage.getItem(CACHE_KEYS.wardDept) || "Ward 3B",
  depts: FALLBACK_DEPTS.slice(),
  baselineMatrix: readLocalCache(CACHE_KEYS.baselineMatrix) || {},
  cssdBackupMap: readLocalCache(CACHE_KEYS.cssdBackupMap) || {},
  holidays: readLocalCache(CACHE_KEYS.holidays) || DEFAULT_HOLIDAYS.slice(),
  opRows: [{ uid: 1, code: "", qty: 1, bedNos: [""] }, { uid: 2, code: "", qty: 1, bedNos: [""] }],
  nextUid: 3,
  reqDraftMap: {},
  reqNewRows: [{ uid: 1, code: "", qty: 1 }],
  reqNextUid: 2,
  catalog: readLocalCache(CACHE_KEYS.itemDetails) || [],
  records: readLocalCache(CACHE_KEYS.records) || [],
  redboxPhotos: readLocalCache(CACHE_KEYS.photos) || [],
  lastSealMap: readLocalCache(CACHE_KEYS.lastSealMap) || {},
  reclaimWindowMap: readLocalCache(CACHE_KEYS.reclaimWindowMap) || {},
  currentPhotoDataUrl: "", currentPhotoRef: "", dispatchPhotoDataUrl: "", dispatchPhotoRef: "",
  redboxItems: [], findItems: [], bedsideActiveItems: [],
  adminTapCount: 0, adminTapTimer: null, adminTab: "ward",
  adminSelectedWard: savedAdmin.adminSelectedWard || "Ward 3B",
  adminOnlyNeedOrRequest: savedAdmin.adminOnlyNeedOrRequest !== undefined ? Boolean(savedAdmin.adminOnlyNeedOrRequest) : true,
  reusableCarryOverMap: savedAdmin.reusableCarryOverMap || {},
  reusableFulfilledMap: savedAdmin.reusableFulfilledMap || {},
  requestCarryOverMap: savedAdmin.requestCarryOverMap || {},
  requestFulfilledMap: savedAdmin.requestFulfilledMap || {},
  tkohReturnedMap: savedAdmin.tkohReturnedMap || {},
  tkohShortageCarryMap: savedAdmin.tkohShortageCarryMap || {},
  wardRefilledLogMap: savedAdmin.wardRefilledLogMap || {},
  tkohRefilledLogMap: savedAdmin.tkohRefilledLogMap || {}
};

function saveLocalState() {
  localStorage.setItem(CACHE_KEYS.empId, state.empId);
  localStorage.setItem(CACHE_KEYS.wardDept, state.dept);
  writeLocalCache(CACHE_KEYS.records, state.records.slice(0, 300));
  writeLocalCache(CACHE_KEYS.photos, state.redboxPhotos.slice(0, 20));
  writeLocalCache(CACHE_KEYS.lastSealMap, state.lastSealMap);
  writeLocalCache(CACHE_KEYS.reclaimWindowMap, state.reclaimWindowMap);
  const workMap = readLocalCache(CACHE_KEYS.activeWorkState) || {};
  workMap[state.dept] = { redboxItems: state.redboxItems, findItems: state.findItems, bedsideActiveItems: state.bedsideActiveItems };
  writeLocalCache(CACHE_KEYS.activeWorkState, workMap);
}
function saveAdminState() {
  writeLocalCache(CACHE_KEYS.adminState, {
    adminSelectedWard: state.adminSelectedWard, adminOnlyNeedOrRequest: state.adminOnlyNeedOrRequest,
    reusableCarryOverMap: state.reusableCarryOverMap, reusableFulfilledMap: state.reusableFulfilledMap,
    requestCarryOverMap: state.requestCarryOverMap, requestFulfilledMap: state.requestFulfilledMap,
    tkohReturnedMap: state.tkohReturnedMap, tkohShortageCarryMap: state.tkohShortageCarryMap,
    wardRefilledLogMap: state.wardRefilledLogMap, tkohRefilledLogMap: state.tkohRefilledLogMap
  });
}
function restoreActiveWorkStateForDept(dept = state.dept) {
  const workMap = readLocalCache(CACHE_KEYS.activeWorkState) || {};
  if (workMap[dept]) {
    state.redboxItems = workMap[dept].redboxItems || [];
    state.findItems = workMap[dept].findItems || [];
    state.bedsideActiveItems = workMap[dept].bedsideActiveItems || [];
    return;
  }
  state.redboxItems = []; state.findItems = []; state.bedsideActiveItems = [];
}
function showToast(msg) {
  const el = document.getElementById("toastBanner");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => el.classList.remove("show"), 3200);
}
function navigateTo(screenId) {
  document.querySelectorAll(".screen").forEach((el) => el.classList.remove("active"));
  const target = document.getElementById(screenId);
  if (target) target.classList.add("active");
  if (screenId === "screen-home") renderHomeScreen();
  if (screenId === "screen-confirm") renderConfirmScreen();
  if (screenId === "screen-redbox" && typeof renderRedBoxScreen === "function") renderRedBoxScreen();
  if (screenId === "screen-admin" && typeof renderAdminScreen === "function") renderAdminScreen();
  if (screenId === "screen-stock") renderStockScreen();
}
function refreshWorkdayBanner() {
  const el = document.getElementById("workdayBanner");
  if (!el) return;
  const today = getTodayStr();
  const hSet = new Set(state.holidays);
  const openToday = isCssdWorkingDay(today, hSet);
  const nextDays = getNextCssdWorkingDays(today, hSet, 3).join("、");
  const lastSeal = state.lastSealMap[state.dept] || null;
  const sealText = lastSeal ? `${lastSeal.action} @ ${lastSeal.date} ${lastSeal.time}` : "尚未封箱/Shiftcheck";
  el.innerHTML = `<div class="wb-line">${openToday ? "✓ 今日為 CSSD 工作天" : "⏸ 今日非 CSSD 工作天"}（${today}）· 近期：${nextDays || "-"}</div><div class="wb-line">Ward 狀態：<span class="${lastSeal?.action === "Reclaim" ? "wb-sealed" : "wb-alert"}">${sealText}</span></div>`;
}
function renderWard5Numbers() { refreshWorkdayBanner(); }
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
function getCurrentReclaimWindowInfo(nowDate = new Date(), holidaySet = new Set(state.holidays)) {
  const todayStr = formatDateYMD(nowDate), tomorrowStr = addDaysYMD(todayStr, 1), hour = nowDate.getHours();
  if (hour >= 19) return { inEffectiveTimeWindow: isCssdWorkingDay(tomorrowStr, holidaySet), windowKey: `SHIFT_TO_${tomorrowStr}`, reason: "" };
  if (hour < 9) return { inEffectiveTimeWindow: isCssdWorkingDay(todayStr, holidaySet), windowKey: `SHIFT_TO_${todayStr}`, reason: "" };
  return { inEffectiveTimeWindow: false, windowKey: "", reason: "09:00–19:00 非封箱時段" };
}
function getWardBaseline(ward, code) {
  const m = state.baselineMatrix && state.baselineMatrix[ward];
  if (m && Object.prototype.hasOwnProperty.call(m, code)) return Number(m[code]) || 0;
  const item = state.catalog.find((c) => c.code === code);
  return ward === state.dept ? Number(item?.baselineQty ?? 0) : 0;
}
function getCssdBackupBaseline(code) {
  const norm = String(code || "").trim().toUpperCase();
  return Number(state.cssdBackupMap?.[norm] ?? state.cssdBackupMap?.[code] ?? 0) || 0;
}
function getCssdBackupCurrentStock(code) {
  const norm = String(code || "").trim().toUpperCase();
  const base = getCssdBackupBaseline(norm);
  let refilled = 0;
  Object.entries(state.wardRefilledLogMap || {}).forEach(([k, v]) => {
    if (k.endsWith(`::${norm}`) || k.endsWith(`::${code}`)) refilled += Number(v?.refilledQty || 0);
  });
  const tkohReturned = Number((state.tkohRefilledLogMap[norm] || state.tkohRefilledLogMap[code])?.returnedQty || 0);
  return Math.max(0, base - refilled + tkohReturned);
}
function getMaxAllowedRefillForWardItem(ward, code) {
  return getCssdBackupCurrentStock(code);
}
function getReturnableStats(code, bedNoFilter = null) {
  const bedsideQty = state.bedsideActiveItems
    .filter((x) => x.code === code && (bedNoFilter === null || (x.bedNo || "").trim() === String(bedNoFilter).trim()))
    .reduce((s, x) => s + (Number(x.qty) || 0), 0);
  const findQty = bedNoFilter === null ? state.findItems.filter((x) => x.code === code).reduce((s, x) => s + (Number(x.qty) || 0), 0) : 0;
  return { takenQty: bedsideQty + findQty, returnedQty: 0, inRedboxQty: 0, maxReturnable: bedsideQty + findQty };
}
function getBedsideReturnableEntries(code) {
  return state.bedsideActiveItems.filter((b) => b.code === code && b.qty > 0).map((b) => ({ bedNo: b.bedNo || "", takenQty: b.qty, maxReturnable: b.qty }));
}
function getAvailableStockForTakeout(code, excludeRowUid = null) {
  if (SPECIAL_TKOH_REQUEST_CODES.has(code)) return 999;
  const item = state.catalog.find((c) => c.code === code);
  const baseQty = Math.max(0, Number(item?.baselineQty ?? 0));
  const used = state.bedsideActiveItems.filter((x) => x.code === code).reduce((s, x) => s + x.qty, 0)
    + state.redboxItems.filter((x) => x.code === code).reduce((s, x) => s + x.qty, 0)
    + state.findItems.filter((x) => x.code === code).reduce((s, x) => s + x.qty, 0);
  const other = state.opRows.filter((r) => r.code === code && r.uid !== excludeRowUid).reduce((s, r) => s + (Number(r.qty) || 0), 0);
  return Math.max(0, baseQty - used - other);
}
function getItemMaxAllowedQty(code, lockedBedNo = null, excludeRowUid = null) {
  if (!code) return 9999;
  return state.opMode === "Return" ? getReturnableStats(code, lockedBedNo).maxReturnable : getAvailableStockForTakeout(code, excludeRowUid);
}
function syncBedNosArray(row) {
  const len = Math.max(0, Number(row.qty) || 0);
  if (!Array.isArray(row.bedNos)) row.bedNos = [];
  while (row.bedNos.length < len) row.bedNos.push("");
  row.bedNos.length = len;
}
function computeIndependentShiftcheckStats(ward = state.dept) {
  const recs = state.records.filter((r) => r.department === ward && r.action === "Shiftcheck");
  return { shiftcheckCount: recs.length, activeShiftcheckQty: state.redboxItems.filter((x) => x.fromShiftcheck).reduce((s, x) => s + (Number(x.lockedQty) || 0), 0) };
}
function computeIndependentRedboxStats(ward = state.dept) {
  return { liveRedboxQty: state.redboxItems.reduce((s, x) => s + (Number(x.qty) || 0), 0), lockedShiftQty: state.redboxItems.filter((x) => x.fromShiftcheck).reduce((s, x) => s + (Number(x.lockedQty) || 0), 0) };
}
function computeIndependentNeedStats(ward, item) {
  const key = wardItemKey(ward, item.code);
  return { needQty: Math.max(0, Number(state.reusableCarryOverMap[key] || 0) - Number(state.reusableFulfilledMap[key] || 0)) };
}
function getYesterdayRequestQty(ward, code) {
  const y = getYesterdayStr();
  return state.records.filter((r) => r.action === "Request" && r.department === ward && r.itemCode === code && r.recordDate === y).reduce((s, r) => s + (Number(r.quantity) || 0), 0);
}
function getYesterdayWardRefilledMap() {
  const y = getYesterdayStr(), map = {};
  state.records.filter((r) => r.action === "Admin_Ward_Supply" && r.recordDate === y && r.itemCode).forEach((r) => {
    map[r.itemCode] = (map[r.itemCode] || 0) + (Number(r.fulfilledQty ?? r.quantity ?? 0) || 0);
  });
  return map;
}
function hasReclaimRecordForWard(ward, dates = null) {
  return state.records.some((r) => r.department === ward && r.action === "Reclaim" && (!dates || dates.includes(r.recordDate)));
}
function getWardRedboxQty(ward, code) {
  if (ward === state.dept) return state.redboxItems.filter((x) => x.code === code).reduce((s, x) => s + (Number(x.qty) || 0), 0);
  return 0;
}
function getWardBedsideQty(ward, code) {
  return ward === state.dept ? state.bedsideActiveItems.filter((x) => x.code === code).reduce((s, x) => s + (Number(x.qty) || 0), 0) : 0;
}
function getUnsealedWardsFromPrevWorkingDay() {
  const hSet = new Set(state.holidays), today = getTodayStr(), prevDay = getPreviousCssdWorkingDay(today, hSet);
  const wards = (state.depts.length ? state.depts : FALLBACK_DEPTS).filter((w) => !/^(CSSD|CSSD BACKUP|BACKUP)$/i.test(w.trim()));
  return { isWorkday: isCssdWorkingDay(today, hSet), prevDay, unsealed: wards.filter((w) => !state.records.some((r) => r.department === w && r.action === "Reclaim" && r.recordDate === prevDay)) };
}
function isRowNeedOrRequest(r) { return Number(r.need_qty || 0) > 0; }
async function postToGoogleForm(formKey, payloadObj) {
  const cfg = FORMS_CONFIG[formKey];
  if (!cfg || !cfg.formUrl) return;
  const params = new URLSearchParams();
  Object.entries(cfg.entries).forEach(([k, id]) => { if (payloadObj[k] !== undefined && payloadObj[k] !== null) params.append(id, String(payloadObj[k])); });
  await fetch(cfg.formUrl, { method: "POST", mode: "no-cors", headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" }, body: params.toString() });
}
function compressImageFile(file) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, 720 / img.width);
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.65));
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });
}
