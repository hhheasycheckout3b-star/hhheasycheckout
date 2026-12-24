// js/02-ui-ops.js
import {
  CACHE_KEYS,
  FALLBACK_DEPTS,
  SHEET_URLS,
  SPECIAL_TKOH_REQUEST_CODES,
  RESPONSE_SHEET_GIDS
} from "./01-config.js";

// --- 1. 日期、假期與 Reclaim 視窗判定 ---
export function formatDateYMD(dateObj) {
  return `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, "0")}-${String(dateObj.getDate()).padStart(2, "0")}`;
}

export function addDaysYMD(ymdStr, deltaDays) {
  const parts = ymdStr.split("-").map(Number);
  const dt = new Date(parts[0], parts[1] - 1, parts[2] + deltaDays);
  return formatDateYMD(dt);
}

export function getTodayStr() {
  return formatDateYMD(new Date());
}

export function getYesterdayStr() {
  return addDaysYMD(getTodayStr(), -1);
}

export function getTomorrowStr() {
  return addDaysYMD(getTodayStr(), 1);
}

export function isCssdWorkingDay(ymdStr, holidaySet) {
  if (!ymdStr || holidaySet.has(ymdStr)) return false;
  const parts = ymdStr.split("-").map(Number);
  if (parts.length === 3) {
    const dt = new Date(parts[0], parts[1] - 1, parts[2]);
    if (dt.getDay() === 0) return false;
  }
  return true;
}

export function getPreviousCssdWorkingDay(fromYmd, holidaySet) {
  const parts = fromYmd.split("-").map(Number);
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  for (let i = 1; i <= 14; i++) {
    d.setDate(d.getDate() - 1);
    const candidate = formatDateYMD(d);
    if (isCssdWorkingDay(candidate, holidaySet)) return candidate;
  }
  return getYesterdayStr();
}

export function getNextCssdWorkingDays(fromYmd, holidaySet, count = 3) {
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

export function getDateTimeParts() {
  const now = new Date();
  return {
    recordDate: formatDateYMD(now),
    recordTime: `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}:${String(now.getSeconds()).padStart(2, "0")}`
  };
}

export function getCurrentReclaimWindowInfo(nowDate = new Date(), holidays = []) {
  const holidaySet = holidays instanceof Set ? holidays : new Set(holidays);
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

export function getAutoReclaimFallbackInfo(nowDate = new Date(), holidays = []) {
  const holidaySet = holidays instanceof Set ? holidays : new Set(holidays);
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

// --- 2. 本機快取與 UI 輔助 ---
export function readLocalCache(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

export function writeLocalCache(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (_) {}
}

export function showToast(msg, duration = 3200) {
  const el = document.getElementById("toastBanner");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => el.classList.remove("show"), duration);
}

export function groupItemsByDate(items, getDateFn) {
  const map = new Map();
  (items || []).forEach((it) => {
    const d = String(getDateFn(it) || "未記錄日期").trim() || "未記錄日期";
    if (!map.has(d)) map.set(d, []);
    map.get(d).push(it);
  });
  return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
}

export function compressImageFile(file, maxW = 720, quality = 0.65) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxW / img.width);
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });
}

// --- 3. CSV / HTML 解析器 ---
export function parseCsvRows(csvText) {
  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;
  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && next === "\n") i++;
      row.push(cell.trim());
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    if (row.some((c) => c !== "")) rows.push(row);
  }
  return rows;
}

export function parseSheetRowsFlexible(rawText) {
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

export function parseItemDetailsCsv(csvText) {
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

export function parseBaselineCsv(csvText) {
  const rows = parseCsvRows(csvText);
  let wardHeaderRowIdx = -1;
  let wardColMap = {};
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
  wardOrder.forEach((w) => {
    matrix[w] = {};
  });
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

export function parseHolidayCsv(csvText) {
  const rows = parseSheetRowsFlexible(csvText);
  const dates = [];
  rows.forEach((r) => {
    const joined = r.join(" ");
    const m = joined.match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (m) dates.push(`${m[1]}-${String(m[2]).padStart(2, "0")}-${String(m[3]).padStart(2, "0")}`);
  });
  return dates;
}

export function parseCssdBackupCsv(csvText) {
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

export function applyBaselineToCatalog(items, dept, matrix) {
  const deptMap = (matrix && matrix[dept]) || {};
  return items.map((it) => {
    const bQty = Object.prototype.hasOwnProperty.call(deptMap, it.code) ? Number(deptMap[it.code]) : 0;
    return { ...it, baselineQty: bQty, shelfQty: bQty };
  });
}

// --- 4. 狀態持久化與 Sheet/Form 同步操作 ---
export function wardItemKey(ward, code) {
  return `${ward}::${code}`;
}

export function saveLocalState(state) {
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

export function saveAdminState(state) {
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

export function restoreActiveWorkStateForDept(state, dept = state.dept) {
  const workMap = readLocalCache(CACHE_KEYS.activeWorkState) || {};
  if (
    workMap[dept] &&
    (Array.isArray(workMap[dept].redboxItems) ||
      Array.isArray(workMap[dept].findItems) ||
      Array.isArray(workMap[dept].bedsideActiveItems))
  ) {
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

export async function postToGoogleForm(formsConfig, formKey, payloadObj) {
  const cfg = formsConfig && formsConfig[formKey];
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

export async function fetchAndCacheWardData(state, targetDept, forceNetwork = false, hooks = {}) {
  const cachedItems = readLocalCache(CACHE_KEYS.itemDetails);
  const cachedMatrix = readLocalCache(CACHE_KEYS.baselineMatrix);

  if (!forceNetwork && Array.isArray(cachedItems) && cachedItems.length && cachedMatrix && cachedMatrix[targetDept]) {
    state.baselineMatrix = cachedMatrix;
    state.depts = Object.keys(cachedMatrix).length ? Object.keys(cachedMatrix) : state.depts;
    state.catalog = applyBaselineToCatalog(cachedItems, targetDept, cachedMatrix);
    hooks.onRender?.();
    return;
  }

  try {
    showToast(`正在讀取 ${targetDept} 主檔與基準...`);
    const reqs = [
      fetch(`${SHEET_URLS.itemDetailsCsv}&_t=${Date.now()}`, { cache: "no-store" }),
      fetch(`${SHEET_URLS.baselineCsv}&_t=${Date.now()}`, { cache: "no-store" }),
      SHEET_URLS.cssdBackupCsv
        ? fetch(`${SHEET_URLS.cssdBackupCsv}&_t=${Date.now()}`, { cache: "no-store" })
        : Promise.resolve(null),
      SHEET_URLS.holidayCsv
        ? fetch(`${SHEET_URLS.holidayCsv}&_t=${Date.now()}`, { cache: "no-store" })
        : Promise.resolve(null)
    ];
    const resps = await Promise.all(reqs);
    if (!resps[0].ok || !resps[1].ok) throw new Error("CSV 讀取失敗");

    const parsedItems = parseItemDetailsCsv(await resps[0].text());
    const parsedBase = parseBaselineCsv(await resps[1].text());
    if (resps[2] && resps[2].ok) {
      const parsedBackup = parseCssdBackupCsv(await resps[2].text());
      if (Object.keys(parsedBackup).length) {
        state.cssdBackupMap = parsedBackup;
        writeLocalCache(CACHE_KEYS.cssdBackupMap, parsedBackup);
      }
    }
    if (resps[3] && resps[3].ok) {
      const parsedHolidays = parseHolidayCsv(await resps[3].text());
      if (parsedHolidays.length) {
        state.holidays = Array.from(new Set(parsedHolidays));
        writeLocalCache(CACHE_KEYS.holidays, state.holidays);
      }
    }

    if (parsedItems.length) writeLocalCache(CACHE_KEYS.itemDetails, parsedItems);
    if (parsedBase.matrix && Object.keys(parsedBase.matrix).length) {
      state.baselineMatrix = parsedBase.matrix;
      state.depts = parsedBase.depts;
      writeLocalCache(CACHE_KEYS.baselineMatrix, parsedBase.matrix);
    }

    const baseItems = parsedItems.length ? parsedItems : (cachedItems || []);
    state.catalog = applyBaselineToCatalog(baseItems, targetDept, state.baselineMatrix);
    saveLocalState(state);
    hooks.onRender?.();
    showToast(`已載入 ${targetDept} 資料`);
  } catch (err) {
    if (Array.isArray(cachedItems) && cachedItems.length) {
      state.catalog = applyBaselineToCatalog(cachedItems, targetDept, state.baselineMatrix);
      hooks.onRender?.();
    }
    hooks.onBannerRefresh?.();
    showToast(`沿用本機快取（${err.message}）`);
  }
}

export async function syncFromFormResponsesCsv(state, exportBase, opts = { silent: true }, hooks = {}) {
  const entries = Object.entries(RESPONSE_SHEET_GIDS);
  if (!entries.length) return;
  const fetched = [];

  const normalizeDateStr = (raw) => {
    const s = String(raw || "").trim();
    const m = s.match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (!m) return s;
    return `${m[1]}-${String(m[2]).padStart(2, "0")}-${String(m[3]).padStart(2, "0")}`;
  };
  const normalizeTimeStr = (raw) => {
    const s = String(raw || "").trim();
    const m = s.match(/(\d{1,2}:\d{2}(?::\d{2})?)/);
    if (!m) return s;
    const p = m[1].split(":");
    return `${p[0].padStart(2, "0")}:${p[1]}:${(p[2] || "00").padStart(2, "0")}`;
  };
  const pickCol = (rowObj, keys) => {
    for (const k of keys) {
      if (rowObj[k] !== undefined && String(rowObj[k]).trim() !== "") return String(rowObj[k]).trim();
    }
    return "";
  };

  for (const [action, gid] of entries) {
    if (!gid || String(gid).startsWith("REPLACE_")) continue;
    try {
      const url = `${exportBase}&gid=${gid}&_t=${Date.now()}`;
      const resp = await fetch(url, { cache: "no-store" });
      if (!resp.ok) continue;
      const csvText = await resp.text();
      if (/^\s*<!doctype html>/i.test(csvText) || /<html[\s>]/i.test(csvText)) continue;
      const rows = parseCsvRows(csvText);
      if (rows.length < 2) continue;
      const headers = rows[0].map((h) => h.trim().toLowerCase());

      for (let i = 1; i < rows.length; i++) {
        const r = rows[i];
        if (!r || !r.some((c) => c !== "")) continue;
        const obj = {};
        headers.forEach((h, idx) => { obj[h] = r[idx] ?? ""; });

        if (action === "Admin_Ward_Supply") {
          const ward = pickCol(obj, ["ward", "department", "病房", "部門"]);
          const code = pickCol(obj, ["item_code", "code", "編號"]).toUpperCase();
          const ful = Number(pickCol(obj, ["fulfilled_qty", "實補回", "實補出", "quantity"]) || 0);
          const nextCarry = Number(pickCol(obj, ["next_carry_over_qty", "carry_over_qty", "未補回"]) || 0);
          const recDate = normalizeDateStr(pickCol(obj, ["record_date", "date", "日期"]));
          const staff = pickCol(obj, ["staff_id", "員工編號"]);
          if (ward && code) {
            const key = wardItemKey(ward, code);
            const itemObj = state.catalog.find((c) => c.code === code);
            if (itemObj && itemObj.reusable) state.reusableCarryOverMap[key] = nextCarry;
            else state.requestCarryOverMap[key] = nextCarry;
            if (ful > 0) {
              state.wardRefilledLogMap[key] = {
                refilledQty: ful,
                date: recDate || getTodayStr(),
                time: normalizeTimeStr(pickCol(obj, ["timestamp", "time", "時間"])) || "00:00:00",
                staffId: staff,
                type: itemObj && itemObj.reusable ? "Reusable" : "Consumable"
              };
            }
            fetched.push({
              action: "Admin_Ward_Supply",
              recordDate: recDate || getTodayStr(),
              recordTime: normalizeTimeStr(pickCol(obj, ["timestamp", "time", "時間"])) || "00:00:00",
              staffId: staff,
              department: ward,
              itemCode: code,
              quantity: ful,
              fulfilledQty: ful
            });
          }
          continue;
        }

        if (action === "Admin_TKOH_Check") {
          const code = pickCol(obj, ["item_code", "code", "編號"]).toUpperCase();
          const retQ = Number(pickCol(obj, ["tkoh_returned_qty", "實回數", "quantity"]) || 0);
          const shortQ = Number(pickCol(obj, ["shortage_qty", "next_day_add_qty", "少回"]) || 0);
          if (code) {
            state.tkohReturnedMap[code] = retQ;
            state.tkohShortageCarryMap[code] = shortQ;
            if (retQ > 0) {
              state.tkohRefilledLogMap[code] = {
                returnedQty: retQ,
                date: normalizeDateStr(pickCol(obj, ["check_date", "date", "日期"])) || getTodayStr(),
                time: "00:00:00",
                staffId: pickCol(obj, ["staff_id", "員工編號"])
              };
            }
          }
          continue;
        }

        const recDate = normalizeDateStr(pickCol(obj, ["record_date", "date", "日期", "timestamp"]));
        const recTime = normalizeTimeStr(pickCol(obj, ["record_time", "time", "時間", "timestamp"]));
        const staffId = pickCol(obj, ["staff_id", "員工編號"]);
        const department = pickCol(obj, ["department", "ward", "部門", "病房"]);
        const itemCode = pickCol(obj, ["item_code", "code", "編號"]).toUpperCase();
        const quantity = Number(pickCol(obj, ["quantity", "qty", "數量"]) || 0);
        const bedNo = pickCol(obj, ["bed_no", "bedno", "床號"]);
        const redboxQty = Number(pickCol(obj, ["redbox_qty", "紅箱數量"]) || quantity);
        const bedsideQty = Number(pickCol(obj, ["bedside_qty", "bedside數量"]) || 0);
        const unplacedFindQty = Number(pickCol(obj, ["unplaced_find_qty", "未放回數量"]) || 0);
        const photoRef = pickCol(obj, ["photo_ref", "相片"]);
        const remark = pickCol(obj, ["remark", "備註"]);
        if (!department && !itemCode) continue;
        fetched.push({
          action,
          recordDate: recDate,
          recordTime: recTime,
          staffId,
          department,
          itemCode,
          quantity,
          bedNo,
          redboxQty,
          bedsideQty,
          unplacedFindQty,
          photoRef,
          remark
        });
      }
    } catch (_) {}
  }

  if (fetched.length) {
    const keyOf = (r) => `${r.action}|${r.recordDate}|${r.recordTime}|${r.department}|${r.itemCode}|${r.quantity}|${r.bedNo || ""}`;
    const seen = new Set(fetched.map(keyOf));
    const localOnly = state.records.filter((r) => !seen.has(keyOf(r)));
    fetched.sort((a, b) => `${b.recordDate} ${b.recordTime}`.localeCompare(`${a.recordDate} ${a.recordTime}`));
    state.records = [...fetched, ...localOnly].slice(0, 500);

    const wards = Array.from(new Set([...state.depts, ...state.records.map((r) => r.department).filter(Boolean)]));
    wards.forEach((w) => {
      const latestSeal = state.records.find((r) => r.department === w && (r.action === "Reclaim" || r.action === "Shiftcheck"));
      if (latestSeal) {
        state.lastSealMap[w] = {
          ward: w,
          action: latestSeal.action,
          date: latestSeal.recordDate,
          time: latestSeal.recordTime,
          staffId: latestSeal.staffId || "",
          photoRef: latestSeal.photoRef || "",
          sealedItems: []
        };
      }
    });

    saveLocalState(state);
    saveAdminState(state);
    hooks.onBannerRefresh?.();
    if (!opts.silent) showToast(`已同步 ${fetched.length} 筆雲端紀錄`);
  } else if (!opts.silent) {
    showToast("雲端紀錄尚無新資料或為本機快取");
  }
}

// --- 5. CSSD Backup 庫存與可用量共用計算 ---
export function getCssdBackupBaseline(state, code) {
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

export function getCssdBackupCurrentStock(state, code) {
  const normCode = String(code || "").trim().toUpperCase();
  const base = getCssdBackupBaseline(state, normCode);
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

export function getMaxAllowedRefillForWardItem(state, ward, code) {
  const normCode = String(code || "").trim().toUpperCase();
  const base = getCssdBackupBaseline(state, normCode);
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

export function getAvailableStockForTakeout(state, code, excludeRowUid = null) {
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
