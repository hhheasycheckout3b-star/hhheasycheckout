// 直接沿用你提供的 js/03-ops-request.js（主選單按鈕與操作畫面邏輯）
function getFilteredModePool() {
  return state.catalog.filter((c) => c.reusable && (Number(c.baselineQty ?? 0) > 0 || SPECIAL_TKOH_REQUEST_CODES.has(c.code)) && (state.opMode !== "Return" || getReturnableStats(c.code).maxReturnable > 0));
}
function openOperation(mode) {
  state.opMode = mode;
  state.opRows = mode === "Return"
    ? getFilteredModePool().map((c) => ({ uid: state.nextUid++, code: c.code, qty: 0, bedNos: [], bedEntries: c.bedside ? getBedsideReturnableEntries(c.code) : [] }))
    : [{ uid: state.nextUid++, code: "", qty: 1, bedNos: [""] }, { uid: state.nextUid++, code: "", qty: 1, bedNos: [""] }];
  const header = document.getElementById("opHeader");
  header.className = mode === "Return" ? "op-header mode-return" : "op-header";
  document.getElementById("opHeaderTitle").textContent = mode === "Return" ? "歸還物品" : "拿取物品";
  document.getElementById("extraContextBar").innerHTML = `<span>部門：<strong>${state.dept}</strong> · 員工：<strong>${state.empId || "-"}</strong></span>`;
  renderOpScreen();
  navigateTo("screen-op");
}
function renderOpScreen() {
  const container = document.getElementById("opRowsContainer");
  container.innerHTML = "";
  const listPool = getFilteredModePool();
  if (state.opMode === "Return" && !state.opRows.length) {
    container.innerHTML = `<div class="empty-return-box">目前 <strong>${state.dept}</strong> 沒有可歸還數量大於 0 的物品</div>`;
    return;
  }
  state.opRows.forEach((row, idx) => {
    const matched = state.catalog.find((c) => c.code === row.code);
    syncBedNosArray(row);
    const maxQty = row.code ? getItemMaxAllowedQty(row.code, null, row.uid) : null;
    const card = document.createElement("div");
    card.className = `item-card ${state.opMode === "Return" ? "mode-return" : ""}`;
    card.innerHTML = `
      <div class="item-top-grid">
        <div class="item-left-col">
          <div class="code-header-box"><button class="trash-btn" data-action="clear" data-idx="${idx}">🗑️</button><span>[${idx + 1}]: ${matched ? matched.code : "(Code)"}</span></div>
          <select class="item-select" data-action="select" data-idx="${idx}">
            <option value="">選擇物品...</option>
            ${listPool.map((c) => `<option value="${c.code}" ${row.code === c.code ? "selected" : ""}>${c.code} - ${c.name}</option>`).join("")}
          </select>
        </div>
        <div class="shelf-box">${matched ? `Baseline: ${matched.baselineQty ?? 0}${maxQty !== null ? `<br/>上限: ${maxQty}` : ""}` : "Baseline: 0"}</div>
      </div>
      <div class="qty-stepper-row">
        <button class="stepper-btn" data-action="dec" data-idx="${idx}">-</button>
        <div class="qty-value">${row.qty}</div>
        <button class="stepper-btn" data-action="inc" data-idx="${idx}">+</button>
      </div>`;
    container.appendChild(card);
  });
}
function getActiveOpItems() {
  return state.opRows.filter((r) => r.code && r.qty > 0).map((r) => {
    const item = state.catalog.find((c) => c.code === r.code);
    return { code: r.code, name: item ? item.name : r.code, qty: Number(r.qty), bedNo: (r.bedNos?.[0] || "").trim(), forceBedside: Boolean(item?.bedside && state.opMode === "Takeout") };
  });
}
function renderConfirmScreen() {
  const items = getActiveOpItems();
  document.getElementById("confirmEmpRow").textContent = `員工編號: ${state.empId || "未填寫"}`;
  document.getElementById("confirmDeptRow").textContent = `部門: ${state.dept} (${state.opMode})`;
  document.getElementById("confirmTotalRow").textContent = `${items.length} 筆／共 ${items.reduce((s, x) => s + x.qty, 0)} 件`;
  document.getElementById("confirmListArea").innerHTML = items.map((x) => `<div class="confirm-line-card"><span>${x.code} — ${x.name}</span><span>數量：${x.qty}</span></div>`).join("") || `<div style="text-align:center;padding:16px;">尚未選擇物品</div>`;
}
function openRequestScreen() {
  state.reqDraftMap = {};
  state.reqNewRows = [{ uid: state.reqNextUid++, code: "", qty: 1 }];
  document.getElementById("reqContextBar").innerHTML = `<span>部門：<strong>${state.dept}</strong></span><span>日期：<strong>${getTodayStr()}</strong></span>`;
  document.getElementById("reqTodayListZone").innerHTML = `<div class="req-today-card">今日尚無消耗品 Request 紀錄</div>`;
  const pool = state.catalog.filter((c) => !c.reusable && Number(c.baselineQty ?? 0) > 0);
  document.getElementById("reqNewRowsZone").innerHTML = `<div class="req-add-card"><select class="item-select"><option value="">選擇消耗品...</option>${pool.map((c) => `<option value="${c.code}">${c.code} - ${c.name}</option>`).join("")}</select></div>`;
  navigateTo("screen-request");
}
document.getElementById("btnGoTakeout").addEventListener("click", () => openOperation("Takeout"));
document.getElementById("btnGoReturn").addEventListener("click", () => openOperation("Return"));
document.getElementById("btnGoRequest").addEventListener("click", openRequestScreen);
document.getElementById("btnReqBack").addEventListener("click", () => navigateTo("screen-home"));
document.getElementById("btnOpBack").addEventListener("click", () => navigateTo("screen-home"));
document.getElementById("btnAddRow").addEventListener("click", () => { state.opRows.push({ uid: state.nextUid++, code: "", qty: 1, bedNos: [""] }); renderOpScreen(); });
document.getElementById("btnGoConfirmFromOp").addEventListener("click", () => navigateTo("screen-confirm"));
document.getElementById("btnConfirmBack").addEventListener("click", () => navigateTo("screen-op"));
document.getElementById("opRowsContainer").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-action]");
  if (!btn) return;
  const idx = Number(btn.dataset.idx), row = state.opRows[idx];
  if (!row) return;
  if (btn.dataset.action === "inc") row.qty += 1;
  if (btn.dataset.action === "dec") row.qty = Math.max(0, row.qty - 1);
  if (btn.dataset.action === "clear") state.opRows.splice(idx, 1);
  renderOpScreen();
});
document.getElementById("opRowsContainer").addEventListener("change", (e) => {
  const sel = e.target.closest("[data-action='select']");
  if (!sel) return;
  const row = state.opRows[Number(sel.dataset.idx)];
  if (row) { row.code = sel.value; renderOpScreen(); }
});
document.getElementById("btnConfirmSubmit").addEventListener("click", async () => {
  const items = getActiveOpItems();
  if (!items.length) { showToast("沒有可送出的項目"); return; }
  const dt = getDateTimeParts();
  for (const it of items) {
    const action = it.forceBedside ? "Bedside" : state.opMode;
    await postToGoogleForm(action, { record_date: dt.recordDate, record_time: dt.recordTime, staff_id: state.empId, department: state.dept, item_code: it.code, quantity: it.qty, bed_no: it.bedNo || "" });
    state.records.unshift({ action, recordDate: dt.recordDate, recordTime: dt.recordTime, staffId: state.empId, department: state.dept, itemCode: it.code, quantity: it.qty });
  }
  saveLocalState();
  showToast(`已登記 ${items.length} 筆`);
  navigateTo("screen-home");
});
