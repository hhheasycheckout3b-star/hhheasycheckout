// Admin 與 Redbox 互動（已移除與 02-state-core.js 重複的函式）
function addToRedBox(code, name, qtyToMove, origin, fromShiftcheck = false, bedNos = []) {
  if (qtyToMove <= 0) return;
  const ex = state.redboxItems.find((r) => r.code === code);
  if (ex) { ex.qty += qtyToMove; ex.bedNos = [...(ex.bedNos || []), ...bedNos]; }
  else state.redboxItems.push({ id: "RB-" + Date.now() + "-" + Math.random().toString(36).slice(2, 5), code, name, qty: qtyToMove, lockedQty: fromShiftcheck ? qtyToMove : 0, origin, fromShiftcheck, bedNos });
}
function handleMoveToRedBox(source, id, moveAll = false) {
  const list = source === "find" ? state.findItems : state.bedsideActiveItems;
  const idx = list.findIndex((x) => x.id === id);
  if (idx < 0) return;
  const item = list[idx], qty = moveAll ? item.qty : 1;
  addToRedBox(item.code, item.name, qty, source, false, item.bedNo ? [item.bedNo] : []);
  item.qty -= qty;
  if (item.qty <= 0) list.splice(idx, 1);
  saveLocalState(); renderRedBoxScreen();
}
function handleReturnFromRedBox(id, moveAll = false) {
  const idx = state.redboxItems.findIndex((x) => x.id === id);
  if (idx < 0) return;
  const item = state.redboxItems[idx];
  const movable = Math.max(0, item.qty - (Number(item.lockedQty) || 0));
  if (movable <= 0) { showToast("上一更 Shiftcheck 已鎖定，請按相片核對"); return; }
  const qty = moveAll ? movable : 1;
  state.findItems.push({ id: "RB-" + Date.now(), code: item.code, name: item.name, qty, origin: item.origin || "find" });
  item.qty -= qty;
  if (item.qty <= 0) state.redboxItems.splice(idx, 1);
  saveLocalState(); renderRedBoxScreen();
}
function renderRedBoxScreen() {
  const dtNow = getDateTimeParts();
  document.getElementById("redboxDateLabel").textContent = `📅 日期：${dtNow.recordDate}`;
  document.getElementById("redboxEmpLabel").textContent = `👤 員工：${state.empId || "-"}`;
  const lastInfo = state.lastSealMap[state.dept];
  document.getElementById("lastSealSummaryText").textContent = lastInfo ? `上一次 ${lastInfo.action}：${lastInfo.date} ${lastInfo.time}` : "上一次 Shiftcheck / 封箱：尚無紀錄";
  document.getElementById("redboxItemsZone").innerHTML = state.redboxItems.length
    ? state.redboxItems.map((i) => `<div class="rb-chip" data-rb-return-id="${i.id}"><div class="chip-top-line"><span>${i.code} ${i.name}</span><span>×${i.qty}</span></div></div>`).join("")
    : `<div style="font-size:13px;color:#7f1d1d;">尚無紅箱物品</div>`;
  document.getElementById("unplacedFindZone").innerHTML = state.findItems.map((i) => `<div class="rb-chip" data-move-source="find" data-id="${i.id}"><div class="chip-top-line"><span>${i.code}</span><span>×${i.qty}</span></div></div>`).join("") || `<div>✓ 已放齊</div>`;
  document.getElementById("unplacedBedsideZone").innerHTML = state.bedsideActiveItems.map((i) => `<div class="bedside-active-chip" data-move-source="bedside" data-id="${i.id}"><div class="chip-top-line"><span>${i.code}·床${i.bedNo || "?"}</span><span>×${i.qty}</span></div></div>`).join("") || `<div>無 Bedside</div>`;
}
function buildAdminSettlementPayload() {
  const today = getTodayStr(), yesterday = getYesterdayStr(), tomorrow = getTomorrowStr();
  const wards = state.depts.length ? state.depts : FALLBACK_DEPTS;
  const wardSupplyRows = [];
  wards.forEach((ward) => {
    state.catalog.forEach((item) => {
      const baseQty = getWardBaseline(ward, item.code);
      const key = wardItemKey(ward, item.code);
      const carry = Number(state.reusableCarryOverMap[key] || 0);
      const ful = Number(state.reusableFulfilledMap[key] || 0);
      const need = Math.max(0, carry - ful);
      if (baseQty > 0 || need > 0) {
        wardSupplyRows.push({ record_date: today, source_date: yesterday, ward, item_code: item.code, item_name: item.name, item_type: item.reusable ? "Reusable" : "Consumable", baseline: baseQty, shelf_qty: baseQty, bedside_qty: 0, redbox_qty: 0, yesterday_req_qty: getYesterdayRequestQty(ward, item.code), carry_over_qty: carry, need_qty: need, fulfilled_qty: ful, next_carry_over_qty: need });
      }
    });
  });
  const tkohCheckRows = Object.keys(getYesterdayWardRefilledMap()).map((code) => ({ check_date: today, next_check_date: tomorrow, dispatch_date: yesterday, item_code: code, item_name: code, is_local_hhh: "NO", tkoh_request_qty: 0, carry_in_shortage_qty: 0, expected_return_qty: 0, tkoh_returned_qty: 0, diff_qty: 0, shortage_qty: 0, next_day_add_qty: 0, status: "OK" }));
  return { wardSupplyRows, tkohCheckRows };
}
function renderAdminScreen() {
  const wards = state.depts.length ? state.depts : FALLBACK_DEPTS;
  document.getElementById("adminWardSelect").innerHTML = wards.map((w) => `<option value="${w}" ${state.adminSelectedWard === w ? "selected" : ""}>${w}</option>`).join("");
  document.getElementById("tabBtnWardSupply").classList.toggle("active", state.adminTab === "ward");
  document.getElementById("tabBtnTkohCheck").classList.toggle("active", state.adminTab === "tkoh");
  const { wardSupplyRows, tkohCheckRows } = buildAdminSettlementPayload();
  const body = document.getElementById("adminBodyContainer");
  if (state.adminTab === "ward") {
    let rows = wardSupplyRows.filter((r) => r.ward === state.adminSelectedWard);
    if (state.adminOnlyNeedOrRequest) rows = rows.filter(isRowNeedOrRequest);
    body.innerHTML = rows.length ? rows.map((r) => `<div class="admin-card"><div class="admin-card-top"><span>${r.item_code} · ${r.item_name}</span><span>應補：${r.need_qty}</span></div></div>`).join("") : `<div class="admin-card">目前無待補貨項目（可勾選「顯示全部物品」）。</div>`;
  } else {
    body.innerHTML = tkohCheckRows.length ? tkohCheckRows.map((t) => `<div class="admin-card"><div class="admin-card-top"><span>${t.item_code}</span><span>${t.status}</span></div></div>`).join("") : `<div class="admin-card">目前無 TKOH 核對項目。</div>`;
  }
}
document.getElementById("btnGoRedBox").addEventListener("click", () => navigateTo("screen-redbox"));
document.getElementById("btnRedboxBack").addEventListener("click", () => navigateTo("screen-home"));
document.getElementById("homeAdminTrigger").addEventListener("click", () => {
  state.adminTapCount += 1;
  clearTimeout(state.adminTapTimer);
  state.adminTapTimer = setTimeout(() => { state.adminTapCount = 0; }, 1500);
  if (state.adminTapCount >= 5) { state.adminTapCount = 0; navigateTo("screen-admin"); showToast("已進入 CSSD Admin Page"); }
});
document.getElementById("btnAdminBack").addEventListener("click", () => { saveAdminState(); navigateTo("screen-home"); });
document.getElementById("tabBtnWardSupply").addEventListener("click", () => { state.adminTab = "ward"; renderAdminScreen(); });
document.getElementById("tabBtnTkohCheck").addEventListener("click", () => { state.adminTab = "tkoh"; renderAdminScreen(); });
document.getElementById("chkAdminShowAll").addEventListener("change", (e) => { state.adminOnlyNeedOrRequest = !e.target.checked; renderAdminScreen(); });
document.getElementById("redboxItemsZone").addEventListener("click", (e) => { const c = e.target.closest("[data-rb-return-id]"); if (c) handleReturnFromRedBox(c.dataset.rbReturnId, false); });
document.getElementById("unplacedFindZone").addEventListener("click", (e) => { const c = e.target.closest("[data-move-source]"); if (c) handleMoveToRedBox(c.dataset.moveSource, c.dataset.id, false); });
document.getElementById("unplacedBedsideZone").addEventListener("click", (e) => { const c = e.target.closest("[data-move-source]"); if (c) handleMoveToRedBox(c.dataset.moveSource, c.dataset.id, false); });


// 2) 加在 js/04-admin-sync.js 最尾端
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
