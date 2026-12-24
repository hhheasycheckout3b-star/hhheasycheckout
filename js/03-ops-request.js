
function getFilteredModePool() {
  return state.catalog.filter((c) => {
    if (!c.reusable) return false;
    const baseQty = Number(c.baselineQty ?? 0);
    if (baseQty <= 0 && !SPECIAL_TKOH_REQUEST_CODES.has(c.code)) return false;
    if (state.opMode === "Return") {
      return getReturnableStats(c.code).maxReturnable > 0;
    }
    return true;
  });
}

function openOperation(mode) {
  state.opMode = mode;
  const pool = getFilteredModePool();

  if (mode === "Return") {
    const rows = [];
    pool.forEach((c) => {
      const canRet = getReturnableStats(c.code).maxReturnable;
      if (canRet <= 0) return;
      const bedEntries = c.bedside ? getBedsideReturnableEntries(c.code) : [];
      rows.push({
        uid: state.nextUid++,
        code: c.code,
        qty: 0,
        bedNos: [],
        lockedBedNo: null,
        bedEntries
      });
    });
    state.opRows = rows;
  } else {
    state.opRows = [
      { uid: state.nextUid++, code: "", qty: 1, bedNos: [""] },
      { uid: state.nextUid++, code: "", qty: 1, bedNos: [""] }
    ];
  }

  const header = document.getElementById("opHeader");
  const title = document.getElementById("opHeaderTitle");
  header.className = "op-header";
  if (mode === "Return") {
    header.classList.add("mode-return");
    title.textContent = "歸還物品";
  } else {
    title.textContent = "拿取物品";
  }

  document.getElementById("extraContextBar").innerHTML =
    `<span>部門：<strong>${state.dept}</strong> · 員工：<strong>${state.empId || "-"}</strong></span>`;

  renderOpScreen();
  navigateTo("screen-op");
}

function renderOpScreen() {
  const container = document.getElementById("opRowsContainer");
  const rowCls = state.opMode === "Return" ? "mode-return" : "";
  container.innerHTML = "";
  const listPool = getFilteredModePool();

  if (state.opMode === "Return" && !state.opRows.length) {
    container.innerHTML = `<div class="empty-return-box">目前 <strong>${state.dept}</strong> 沒有可歸還數量大於 0 的物品<br/>（已歸還或已入紅箱的項目不會顯示）</div>`;
    return;
  }

  state.opRows.forEach((row, idx) => {
    const matched = state.catalog.find((c) => c.code === row.code);
    if (state.opMode === "Return" && matched && getReturnableStats(matched.code).maxReturnable <= 0) {
      return;
    }
    const baseQty = matched ? Number(matched.baselineQty ?? 0) : 0;
    const maxQty = row.code ? getItemMaxAllowedQty(row.code, null, row.uid) : null;
    if (row.code && maxQty !== null && row.qty > maxQty) row.qty = maxQty;
    syncBedNosArray(row);

    let infoText = matched ? `Baseline: ${baseQty}` : "Baseline: 0";
    if (matched && state.opMode === "Return") {
      const totalSt = getReturnableStats(matched.code);
      infoText = `總可歸還: ${totalSt.maxReturnable}<br/>(已拿 ${totalSt.takenQty})`;
    } else if (matched) {
      const bedsideQty = state.bedsideActiveItems.filter((x) => x.code === matched.code).reduce((s, x) => s + (Number(x.qty) || 0), 0);
      const redboxQty = state.redboxItems.filter((x) => x.code === matched.code).reduce((s, x) => s + (Number(x.qty) || 0), 0);
      const unplacedQty = state.findItems.filter((x) => x.code === matched.code).reduce((s, x) => s + (Number(x.qty) || 0), 0);
      const key = wardItemKey(state.dept, matched.code);
      const carryQty = Number(state.reusableCarryOverMap[key] || 0);
      const fulQty = Number(state.reusableFulfilledMap[key] || 0);
      const unfulfilledQty = Math.max(0, carryQty - fulQty);
      const rawStock = Math.max(0, baseQty - bedsideQty - redboxQty - unplacedQty - unfulfilledQty);
      infoText = SPECIAL_TKOH_REQUEST_CODES.has(matched.code)
        ? `Baseline: ${baseQty}<br/>Stock: ${rawStock}<br/>(可超補)`
        : `Baseline: ${baseQty}<br/>可拿 Stock: ${maxQty}`;
    }

    const codeLabel = matched ? `[${idx + 1}]: ${matched.code}` : `[${idx + 1}]: (Code)`;
    const showBedSlots = matched && matched.bedside && state.opMode === "Takeout" && row.qty > 0;

    let bedSlotsHtml = "";
    if (showBedSlots) {
      bedSlotsHtml = `<div class="bedno-multi-box">
          <div>🛏️ Bedside 物品（${row.qty} 件，每件可選填不同床號）：</div>
          ${row.bedNos.map((bn, bIdx) => `
            <div class="bedno-slot-row">
              <span>第 ${bIdx + 1} 件床號：</span>
              <input type="text" data-action="bedslot" data-idx="${idx}" data-bidx="${bIdx}" placeholder="床號 ${bIdx + 1}" value="${bn || ""}" />
            </div>
          `).join("")}
        </div>`;
    } else if (state.opMode === "Return" && matched && matched.bedside && row.qty > 0) {
      const entries = Array.isArray(row.bedEntries) && row.bedEntries.length ? row.bedEntries : getBedsideReturnableEntries(matched.code);
      const unitBeds = [];
      entries.forEach((e) => {
        const cnt = Math.max(1, Number(e.maxReturnable) || 1);
        for (let k = 0; k < cnt; k++) unitBeds.push(e.bedNo || "");
      });
      for (let s = 0; s < row.qty; s++) {
        if (!row.bedNos[s] && unitBeds[s]) row.bedNos[s] = unitBeds[s];
      }
      bedSlotsHtml = `<div class="bedno-multi-box">
          <div>🛏️ 已選歸還 <strong>${row.qty}</strong> 件 ${matched.code}，請選擇對應的 <strong>${row.qty}</strong> 張床：</div>
          ${row.bedNos.map((selectedBed, sIdx) => {
            const optsHtml = entries.length
              ? entries.map((e) => `<option value="${e.bedNo}" ${(selectedBed || "") === e.bedNo ? "selected" : ""}>${e.bedNo ? `床號 ${e.bedNo}` : "未填床號"}（可還 ${e.maxReturnable} 件${e.recordTime ? ` · ${e.recordTime}` : ""}）</option>`).join("")
              : `<option value="">未填床號</option>`;
            return `
              <div class="bedno-slot-row">
                <span>第 ${sIdx + 1} 件：</span>
                <select class="item-select" data-action="retbedslot" data-idx="${idx}" data-bidx="${sIdx}">${optsHtml}</select>
              </div>
            `;
          }).join("")}
        </div>`;
    }

    const card = document.createElement("div");
    card.className = `item-card ${rowCls}`;
    card.innerHTML = `
      <div class="item-top-grid">
        <div class="item-left-col">
          <div class="code-header-box">
            <button class="trash-btn" data-action="clear" data-idx="${idx}" title="移除此列">🗑️</button>
            <span>${codeLabel}</span>
          </div>
          <select class="item-select" data-action="select" data-idx="${idx}">
            <option value="">選擇物品...</option>
            ${listPool.map((c) => {
              const availTag = state.opMode === "Takeout" && !SPECIAL_TKOH_REQUEST_CODES.has(c.code)
                ? ` (剩 ${getAvailableStockForTakeout(c.code, row.uid)})`
                : "";
              return `<option value="${c.code}" ${row.code === c.code ? "selected" : ""}>${c.code} - ${c.name}${availTag}</option>`;
            }).join("")}
          </select>
        </div>
        <div class="shelf-box">${infoText}</div>
      </div>
      ${bedSlotsHtml}
      <div class="qty-stepper-row">
        <button class="stepper-btn" data-action="dec" data-idx="${idx}">-</button>
        <div class="qty-value">${row.qty}</div>
        <button class="stepper-btn" data-action="inc" data-idx="${idx}">+</button>
      </div>
    `;
    container.appendChild(card);
  });
}

function getActiveOpItems() {
  const list = [];
  state.opRows.forEach((r) => {
    if (!r.code || r.qty <= 0) return;
    const item = state.catalog.find((c) => c.code === r.code);
    const isBedside = Boolean(item && item.bedside);
    if (isBedside && (state.opMode === "Takeout" || state.opMode === "Return")) {
      for (let i = 0; i < r.qty; i++) {
        list.push({
          code: r.code,
          name: item ? item.name : r.code,
          qty: 1,
          bedNo: (r.bedNos && r.bedNos[i]) ? r.bedNos[i].trim() : "",
          forceBedside: state.opMode === "Takeout"
        });
      }
    } else {
      list.push({
        code: r.code,
        name: item ? item.name : r.code,
        qty: Number(r.qty),
        bedNo: "",
        forceBedside: false
      });
    }
  });
  return list;
}

function renderConfirmScreen() {
  const items = getActiveOpItems();
  const totalQty = items.reduce((s, x) => s + x.qty, 0);
  document.getElementById("confirmEmpRow").textContent = `員工編號: ${state.empId || "未填寫"}`;
  document.getElementById("confirmDeptRow").textContent = `部門: ${state.dept} (${state.opMode})`;
  document.getElementById("confirmTotalRow").textContent = `${items.length} 筆／共 ${totalQty} 件`;
  document.getElementById("confirmListArea").innerHTML = items.length
    ? items.map((x) => `<div class="confirm-line-card"><span>${x.code} — ${x.name}${x.bedNo ? ` (床號: ${x.bedNo})` : ""}</span><span>數量：${x.qty}</span></div>`).join("")
    : `<div style="text-align:center;font-weight:700;color:#555;padding:16px;">尚未選擇物品或數量為 0</div>`;
}

function getConsumablePool() {
  return state.catalog.filter((c) => {
    if (SPECIAL_TKOH_REQUEST_CODES.has(c.code)) return false;
    return c.reusable === false && Number(c.baselineQty ?? 0) > 0;
  });
}

function getConsumableBaselineLimit(code) {
  if (!code) return 0;
  if (SPECIAL_TKOH_REQUEST_CODES.has(code)) return 999;
  const item = state.catalog.find((c) => c.code === code);
  return Math.max(0, Number(item ? (item.baselineQty ?? 0) : 0));
}

function getTodayRequestedMapForCurrentDept() {
  const today = getTodayStr();
  const map = {};
  state.records
    .filter((r) => r.action === "Request" && r.recordDate === today && r.department === state.dept)
    .forEach((r) => {
      map[r.itemCode] = (map[r.itemCode] || 0) + (Number(r.quantity) || 0);
    });
  return map;
}

function openRequestScreen() {
  const baseMap = getTodayRequestedMapForCurrentDept();
  state.reqDraftMap = { ...baseMap };
  state.reqNewRows = [{ uid: state.reqNextUid++, code: "", qty: 1 }];
  renderRequestScreen();
  navigateTo("screen-request");
}

function getReqOtherRowsQty(code, excludeUid) {
  return state.reqNewRows
    .filter((r) => r.code === code && r.uid !== excludeUid)
    .reduce((s, r) => s + (Number(r.qty) || 0), 0);
}

function renderRequestScreen() {
  document.getElementById("reqContextBar").innerHTML =
    `<span>部門：<strong>${state.dept}</strong> · 員工：<strong>${state.empId || "-"}</strong></span><span>日期：<strong>${getTodayStr()}</strong></span>`;

  const pool = getConsumablePool();
  const newRowsZone = document.getElementById("reqNewRowsZone");

  newRowsZone.innerHTML = state.reqNewRows.map((row, idx) => {
    const baseLimit = getConsumableBaselineLimit(row.code);
    const alreadyInDraft = Number(state.reqDraftMap[row.code] || 0);
    const otherRowsQ = row.code ? getReqOtherRowsQty(row.code, row.uid) : 0;
    const maxAddable = row.code ? Math.max(0, baseLimit - alreadyInDraft - otherRowsQ) : 99;
    if (row.code && row.qty > maxAddable) {
      row.qty = Math.max(0, maxAddable);
    }
    const hintText = row.code
      ? `Baseline 上限：${baseLimit} · 今日已申：${alreadyInDraft} · 尚可再加：${maxAddable}`
      : "Baseline 上限：請先選擇消耗品";

    return `
      <div class="req-add-card">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
          <strong style="font-size:12.5px;color:#4c1d95;">項目 [${idx + 1}]</strong>
          ${state.reqNewRows.length > 1 ? `<button type="button" class="trash-btn" data-req-row-remove="${row.uid}" title="刪除此項目">🗑️</button>` : ""}
        </div>
        <select class="item-select" data-req-row-select="${row.uid}">
          <option value="">選擇消耗品...</option>
          ${pool.map((c) => `<option value="${c.code}" ${row.code === c.code ? "selected" : ""}>${c.code} - ${c.name} (Baseline:${c.baselineQty})</option>`).join("")}
        </select>
        <div style="font-size:12px;font-weight:800;color:#4c1d95;">${hintText}</div>
        <div class="qty-stepper-row">
          <button type="button" class="stepper-btn" data-req-row-dec="${row.uid}">-</button>
          <div class="qty-value">${row.qty}</div>
          <button type="button" class="stepper-btn" data-req-row-inc="${row.uid}">+</button>
        </div>
      </div>
    `;
  }).join("");

  const todayListZone = document.getElementById("reqTodayListZone");
  const entries = Object.entries(state.reqDraftMap).filter(([, q]) => Number(q) > 0);

  if (!entries.length) {
    todayListZone.innerHTML = `<div class="req-today-card" style="color:#5b21b6;text-align:center;">今天（${state.dept}）尚未有消耗品 Request 紀錄</div>`;
    return;
  }

  todayListZone.innerHTML = entries.map(([code, qty]) => {
    const item = state.catalog.find((c) => c.code === code);
    const name = item ? item.name : code;
    const limit = getConsumableBaselineLimit(code);
    return `
      <div class="req-today-card">
        <div class="req-card-top">
          <span>${code} · ${name}</span>
          <span>已申 ${qty} / 上限 ${limit}</span>
        </div>
        <div class="req-adjust-row">
          <button type="button" class="req-mini-btn" data-req-inc="${code}" title="增加數量">+</button>
          <span style="font-size:15px;font-weight:900;">${qty} 件</span>
          <button type="button" class="req-mini-btn" data-req-dec="${code}" title="調低數量">-</button>
        </div>
      </div>
    `;
  }).join("");
}

document.getElementById("btnGoRequest").addEventListener("click", openRequestScreen);
document.getElementById("btnReqBack").addEventListener("click", () => navigateTo("screen-home"));
document.getElementById("btnReqAddMoreRow").addEventListener("click", () => {
  state.reqNewRows.push({ uid: state.reqNextUid++, code: "", qty: 1 });
  renderRequestScreen();
});
document.getElementById("btnReqReload").addEventListener("click", async () => {
  await syncFromFormResponsesCsv({ silent: false });
  renderRequestScreen();
});

document.getElementById("reqNewRowsZone").addEventListener("change", (e) => {
  const sel = e.target.closest("[data-req-row-select]");
  if (!sel) return;
  const uid = Number(sel.dataset.reqRowSelect);
  const row = state.reqNewRows.find((r) => r.uid === uid);
  if (!row) return;
  row.code = sel.value;
  row.qty = 1;
  renderRequestScreen();
});

document.getElementById("reqNewRowsZone").addEventListener("click", (e) => {
  const remBtn = e.target.closest("[data-req-row-remove]");
  if (remBtn) {
    const uid = Number(remBtn.dataset.reqRowRemove);
    state.reqNewRows = state.reqNewRows.filter((r) => r.uid !== uid);
    if (!state.reqNewRows.length) state.reqNewRows.push({ uid: state.reqNextUid++, code: "", qty: 1 });
    renderRequestScreen();
    return;
  }
  const incBtn = e.target.closest("[data-req-row-inc]");
  if (incBtn) {
    const uid = Number(incBtn.dataset.reqRowInc);
    const row = state.reqNewRows.find((r) => r.uid === uid);
    if (!row) return;
    if (!row.code) {
      row.qty += 1;
      renderRequestScreen();
      return;
    }
    const limit = getConsumableBaselineLimit(row.code);
    const alreadyInDraft = Number(state.reqDraftMap[row.code] || 0);
    const otherRowsQ = getReqOtherRowsQty(row.code, row.uid);
    const maxAddable = Math.max(0, limit - alreadyInDraft - otherRowsQ);
    if (row.qty >= maxAddable) {
      showToast(`不可超過 Baseline 上限（${limit}）`);
      return;
    }
    row.qty += 1;
    renderRequestScreen();
    return;
  }
  const decBtn = e.target.closest("[data-req-row-dec]");
  if (decBtn) {
    const uid = Number(decBtn.dataset.reqRowDec);
    const row = state.reqNewRows.find((r) => r.uid === uid);
    if (!row) return;
    row.qty = Math.max(1, row.qty - 1);
    renderRequestScreen();
  }
});

document.getElementById("reqTodayListZone").addEventListener("click", (e) => {
  const incBtn = e.target.closest("[data-req-inc]");
  const decBtn = e.target.closest("[data-req-dec]");
  if (incBtn) {
    const code = incBtn.dataset.reqInc;
    const limit = getConsumableBaselineLimit(code);
    const cur = Number(state.reqDraftMap[code] || 0);
    if (cur >= limit) {
      showToast(`${code} 已達 Baseline 上限 ${limit}，不可再加`);
      return;
    }
    state.reqDraftMap[code] = cur + 1;
    renderRequestScreen();
  } else if (decBtn) {
    const code = decBtn.dataset.reqDec;
    const nextVal = Math.max(0, (Number(state.reqDraftMap[code]) || 0) - 1);
    if (nextVal === 0) delete state.reqDraftMap[code];
    else state.reqDraftMap[code] = nextVal;
    renderRequestScreen();
  }
});

document.getElementById("btnReqSaveSubmit").addEventListener("click", async () => {
  if (!state.empId) {
    showToast("請先輸入員工編號");
    return;
  }
  for (const row of state.reqNewRows) {
    if (!row.code || Number(row.qty) <= 0) continue;
    const limit = getConsumableBaselineLimit(row.code);
    const curQ = Number(state.reqDraftMap[row.code] || 0);
    if (curQ + Number(row.qty) > limit) {
      showToast(`${row.code} 總數不能超過 Baseline（${limit}）`);
      return;
    }
    state.reqDraftMap[row.code] = curQ + Number(row.qty);
  }
  state.reqNewRows = [{ uid: state.reqNextUid++, code: "", qty: 1 }];
  const today = getTodayStr();
  const origMap = getTodayRequestedMapForCurrentDept();
  const allCodes = Array.from(new Set([...Object.keys(origMap), ...Object.keys(state.reqDraftMap)]));
  const changes = [];

  for (const code of allCodes) {
    const oldQ = Number(origMap[code] || 0);
    const newQ = Number(state.reqDraftMap[code] || 0);
    const limit = getConsumableBaselineLimit(code);
    if (newQ > limit) {
      showToast(`${code} 超過 Baseline 上限 ${limit}，請調低`);
      return;
    }
    if (newQ !== oldQ) {
      changes.push({ code, delta: newQ - oldQ, finalQty: newQ });
    }
  }

  if (!changes.length) {
    showToast("今日 Request 數量未有變動");
    navigateTo("screen-home");
    return;
  }

  const btn = document.getElementById("btnReqSaveSubmit");
  btn.disabled = true;
  btn.textContent = "儲存中...";
  const dt = getDateTimeParts();

  try {
    state.records = state.records.filter(
      (r) => !(r.action === "Request" && r.recordDate === today && r.department === state.dept)
    );

    for (const [code, qty] of Object.entries(state.reqDraftMap)) {
      if (Number(qty) > 0) {
        state.records.unshift({
          action: "Request",
          recordDate: today,
          recordTime: dt.recordTime,
          staffId: state.empId,
          department: state.dept,
          itemCode: code,
          quantity: Number(qty)
        });
      }
    }

    for (const ch of changes) {
      await postToGoogleForm("Request", {
        record_date: dt.recordDate,
        record_time: dt.recordTime,
        staff_id: state.empId,
        department: state.dept,
        item_code: ch.code,
        quantity: ch.delta
      });
    }

    saveLocalState();
    showToast(`已更新今日 Request（${changes.length} 項變動）`);
    navigateTo("screen-home");
  } catch (_) {
    showToast("送出時發生錯誤");
  } finally {
    btn.disabled = false;
    btn.textContent = "確認儲存今日 Request";
  }
});

document.getElementById("btnOpBack").addEventListener("click", () => navigateTo("screen-home"));

document.getElementById("btnOpBarcodeScan").addEventListener("click", () => {
  const pool = getFilteredModePool();
  if (!pool.length) { showToast(state.opMode === "Return" ? "目前沒有可歸還 > 0 的物品" : "目前無符合物品"); return; }
  const pick = pool[Math.floor(Math.random() * pool.length)];
  const maxQty = getItemMaxAllowedQty(pick.code);
  if (maxQty <= 0) { showToast(`${pick.code} 目前可操作數量為 0`); return; }
  const row = state.opRows.find((r) => !r.code) || state.opRows[0];
  row.code = pick.code;
  row.qty = Math.min(Math.max(row.qty, 1), maxQty);
  syncBedNosArray(row);
  renderOpScreen();
  showToast(`已掃描 ${pick.code} (${pick.name})`);
});

document.getElementById("btnAddRow").addEventListener("click", () => {
  state.opRows.push({ uid: state.nextUid++, code: "", qty: 1, bedNos: [""] });
  renderOpScreen();
});

document.getElementById("opRowsContainer").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-action]");
  if (!btn) return;
  const idx = Number(btn.dataset.idx);
  const row = state.opRows[idx];
  if (!row) return;

  if (btn.dataset.action === "inc") {
    if (!row.code) {
      row.qty += 1;
      syncBedNosArray(row);
    } else {
      const maxQty = getItemMaxAllowedQty(row.code, null, row.uid);
      if (row.qty >= maxQty) {
        showToast(state.opMode === "Return" ? `最多可歸還 ${maxQty} 件` : `現有庫存僅剩 ${maxQty} 件，不能超過實際可用數量`);
        return;
      }
      row.qty += 1;
      syncBedNosArray(row);
    }
  }
  if (btn.dataset.action === "dec") {
    row.qty = Math.max(0, row.qty - 1);
    syncBedNosArray(row);
  }
  if (btn.dataset.action === "clear") {
    state.opRows.splice(idx, 1);
  }
  renderOpScreen();
});

document.getElementById("opRowsContainer").addEventListener("input", (e) => {
  const bedInp = e.target.closest("[data-action='bedslot']");
  if (!bedInp) return;
  const idx = Number(bedInp.dataset.idx);
  const bIdx = Number(bedInp.dataset.bidx);
  const row = state.opRows[idx];
  if (!row) return;
  syncBedNosArray(row);
  row.bedNos[bIdx] = bedInp.value;
});

document.getElementById("opRowsContainer").addEventListener("change", (e) => {
  const sel = e.target.closest("[data-action='select']");
  const retBedSel = e.target.closest("[data-action='retbedslot']");
  if (retBedSel) {
    const idx = Number(retBedSel.dataset.idx);
    const bIdx = Number(retBedSel.dataset.bidx);
    const row = state.opRows[idx];
    if (!row) return;
    syncBedNosArray(row);
    row.bedNos[bIdx] = retBedSel.value;
    return;
  }
  if (!sel) return;
  const idx = Number(sel.dataset.idx);
  const row = state.opRows[idx];
  if (!row) return;
  row.code = sel.value;
  if (row.code) {
    const maxQty = getItemMaxAllowedQty(row.code, null, row.uid);
    row.qty = state.opMode === "Return" ? 0 : Math.min(Math.max(row.qty, 1), maxQty);
    syncBedNosArray(row);
  }
  renderOpScreen();
});

document.getElementById("btnGoConfirmFromOp").addEventListener("click", () => {
  const items = getActiveOpItems();
  if (!items.length) { showToast("請至少選擇 1 項數量 > 0 的物品"); return; }

  if (state.opMode === "Return") {
    for (const it of items) {
      const st = getReturnableStats(it.code);
      if (it.qty > st.maxReturnable) {
        showToast(`${it.code} 歸還數量 (${it.qty}) 超過可歸還上限 (${st.maxReturnable})`);
        return;
      }
    }
  } else if (state.opMode === "Takeout") {
    const grouped = {};
    items.forEach((it) => { grouped[it.code] = (grouped[it.code] || 0) + it.qty; });
    for (const [code, totalReq] of Object.entries(grouped)) {
      const avail = getAvailableStockForTakeout(code);
      if (totalReq > avail) {
        showToast(`${code} 拿取數量 (${totalReq}) 超過現有庫存 (${avail})`);
        return;
      }
    }
  }
  navigateTo("screen-confirm");
});

document.getElementById("btnConfirmBack").addEventListener("click", () => navigateTo("screen-op"));

document.getElementById("btnConfirmSubmit").addEventListener("click", async () => {
  const items = getActiveOpItems();
  if (!items.length) { showToast("沒有可送出的項目"); return; }
  if (!state.empId) { showToast("請先輸入員工編號"); return; }
  const btn = document.getElementById("btnConfirmSubmit");
  btn.disabled = true; btn.textContent = "送出中...";
  const dt = getDateTimeParts();

  try {
    for (const it of items) {
      const item = state.catalog.find((c) => c.code === it.code);
      const isBedsideOp = Boolean(it.forceBedside || (item && item.bedside && state.opMode === "Takeout"));
      const action = isBedsideOp ? "Bedside" : state.opMode;

      await postToGoogleForm(action, {
        record_date: dt.recordDate, record_time: dt.recordTime, staff_id: state.empId,
        department: state.dept, item_code: it.code, quantity: it.qty, bed_no: it.bedNo || ""
      });

      state.records.unshift({
        action, recordDate: dt.recordDate, recordTime: dt.recordTime, staffId: state.empId,
        department: state.dept, itemCode: it.code, quantity: it.qty, bedNo: it.bedNo || ""
      });

      if (item && item.reusable) {
        if (action === "Bedside") {
          const cleanBed = (it.bedNo || "").trim();
          const existingBs = state.bedsideActiveItems.find((b) => b.code === it.code && (b.bedNo || "").trim() === cleanBed);
          if (existingBs) {
            existingBs.qty += it.qty;
          } else {
            state.bedsideActiveItems.push({
              id: "BS-" + Date.now() + "-" + Math.random().toString(36).slice(2, 5),
              code: it.code,
              name: it.name,
              qty: it.qty,
              bedNo: cleanBed
            });
          }
        } else if (action === "Takeout") {
          const existingFind = state.findItems.find((f) => f.code === it.code && (f.origin || "find") === "find");
          if (existingFind) {
            existingFind.qty += it.qty;
          } else {
            state.findItems.push({
              id: "RB-" + Date.now() + "-" + Math.random().toString(36).slice(2, 5),
              code: it.code,
              name: it.name,
              qty: it.qty,
              origin: "find"
            });
          }
        } else if (action === "Return") {
          let rem = it.qty;
          const targetBed = (it.bedNo || "").trim();
          if (targetBed) {
            for (let i = state.bedsideActiveItems.length - 1; i >= 0 && rem > 0; i--) {
              if (state.bedsideActiveItems[i].code === it.code && (state.bedsideActiveItems[i].bedNo || "").trim() === targetBed) {
                const take = Math.min(rem, state.bedsideActiveItems[i].qty);
                state.bedsideActiveItems[i].qty -= take;
                rem -= take;
                if (state.bedsideActiveItems[i].qty <= 0) state.bedsideActiveItems.splice(i, 1);
              }
            }
          }
          for (let i = state.bedsideActiveItems.length - 1; i >= 0 && rem > 0; i--) {
            if (state.bedsideActiveItems[i].code === it.code) {
              const take = Math.min(rem, state.bedsideActiveItems[i].qty);
              state.bedsideActiveItems[i].qty -= take;
              rem -= take;
              if (state.bedsideActiveItems[i].qty <= 0) state.bedsideActiveItems.splice(i, 1);
            }
          }
          for (let i = state.findItems.length - 1; i >= 0 && rem > 0; i--) {
            if (state.findItems[i].code === it.code) {
              const take = Math.min(rem, state.findItems[i].qty);
              state.findItems[i].qty -= take;
              rem -= take;
              if (state.findItems[i].qty <= 0) state.findItems.splice(i, 1);
            }
          }
        }
      }
    }
    saveLocalState();
    showToast(`已登記 ${items.length} 筆 ${state.opMode} 並更新庫存`);
    navigateTo("screen-home");
  } catch (_) {
    showToast("送出時發生錯誤");
  } finally {
    btn.disabled = false; btn.textContent = "確認送出";
  }
});
