
function formatDateYMD(dateObj) {
  return `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, "0")}-${String(dateObj.getDate()).padStart(2, "0")}`;
}

function addDaysYMD(ymdStr, deltaDays) {
  const parts = ymdStr.split("-").map(Number);
  const dt = new Date(parts[0], parts[1] - 1, parts[2] + deltaDays);
  return formatDateYMD(dt);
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
  if (parts.length === 3) {
    const dt = new Date(parts[0], parts[1] - 1, parts[2]);
    if (dt.getDay() === 0) return false;
  }
  return true;
}

function getPreviousCssdWorkingDay(fromYmd, holidaySet) {
  const parts = fromYmd.split("-").map(Number);
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  for (let i = 1; i <= 14; i++) {
    d.setDate(d.getDate() - 1);
    const candidate = formatDateYMD(d);
    if (isCssdWorkingDay(candidate, holidaySet)) return candidate;
  }
  return getYesterdayStr();
}

function getNextCssdWorkingDays(fromYmd, holidaySet, count = 3) {
  const parts = fromYmd.split("-").map(Number);
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  const days = [];
  for (let i = 0; i < 14 && days.length < count; i++) {
    const ymd = formatDateYMD(d);
    if (isCssdWorkingDay(ymd, holidaySet)) {
      days.push(ymd.slice(5));
    }
    d.setDate(d.getDate() + 1);
  }
  return days;
}

function parseCsvRows(csvText) {
  const rows = [];
  let row = [], cell = "", inQuotes = false;
  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i], next = csvText[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') { cell += '"'; i++; }
      else if (ch === '"') { inQuotes = false; }
      else { cell += ch; }
    } else {
      if (ch === '"') { inQuotes = true; }
      else if (ch === ",") { row.push(cell.trim()); cell = ""; }
      else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && next === "\n") i++;
        row.push(cell.trim());
        if (row.some((c) => c !== "")) rows.push(row);
        row = []; cell = "";
      } else { cell += ch; }
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    if (row.some((c) => c !== "")) rows.push(row);
  }
  return rows;
}

function parseSheetRowsFlexible(rawText) {
  const trimmed = String(rawText || "").trim();
  if (trimmed.startsWith("<") || /<table[\s>]/i.test(trimmed)) {
    try {
      const doc = new DOMParser().parseFromString(trimmed, "text/html");
      const trList = Array.from(doc.querySelectorAll("table tr"));
      if (trList.length) {
        return trList
          .map((tr) => Array.from(tr.querySelectorAll("th,td")).map((cell) => (cell.textContent || "").trim()))
          .filter((r) => r.some((c) => c !== ""));
      }
    } catch (_) {}
  }
  return parseCsvRows(trimmed);
}

function parseItemDetailsCsv(csvText) {
  const rows = parseCsvRows(csvText);
  if (!rows.length) return [];
  const header = rows[0].map((h) => h.toLowerCase());
  const idxCode = header.findIndex((h) => h.includes("編號") || h.includes("code"));
  const idxBarcode = header.findIndex((h) => h.includes("條碼") || h.includes("barcode"));
  const idxReusable = header.findIndex((h) => h.includes("reusable"));
  const idxName = header.findIndex((h) => h.includes("全名") || h.includes("name"));
  const idxBedside = header.findIndex((h) => h.includes("bedside"));
  const idxLocal = header.findIndex((h) => h.includes("local"));
  const idxRequest = header.findIndex((h) => h.includes("request"));

  const startRow = idxCode >= 0 ? 1 : 0;
  const list = [];
  for (let i = startRow; i < rows.length; i++) {
    const r = rows[i];
    const code = (r[idxCode >= 0 ? idxCode : 0] || "").trim();
    if (!code) continue;
    const isYes = (val) => ["YES", "TRUE", "Y", "1"].includes(String(val || "").trim().toUpperCase());
    const reusable = isYes(r[idxReusable >= 0 ? idxReusable : 2]);
    list.push({
      code,
      barcode: idxBarcode >= 0 ? (r[idxBarcode] || "") : "",
      name: (r[idxName >= 0 ? idxName : 3] || code).trim(),
      type: reusable ? "Reusable" : "Consumable",
      reusable,
      bedside: isYes(r[idxBedside >= 0 ? idxBedside : 4]),
      localHhh: isYes(r[idxLocal >= 0 ? idxLocal : 5]),
      byRequest: isYes(r[idxRequest >= 0 ? idxRequest : 6]),
      baselineQty: 0,
      shelfQty: 0
    });
  }
  return list;
}

function parseBaselineCsv(csvText) {
  const rows = parseCsvRows(csvText);
  let wardHeaderRowIdx = -1, wardColMap = {};
  const wardOrder = [];

  for (let r = 0; r < Math.min(rows.length, 10); r++) {
    const found = {};
    let count = 0;
    for (let c = 1; c < rows[r].length; c++) {
      const val = (rows[r][c] || "").trim();
      if (/^(1A|1B|1C|2A|2B|2F|3B|3C|3E|3H|3L|4D|5L|5H|6H|6L|7H|CSSD|CDU|CGAT|GDH|SOPD|POD)$/i.test(val)) {
        const label = /^\d/.test(val) ? `Ward ${val.toUpperCase()}` : val.toUpperCase();
        found[label] = c;
        count++;
      }
    }
    if (count >= 3) {
      wardHeaderRowIdx = r;
      wardColMap = found;
      Object.keys(found).forEach((k) => wardOrder.push(k));
      break;
    }
  }

  const matrix = {};
  wardOrder.forEach((w) => { matrix[w] = {}; });
  const startRow = wardHeaderRowIdx >= 0 ? wardHeaderRowIdx + 1 : 0;
  for (let r = startRow; r < rows.length; r++) {
    const code = (rows[r][0] || "").trim();
    if (!code || code.toUpperCase() === "NA" || code.toUpperCase() === "N/A" || code === "QR CODE number") continue;
    wardOrder.forEach((dept) => {
      const colIdx = wardColMap[dept];
      const num = Number((rows[r][colIdx] || "").trim() || 0);
      matrix[dept][code] = Number.isFinite(num) ? num : 0;
    });
  }
  return { depts: wardOrder.length ? wardOrder : FALLBACK_DEPTS, matrix };
}

function parseHolidayCsv(csvText) {
  const rows = parseSheetRowsFlexible(csvText);
  const dates = [];
  rows.forEach((r) => {
    const joined = r.join(" ");
    const m = joined.match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (m) dates.push(`${m[1]}-${String(m[2]).padStart(2, "0")}-${String(m[3]).padStart(2, "0")}`);
  });
  return dates;
}

function parseCssdBackupCsv(csvText) {
  const rows = parseSheetRowsFlexible(csvText);
  const map = {};
  rows.forEach((r) => {
    let code = (r[0] || "").trim();
    let qtyIdx = 1;
    if (/^\d+$/.test(code) && r.length >= 3 && /^[A-Z]{1,3}\d{1,3}$/i.test((r[1] || "").trim())) {
      code = (r[1] || "").trim();
      qtyIdx = 2;
    }
    code = code.toUpperCase();
    if (!code || code.toLowerCase().includes("qr code") || code === "NA" || code === "N/A") return;
    const rawQty = String(r[qtyIdx] ?? r[1] ?? "").replace(/,/g, "").trim();
    const qty = Number(rawQty);
    if (rawQty !== "" && Number.isFinite(qty)) map[code] = qty;
  });
  return map;
}

function applyBaselineToCatalog(items, dept, matrix) {
  const deptMap = (matrix && matrix[dept]) || {};
  return items.map((it) => {
    const bQty = Object.prototype.hasOwnProperty.call(deptMap, it.code) ? Number(deptMap[it.code]) : 0;
    return { ...it, baselineQty: bQty, shelfQty: bQty };
  });
}

function readLocalCache(key) {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : null; } catch (_) { return null; }
}

function writeLocalCache(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) {}
}

const savedAdmin = readLocalCache(CACHE_KEYS.adminState) || {};

const state = {
  opMode: "Takeout",
  empId: localStorage.getItem(CACHE_KEYS.empId) || "123456",
  dept: localStorage.getItem(CACHE_KEYS.wardDept) || "Ward 3B",
  depts: FALLBACK_DEPTS.slice(),
  baselineMatrix: readLocalCache(CACHE_KEYS.baselineMatrix) || {},
  cssdBackupMap: readLocalCache(CACHE_KEYS.cssdBackupMap) || {},
  holidays: readLocalCache(CACHE_KEYS.holidays) || DEFAULT_HOLIDAYS.slice(),
  opRows: [
    { uid: 1, code: "", qty: 1, bedNos: [""] },
    { uid: 2, code: "", qty: 1, bedNos: [""] }
  ],
  nextUid: 3,
  reqDraftMap: {},
  reqNewRows: [{ uid: 1, code: "", qty: 1 }],
  reqNextUid: 2,
  catalog: readLocalCache(CACHE_KEYS.itemDetails) || [],
  records: readLocalCache(CACHE_KEYS.records) || [],
  redboxPhotos: readLocalCache(CACHE_KEYS.photos) || [],
  lastSealMap: readLocalCache(CACHE_KEYS.lastSealMap) || {},
  reclaimWindowMap: readLocalCache(CACHE_KEYS.reclaimWindowMap) || {},
  currentPhotoDataUrl: "",
  currentPhotoRef: "",
  dispatchPhotoDataUrl: "",
  dispatchPhotoRef: "",
  redboxItems: [],
  findItems: [],
  bedsideActiveItems: [],
  adminTapCount: 0,
  adminTapTimer: null,
  adminTab: "ward",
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

function wardItemKey(ward, code) { return `${ward}::${code}`; }

function saveLocalState() {
  localStorage.setItem(CACHE_KEYS.empId, state.empId);
  localStorage.setItem(CACHE_KEYS.wardDept, state.dept);
  writeLocalCache(CACHE_KEYS.records, state.records.slice(0, 300));
  writeLocalCache(CACHE_KEYS.photos, state.redboxPhotos.slice(0, 20));
  writeLocalCache(CACHE_KEYS.lastSealMap, state.lastSealMap);
  writeLocalCache(CACHE_KEYS.reclaimWindowMap, state.reclaimWindowMap);
  const workMap = readLocalCache(CACHE_KEYS.activeWorkState) || {};
  workMap[state.dept] = {
    redboxItems: state.redboxItems,
    findItems: state.findItems,
    bedsideActiveItems: state.bedsideActiveItems
  };
  writeLocalCache(CACHE_KEYS.activeWorkState, workMap);
}

function saveAdminState() {
  writeLocalCache(CACHE_KEYS.adminState, {
    adminSelectedWard: state.adminSelectedWard,
    adminOnlyNeedOrRequest: state.adminOnlyNeedOrRequest,
    reusableCarryOverMap: state.reusableCarryOverMap,
    reusableFulfilledMap: state.reusableFulfilledMap,
    requestCarryOverMap: state.requestCarryOverMap,
    requestFulfilledMap: state.requestFulfilledMap,
    tkohReturnedMap: state.tkohReturnedMap,
    tkohShortageCarryMap: state.tkohShortageCarryMap,
    wardRefilledLogMap: state.wardRefilledLogMap,
    tkohRefilledLogMap: state.tkohRefilledLogMap
  });
}

function restoreActiveWorkStateForDept(dept = state.dept) {
  const workMap = readLocalCache(CACHE_KEYS.activeWorkState) || {};
  if (workMap[dept] && (Array.isArray(workMap[dept].redboxItems) || Array.isArray(workMap[dept].findItems) || Array.isArray(workMap[dept].bedsideActiveItems))) {
    state.redboxItems = workMap[dept].redboxItems || [];
    state.findItems = workMap[dept].findItems || [];
    state.bedsideActiveItems = workMap[dept].bedsideActiveItems || [];
    return;
  }
  state.redboxItems = [];
  state.findItems = [];
  state.bedsideActiveItems = [];
  const wardRecs = state.records.filter((r) => r.department === dept);
  const lastReclaimIdx = wardRecs.findIndex((r) => r.action === "Reclaim");
  const cycleRecs = (lastReclaimIdx >= 0 ? wardRecs.slice(0, lastReclaimIdx) : wardRecs).slice().reverse();
  cycleRecs.forEach((r) => {
    const item = state.catalog.find((c) => c.code === r.itemCode);
    if (!item || !item.reusable) return;
    const q = Number(r.quantity) || 0;
    const bNo = (r.bedNo || "").trim();
    if (r.action === "Bedside") {
      for (let i = 0; i < q; i++) {
        state.bedsideActiveItems.push({
          id: "BS-REST-" + Date.now() + "-" + Math.random().toString(36).slice(2, 5),
          code: r.itemCode,
          name: item.name,
          qty: 1,
          bedNo: bNo
        });
      }
    } else if (r.action === "Takeout") {
      const ex = state.findItems.find((f) => f.code === r.itemCode);
      if (ex) ex.qty += q;
      else state.findItems.push({ id: "RB-REST-" + Math.random().toString(36).slice(2, 5), code: r.itemCode, name: item.name, qty: q });
    } else if (r.action === "Return") {
      let rem = q;
      for (let i = state.bedsideActiveItems.length - 1; i >= 0 && rem > 0; i--) {
        if (state.bedsideActiveItems[i].code === r.itemCode && (!bNo || (state.bedsideActiveItems[i].bedNo || "").trim() === bNo)) {
          const take = Math.min(rem, state.bedsideActiveItems[i].qty);
          state.bedsideActiveItems[i].qty -= take;
          rem -= take;
          if (state.bedsideActiveItems[i].qty <= 0) state.bedsideActiveItems.splice(i, 1);
        }
      }
      for (let i = state.findItems.length - 1; i >= 0 && rem > 0; i--) {
        if (state.findItems[i].code === r.itemCode) {
          const take = Math.min(rem, state.findItems[i].qty);
          state.findItems[i].qty -= take;
          rem -= take;
          if (state.findItems[i].qty <= 0) state.findItems.splice(i, 1);
        }
      }
    }
  });
}

function showToast(msg) {
  const el = document.getElementById("toastBanner");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => el.classList.remove("show"), 3200);
}

function getCurrentReclaimWindowInfo(nowDate = new Date(), holidaySet = new Set(state.holidays)) {
  const todayStr = formatDateYMD(nowDate);
  const yesterdayStr = addDaysYMD(todayStr, -1);
  const tomorrowStr = addDaysYMD(todayStr, 1);
  const hour = nowDate.getHours();

  if (hour >= 19) {
    const nextDayOpen = isCssdWorkingDay(tomorrowStr, holidaySet);
    return {
      inEffectiveTimeWindow: nextDayOpen,
      nextDayOpen,
      windowKey: `SHIFT_TO_${tomorrowStr}`,
      windowLabel: `${todayStr} 19:00 → ${tomorrowStr} 08:00`,
      reason: nextDayOpen ? "" : `明天 (${tomorrowStr}) 為假期/非 CSSD 工作天`
    };
  }

  if (hour < 9) {
    const todayOpen = isCssdWorkingDay(todayStr, holidaySet);
    return {
      inEffectiveTimeWindow: todayOpen,
      nextDayOpen: todayOpen,
      windowKey: `SHIFT_TO_${todayStr}`,
      windowLabel: `${yesterdayStr} 19:00 → ${todayStr} 09:00`,
      reason: todayOpen ? "" : `今日 (${todayStr}) 為假期/非 CSSD 工作天`
    };
  }

  const nextDayOpen = isCssdWorkingDay(tomorrowStr, holidaySet);
  return {
    inEffectiveTimeWindow: false,
    nextDayOpen,
    windowKey: "",
    windowLabel: `${todayStr} ${String(hour).padStart(2, "0")}:${String(nowDate.getMinutes()).padStart(2, "0")}`,
    reason: "09:00–19:00 非封箱時段，按 Reclaim 當作 Shiftcheck"
  };
}

function getAutoReclaimFallbackInfo(nowDate = new Date(), holidaySet = new Set(state.holidays)) {
  const todayStr = formatDateYMD(nowDate);
  const prevWorkday = getPreviousCssdWorkingDay(todayStr, holidaySet);
  const winInfo = getCurrentReclaimWindowInfo(nowDate, holidaySet);
  return {
    todayStr,
    prevWorkday,
    windowKey: winInfo.windowKey || `AUTO_FALLBACK_${prevWorkday}`,
    inEffectiveTimeWindow: winInfo.inEffectiveTimeWindow
  };
}

function getWardLastSeal(ward = state.dept) {
  return state.lastSealMap[ward] || null;
}

function hasActiveReclaimForWard(ward = state.dept, nowDate = new Date()) {
  const holidaySet = new Set(state.holidays);
  const winInfo = getCurrentReclaimWindowInfo(nowDate, holidaySet);
  const lastInfo = getWardLastSeal(ward);
  if (!lastInfo || lastInfo.action !== "Reclaim") return false;
  if (lastInfo.isAutoFallback) return true;
  if (winInfo.inEffectiveTimeWindow) {
    return lastInfo.windowKey === winInfo.windowKey;
  }
  return lastInfo.date === formatDateYMD(nowDate);
}

function getUnsealedWardsFromPrevWorkingDay() {
  const holidaySet = new Set(state.holidays);
  const today = getTodayStr();
  if (!isCssdWorkingDay(today, holidaySet)) return { isWorkday: false, prevDay: "", unsealed: [] };
  const prevDay = getPreviousCssdWorkingDay(today, holidaySet);
  const wards = state.depts.length ? state.depts : FALLBACK_DEPTS;
  const unsealed = [];

  wards.forEach((w) => {
    const hadActivity = state.records.some(
      (r) => r.department === w && r.recordDate === prevDay && ["Takeout", "Bedside", "Shiftcheck"].includes(r.action)
    );
    const sealed = state.records.some(
      (r) => r.department === w && r.recordDate === prevDay && r.action === "Reclaim"
    );
    if (hadActivity && !sealed) unsealed.push(w);
  });
  return { isWorkday: true, prevDay, unsealed };
}

function getOverdueReusableSummary(ward = state.dept, hoursThreshold = 6) {
  const nowMs = Date.now();
  const thresholdMs = hoursThreshold * 3600 * 1000;
  const today = getTodayStr();
  const activeOut = {};

  const ordered = state.records
    .filter((r) => r.department === ward && r.recordDate === today && ["Takeout", "Bedside", "Return", "Reclaim"].includes(r.action))
    .slice()
    .reverse();

  ordered.forEach((r) => {
    const it = state.catalog.find((c) => c.code === r.itemCode);
    if (!it || !it.reusable) return;
    const tsStr = `${r.recordDate}T${r.recordTime || "00:00:00"}`;
    const tsMs = new Date(tsStr).getTime();
    const q = Number(r.quantity) || 0;
    if (r.action === "Takeout" || r.action === "Bedside") {
      if (!activeOut[r.itemCode]) activeOut[r.itemCode] = [];
      for (let i = 0; i < q; i++) activeOut[r.itemCode].push(Number.isFinite(tsMs) ? tsMs : nowMs);
    } else if (r.action === "Return") {
      if (activeOut[r.itemCode]) activeOut[r.itemCode].splice(0, q);
    } else if (r.action === "Reclaim") {
      activeOut[r.itemCode] = [];
    }
  });

  const overdue = [];
  Object.entries(activeOut).forEach(([code, arr]) => {
    const cnt = arr.filter((t) => (nowMs - t) >= thresholdMs).length;
    if (cnt > 0) overdue.push(`${code}×${cnt}`);
  });
  return overdue;
}

function getCssdBackupBaseline(code) {
  const normCode = String(code || "").trim().toUpperCase();
  if (state.cssdBackupMap) {
    if (Object.prototype.hasOwnProperty.call(state.cssdBackupMap, normCode)) {
      return Number(state.cssdBackupMap[normCode]) || 0;
    }
    if (Object.prototype.hasOwnProperty.call(state.cssdBackupMap, code)) {
      return Number(state.cssdBackupMap[code]) || 0;
    }
  }
  if (state.baselineMatrix) {
    const cssdKey = Object.keys(state.baselineMatrix).find((k) => /^(CSSD|CSSD BACKUP|BACKUP)$/i.test(k.trim()));
    if (cssdKey && Object.prototype.hasOwnProperty.call(state.baselineMatrix[cssdKey], code)) {
      return Number(state.baselineMatrix[cssdKey][code]) || 0;
    }
  }
  return 0;
}

function getCssdBackupCurrentStock(code) {
  const normCode = String(code || "").trim().toUpperCase();
  const base = getCssdBackupBaseline(normCode);
  let totalRefilledToWards = 0;
  const wards = state.depts.length ? state.depts : FALLBACK_DEPTS;
  wards.forEach((w) => {
    if (/^(CSSD|CSSD BACKUP|BACKUP)$/i.test(w.trim())) return;
    const key = wardItemKey(w, code);
    const normKey = wardItemKey(w, normCode);
    const logEntry = state.wardRefilledLogMap[key] || state.wardRefilledLogMap[normKey] || null;
    if (logEntry && Number(logEntry.refilledQty) > 0) {
      totalRefilledToWards += Number(logEntry.refilledQty) || 0;
    }
  });
  const tkohLog = state.tkohRefilledLogMap[code] || state.tkohRefilledLogMap[normCode] || null;
  const tkohReturned = tkohLog ? (Number(tkohLog.returnedQty) || 0) : 0;
  return Math.max(0, base - totalRefilledToWards + tkohReturned);
}

function getMaxAllowedRefillForWardItem(ward, code) {
  const normCode = String(code || "").trim().toUpperCase();
  const base = getCssdBackupBaseline(normCode);
  const tkohLog = state.tkohRefilledLogMap[code] || state.tkohRefilledLogMap[normCode] || null;
  const tkohReturned = tkohLog ? (Number(tkohLog.returnedQty) || 0) : 0;
  let otherRefilled = 0;
  const wards = state.depts.length ? state.depts : FALLBACK_DEPTS;
  const targetKey = wardItemKey(ward, code);
  const targetNormKey = wardItemKey(ward, normCode);
  wards.forEach((w) => {
    if (/^(CSSD|CSSD BACKUP|BACKUP)$/i.test(w.trim())) return;
    const k1 = wardItemKey(w, code);
    const k2 = wardItemKey(w, normCode);
    if (k1 === targetKey || k2 === targetKey || k1 === targetNormKey || k2 === targetNormKey) return;
    const lg = state.wardRefilledLogMap[k1] || state.wardRefilledLogMap[k2] || null;
    if (lg && Number(lg.refilledQty) > 0) otherRefilled += Number(lg.refilledQty) || 0;
  });
  return Math.max(0, base + tkohReturned - otherRefilled);
}

function computeWard5Numbers(ward = state.dept) {
  const m = state.baselineMatrix && state.baselineMatrix[ward];
  let baselineTotal = 0;
  let unfulfilledTotal = 0;

  state.catalog.forEach((it) => {
    const b = m && Object.prototype.hasOwnProperty.call(m, it.code)
      ? Number(m[it.code]) || 0
      : (ward === state.dept ? Number(it.baselineQty || 0) : 0);
    baselineTotal += b;

    const key = `${ward}::${it.code}`;
    const carry = it.reusable
      ? Number(state.reusableCarryOverMap[key] || 0)
      : Number(state.requestCarryOverMap[key] || 0);
    const ful = it.reusable
      ? Number(state.reusableFulfilledMap[key] || 0)
      : Number(state.requestFulfilledMap[key] || 0);
    unfulfilledTotal += Math.max(0, carry - ful);
  });

  const bedsideQty = ward === state.dept
    ? state.bedsideActiveItems.reduce((s, x) => s + (Number(x.qty) || 0), 0)
    : 0;

  const redboxQty = ward === state.dept
    ? state.redboxItems.reduce((s, x) => s + (Number(x.qty) || 0), 0)
    : state.records.filter((r) => r.department === ward && r.action === "Reclaim").reduce((s, r) => s + (Number(r.redboxQty ?? r.quantity) || 0), 0);

  const unplacedQty = ward === state.dept
    ? state.findItems.reduce((s, x) => s + (Number(x.qty) || 0), 0)
    : 0;

  const stockQty = Math.max(0, baselineTotal - bedsideQty - redboxQty - unplacedQty - unfulfilledTotal);

  return {
    baseline: baselineTotal,
    stock: stockQty,
    bedside: bedsideQty,
    redbox: redboxQty,
    unfulfilled: unfulfilledTotal
  };
}

function renderWard5Numbers() {}

function getReturnableStats(code, bedNoFilter = null) {
  const matchBed = (r) => {
    if (bedNoFilter === null || bedNoFilter === undefined) return true;
    return (r.bedNo || "").trim() === String(bedNoFilter).trim();
  };

  const unplacedFindQty = (bedNoFilter === null || bedNoFilter === undefined)
    ? state.findItems.filter((x) => x.code === code).reduce((s, x) => s + (Number(x.qty) || 0), 0)
    : 0;
  const bedsideQty = state.bedsideActiveItems
    .filter((x) => x.code === code && (bedNoFilter === null || bedNoFilter === undefined || (x.bedNo || "").trim() === String(bedNoFilter).trim()))
    .reduce((s, x) => s + (Number(x.qty) || 0), 0);

  const activeUseQty = unplacedFindQty + bedsideQty;

  const deptRecs = state.records.filter((r) => r.department === state.dept);
  const lastReclaimIdx = deptRecs.findIndex((r) => r.action === "Reclaim");
  const cycleRecs = lastReclaimIdx >= 0 ? deptRecs.slice(0, lastReclaimIdx) : deptRecs;

  const takenQty = cycleRecs
    .filter((r) => r.itemCode === code && (r.action === "Takeout" || r.action === "Bedside") && matchBed(r))
    .reduce((sum, r) => sum + (Number(r.quantity) || 0), 0);

  const returnedQty = cycleRecs
    .filter((r) => r.itemCode === code && r.action === "Return" && matchBed(r))
    .reduce((sum, r) => sum + (Number(r.quantity) || 0), 0);

  const inRedboxQty = state.redboxItems
    .filter((r) => {
      if (r.code !== code) return false;
      if (bedNoFilter === null || bedNoFilter === undefined) return true;
      if (!Array.isArray(r.bedNos) || !r.bedNos.length) return false;
      return r.bedNos.some((b) => (b || "").trim() === String(bedNoFilter).trim());
    })
    .reduce((sum, r) => {
      if (bedNoFilter === null || bedNoFilter === undefined) return sum + (Number(r.qty) || 0);
      return sum + r.bedNos.filter((b) => (b || "").trim() === String(bedNoFilter).trim()).length;
    }, 0);

  const maxReturnable = Math.max(0, activeUseQty);
  return { takenQty: Math.max(takenQty, activeUseQty), returnedQty, inRedboxQty, maxReturnable };
}

function getBedsideReturnableEntries(code) {
  const activeBedMap = {};
  state.bedsideActiveItems.forEach((b) => {
    if (b.code === code) {
      const bKey = (b.bedNo || "").trim();
      activeBedMap[bKey] = (activeBedMap[bKey] || 0) + (Number(b.qty) || 0);
    }
  });

  state.redboxItems.forEach((rb) => {
    if (rb.code === code && Array.isArray(rb.bedNos)) {
      rb.bedNos.forEach((bn) => {
        const bKey = (bn || "").trim();
        if (activeBedMap[bKey] !== undefined) {
          activeBedMap[bKey] = Math.max(0, activeBedMap[bKey] - 1);
        }
      });
    }
  });

  const recs = state.records
    .filter((r) => r.itemCode === code && r.department === state.dept && r.action === "Bedside")
    .slice()
    .reverse();

  const entries = [];
  recs.forEach((r, i) => {
    const bNo = (r.bedNo || "").trim();
    const st = getReturnableStats(code, bNo);
    const availInBed = activeBedMap[bNo] !== undefined ? activeBedMap[bNo] : 0;
    const maxForThis = Math.min(availInBed, st.maxReturnable);
    if (maxForThis > 0) {
      activeBedMap[bNo] = Math.max(0, activeBedMap[bNo] - maxForThis);
      entries.push({
        bedNo: bNo,
        takenQty: Number(r.quantity) || maxForThis,
        recordTime: r.recordTime || "",
        maxReturnable: maxForThis,
        idx: i
      });
    }
  });

  Object.entries(activeBedMap).forEach(([bNo, remQty]) => {
    if (remQty > 0 && !entries.some((e) => e.bedNo === bNo)) {
      entries.push({
        bedNo: bNo,
        takenQty: remQty,
        recordTime: "",
        maxReturnable: remQty
      });
    }
  });

  return entries;
}

function getAvailableStockForTakeout(code, excludeRowUid = null) {
  const item = state.catalog.find((c) => c.code === code);
  if (SPECIAL_TKOH_REQUEST_CODES.has(code)) return 999;
  const baseQty = Math.max(0, Number(item ? (item.baselineQty ?? 0) : 0));
  const bedsideQty = state.bedsideActiveItems.filter((x) => x.code === code).reduce((s, x) => s + (Number(x.qty) || 0), 0);
  const redboxQty = state.redboxItems.filter((x) => x.code === code).reduce((s, x) => s + (Number(x.qty) || 0), 0);
  const unplacedQty = state.findItems.filter((x) => x.code === code).reduce((s, x) => s + (Number(x.qty) || 0), 0);
  const key = wardItemKey(state.dept, code);
  const carryQty = Number(state.reusableCarryOverMap[key] || 0);
  const fulQty = Number(state.reusableFulfilledMap[key] || 0);
  const unfulfilledQty = Math.max(0, carryQty - fulQty);

  const otherRowsSelected = state.opRows
    .filter((r) => r.code === code && (excludeRowUid === null || r.uid !== excludeRowUid))
    .reduce((s, r) => s + (Number(r.qty) || 0), 0);

  return Math.max(0, baseQty - bedsideQty - redboxQty - unplacedQty - unfulfilledQty - otherRowsSelected);
}

function getItemMaxAllowedQty(code, lockedBedNo = null, excludeRowUid = null) {
  if (!code) return 9999;
  if (state.opMode === "Return") {
    if (lockedBedNo !== null && lockedBedNo !== undefined) {
      return getReturnableStats(code, lockedBedNo).maxReturnable;
    }
    return getReturnableStats(code).maxReturnable;
  }
  return getAvailableStockForTakeout(code, excludeRowUid);
}

function syncBedNosArray(row) {
  const targetLen = Math.max(0, Number(row.qty) || 0);
  if (!Array.isArray(row.bedNos)) row.bedNos = [];
  while (row.bedNos.length < targetLen) row.bedNos.push("");
  if (row.bedNos.length > targetLen) row.bedNos.length = targetLen;
}

function computeIndependentShiftcheckStats(ward = state.dept, code = null) {
  const wardRecs = state.records.filter((r) => r.department === ward && (!code || r.itemCode === code));
  const shiftRecs = wardRecs.filter((r) => r.action === "Shiftcheck");
  const cancelShiftRecs = wardRecs.filter((r) => r.action === "Cancel Shiftcheck");
  let totalShiftcheckQty = 0;
  let latestRedboxSnapshot = 0;
  const byCode = {};

  shiftRecs.forEach((r) => {
    const q = Math.max(0, Number(r.quantity) || 0);
    const rb = Math.max(0, Number(r.redboxQty ?? r.quantity) || 0);
    totalShiftcheckQty += q;
    latestRedboxSnapshot = Math.max(latestRedboxSnapshot, rb);
    if (!byCode[r.itemCode]) byCode[r.itemCode] = { shiftQty: 0, redboxSnapshot: 0, lastTime: "" };
    byCode[r.itemCode].shiftQty += q;
    byCode[r.itemCode].redboxSnapshot = rb;
    byCode[r.itemCode].lastTime = `${r.recordDate || ""} ${r.recordTime || ""}`.trim();
  });

  let cancelledShiftQty = 0;
  cancelShiftRecs.forEach((r) => {
    const q = Math.max(0, Number(r.quantity) || 0);
    cancelledShiftQty += q;
    if (byCode[r.itemCode]) byCode[r.itemCode].shiftQty = Math.max(0, byCode[r.itemCode].shiftQty - q);
  });

  return {
    ward,
    code,
    shiftcheckCount: shiftRecs.length,
    totalShiftcheckQty,
    cancelledShiftQty,
    activeShiftcheckQty: Math.max(0, totalShiftcheckQty - cancelledShiftQty),
    latestRedboxSnapshot,
    byCode
  };
}

function computeIndependentRedboxStats(ward = state.dept, code = null) {
  const activeList = (ward === state.dept ? state.redboxItems : []).filter((x) => !code || x.code === code);
  const liveRedboxQty = activeList.reduce((s, x) => s + (Number(x.qty) || 0), 0);
  const lockedShiftQty = activeList.reduce((s, x) => s + (Number(x.lockedQty) || 0), 0);
  const bedsideOriginQty = activeList.filter((x) => x.origin === "bedside").reduce((s, x) => s + (Number(x.qty) || 0), 0);
  const findOriginQty = Math.max(0, liveRedboxQty - bedsideOriginQty);
  const sealedRedboxQty = code
    ? getWardRedboxQty(ward, code)
    : state.catalog.reduce((s, it) => s + getWardRedboxQty(ward, it.code), 0);
  const effectiveRedboxQty = ward === state.dept ? Math.max(liveRedboxQty, sealedRedboxQty) : sealedRedboxQty;
  return { ward, code, liveRedboxQty, lockedShiftQty, bedsideOriginQty, findOriginQty, sealedRedboxQty, effectiveRedboxQty };
}

function getWardBaseline(ward, code) {
  const m = state.baselineMatrix && state.baselineMatrix[ward];
  if (m && Object.prototype.hasOwnProperty.call(m, code)) return Number(m[code]) || 0;
  const item = state.catalog.find((c) => c.code === code);
  return ward === state.dept ? Number(item ? (item.baselineQty ?? 0) : 0) : 0;
}

function getYesterdayRequestQty(ward, code) {
  const yStr = getYesterdayStr();
  return state.records
    .filter((r) => r.action === "Request" && r.itemCode === code && r.department === ward && r.recordDate === yStr)
    .reduce((sum, r) => sum + (Number(r.quantity) || 0), 0);
}

function getSpecialD13U06TakenQty(ward, code) {
  if (!SPECIAL_TKOH_REQUEST_CODES.has(code)) return 0;
  const today = getTodayStr(), yStr = getYesterdayStr();
  return state.records
    .filter((r) => (r.action === "Takeout" || r.action === "Bedside") && r.itemCode === code && r.department === ward && (r.recordDate === today || r.recordDate === yStr))
    .reduce((sum, r) => sum + (Number(r.quantity) || 0), 0);
}

function hasReclaimRecordForWard(ward, targetDates = null) {
  return state.records.some((r) => {
    if (r.department !== ward || r.action !== "Reclaim") return false;
    if (!targetDates) return true;
    return targetDates.includes(r.recordDate);
  });
}

function getWardRedboxQty(ward, code) {
  let liveQty = 0;
  if (ward === state.dept) {
    liveQty = state.redboxItems.filter((x) => x.code === code).reduce((s, x) => s + (Number(x.qty) || 0), 0);
  } else {
    const workMap = readLocalCache(CACHE_KEYS.activeWorkState) || {};
    const wardRb = (workMap[ward] && workMap[ward].redboxItems) || [];
    liveQty = wardRb.filter((x) => x.code === code).reduce((s, x) => s + (Number(x.qty) || 0), 0);
  }

  const today = getTodayStr(), yStr = getYesterdayStr();
  const wardRecs = state.records.filter((r) => r.department === ward && r.itemCode === code);
  const lastRefillIdx = wardRecs.findIndex((r) => r.action === "Admin_Ward_Supply");
  const scopedRecs = lastRefillIdx >= 0 ? wardRecs.slice(0, lastRefillIdx) : wardRecs;
  const lastCancelIdx = scopedRecs.findIndex((r) => r.action === "Cancel Reclaim");
  const activeRecs = lastCancelIdx >= 0 ? scopedRecs.slice(0, lastCancelIdx) : scopedRecs;

  const latestReclaim = activeRecs.find(
    (r) => r.action === "Reclaim" && (r.recordDate === today || r.recordDate === yStr || r.isAutoFallback)
  );
  const reclaimQty = latestReclaim
    ? Math.max(0, Number(latestReclaim.redboxQty ?? latestReclaim.quantity) || 0)
    : 0;

  return Math.max(liveQty, reclaimQty);
}

function getYesterdayWardRefilledMap() {
  const yStr = getYesterdayStr();
  const map = {};
  state.records
    .filter((r) => r.action === "Admin_Ward_Supply" && r.recordDate === yStr && r.itemCode)
    .forEach((r) => {
      const ful = Number(r.fulfilledQty ?? r.quantity ?? 0) || 0;
      if (ful > 0) map[r.itemCode] = (map[r.itemCode] || 0) + ful;
    });

  Object.entries(state.wardRefilledLogMap || {}).forEach(([key, entry]) => {
    if (!entry || entry.date !== yStr) return;
    const ful = Number(entry.refilledQty || 0) || 0;
    if (ful <= 0) return;
    const parts = String(key).split("::");
    const code = (parts[1] || "").toUpperCase();
    if (!code) return;
    if (!state.records.some((r) => r.action === "Admin_Ward_Supply" && r.recordDate === yStr && r.department === parts[0] && r.itemCode === code)) {
      map[code] = (map[code] || 0) + ful;
    }
  });
  return map;
}

function getWardBedsideQty(ward, code) {
  if (ward === state.dept) {
    return state.bedsideActiveItems.filter((x) => x.code === code).reduce((s, x) => s + (Number(x.qty) || 0), 0);
  }
  return 0;
}

function computeIndependentNeedStats(ward, item) {
  const code = item.code;
  const key = wardItemKey(ward, code);
  const baseQty = getWardBaseline(ward, code);
  const isSpecial = SPECIAL_TKOH_REQUEST_CODES.has(code);
  const wardHasReclaim = hasReclaimRecordForWard(ward, [getTodayStr(), getYesterdayStr()]);
  const redboxStats = computeIndependentRedboxStats(ward, code);
  const shiftStats = computeIndependentShiftcheckStats(ward, code);

  if (item.reusable) {
    const carryOverQty = Number(state.reusableCarryOverMap[key] ?? 0);
    const fulfilledQty = Number(state.reusableFulfilledMap[key] ?? 0);
    const unfulfilledQty = Math.max(0, carryOverQty - fulfilledQty);
    return {
      itemType: "Reusable",
      baseline: baseQty,
      carryOverQty,
      fulfilledQty,
      unfulfilledQty,
      redboxQty: redboxStats.effectiveRedboxQty,
      shiftcheckQty: shiftStats.activeShiftcheckQty,
      yesterdayReqQty: 0,
      needQty: unfulfilledQty,
      nextCarryOverQty: unfulfilledQty
    };
  }
  const rawYReqQty = getYesterdayRequestQty(ward, code);
  const yReqQty = wardHasReclaim ? rawYReqQty : 0;
  const carryOverQty = wardHasReclaim ? Number(state.requestCarryOverMap[key] ?? 0) : 0;
  const fulfilledQty = Number(state.requestFulfilledMap[key] ?? 0);
  const needQty = wardHasReclaim ? Math.min(baseQty > 0 && !isSpecial ? baseQty : 9999, yReqQty + carryOverQty) : 0;
  return {
    itemType: "Consumable",
    baseline: baseQty,
    carryOverQty,
    fulfilledQty,
    unfulfilledQty: Math.max(0, carryOverQty - fulfilledQty),
    redboxQty: 0,
    shiftcheckQty: 0,
    yesterdayReqQty: yReqQty,
    needQty,
    nextCarryOverQty: Math.max(0, needQty - fulfilledQty)
  };
}

function buildAdminSettlementPayload() {
  const today = getTodayStr(), yesterday = getYesterdayStr(), tomorrow = getTomorrowStr();
  const wards = state.depts.length ? state.depts : FALLBACK_DEPTS;
  const wardSupplyRows = [];

  wards.forEach((ward) => {
    const wardHasReclaim = hasReclaimRecordForWard(ward, [today, yesterday]);
    state.catalog.forEach((item) => {
      const baseQty = getWardBaseline(ward, item.code);
      const key = wardItemKey(ward, item.code);
      const isSpecial = SPECIAL_TKOH_REQUEST_CODES.has(item.code);

      if (item.reusable) {
        const redboxQty = getWardRedboxQty(ward, item.code);
        const bedsideQty = getWardBedsideQty(ward, item.code);
        const unplacedQty = ward === state.dept
          ? state.findItems.filter((x) => x.code === item.code).reduce((s, x) => s + (Number(x.qty) || 0), 0)
          : 0;
        const carryOverQty = Number(state.reusableCarryOverMap[key] ?? 0);
        const fulfilledQty = Number(state.reusableFulfilledMap[key] ?? 0);
        const unfulfilledQty = Math.max(0, carryOverQty - fulfilledQty);
        const shelfQty = Math.max(0, baseQty - bedsideQty - unplacedQty - redboxQty - unfulfilledQty);

        if (baseQty > 0 || unfulfilledQty > 0 || bedsideQty > 0 || fulfilledQty > 0) {
          wardSupplyRows.push({
            record_date: today, source_date: yesterday, ward, item_code: item.code, item_name: item.name,
            item_type: "Reusable", is_bedside_item: Boolean(item.bedside), is_local_hhh: item.localHhh ? "YES" : "NO", baseline: baseQty,
            shelf_qty: shelfQty, bedside_qty: bedsideQty, redbox_qty: redboxQty, in_redbox_qty: redboxQty, unplaced_qty: unplacedQty, special_taken_qty: 0,
            yesterday_req_qty: 0, carry_over_qty: carryOverQty, need_qty: unfulfilledQty, fulfilled_qty: fulfilledQty, next_carry_over_qty: unfulfilledQty
          });
        }
      } else {
        const rawYReqQty = getYesterdayRequestQty(ward, item.code);
        const yReqQty = wardHasReclaim ? rawYReqQty : 0;
        const carryOverQty = wardHasReclaim ? Number(state.requestCarryOverMap[key] ?? 0) : 0;
        const needQty = wardHasReclaim
          ? Math.min(baseQty > 0 && !isSpecial ? baseQty : 9999, yReqQty + carryOverQty)
          : 0;
        const fulfilledQty = Number(state.requestFulfilledMap[key] ?? 0);
        const nextCarryOverQty = Math.max(0, needQty - fulfilledQty);

        if (baseQty > 0 || yReqQty > 0 || carryOverQty > 0 || fulfilledQty > 0 || nextCarryOverQty > 0) {
          wardSupplyRows.push({
            record_date: today, source_date: yesterday, ward, item_code: item.code, item_name: item.name,
            item_type: "Consumable", is_local_hhh: item.localHhh ? "YES" : "NO", baseline: baseQty,
            shelf_qty: 0, bedside_qty: 0, redbox_qty: 0, special_taken_qty: 0,
            yesterday_req_qty: yReqQty, carry_over_qty: carryOverQty, need_qty: needQty, fulfilled_qty: fulfilledQty, next_carry_over_qty: nextCarryOverQty
          });
        }
      }
    });
  });

  const tkohRawDemandByCode = getYesterdayWardRefilledMap();
  const allTkohCodes = Array.from(new Set([
    ...Object.keys(tkohRawDemandByCode),
    ...Object.keys(state.tkohReturnedMap),
    ...Object.keys(state.tkohShortageCarryMap),
    ...(!state.adminOnlyNeedOrRequest
      ? state.catalog.filter((c) => !c.localHhh).map((c) => c.code)
      : [])
  ]));

  const tkohCheckRows = allTkohCodes.map((code) => {
    const item = state.catalog.find((c) => c.code === code);
    const tkohRequestQty = Number(tkohRawDemandByCode[code] ?? 0);
    const carryInShortage = Number(state.tkohShortageCarryMap[code] ?? 0);
    const expectedReturnQty = tkohRequestQty + carryInShortage;
    const returnedQty = Number(state.tkohReturnedMap[code] ?? 0);
    const diffQty = returnedQty - expectedReturnQty;
    const shortageQty = diffQty < 0 ? Math.abs(diffQty) : 0;
    const status = diffQty < 0 ? "SHORTAGE" : (diffQty > 0 ? "OVER" : "OK");
    const backupBaseline = getCssdBackupBaseline(code);
    const backupCurrent = getCssdBackupCurrentStock(code);

    return {
      check_date: today, next_check_date: tomorrow, dispatch_date: yesterday, item_code: code,
      item_name: item ? item.name : code, item_type: item ? item.type : "Reusable",
      is_local_hhh: item && item.localHhh ? "YES" : "NO",
      tkoh_request_qty: tkohRequestQty, carry_in_shortage_qty: carryInShortage, expected_return_qty: expectedReturnQty,
      tkoh_returned_qty: returnedQty, diff_qty: diffQty, shortage_qty: shortageQty, next_day_add_qty: shortageQty,
      backup_baseline: backupBaseline, backup_current: backupCurrent, status
    };
  });

  return { wardSupplyRows, tkohCheckRows };
}

function isRowNeedOrRequest(r) {
  return Number(r.need_qty || 0) > 0;
}

function getBedsWithMoreThanThreeItems(targetWard = state.dept) {
  const today = getTodayStr();
  const bedItemsMap = new Map();

  const addEntry = (bedNo, code, qty) => {
    const cleanBed = String(bedNo || "").trim();
    if (!cleanBed) return;
    const cleanCode = String(code || "").trim().toUpperCase();
    const q = Number(qty) || 0;
    if (q <= 0) return;
    if (!bedItemsMap.has(cleanBed)) bedItemsMap.set(cleanBed, new Map());
    const codeMap = bedItemsMap.get(cleanBed);
    codeMap.set(cleanCode, (codeMap.get(cleanCode) || 0) + q);
  };

  const workMap = readLocalCache(CACHE_KEYS.activeWorkState) || {};
  const wardBedside = targetWard === state.dept
    ? state.bedsideActiveItems
    : ((workMap[targetWard] && workMap[targetWard].bedsideActiveItems) || []);

  wardBedside.forEach((b) => addEntry(b.bedNo, b.code, b.qty));

  state.records
    .filter((r) => r.department === targetWard && r.recordDate === today && r.action === "Bedside" && (r.bedNo || "").trim())
    .forEach((r) => {
      const cleanBed = String(r.bedNo || "").trim();
      const hasActive = wardBedside.some((b) => String(b.bedNo || "").trim() === cleanBed && String(b.code || "").trim().toUpperCase() === String(r.itemCode || "").trim().toUpperCase());
      if (!hasActive) addEntry(cleanBed, r.itemCode, r.quantity);
    });

  const result = [];
  bedItemsMap.forEach((codeMap, bedNo) => {
    const distinctCodes = Array.from(codeMap.entries()).filter(([, q]) => q > 0);
    if (distinctCodes.length > 3) {
      result.push({
        bedNo,
        itemCount: distinctCodes.length,
        totalQty: distinctCodes.reduce((s, [, q]) => s + q, 0),
        items: distinctCodes.map(([code, qty]) => ({ code, qty }))
      });
    }
  });
  result.sort((a, b) => b.itemCount - a.itemCount || a.bedNo.localeCompare(b.bedNo));
  return result;
}

function getBedsideBreakdownForCode(code, targetWard = state.dept) {
  const today = getTodayStr();
  const map = new Map();
  const workMap = readLocalCache(CACHE_KEYS.activeWorkState) || {};
  const wardBedside = targetWard === state.dept
    ? state.bedsideActiveItems
    : ((workMap[targetWard] && workMap[targetWard].bedsideActiveItems) || []);

  wardBedside.forEach((b) => {
    if (b.code !== code) return;
    const bKey = (b.bedNo || "").trim() || "未填床號";
    const cur = map.get(bKey) || { bedNo: bKey, activeQty: 0, times: [] };
    cur.activeQty += Number(b.qty) || 0;
    map.set(bKey, cur);
  });

  state.records
    .filter((r) => r.department === targetWard && r.itemCode === code && r.recordDate === today && r.action === "Bedside")
    .slice()
    .reverse()
    .forEach((r) => {
      const bKey = (r.bedNo || "").trim() || "未填床號";
      const cur = map.get(bKey);
      if (cur && r.recordTime && !cur.times.includes(r.recordTime)) {
        cur.times.push(r.recordTime);
      }
    });

  return Array.from(map.values()).filter((x) => x.activeQty > 0);
}

function groupItemsByDate(items, getDateFn) {
  const map = new Map();
  (items || []).forEach((it) => {
    const d = String(getDateFn(it) || "未記錄日期").trim() || "未記錄日期";
    if (!map.has(d)) map.set(d, []);
    map.get(d).push(it);
  });
  return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
}

async function postToGoogleForm(formKey, payloadObj) {
  const cfg = FORMS_CONFIG[formKey];
  if (!cfg || !cfg.formUrl || cfg.formUrl.includes("REPLACE_WITH")) return;
  const params = new URLSearchParams();
  Object.entries(cfg.entries).forEach(([fieldKey, entryId]) => {
    if (payloadObj[fieldKey] !== undefined && payloadObj[fieldKey] !== null) {
      params.append(entryId, String(payloadObj[fieldKey]));
    }
  });
  await fetch(cfg.formUrl, {
    method: "POST",
    mode: "no-cors",
    headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
    body: params.toString()
  });
}

function compressImageFile(file) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const maxW = 720, scale = Math.min(1, maxW / img.width);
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
