// js/04-admin-sync.js
// 依賴：01-config-state.js / 02-sheets-data.js / 03-core-screens.js 的全域變數與函式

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
    liveQty = state.redboxItems
      .filter((x) => x.code === code)
      .reduce((s, x) => s + (Number(x.qty) || 0), 0);
  } else {
    const workMap = readLocalCache(CACHE_KEYS.activeWorkState) || {};
    const wardRb = (workMap[ward] && workMap[ward].redboxItems) || [];
    liveQty = wardRb
      .filter((x) => x.code === code)
      .reduce((s, x) => s + (Number(x.qty) || 0), 0);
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
      if (ful > 0) {
        map[r.itemCode] = (map[r.itemCode] || 0) + ful;
      }
    });

  // 若本機 wardRefilledLogMap 有昨日補貨紀錄，也一併納入（避免未重拉 CSV 前漏算）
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
    const active = state.bedsideActiveItems.filter((x) => x.code === code).reduce((s, x) => s + (Number(x.qty) || 0), 0);
    if (active > 0) return active;
  }
  return 0;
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
        const inRedboxQty = redboxQty;
        const bedsideQty = getWardBedsideQty(ward, item.code);
        const unplacedQty = ward === state.dept
          ? state.findItems.filter((x) => x.code === item.code).reduce((s, x) => s + (Number(x.qty) || 0), 0)
          : 0;
        const carryOverQty = Number(state.reusableCarryOverMap[key] ?? 0);
        const fulfilledQty = Number(state.reusableFulfilledMap[key] ?? 0);
        const unfulfilledQty = Math.max(0, carryOverQty - fulfilledQty);

        const shelfQty = Math.max(0, baseQty - bedsideQty - unplacedQty - inRedboxQty - unfulfilledQty);

        // Reclaim 封箱時紅箱歸 0 並轉入待補/未補回；應補(need)直接等於未補回，不重複疊加 redboxQty
        const pendingUnfulfilled = Math.max(0, carryOverQty - fulfilledQty);
        const needQty = pendingUnfulfilled;
        const nextCarryOverQty = pendingUnfulfilled;

        if (baseQty > 0 || needQty > 0 || bedsideQty > 0 || fulfilledQty > 0 || nextCarryOverQty > 0) {
          wardSupplyRows.push({
            record_date: today, source_date: yesterday, ward, item_code: item.code, item_name: item.name,
            item_type: "Reusable", is_bedside_item: Boolean(item.bedside), is_local_hhh: item.localHhh ? "YES" : "NO", baseline: baseQty,
            shelf_qty: shelfQty, bedside_qty: bedsideQty, redbox_qty: redboxQty, in_redbox_qty: inRedboxQty, unplaced_qty: unplacedQty, special_taken_qty: 0,
            yesterday_req_qty: 0, carry_over_qty: carryOverQty, need_qty: needQty, fulfilled_qty: fulfilledQty, next_carry_over_qty: nextCarryOverQty
          });
        }
      } else {
        // Request 與 Reclaim 綁定：未 Reclaim 則不顯示/不觸發 Request 補貨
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

  // TKOH 核對：當昨天有幫 Ward 補貨（Admin_Ward_Supply），默認有向 TKOH request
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

function renderAdminScreen() {
  const wards = state.depts.length ? state.depts : FALLBACK_DEPTS;
  if (!wards.includes(state.adminSelectedWard)) state.adminSelectedWard = wards.includes(state.dept) ? state.dept : wards[0];
  document.getElementById("adminWardSelect").innerHTML = wards.map((w) => `<option value="${w}" ${state.adminSelectedWard === w ? "selected" : ""}>${w}</option>`).join("");
  document.getElementById("chkAdminShowAll").checked = !Boolean(state.adminOnlyNeedOrRequest);

  const alertStack = document.getElementById("adminAlertStack");
  const alertsHtml = [];
  const unsealedInfo = getUnsealedWardsFromPrevWorkingDay();
  if (unsealedInfo.isWorkday && unsealedInfo.unsealed.length > 0) {
    alertsHtml.push(`<div class="admin-alert-box">⚠️ 上一工作天 (${unsealedInfo.prevDay}) 未封箱 Ward：<strong>${unsealedInfo.unsealed.join(", ")}</strong></div>`);
  }
  const unplacedReclaimRecs = state.records.filter((r) => r.action === "Reclaim" && Number(r.unplacedFindQty) > 0);
  if (unplacedReclaimRecs.length > 0) {
    const latest = unplacedReclaimRecs[0];
    alertsHtml.push(`<div class="admin-alert-box warn">🚨 Reclaim 封箱後仍有未放置物品（${latest.department}）：${latest.unplacedFindSummary || `共 ${latest.unplacedFindQty} 件`}</div>`);
  }
  alertStack.innerHTML = alertsHtml.join("");

  const { wardSupplyRows, tkohCheckRows } = buildAdminSettlementPayload();
  document.getElementById("tabBtnWardSupply").classList.toggle("active", state.adminTab === "ward");
  document.getElementById("tabBtnTkohCheck").classList.toggle("active", state.adminTab === "tkoh");
  document.getElementById("adminFilterBar").style.display = "flex";
  if (document.getElementById("adminWardSelectWrap")) {
    document.getElementById("adminWardSelectWrap").style.display = "flex";
  }
  document.getElementById("adminWardOnlyTools").style.display = "flex";

  const body = document.getElementById("adminBodyContainer");
  body.innerHTML = "";

  const footerEl = document.getElementById("adminFooterBar");

  if (state.adminTab === "ward") {
    footerEl.innerHTML = `
      <button type="button" class="admin-btn-secondary" id="btnViewYesterdayReq">昨日 Ward Request</button>
      <button type="button" class="admin-btn-save" id="btnSubmitWardUnified">送出 Ward 補貨（含 Request）</button>
    `;

    const dispStatusEl = document.getElementById("adminDispatchPhotoStatus");
    if (dispStatusEl) {
      dispStatusEl.textContent = state.dispatchPhotoRef
        ? `📷 CSSD 送貨相片已拍 (${state.dispatchPhotoRef})`
        : "📷 CSSD 送貨相片：尚未拍攝";
    }

    let rows = wardSupplyRows.filter((r) => r.ward === state.adminSelectedWard);
    if (state.adminOnlyNeedOrRequest) {
      rows = rows.filter(isRowNeedOrRequest);
    }

    const getSupplyStatusBadge = (r, logEntry) => {
      const ful = Number(r.fulfilled_qty || 0);
      if (logEntry && Number(logEntry.refilledQty) === ful && ful > 0) {
        return `<span class="badge-refilled">✓ 已補 (${ful}件 · ${logEntry.time})</span>`;
      }
      const diff = ful - Number(r.need_qty || 0);
      if (diff < 0) return `<span class="badge-short">少補 ${Math.abs(diff)}</span>`;
      if (diff > 0) return `<span class="badge-over">多補 ${diff}</span>`;
      return `<span class="badge-ok">相符 OK</span>`;
    };

    const reusableRows = rows.filter((r) => r.item_type === "Reusable");
    const reqRows = rows.filter((r) => r.item_type === "Consumable");

    body.innerHTML += `
      <div class="admin-section-header">
        <span class="admin-section-label">${state.adminSelectedWard} · Reusable 補貨（與 Request 合併送出）</span>
        <button type="button" class="section-submit-btn" id="btnSecSubmitWardAll">送出 Ward 補貨</button>
      </div>`;
    body.innerHTML += reusableRows.length ? reusableRows.map((r) => {
      const key = wardItemKey(r.ward, r.item_code);
      const logEntry = state.wardRefilledLogMap[key] || null;
      const unfulfilled = Math.max(0, Number(r.carry_over_qty || 0) - Number(r.fulfilled_qty || 0));
      const stockCls = r.shelf_qty < r.baseline ? "st-stock-low" : "st-stock";
      const adminThirdPill = r.is_bedside_item
        ? `<div class="metric-pill st-bedside ${r.bedside_qty === 0 ? "st-zero" : "clickable-pill"}" ${r.bedside_qty > 0 ? `data-open-bedside-beds="${r.item_code}" data-bedside-ward="${r.ward}" title="點擊查看放在那幾張床"` : ""}><span>Bedside</span><strong>${r.bedside_qty}</strong></div>`
        : `<div class="metric-pill st-bedside ${r.unplaced_qty === 0 ? "st-zero" : ""}"><span>用緊</span><strong>${r.unplaced_qty}</strong></div>`;
      const alreadyRefilledSameQty = Boolean(logEntry && Number(logEntry.refilledQty) === Number(r.fulfilled_qty || 0) && Number(r.fulfilled_qty || 0) > 0);
      return `
        <div class="admin-card">
          <div class="admin-card-top">
            <span>${r.item_code} · ${r.item_name}</span>
            <div style="display:flex;align-items:center;gap:6px;">
              <span>應補：${r.need_qty}</span>
              ${getSupplyStatusBadge(r, logEntry)}
            </div>
          </div>
          <div class="admin-metrics-grid">
            <div class="metric-pill st-baseline"><span>Baseline</span><strong>${r.baseline}</strong></div>
            <div class="metric-pill ${stockCls}"><span>Stock</span><strong>${r.shelf_qty}</strong></div>
            ${adminThirdPill}
            <div class="metric-pill st-redbox ${r.redbox_qty === 0 ? "st-zero" : ""}"><span>紅箱</span><strong>${r.redbox_qty}</strong></div>
            <div class="metric-pill st-unfulfilled ${unfulfilled === 0 ? "st-zero" : ""}"><span>未補回</span><strong>${unfulfilled}</strong></div>
            <div class="metric-pill ${getCssdBackupCurrentStock(r.item_code) === 0 ? "st-redbox" : "st-stock"}"><span>Backup 現存</span><strong>${getCssdBackupCurrentStock(r.item_code)} / ${getCssdBackupBaseline(r.item_code)}</strong></div>
          </div>
          <div class="admin-fulfill-row">
            <span>需補回（唯讀）：<strong>${r.carry_over_qty}</strong></span>
            <label>CSSD 實補回: <input type="number" min="0" class="admin-num-input" data-admin-edit="reusable_fulfilled" data-key="${key}" value="${r.fulfilled_qty}" /></label>
          </div>
          ${alreadyRefilledSameQty ? `<div class="refilled-meta-note">已於 ${logEntry.date} ${logEntry.time}（員工 ${logEntry.staffId || "-"}）補回 ${logEntry.refilledQty} 件${logEntry.photoRef ? ` · 相片 ${logEntry.photoRef}` : ""}；如需再補請修改數量後再送出。</div>` : ""}
        </div>
      `;
    }).join("") : `<div class="admin-card">${state.adminOnlyNeedOrRequest ? "目前無「應補 > 0」的 Reusable 項目（勾選右上角「顯示全部物品」可看全部）。" : "目前無 Reusable 項目。"}</div>`;

    body.innerHTML += `
      <div class="admin-section-header">
        <span class="admin-section-label">${state.adminSelectedWard} · 消耗品 Request 補貨（隨上方一併送出）</span>
      </div>`;
    body.innerHTML += reqRows.length ? reqRows.map((r) => {
      const key = wardItemKey(r.ward, r.item_code);
      const logEntry = state.wardRefilledLogMap[key] || null;
      const unfulfilled = Math.max(0, Number(r.carry_over_qty || 0) - Number(r.fulfilled_qty || 0));
      const alreadyRefilledSameQty = Boolean(logEntry && Number(logEntry.refilledQty) === Number(r.fulfilled_qty || 0) && Number(r.fulfilled_qty || 0) > 0);
      return `
        <div class="admin-card">
          <div class="admin-card-top">
            <span>${r.item_code} · ${r.item_name}</span>
            <div style="display:flex;align-items:center;gap:6px;">
              <span>應補總數：${r.need_qty}</span>
              ${getSupplyStatusBadge(r, logEntry)}
            </div>
          </div>
          <div class="admin-metrics-grid">
            <div class="metric-pill st-bedside"><span>昨 Request</span><strong>${r.yesterday_req_qty}</strong></div>
            <div class="metric-pill st-unfulfilled ${unfulfilled === 0 ? "st-zero" : ""}"><span>未補回</span><strong>${unfulfilled}</strong></div>
            <div class="metric-pill ${getCssdBackupCurrentStock(r.item_code) === 0 ? "st-redbox" : "st-stock"}"><span>Backup 現存</span><strong>${getCssdBackupCurrentStock(r.item_code)} / ${getCssdBackupBaseline(r.item_code)}</strong></div>
          </div>
          <div class="admin-fulfill-row">
            <span>需補回（唯讀）：<strong>${r.carry_over_qty}</strong></span>
            <label>CSSD 實補出: <input type="number" min="0" class="admin-num-input" data-admin-edit="req_fulfilled" data-key="${key}" value="${r.fulfilled_qty}" /></label>
          </div>
          ${alreadyRefilledSameQty ? `<div class="refilled-meta-note">已於 ${logEntry.date} ${logEntry.time}（員工 ${logEntry.staffId || "-"}）補出 ${logEntry.refilledQty} 件${logEntry.photoRef ? ` · 相片 ${logEntry.photoRef}` : ""}；如需再補請修改數量後再送出。</div>` : ""}
        </div>
      `;
    }).join("") : `<div class="admin-card">${state.adminOnlyNeedOrRequest ? "目前無「應補 > 0」的消耗品項目（勾選右上角「顯示全部物品」可看全部）。" : "目前無消耗品項目。"}</div>`;
  } else {
    footerEl.innerHTML = `
      <button type="button" class="admin-btn-secondary" id="btnViewYesterdayReq">昨日 Ward Request</button>
      <button type="button" class="admin-btn-save" id="btnSubmitTkohOnly">獨立送出 TKOH 補回 Backup</button>
    `;

    body.innerHTML += `
      <div class="admin-section-header">
        <span class="admin-section-label">TKOH 回貨補回 CSSD Backup（後用 TKOH 貨補回 CSSD Backup）</span>
        <button type="button" class="section-submit-btn" id="btnSecSubmitTkoh">送出 TKOH 補回</button>
      </div>`;
    body.innerHTML += tkohCheckRows.length ? tkohCheckRows.map((t) => {
      const tkohLog = state.tkohRefilledLogMap[t.item_code] || null;
      const alreadyRefilledTkoh = Boolean(tkohLog && Number(tkohLog.returnedQty) === Number(t.tkoh_returned_qty || 0) && Number(t.tkoh_returned_qty || 0) > 0);
      const badgeCls = alreadyRefilledTkoh ? "badge-refilled" : (t.status === "SHORTAGE" ? "badge-short" : (t.status === "OVER" ? "badge-over" : "badge-ok"));
      const badgeText = alreadyRefilledTkoh
        ? `✓ 已補回 (${tkohLog.returnedQty}件 · ${tkohLog.time})`
        : (t.status === "SHORTAGE" ? `少回 ${t.shortage_qty} → 明天 +${t.next_day_add_qty}` : (t.status === "OVER" ? `多回 ${t.diff_qty}` : "相符 OK"));
      const backupLow = t.backup_baseline > 0 && t.backup_current <= Math.floor(t.backup_baseline * 0.25);
      const backupCls = t.backup_current === 0 && t.backup_baseline > 0 ? "st-redbox" : (backupLow ? "st-stock-low" : "st-stock");
      const typeTag = t.item_type === "Consumable" ? `<span style="font-size:10.5px;color:#475569;background:#e2e8f0;padding:1px 5px;border-radius:4px;margin-left:4px;">消耗品</span>` : "";
      return `
        <div class="admin-card">
          <div class="admin-card-top"><span>${t.item_code} · ${t.item_name}${typeTag}</span><span class="${badgeCls}">${badgeText}</span></div>
          <div class="admin-metrics-grid">
            <div class="metric-pill st-baseline"><span>向TKOH要</span><strong>${t.tkoh_request_qty}</strong></div>
            <div class="metric-pill st-unfulfilled ${t.carry_in_shortage_qty === 0 ? "st-zero" : ""}"><span>前少回滾存</span><strong>${t.carry_in_shortage_qty}</strong></div>
            <div class="metric-pill st-bedside"><span>應回總數</span><strong>${t.expected_return_qty}</strong></div>
            <div class="metric-pill ${backupCls}"><span>Backup 現存</span><strong>${t.backup_current} / ${t.backup_baseline}</strong></div>
            <div class="metric-pill"><span>明追回加數</span><strong>+${t.next_day_add_qty}</strong></div>
          </div>
          <div class="admin-fulfill-row">
            <label>TKOH 實回數: <input type="number" min="0" class="admin-num-input" data-admin-edit="tkoh_returned" data-code="${t.item_code}" value="${t.tkoh_returned_qty}" /></label>
            <button type="button" class="mini-log-btn" data-open-photos="1">查紅箱相片</button>
          </div>
          ${alreadyRefilledTkoh ? `<div class="refilled-meta-note">已於 ${tkohLog.date} ${tkohLog.time}（員工 ${tkohLog.staffId || "-"}）補回 CSSD Backup ${tkohLog.returnedQty} 件，避免重複 Refill。</div>` : ""}
        </div>
      `;
    }).join("") : `<div class="admin-card">目前尚無向 TKOH Request 或待核對項目（勾選右上角「顯示全部物品」可查看全部含消耗品）。</div>`;
  }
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

function openYesterdayRequestsModal() {
  const yStr = getYesterdayStr();
  const yReqs = state.records.filter((r) => r.action === "Request" && r.recordDate === yStr);
  document.getElementById("itemLogModalTitle").textContent = `昨日 (${yStr}) 各 Ward Request 明細`;
  document.getElementById("itemLogModalBody").innerHTML = yReqs.length
    ? groupItemsByDate(yReqs, (r) => r.recordDate).map(([dStr, list]) => `
        <div class="date-group-header"><span>📅 ${dStr}</span><span>${list.length} 筆</span></div>
        <div class="date-group-list">${list.map((r) => {
          const item = state.catalog.find((c) => c.code === r.itemCode);
          const localTag = item && item.localHhh ? ` <span style="color:#b91c1c;">[Local HHH · 不向TKOH要]</span>` : "";
          return `<div class="log-entry-card"><strong>${r.department}</strong> · <strong>${r.itemCode}</strong> (${item ? item.name : r.itemCode}) × <strong>${r.quantity}</strong>${localTag}</div>`;
        }).join("")}</div>
      `).join("")
    : `<div class="log-entry-card">昨日 (${yStr}) 暫無 Ward Request 記錄（第一天啟用為 0）。</div>`;
  document.getElementById("itemLogModal").classList.add("open");
}

function openRedboxPhotosModal() {
  document.getElementById("itemLogModalTitle").textContent = "紅箱現場相片參考（Shiftcheck / Reclaim）";
  const list = [...state.redboxPhotos];
  document.getElementById("itemLogModalBody").innerHTML = list.length
    ? groupItemsByDate(list, (p) => p.date).map(([dStr, grp]) => `
        <div class="date-group-header"><span>📅 ${dStr}</span><span>${grp.length} 張</span></div>
        <div class="date-group-list">${grp.map((p) => `<div class="log-entry-card"><div><strong>${p.ward}</strong> · ${p.date} ${p.time} [${p.action}]（紅箱:${p.redboxTotal} / Bedside:${p.bedsideTotal}）</div><img class="photo-preview-img" src="${p.dataUrl}" alt="${p.photoRef}" /></div>`).join("")}</div>
      `).join("")
    : `<div class="log-entry-card">目前尚未有紅箱相片記錄。</div>`;
  document.getElementById("itemLogModal").classList.add("open");
}

function openDispatchPhotosModal() {
  document.getElementById("itemLogModalTitle").textContent = "CSSD 送出貨物拍照記錄";
  const list = state.redboxPhotos.filter((p) => p.action === "Admin_Ward_Supply");
  document.getElementById("itemLogModalBody").innerHTML = list.length
    ? groupItemsByDate(list, (p) => p.date).map(([dStr, grp]) => `
        <div class="date-group-header"><span>📅 ${dStr}</span><span>${grp.length} 張</span></div>
        <div class="date-group-list">${grp.map((p) => `<div class="log-entry-card"><div><strong>${p.ward}</strong> · ${p.date} ${p.time} [送貨紀錄]（品項:${p.itemCount || 0} / 總件數:${p.totalQty || 0}）</div><img class="photo-preview-img" src="${p.dataUrl}" alt="${p.photoRef}" /></div>`).join("")}</div>
      `).join("")
    : `<div class="log-entry-card">目前尚未有 CSSD 送貨拍照記錄。</div>`;
  document.getElementById("itemLogModal").classList.add("open");
}

function getMaxAllowedRefillForWardItem(ward, code, editType) {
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

async function submitWardSupplySection(scope = "all", btnEl = null) {
  saveAdminState();
  const { wardSupplyRows } = buildAdminSettlementPayload();
  const staffId = state.empId || "";
  const dt = getDateTimeParts();

  const candidateRows = wardSupplyRows.filter((r) => {
    if (r.ward !== state.adminSelectedWard) return false;
    if (scope === "reusable") return r.item_type === "Reusable" && (Number(r.fulfilled_qty || 0) > 0 || Number(r.need_qty || 0) > 0);
    if (scope === "consumable") return r.item_type === "Consumable" && (Number(r.fulfilled_qty || 0) > 0 || Number(r.need_qty || 0) > 0);
    return Number(r.fulfilled_qty || 0) > 0 || Number(r.need_qty || 0) > 0;
  });

  for (const r of candidateRows) {
    const key = wardItemKey(r.ward, r.item_code);
    const maxAvail = getMaxAllowedRefillForWardItem(r.ward, r.item_code, r.item_type);
    if (Number(r.fulfilled_qty || 0) > maxAvail) {
      r.fulfilled_qty = maxAvail;
      if (r.item_type === "Reusable") state.reusableFulfilledMap[key] = maxAvail;
      else state.requestFulfilledMap[key] = maxAvail;
      showToast(`${r.item_code} Backup 現存不足，已上限調整為 ${maxAvail}`);
    }
  }

  const pendingRows = candidateRows.filter((r) => {
    const ful = Number(r.fulfilled_qty || 0);
    if (ful <= 0) return false;
    const key = wardItemKey(r.ward, r.item_code);
    const prevLog = state.wardRefilledLogMap[key];
    return !(prevLog && Number(prevLog.refilledQty) === ful);
  });

  if (!pendingRows.length) {
    const alreadyCount = candidateRows.filter((r) => Number(r.fulfilled_qty || 0) > 0).length;
    if (alreadyCount > 0) {
      const forceAgain = window.confirm("此批項目已標示為「已補」（相同數量），確定要再次做 Refill 送出嗎？");
      if (!forceAgain) {
        showToast("已取消重複 Refill，避免誤補兩次");
        return;
      }
    } else {
      showToast("目前沒有需送出的實補數量");
      return;
    }
  }

  const rowsToSend = pendingRows.length ? pendingRows : candidateRows.filter((r) => Number(r.fulfilled_qty || 0) > 0);
  const origText = btnEl ? btnEl.textContent : "";
  if (btnEl) { btnEl.disabled = true; btnEl.textContent = "送出中..."; }

  try {
    const dispatchPhotoRef = state.dispatchPhotoRef || `DISPATCH_${state.adminSelectedWard}_${dt.recordDate}_${dt.recordTime.replace(/:/g, "")}`;
    const totalSentQty = rowsToSend.reduce((s, x) => s + (Number(x.fulfilled_qty || 0)), 0);

    if (state.dispatchPhotoDataUrl) {
      state.redboxPhotos.unshift({
        photoRef: dispatchPhotoRef,
        date: dt.recordDate,
        time: dt.recordTime,
        ward: state.adminSelectedWard,
        action: "Admin_Ward_Supply",
        itemCount: rowsToSend.length,
        totalQty: totalSentQty,
        redboxTotal: 0,
        bedsideTotal: 0,
        dataUrl: state.dispatchPhotoDataUrl
      });
    }

    for (const r of rowsToSend) {
      await postToGoogleForm("Admin_Ward_Supply", { ...r, staff_id: staffId });
      const key = wardItemKey(r.ward, r.item_code);
      state.wardRefilledLogMap[key] = {
        refilledQty: Number(r.fulfilled_qty || 0),
        date: dt.recordDate,
        time: dt.recordTime,
        staffId,
        type: r.item_type,
        photoRef: state.dispatchPhotoDataUrl ? dispatchPhotoRef : ""
      };
      state.records.unshift({
        action: "Admin_Ward_Supply",
        recordDate: dt.recordDate,
        recordTime: dt.recordTime,
        staffId,
        department: r.ward,
        itemCode: r.item_code,
        quantity: Number(r.fulfilled_qty || 0),
        photoRef: state.dispatchPhotoDataUrl ? dispatchPhotoRef : ""
      });
    }
    state.dispatchPhotoDataUrl = "";
    state.dispatchPhotoRef = "";
    saveLocalState();
    saveAdminState();
    renderAdminScreen();
    renderWard5Numbers();
    showToast(`已送出 ${rowsToSend.length} 筆 ${state.adminSelectedWard} 補貨（含 Request）並標記「已補」`);
  } catch (_) {
    showToast("送出時發生錯誤，已保留本機紀錄");
  } finally {
    if (btnEl) { btnEl.disabled = false; btnEl.textContent = origText; }
  }
}

async function submitTkohBackupSection(btnEl = null) {
  saveAdminState();
  const { tkohCheckRows } = buildAdminSettlementPayload();
  const staffId = state.empId || "";
  const dt = getDateTimeParts();

  const activeTkohRows = tkohCheckRows.filter((t) => Number(t.tkoh_returned_qty || 0) > 0 || Number(t.expected_return_qty || 0) > 0);
  const pendingTkoh = activeTkohRows.filter((t) => {
    const retQ = Number(t.tkoh_returned_qty || 0);
    if (retQ <= 0) return false;
    const prevLog = state.tkohRefilledLogMap[t.item_code];
    return !(prevLog && Number(prevLog.returnedQty) === retQ);
  });

  if (!pendingTkoh.length) {
    const alreadyCount = activeTkohRows.filter((t) => Number(t.tkoh_returned_qty || 0) > 0).length;
    if (alreadyCount > 0) {
      const forceAgain = window.confirm("TKOH 回貨補回 CSSD Backup 已標示為「已補」（相同數量），確定要再次送出嗎？");
      if (!forceAgain) {
        showToast("已取消重複送出 TKOH 補回");
        return;
      }
    } else {
      showToast("目前沒有需補回 CSSD Backup 的 TKOH 數量");
      return;
    }
  }

  const rowsToSend = pendingTkoh.length ? pendingTkoh : activeTkohRows.filter((t) => Number(t.tkoh_returned_qty || 0) > 0);
  const origText = btnEl ? btnEl.textContent : "";
  if (btnEl) { btnEl.disabled = true; btnEl.textContent = "送出中..."; }

  try {
    for (const t of rowsToSend) {
      await postToGoogleForm("Admin_TKOH_Check", { ...t, staff_id: staffId });
      state.tkohRefilledLogMap[t.item_code] = {
        returnedQty: Number(t.tkoh_returned_qty || 0),
        date: dt.recordDate,
        time: dt.recordTime,
        staffId
      };
    }
    saveAdminState();
    renderAdminScreen();
    renderWard5Numbers();
    showToast(`已獨立送出 ${rowsToSend.length} 筆 TKOH 補回 CSSD Backup 並標記「已補」`);
  } catch (_) {
    showToast("送出時發生錯誤，已保留本機紀錄");
  } finally {
    if (btnEl) { btnEl.disabled = false; btnEl.textContent = origText; }
  }
}

async function syncFromFormResponsesCsv(opts = { silent: true }) {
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
      const url = `${EXPORT_BASE}&gid=${gid}&_t=${Date.now()}`;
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
            if (itemObj && itemObj.reusable) {
              state.reusableCarryOverMap[key] = nextCarry;
            } else {
              state.requestCarryOverMap[key] = nextCarry;
            }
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
          action, recordDate: recDate, recordTime: recTime, staffId, department, itemCode,
          quantity, bedNo, redboxQty, bedsideQty, unplacedFindQty, photoRef, remark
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

    saveLocalState();
    saveAdminState();
    refreshWorkdayBanner();
    if (!opts.silent) showToast(`已同步 ${fetched.length} 筆雲端紀錄`);
  } else if (!opts.silent) {
    showToast("雲端紀錄尚無新資料或為本機快取");
  }
}

function bindAdminSyncEvents() {
  document.getElementById("homeAdminTrigger").addEventListener("click", () => {
    state.adminTapCount += 1;
    clearTimeout(state.adminTapTimer);
    state.adminTapTimer = setTimeout(() => { state.adminTapCount = 0; }, 1500);
    if (state.adminTapCount >= 5) {
      state.adminTapCount = 0; clearTimeout(state.adminTapTimer);
      navigateTo("screen-admin"); showToast("已進入 CSSD Admin Page");
    } else if (state.adminTapCount >= 2) {
      showToast(`再按 ${5 - state.adminTapCount} 下進入 Admin Page`);
    }
  });

  document.getElementById("btnAdminBack").addEventListener("click", () => { saveAdminState(); navigateTo("screen-home"); });
  document.getElementById("btnAdminRecalc").addEventListener("click", async () => {
    await syncFromFormResponsesCsv({ silent: false });
    renderAdminScreen();
  });
  document.getElementById("tabBtnWardSupply").addEventListener("click", () => { state.adminTab = "ward"; renderAdminScreen(); });
  document.getElementById("tabBtnTkohCheck").addEventListener("click", () => { state.adminTab = "tkoh"; renderAdminScreen(); });

  document.getElementById("adminWardSelect").addEventListener("change", async (e) => {
    const nextWard = e.target.value;
    state.adminSelectedWard = nextWard;
    state.dept = nextWard;
    restoreActiveWorkStateForDept(nextWard);
    saveAdminState();
    saveLocalState();
    await fetchAndCacheWardData(nextWard, false);
    renderAdminScreen();
    showToast(`已將本機病房切換並鎖定為 ${nextWard}`);
  });

  document.getElementById("chkAdminShowAll").addEventListener("change", (e) => {
    state.adminOnlyNeedOrRequest = !Boolean(e.target.checked);
    saveAdminState();
    renderAdminScreen();
  });

  document.getElementById("btnViewRedboxPhotos").addEventListener("click", openRedboxPhotosModal);
  document.getElementById("btnCaptureDispatchPhoto").addEventListener("click", () => document.getElementById("dispatchPhotoInput").click());
  document.getElementById("dispatchPhotoInput").addEventListener("change", async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const dataUrl = await compressImageFile(file);
    const dt = getDateTimeParts();
    state.dispatchPhotoDataUrl = dataUrl;
    state.dispatchPhotoRef = `DISPATCH_${state.adminSelectedWard}_${dt.recordDate}_${dt.recordTime.replace(/:/g, "")}`;
    renderAdminScreen();
    showToast("已拍攝 CSSD 送貨相片");
  });
  document.getElementById("btnViewDispatchPhotos").addEventListener("click", openDispatchPhotosModal);

  document.getElementById("adminFooterBar").addEventListener("click", async (e) => {
    if (e.target.closest("#btnViewYesterdayReq")) {
      openYesterdayRequestsModal();
    } else if (e.target.closest("#btnSubmitWardUnified")) {
      const b = e.target.closest("#btnSubmitWardUnified");
      await submitWardSupplySection("all", b);
    } else if (e.target.closest("#btnSubmitTkohOnly")) {
      const b = e.target.closest("#btnSubmitTkohOnly");
      await submitTkohBackupSection(b);
    }
  });

  document.getElementById("adminBodyContainer").addEventListener("click", async (e) => {
    if (e.target.closest("#btnSecSubmitWardAll")) {
      const b = e.target.closest("#btnSecSubmitWardAll");
      await submitWardSupplySection("all", b);
    } else if (e.target.closest("#btnSecSubmitTkoh")) {
      const b = e.target.closest("#btnSecSubmitTkoh");
      await submitTkohBackupSection(b);
    }
  }, true);

  document.getElementById("adminBodyContainer").addEventListener("input", (e) => {
    const inp = e.target.closest("[data-admin-edit]");
    if (!inp) return;
    let val = Math.max(0, Number(inp.value || 0));
    if (inp.dataset.adminEdit === "reusable_fulfilled" || inp.dataset.adminEdit === "req_fulfilled") {
      const parts = String(inp.dataset.key || "").split("::");
      const wName = parts[0] || state.adminSelectedWard;
      const iCode = parts[1] || "";
      const maxAvail = getMaxAllowedRefillForWardItem(wName, iCode, inp.dataset.adminEdit);
      if (val > maxAvail) {
        val = maxAvail;
        inp.value = String(maxAvail);
        showToast(`${iCode} CSSD Backup 現存僅剩 ${maxAvail}，無法補出更多`);
      }
      if (inp.dataset.adminEdit === "reusable_fulfilled") state.reusableFulfilledMap[inp.dataset.key] = val;
      if (inp.dataset.adminEdit === "req_fulfilled") state.requestFulfilledMap[inp.dataset.key] = val;
    }
    if (inp.dataset.adminEdit === "tkoh_returned") state.tkohReturnedMap[inp.dataset.code] = val;
    saveAdminState();
    renderAdminScreen();
    renderWard5Numbers();
  });

  document.getElementById("adminBodyContainer").addEventListener("click", (e) => {
    const bedBtn = e.target.closest("[data-open-bedside-beds]");
    if (bedBtn) { openBedsideBedsModal(bedBtn.dataset.openBedsideBeds, bedBtn.dataset.bedsideWard || state.dept); return; }
    if (e.target.closest("[data-open-photos]")) openRedboxPhotosModal();
  });
}

bindAdminSyncEvents();
