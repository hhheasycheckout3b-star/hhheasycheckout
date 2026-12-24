// js/04-redbox-admin.js
function addToRedBox(code, name, qtyToMove, origin, fromShiftcheck = false, bedNos = []) {
  if (qtyToMove <= 0) return;
  const normalizedBedNos = Array.isArray(bedNos) ? bedNos.slice(0, qtyToMove) : [];
  while (normalizedBedNos.length < qtyToMove) normalizedBedNos.push("");
  const existing = state.redboxItems.find((r) => r.code === code);
  if (existing) {
    existing.qty += qtyToMove;
    if (!Array.isArray(existing.lockedBedNos)) existing.lockedBedNos = [];
    if (fromShiftcheck) {
      existing.lockedQty = (Number(existing.lockedQty) || 0) + qtyToMove;
      existing.fromShiftcheck = true;
      existing.lockedBedNos.push(...normalizedBedNos);
    }
    if (origin === "bedside" && existing.origin !== "bedside") {
      existing.origin = "bedside";
    }
    existing.bedNos = [...(existing.bedNos || []), ...normalizedBedNos];
  } else {
    state.redboxItems.push({
      id: "RB-" + Date.now() + "-" + Math.random().toString(36).slice(2, 5),
      code,
      name,
      qty: qtyToMove,
      lockedQty: fromShiftcheck ? qtyToMove : 0,
      lockedBedNos: fromShiftcheck ? normalizedBedNos.slice() : [],
      origin,
      fromShiftcheck: Boolean(fromShiftcheck),
      bedNos: normalizedBedNos
    });
  }
}

function getMovableBedSlotIndices(item) {
  const beds = Array.isArray(item.bedNos) ? item.bedNos : [];
  const lockedPool = Array.isArray(item.lockedBedNos) ? item.lockedBedNos.slice() : [];
  const lockedCount = Number(item.lockedQty) || 0;
  const movableIndices = [];

  let remainingLockedToMatch = lockedCount;
  beds.forEach((b, idx) => {
    const cleanB = (b || "").trim();
    const poolPos = lockedPool.findIndex((lb) => (lb || "").trim() === cleanB);
    if (remainingLockedToMatch > 0 && poolPos >= 0) {
      lockedPool.splice(poolPos, 1);
      remainingLockedToMatch -= 1;
    } else {
      movableIndices.push(idx);
    }
  });

  while (remainingLockedToMatch > 0 && movableIndices.length > 0) {
    movableIndices.shift();
    remainingLockedToMatch -= 1;
  }
  return movableIndices;
}

function handleMoveToRedBox(source, id, moveAll = false) {
  if (source === "find") {
    const idx = state.findItems.findIndex((x) => x.id === id);
    if (idx < 0) return;
    const item = state.findItems[idx];
    const qtyToMove = moveAll ? item.qty : Math.min(1, item.qty);
    const moveOrigin = item.origin || "find";
    const moveBedNos = Array.isArray(item.bedNos) ? item.bedNos.splice(0, qtyToMove) : [];
    addToRedBox(item.code, item.name, qtyToMove, moveOrigin, false, moveBedNos);
    item.qty -= qtyToMove;
    if (item.qty <= 0) state.findItems.splice(idx, 1);
  } else if (source === "bedside") {
    const idx = state.bedsideActiveItems.findIndex((x) => x.id === id);
    if (idx < 0) return;
    const item = state.bedsideActiveItems[idx];
    const qtyToMove = moveAll ? item.qty : Math.min(1, item.qty);
    const slotBeds = [];
    for (let i = 0; i < qtyToMove; i++) {
      slotBeds.push(item.bedNo || "");
    }
    addToRedBox(item.code, item.name, qtyToMove, "bedside", false, slotBeds);
    item.qty -= qtyToMove;
    if (item.qty <= 0) state.bedsideActiveItems.splice(idx, 1);
  }
  saveLocalState();
  renderRedBoxScreen();
  renderWard5Numbers();
}

function openBedChoiceModalForRedboxReturn(rbId, movableIndices) {
  const item = state.redboxItems.find((x) => x.id === rbId);
  if (!item) return;
  const beds = Array.isArray(item.bedNos) ? item.bedNos : [];
  document.getElementById("itemLogModalTitle").textContent = `選擇退還那張床的 ${item.code}`;
  const buttonsHtml = movableIndices.map((slotIdx) => {
    const b = beds[slotIdx];
    const labelBed = (b || "").trim() ? `床號 ${(b || "").trim()}` : "未填床號";
    return `<button type="button" class="bed-choice-btn" data-pick-rb-bed-id="${rbId}" data-pick-rb-slot="${slotIdx}">
      退還 1 件 ${item.code} · ${item.name}（${labelBed}）
    </button>`;
  }).join("");
  document.getElementById("itemLogModalBody").innerHTML = `
    <div style="font-size:12.5px;font-weight:800;color:#0369a1;margin-bottom:4px;">
      可退還 ${movableIndices.length} 件（上一更 Shiftcheck 項目已鎖定），請選擇要退還哪一張床：
    </div>
    ${buttonsHtml}
  `;
  document.getElementById("itemLogModal").classList.add("open");
}

function executeSingleRedboxReturn(item, idx, qtyToReturn, chosenBeds) {
  if (item.origin === "bedside") {
    for (let i = 0; i < qtyToReturn; i++) {
      const bNo = (chosenBeds[i] || "").trim();
      const bs = state.bedsideActiveItems.find((b) => b.code === item.code && (b.bedNo || "") === bNo);
      if (bs) {
        bs.qty += 1;
      } else {
        state.bedsideActiveItems.push({
          id: "BS-" + Date.now() + "-" + i + "-" + Math.random().toString(36).slice(2, 5),
          code: item.code,
          name: item.name,
          qty: 1,
          bedNo: bNo
        });
      }
    }
  } else {
    const f = state.findItems.find((x) => x.code === item.code && (x.origin || "find") === (item.origin || "find"));
    if (f) {
      f.qty += qtyToReturn;
      f.bedNos = [...(f.bedNos || []), ...chosenBeds];
    } else {
      state.findItems.push({
        id: "RB-" + Date.now() + "-" + Math.random().toString(36).slice(2, 5),
        code: item.code,
        name: item.name,
        qty: qtyToReturn,
        origin: item.origin || "find",
        bedNos: chosenBeds
      });
    }
  }

  item.qty -= qtyToReturn;
  if (item.qty <= 0) state.redboxItems.splice(idx, 1);
  saveLocalState();
  renderRedBoxScreen();
  renderWard5Numbers();
}

function handleReturnFromRedBox(id, moveAll = false, specificSlotIdx = null) {
  const idx = state.redboxItems.findIndex((x) => x.id === id);
  if (idx < 0) return;
  const item = state.redboxItems[idx];
  const movableIndices = getMovableBedSlotIndices(item);
  const movableQty = movableIndices.length;

  if (movableQty <= 0) {
    showToast("只有 Shiftcheck 才可更改他人/上一更東西，請按「看相片調整」核對後於下方調整");
    return;
  }

  const qtyToReturn = moveAll ? movableQty : 1;
  const bedsArr = Array.isArray(item.bedNos) ? item.bedNos : [];

  if (!moveAll && specificSlotIdx === null && item.origin === "bedside" && movableQty > 1) {
    openBedChoiceModalForRedboxReturn(id, movableIndices);
    return;
  }

  let chosenBeds = [];
  if (specificSlotIdx !== null && movableIndices.includes(specificSlotIdx)) {
    const [picked] = bedsArr.splice(specificSlotIdx, 1);
    chosenBeds = [picked || ""];
  } else {
    const targetSlots = movableIndices.slice(-qtyToReturn).sort((a, b) => b - a);
    targetSlots.forEach((sIdx) => {
      const [picked] = bedsArr.splice(sIdx, 1);
      chosenBeds.unshift(picked || "");
    });
  }

  executeSingleRedboxReturn(item, idx, qtyToReturn, chosenBeds);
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

function renderRedBoxScreen() {
  const lastInfo = getWardLastSeal(state.dept);
  const dtNow = getDateTimeParts();
  const dateEl = document.getElementById("redboxDateLabel");
  const empEl = document.getElementById("redboxEmpLabel");
  if (dateEl) dateEl.textContent = `📅 日期：${dtNow.recordDate}`;
  if (empEl) empEl.textContent = `👤 員工：${state.empId || "-"}`;

  document.getElementById("lastSealSummaryText").textContent = lastInfo
    ? `上一次 ${lastInfo.action}：${lastInfo.date} ${lastInfo.time}（員工 ${lastInfo.staffId || "-"}）`
    : "上一次 Shiftcheck / 封箱：尚無紀錄";

  const shiftInd = computeIndependentShiftcheckStats(state.dept);
  const rbInd = computeIndependentRedboxStats(state.dept);
  const needIndTotal = state.catalog.reduce((sum, it) => sum + computeIndependentNeedStats(state.dept, it).needQty, 0);
  const elShift = document.getElementById("indShiftQty");
  const elRb = document.getElementById("indRedboxQty");
  const elNeed = document.getElementById("indNeedQty");
  if (elShift) elShift.textContent = `${shiftInd.activeShiftcheckQty}件 (${shiftInd.shiftcheckCount}次)`;
  if (elRb) elRb.textContent = `${rbInd.liveRedboxQty}件 (鎖${rbInd.lockedShiftQty})`;
  if (elNeed) elNeed.textContent = `${needIndTotal}件`;

  document.getElementById("redboxPhotoStatus").textContent = state.currentPhotoRef
    ? `📷 本次紅箱照片已拍 (${state.currentPhotoRef})`
    : "📷 本次紅箱照片：尚未拍攝";

  document.getElementById("redboxItemsZone").innerHTML = state.redboxItems.length
    ? state.redboxItems.map((item) => {
        const beds = Array.isArray(item.bedNos) ? item.bedNos.filter(Boolean) : [];
        const bedText = beds.length ? ` · 床${beds.join(", 床")}` : "";
        const locked = Number(item.lockedQty) || 0;
        const movable = Math.max(0, (Number(item.qty) || 0) - locked);
        const chipClass = locked > 0 && movable === 0 ? "rb-chip locked-shiftcheck" : "rb-chip";
        const statusText = locked > 0
          ? `<span style="color:#9f1239;font-weight:900;">🔒 已鎖定 ${locked}</span>`
          : `<span>${item.origin === "bedside" ? "Bedside" : "須找回"}</span>`;
        const actionBtns = `
          <div class="btn-group-inline">
            <button type="button" class="mini-log-btn-light" data-open-item-log="${item.code}">記錄</button>
            ${locked > 0 ? `<button type="button" class="mini-lock-btn" data-open-shift-adjust="1">相片</button>` : ""}
            ${movable > 0 ? `<button type="button" class="mini-put-btn" data-rb-return-all="${item.id}">全移出</button>` : ""}
          </div>
        `;
        return `
          <div class="${chipClass}" data-rb-return-id="${item.id}">
            <div class="chip-top-line"><span>${item.code} ${item.name}${bedText}</span><span>×${item.qty}</span></div>
            <div class="chip-actions-row">
              ${statusText}
              ${actionBtns}
            </div>
          </div>
        `;
      }).join("")
    : `<div style="font-size:13px;color:#7f1d1d;font-weight:700;">單 click 下方項目放 1 件，或按「全放」全部放入</div>`;

  document.getElementById("unplacedFindZone").innerHTML = state.findItems.length
    ? state.findItems.map((item) => {
        const beds = Array.isArray(item.bedNos) ? item.bedNos.filter(Boolean) : [];
        const bedBadge = beds.length ? ` <span class="bedside-tag">床${beds.join(", 床")}</span>` : "";
        return `
        <div class="rb-chip" data-move-source="find" data-id="${item.id}">
          <div class="chip-top-line"><span>${item.code} ${item.name}</span><span>×${item.qty}</span></div>
          <div class="chip-actions-row">
            <span>${bedBadge || ""}</span>
            <div class="btn-group-inline">
              <button type="button" class="mini-log-btn-light" data-open-item-log="${item.code}">記錄</button>
              <button type="button" class="mini-put-btn" data-move-all-source="find" data-id="${item.id}">全放</button>
            </div>
          </div>
        </div>
      `;
      }).join("")
    : `<div style="font-size:12px;color:#166534;font-weight:800;">✓ 須找回項目已放齊</div>`;

  const groupedBedside = [];
  const bsMap = new Map();
  state.bedsideActiveItems.forEach((item) => {
    const key = item.code;
    if (!bsMap.has(key)) {
      const g = { code: item.code, name: item.name, totalQty: 0, entries: [] };
      bsMap.set(key, g);
      groupedBedside.push(g);
    }
    const g = bsMap.get(key);
    g.totalQty += Number(item.qty) || 0;
    g.entries.push(item);
  });

  document.getElementById("unplacedBedsideZone").innerHTML = groupedBedside.length
    ? groupedBedside.map((g) => {
        const previewEntries = g.entries.slice(0, 2);
        const extraCount = g.entries.length - previewEntries.length;
        const linesHtml = previewEntries.map((en) =>
          `<div class="bedside-sub-line"><span>用緊·床${en.bedNo || "?"}</span><span>×${en.qty}</span></div>`
        ).join("") + (extraCount > 0 ? `<div class="bedside-sub-line"><span>+${extraCount} 張床</span></div>` : "");
        return `
          <div class="bedside-active-chip" data-bedside-group-code="${g.code}">
            <div class="chip-top-line"><span>${g.code} ${g.name}</span><span>×${g.totalQty}</span></div>
            <div class="bedside-sub-lines">${linesHtml}</div>
            <div class="chip-actions-row">
              <button type="button" class="mini-log-btn-light" data-open-item-log="${g.code}">記錄</button>
              <button type="button" class="mini-put-btn" data-bedside-group-put="${g.code}">放紅箱</button>
            </div>
          </div>
        `;
      }).join("")
    : `<div style="font-size:12px;color:#0369a1;font-weight:700;">目前無 Bedside 項目</div>`;
}

function openWardPhotoAndShiftAdjustModal() {
  const wardPhotos = state.redboxPhotos.filter((p) => p.ward === state.dept);
  const latestPhoto = wardPhotos[0] || state.redboxPhotos[0] || null;
  const lastInfo = getWardLastSeal(state.dept);
  const isLastReclaim = Boolean(lastInfo && lastInfo.action === "Reclaim");

  document.getElementById("itemLogModalTitle").textContent = "查看上一次相片 & 核對";

  const photoHtml = latestPhoto
    ? `<div class="log-entry-card">
        <div style="margin-bottom:6px;">
          <strong>相片時間：</strong>${latestPhoto.date} ${latestPhoto.time}（${latestPhoto.ward} · ${latestPhoto.action}）
          ${lastInfo ? `<br/><strong>上一更紀錄：</strong>${lastInfo.action} @ ${lastInfo.time}（員工 ${lastInfo.staffId || "-"}）` : ""}
        </div>
        <img class="photo-preview-img" src="${latestPhoto.dataUrl}" alt="${latestPhoto.photoRef}" />
      </div>`
    : `<div class="log-entry-card">
        <div>目前尚未拍到上一更紅箱相片${lastInfo ? `（上次 ${lastInfo.action} 時間：${lastInfo.date} ${lastInfo.time}，員工：${lastInfo.staffId || "-"}）` : ""}。</div>
      </div>`;

  let bottomActionHtml = "";
  if (isLastReclaim) {
    const sealedListText = (lastInfo.sealedItems && lastInfo.sealedItems.length)
      ? lastInfo.sealedItems.map((x) => `${x.code}×${x.qty}`).join("、")
      : "已封箱紅箱物品";
    bottomActionHtml = `
      <div class="prev-reclaim-box">
        <div style="font-size:13px;font-weight:900;color:#854d0e;">
          📦 相片下方：上一更為 Reclaim（可在此 Cancel Reclaim）
        </div>
        <div style="font-size:12px;font-weight:700;color:#713f12;">
          封箱時間：${lastInfo.date} ${lastInfo.time}（員工 ${lastInfo.staffId || "-"}）<br/>
          封箱內容：${sealedListText}
        </div>
        <button type="button" class="btn-cancel-reclaim-modal" id="btnModalCancelReclaim">
          Cancel Reclaim（取消 Reclaim）
        </button>
      </div>
    `;
  } else {
    const shiftItems = state.redboxItems.filter((x) => x.fromShiftcheck);
    const canModifyOthers = Boolean(lastInfo && lastInfo.action === "Shiftcheck");
    bottomActionHtml = `
      <div class="prev-shift-adjust-box">
        <div style="font-size:13px;font-weight:900;color:#881337;">
          🔍 相片下方：Shiftcheck 項目調整區
        </div>
        <div style="font-size:11.5px;font-weight:700;color:#4c0519;">
          ${canModifyOthers
            ? "已確認相片，可在此調減或移除上一更 Shiftcheck 數量（調減數量會退回「須找回」）："
            : "提示：只有 Shiftcheck 才可更改他人/上一更東西。"}
        </div>
        ${shiftItems.length ? shiftItems.map((it) => {
          const lockedCount = Number(it.lockedQty) || 0;
          if (lockedCount <= 0) return "";
          const lockedBeds = Array.isArray(it.lockedBedNos) && it.lockedBedNos.length
            ? it.lockedBedNos.slice(0, lockedCount)
            : (Array.isArray(it.bedNos) ? it.bedNos.slice(0, lockedCount) : []);
          const hasNamedBeds = lockedBeds.some((b) => (b || "").trim() !== "");

          if (hasNamedBeds) {
            return lockedBeds.map((bVal, lIdx) => {
              const bedLabel = (bVal || "").trim() ? `床號 ${(bVal || "").trim()}` : "未填床號";
              return `
                <div class="prev-shift-row">
                  <div>
                    <div>${it.code} · ${it.name}（<strong>${bedLabel}</strong>）</div>
                    <div style="font-size:11px;color:#9f1239;">上一更 Shiftcheck 鎖定 1 件</div>
                  </div>
                  <div class="prev-adj-controls">
                    <button type="button" class="mini-put-btn" data-shift-adj-bed-id="${it.id}" data-shift-adj-bed-idx="${lIdx}">退回此床</button>
                  </div>
                </div>
              `;
            }).join("");
          }

          return `
            <div class="prev-shift-row">
              <div>
                <div>${it.code} · ${it.name}</div>
                <div style="font-size:11px;color:#9f1239;">上一更 Shiftcheck 鎖定：${lockedCount} 件（紅箱共 ${it.qty} 件）</div>
              </div>
              <div class="prev-adj-controls">
                <span style="min-width:26px;text-align:center;font-size:14px;">${lockedCount}</span>
                <button type="button" class="prev-adj-btn" data-shift-adj-dec="${it.id}" title="減少 1 件">-</button>
                <button type="button" class="mini-put-btn" data-shift-adj-remove="${it.id}">全移除</button>
              </div>
            </div>
          `;
        }).join("") : `<div style="background:#fff;padding:8px;border-radius:4px;font-size:12px;font-weight:700;color:#334155;">目前紅箱中沒有待調整的 Shiftcheck 項目。</div>`}
      </div>
    `;
  }

  document.getElementById("itemLogModalBody").innerHTML = photoHtml + bottomActionHtml;
  document.getElementById("itemLogModal").classList.add("open");
}

async function performCancelReclaim() {
  const lastInfo = getWardLastSeal(state.dept);
  if (!lastInfo || lastInfo.action !== "Reclaim") {
    showToast("目前沒有可取消的 Reclaim 紀錄");
    return;
  }

  const dt = getDateTimeParts();
  const restoredItems = Array.isArray(lastInfo.sealedItems) && lastInfo.sealedItems.length
    ? lastInfo.sealedItems
    : [];

  restoredItems.forEach((it) => {
    addToRedBox(it.code, it.name || it.code, Number(it.qty) || 1, it.origin || "find", false, it.bedNos || []);
  });

  state.records = state.records.filter(
    (r) => !(r.department === state.dept && r.action === "Reclaim" && r.recordDate === lastInfo.date && r.recordTime === lastInfo.time)
  );

  if (lastInfo.windowKey && state.reclaimWindowMap[state.dept] === lastInfo.windowKey) {
    delete state.reclaimWindowMap[state.dept];
  }

  const prevShift = state.records.find(
    (r) => r.department === state.dept && r.action === "Shiftcheck"
  );
  if (prevShift) {
    state.lastSealMap[state.dept] = {
      ward: state.dept,
      action: "Shiftcheck",
      date: prevShift.recordDate,
      time: prevShift.recordTime,
      staffId: prevShift.staffId,
      photoRef: prevShift.photoRef || "",
      sealedItems: []
    };
  } else {
    delete state.lastSealMap[state.dept];
  }

  const encodeCancelRemark = (items) => {
    if (!Array.isArray(items) || !items.length) return "CANCEL_RECLAIM";
    const parts = items.map((x) => {
      const code = String(x.code || "").trim().toUpperCase();
      const qty = Math.max(1, Number(x.qty) || 1);
      const origin = x.origin === "bedside" ? "bedside" : "find";
      const beds = Array.isArray(x.bedNos) ? x.bedNos.map((b) => String(b || "").trim().replace(/[|;:,]/g, "")).filter(Boolean).join("/") : "";
      return `${code}:${qty}:${origin}:${beds}`;
    });
    return `CANCEL_RECLAIM|${parts.join(";")}`;
  };
  const cancelRemark = encodeCancelRemark(restoredItems);

  await postToGoogleForm("Cancel Reclaim", {
    record_date: dt.recordDate,
    record_time: dt.recordTime,
    staff_id: state.empId || "",
    department: state.dept,
    item_code: restoredItems[0] ? restoredItems[0].code : "ALL",
    quantity: restoredItems.reduce((s, x) => s + (Number(x.qty) || 0), 0),
    remark: cancelRemark
  });

  state.records.unshift({
    action: "Cancel Reclaim",
    recordDate: dt.recordDate,
    recordTime: dt.recordTime,
    staffId: state.empId || "",
    department: state.dept,
    itemCode: restoredItems[0] ? restoredItems[0].code : "ALL",
    quantity: restoredItems.reduce((s, x) => s + (Number(x.qty) || 0), 0),
    remark: cancelRemark
  });

  saveLocalState();
  renderRedBoxScreen();
  renderWard5Numbers();
  showToast("已取消 Reclaim");
  openWardPhotoAndShiftAdjustModal();
}

document.getElementById("itemLogModalBody").addEventListener("click", async (e) => {
  const bedPickBtn = e.target.closest("[data-pick-rb-bed-id]");
  if (bedPickBtn) {
    const rbId = bedPickBtn.dataset.pickRbBedId;
    const slotIdx = Number(bedPickBtn.dataset.pickRbSlot);
    document.getElementById("itemLogModal").classList.remove("open");
    handleReturnFromRedBox(rbId, false, slotIdx);
    return;
  }
  const bsPutBtn = e.target.closest("[data-pick-bs-put-id]");
  if (bsPutBtn) {
    const id = bsPutBtn.dataset.pickBsPutId;
    document.getElementById("itemLogModal").classList.remove("open");
    handleMoveToRedBox("bedside", id, false);
    return;
  }
  if (e.target.closest("#btnModalCancelReclaim")) {
    await performCancelReclaim();
    return;
  }

  const lastInfo = getWardLastSeal(state.dept);
  if (!lastInfo || lastInfo.action !== "Shiftcheck") {
    if (e.target.closest("[data-shift-adj-dec]") || e.target.closest("[data-shift-adj-inc]") || e.target.closest("[data-shift-adj-remove]")) {
      showToast("只有 Shiftcheck 才可更改他人/上一更東西");
    }
    return;
  }

  const bedAdjBtn = e.target.closest("[data-shift-adj-bed-id]");
  const decBtn = e.target.closest("[data-shift-adj-dec]");
  const remBtn = e.target.closest("[data-shift-adj-remove]");

  const applyShiftAdj = (id, mode, lockedBedIdx = null) => {
    const idx = state.redboxItems.findIndex((x) => x.id === id);
    if (idx < 0) return;
    const item = state.redboxItems[idx];

    const restoreRemovedUnits = (unitsCount, poppedBeds) => {
      for (let u = 0; u < unitsCount; u++) {
        const bNo = (poppedBeds[u] || "").trim();
        if (item.origin === "bedside") {
          const bs = state.bedsideActiveItems.find((b) => b.code === item.code && (b.bedNo || "").trim() === bNo);
          if (bs) {
            bs.qty += 1;
          } else {
            state.bedsideActiveItems.push({
              id: "BS-" + Date.now() + "-" + u + "-" + Math.random().toString(36).slice(2, 5),
              code: item.code,
              name: item.name,
              qty: 1,
              bedNo: bNo
            });
          }
        } else {
          const f = state.findItems.find((x) => x.code === item.code && (x.origin || "find") === (item.origin || "find"));
          if (f) {
            f.qty += 1;
            f.bedNos = [...(f.bedNos || []), bNo];
          } else {
            state.findItems.push({
              id: "RB-" + Date.now() + "-" + u + "-" + Math.random().toString(36).slice(2, 5),
              code: item.code,
              name: item.name,
              qty: 1,
              origin: item.origin || "find",
              bedNos: [bNo]
            });
          }
        }
      }
    };

    if (!Array.isArray(item.lockedBedNos)) item.lockedBedNos = [];

    if (mode === "bed" && lockedBedIdx !== null) {
      const targetBed = item.lockedBedNos[lockedBedIdx] ?? "";
      item.lockedBedNos.splice(lockedBedIdx, 1);
      const bedPos = Array.isArray(item.bedNos) ? item.bedNos.findIndex((b) => (b || "").trim() === (targetBed || "").trim()) : -1;
      if (bedPos >= 0) item.bedNos.splice(bedPos, 1);
      else if (Array.isArray(item.bedNos) && item.bedNos.length) item.bedNos.shift();

      item.lockedQty = Math.max(0, (Number(item.lockedQty) || 0) - 1);
      item.lastShiftcheckQty = Math.max(0, (Number(item.lastShiftcheckQty) || 0) - 1);
      if (item.lockedQty === 0) item.fromShiftcheck = false;

      restoreRemovedUnits(1, [targetBed]);
      const bedSuffix = (targetBed || "").trim() ? `（床號：${targetBed}）` : "";
      if (item.qty <= 1) {
        state.redboxItems.splice(idx, 1);
      } else {
        item.qty -= 1;
      }
      showToast(`已退回 ${item.code}${bedSuffix} 1 件`);
    } else if (mode === "dec") {
      const poppedBed = item.lockedBedNos.length ? item.lockedBedNos.pop() : (Array.isArray(item.bedNos) ? item.bedNos.shift() || "" : "");
      if (item.lockedBedNos.length < (Array.isArray(item.bedNos) ? item.bedNos.length : 0)) {
        const bPos = item.bedNos.findIndex((b) => (b || "").trim() === (poppedBed || "").trim());
        if (bPos >= 0) item.bedNos.splice(bPos, 1);
      }
      item.lockedQty = Math.max(0, (Number(item.lockedQty) || 0) - 1);
      item.lastShiftcheckQty = Math.max(0, (Number(item.lastShiftcheckQty) || 0) - 1);
      if (item.lockedQty === 0) item.fromShiftcheck = false;

      restoreRemovedUnits(1, [poppedBed]);
      const bedSuffix = poppedBed ? `（床號：${poppedBed}）` : "";
      if (item.qty <= 1) {
        state.redboxItems.splice(idx, 1);
      } else {
        item.qty -= 1;
      }
      showToast(`已調減 ${item.code}${bedSuffix} 1 件`);
    } else if (mode === "remove") {
      const lockedCount = Number(item.lockedQty) || item.qty;
      const poppedBeds = item.lockedBedNos.length ? item.lockedBedNos.splice(0, lockedCount) : (Array.isArray(item.bedNos) ? item.bedNos.splice(0, lockedCount) : []);
      poppedBeds.forEach((pb) => {
        const pos = Array.isArray(item.bedNos) ? item.bedNos.findIndex((b) => (b || "").trim() === (pb || "").trim()) : -1;
        if (pos >= 0) item.bedNos.splice(pos, 1);
      });
      restoreRemovedUnits(lockedCount, poppedBeds);
      const bedList = poppedBeds.filter(Boolean);
      const bedSuffix = bedList.length ? `（床號：${bedList.join(", ")}）` : "";
      item.qty -= lockedCount;
      item.lockedQty = 0;
      item.lastShiftcheckQty = 0;
      item.fromShiftcheck = false;
      if (item.qty <= 0) state.redboxItems.splice(idx, 1);
      showToast(`已移除上一更 ${item.code} 共 ${lockedCount} 件${bedSuffix}`);
    }

    const removedLockedQty = Math.max(1, (Number(item.lastShiftcheckQty) || 0) - (Number(item.lockedQty) || 0) || 1);
    let remToCancel = (mode === "remove") ? removedLockedQty : 1;
    for (let rIdx = 0; rIdx < state.records.length && remToCancel > 0; rIdx++) {
      const rec = state.records[rIdx];
      if (rec.department === state.dept && rec.itemCode === item.code && rec.action === "Shiftcheck") {
        const q = Number(rec.quantity) || 0;
        if (q <= remToCancel) {
          remToCancel -= q;
          state.records.splice(rIdx, 1);
          rIdx--;
        } else {
          rec.quantity = q - remToCancel;
          remToCancel = 0;
        }
      }
    }
    const stillHasShift = state.redboxItems.some((x) => x.fromShiftcheck && (Number(x.lockedQty) || 0) > 0);
    if (!stillHasShift && state.lastSealMap[state.dept] && state.lastSealMap[state.dept].action === "Shiftcheck") {
      delete state.lastSealMap[state.dept];
    }

    const cancelledQty = (mode === "remove") ? removedLockedQty : 1;
    const dtAdj = getDateTimeParts();
    state.records.unshift({
      action: "Cancel Shiftcheck",
      recordDate: dtAdj.recordDate,
      recordTime: dtAdj.recordTime,
      staffId: state.empId || "",
      department: state.dept,
      itemCode: item.code,
      quantity: cancelledQty,
      remark: `取消 Shiftcheck (${mode})`
    });

    saveLocalState();
    renderRedBoxScreen();
    openWardPhotoAndShiftAdjustModal();
  };

  if (bedAdjBtn) applyShiftAdj(bedAdjBtn.dataset.shiftAdjBedId, "bed", Number(bedAdjBtn.dataset.shiftAdjBedIdx));
  else if (decBtn) applyShiftAdj(decBtn.dataset.shiftAdjDec, "dec");
  else if (remBtn) applyShiftAdj(remBtn.dataset.shiftAdjRemove, "remove");
});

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

async function submitRedBoxAction(requestedAction) {
  if (!state.empId) { showToast("請先輸入員工編號"); return; }
  const now = new Date();
  const dt = getDateTimeParts();
  const holidaySet = new Set(state.holidays);
  const winInfo = getCurrentReclaimWindowInfo(now, holidaySet);

  let effectiveAction = requestedAction;
  let remarkNote = requestedAction;

  if (requestedAction === "Reclaim") {
    if (hasActiveReclaimForWard(state.dept, now)) {
      showToast("已經 Reclaim 了！如想更改，請先查看相片並 Cancel Reclaim");
      return;
    }
    if (!winInfo.inEffectiveTimeWindow) {
      effectiveAction = "Shiftcheck";
      remarkNote = `非Reclaim生效時段當作Shiftcheck (${winInfo.reason})`;
    }
  }

  function buildShiftcheckBedsRemark(baseRemark, itemCode) {
    const targetCode = String(itemCode || "").trim().toUpperCase();
    const bedSummary = (state.bedsideActiveItems || [])
      .filter((b) => (Number(b.qty) || 0) > 0 && (!targetCode || String(b.code || "").trim().toUpperCase() === targetCode))
      .map((b) => {
        const code = String(b.code || "").trim().toUpperCase();
        const bedLabel = String(b.bedNo || "").trim() ? `床${String(b.bedNo).trim()}` : "未填床號";
        return `[${code}]×${Number(b.qty) || 0}(${bedLabel})`;
      });
    const rbBedSummary = (state.redboxItems || [])
      .filter((x) => !targetCode || String(x.code || "").trim().toUpperCase() === targetCode)
      .flatMap((x) => {
        const code = String(x.code || "").trim().toUpperCase();
        const beds = Array.isArray(x.bedNos) ? x.bedNos.map((n) => String(n || "").trim()).filter(Boolean) : [];
        return beds.length ? beds.map((n) => `[${code}](紅箱·床${n})`) : [];
      });
    const allParts = [...bedSummary, ...rbBedSummary];
    if (!allParts.length) return baseRemark;
    return `${baseRemark} | Shiftcheck床號: ${allParts.join(", ")}`;
  }

  const currentRedboxTotal = state.redboxItems.reduce((s, x) => s + (Number(x.qty) || 0), 0);
  const currentBedsideTotal = state.bedsideActiveItems.reduce((s, x) => s + (Number(x.qty) || 0), 0);
  const unplacedFindQty = state.findItems.reduce((s, x) => s + (Number(x.qty) || 0), 0);
  const unplacedFindSummary = state.findItems.map((x) => `${x.code}×${x.qty}`).join(", ");
  const photoRef = state.currentPhotoRef || `NO_PHOTO_${dt.recordDate}_${dt.recordTime.replace(/:/g, "")}`;
  const sealedItemsSnapshot = state.redboxItems.map((x) => ({
    code: x.code,
    name: x.name,
    qty: Number(x.qty) || 0,
    origin: x.origin || "find",
    bedNos: Array.isArray(x.bedNos) ? x.bedNos.slice() : []
  }));

  if (state.currentPhotoDataUrl) {
    state.redboxPhotos.unshift({
      photoRef,
      date: dt.recordDate,
      time: dt.recordTime,
      ward: state.dept,
      action: effectiveAction,
      redboxTotal: currentRedboxTotal,
      bedsideTotal: currentBedsideTotal,
      dataUrl: state.currentPhotoDataUrl
    });
  }

  state.lastSealMap[state.dept] = {
    ward: state.dept,
    action: effectiveAction,
    date: dt.recordDate,
    time: dt.recordTime,
    staffId: state.empId,
    photoRef,
    windowKey: winInfo.windowKey || "",
    sealedItems: sealedItemsSnapshot
  };

  if (effectiveAction === "Reclaim" && winInfo.windowKey) {
    state.reclaimWindowMap[state.dept] = winInfo.windowKey;
  }

  const targets = state.redboxItems.length ? state.redboxItems : state.findItems;
  for (const item of targets) {
    const totalItemQty = Number(item.qty) || 0;
    const prevShiftCheckedQty = Number(item.lastShiftcheckQty) || 0;
    const deltaQty = effectiveAction === "Shiftcheck"
      ? Math.max(0, totalItemQty - prevShiftCheckedQty)
      : totalItemQty;

    if (effectiveAction === "Shiftcheck" && deltaQty <= 0) {
      continue;
    }

    const finalRemark = effectiveAction === "Shiftcheck"
      ? buildShiftcheckBedsRemark(remarkNote, item.code)
      : remarkNote;
    const rec = {
      action: effectiveAction, recordDate: dt.recordDate, recordTime: dt.recordTime,
      staffId: state.empId, department: state.dept, itemCode: item.code, quantity: deltaQty,
      redboxQty: totalItemQty,
      bedsideQty: currentBedsideTotal, unplacedFindQty, unplacedBedsideQty: currentBedsideTotal,
      unplacedFindSummary, photoRef, remark: finalRemark
    };
    await postToGoogleForm(effectiveAction, {
      record_date: rec.recordDate, record_time: rec.recordTime, staff_id: rec.staffId,
      department: rec.department, item_code: rec.itemCode, quantity: rec.quantity,
      redbox_qty: rec.redboxQty, bedside_qty: rec.bedsideQty, unplaced_find_qty: rec.unplacedFindQty,
      unplaced_bedside_qty: rec.unplacedBedsideQty, photo_ref: rec.photoRef, remark: rec.remark
    });
    state.records.unshift(rec);
  }

  if (effectiveAction === "Shiftcheck") {
    state.redboxItems = state.redboxItems.map((x) => ({
      ...x,
      fromShiftcheck: true,
      lockedQty: Number(x.qty) || 0,
      lockedBedNos: Array.isArray(x.bedNos) ? x.bedNos.slice() : [],
      lastShiftcheckQty: Number(x.qty) || 0
    }));
  } else if (effectiveAction === "Reclaim") {
    state.redboxItems = [];
  }

  state.currentPhotoDataUrl = "";
  state.currentPhotoRef = "";
  saveLocalState();
  renderRedBoxScreen();
  renderWard5Numbers();

  if (requestedAction === "Reclaim" && effectiveAction === "Shiftcheck") {
    showToast(`未符 Reclaim 生效時段（${winInfo.reason}），已當作 Shiftcheck 記錄`);
  } else {
    showToast(`已送出 ${effectiveAction}`);
  }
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

document.getElementById("btnRedboxBack").addEventListener("click", () => navigateTo("screen-home"));
document.getElementById("btnRedboxReload").addEventListener("click", async () => {
  await syncFromFormResponsesCsv({ silent: false });
  renderRedBoxScreen();
});
document.getElementById("btnOpenPrevShiftPhoto").addEventListener("click", openWardPhotoAndShiftAdjustModal);
document.getElementById("btnCaptureRedboxPhoto").addEventListener("click", () => document.getElementById("redboxPhotoInput").click());

document.getElementById("redboxPhotoInput").addEventListener("change", async (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  const dataUrl = await compressImageFile(file);
  const dt = getDateTimeParts();
  state.currentPhotoDataUrl = dataUrl;
  state.currentPhotoRef = `RB_${state.dept}_${dt.recordDate}_${dt.recordTime.replace(/:/g, "")}`;
  renderRedBoxScreen();
  showToast("已拍攝紅箱相片");
});

document.getElementById("unplacedFindZone").addEventListener("click", (e) => {
  const logBtn = e.target.closest("[data-open-item-log]");
  if (logBtn) { e.stopPropagation(); openItemReclaimCycleLogModal(logBtn.dataset.openItemLog); return; }
  const allBtn = e.target.closest("[data-move-all-source]");
  if (allBtn) { e.stopPropagation(); handleMoveToRedBox(allBtn.dataset.moveAllSource, allBtn.dataset.id, true); return; }
  const chip = e.target.closest("[data-move-source]");
  if (chip) handleMoveToRedBox(chip.dataset.moveSource, chip.dataset.id, false);
});

document.getElementById("unplacedBedsideZone").addEventListener("click", (e) => {
  const logBtn = e.target.closest("[data-open-item-log]");
  if (logBtn) { e.stopPropagation(); openItemReclaimCycleLogModal(logBtn.dataset.openItemLog); return; }
  const grpPutBtn = e.target.closest("[data-bedside-group-put]");
  const grpChip = e.target.closest("[data-bedside-group-code]");
  const targetCode = grpPutBtn ? grpPutBtn.dataset.bedsideGroupPut : (grpChip ? grpChip.dataset.bedsideGroupCode : "");
  if (!targetCode) return;
  e.stopPropagation();

  const entries = state.bedsideActiveItems.filter((x) => x.code === targetCode && (Number(x.qty) || 0) > 0);
  if (!entries.length) return;
  if (entries.length === 1) {
    handleMoveToRedBox("bedside", entries[0].id, false);
    return;
  }
  const itemObj = state.catalog.find((c) => c.code === targetCode);
  const itemName = itemObj ? itemObj.name : targetCode;
  document.getElementById("itemLogModalTitle").textContent = `選擇要放紅箱的 ${targetCode} 床號`;
  document.getElementById("itemLogModalBody").innerHTML = `
    <div style="font-size:12.5px;font-weight:800;color:#0369a1;margin-bottom:4px;">
      ${targetCode} · ${itemName} 目前在以下床號，請選擇要放 1 件入紅箱的床：
    </div>
    ${entries.map((en) => {
      const bedLabel = (en.bedNo || "").trim() ? `床號 ${(en.bedNo || "").trim()}` : "未填床號";
      return `<button type="button" class="bed-choice-btn" data-pick-bs-put-id="${en.id}">
        放 1 件入紅箱（${bedLabel} · 現有 ${en.qty} 件）
      </button>`;
    }).join("")}
  `;
  document.getElementById("itemLogModal").classList.add("open");
});

document.getElementById("redboxItemsZone").addEventListener("click", (e) => {
  const logBtn = e.target.closest("[data-open-item-log]");
  if (logBtn) { e.stopPropagation(); openItemReclaimCycleLogModal(logBtn.dataset.openItemLog); return; }
  const adjBtn = e.target.closest("[data-open-shift-adjust]");
  if (adjBtn) { e.stopPropagation(); openWardPhotoAndShiftAdjustModal(); return; }
  const allBtn = e.target.closest("[data-rb-return-all]");
  if (allBtn) { e.stopPropagation(); handleReturnFromRedBox(allBtn.dataset.rbReturnAll, true); return; }
  const chip = e.target.closest("[data-rb-return-id]");
  if (chip) handleReturnFromRedBox(chip.dataset.rbReturnId, false);
});

document.getElementById("btnSubmitShiftcheck").addEventListener("click", () => submitRedBoxAction("Shiftcheck"));
document.getElementById("btnSubmitReclaim").addEventListener("click", () => submitRedBoxAction("Reclaim"));
