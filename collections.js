// Collections Modal, Live Bonus/Fine Engine, Audit Trail, and Bulk Pending Approvals

window.DEFAULT_BONUS_FINE = {
    fixedChitAmount: 25000, sameDayBonusRate: 2, earlyBonusRate: 1, earlyBonusStartDay: 2, earlyBonusEndDay: 7,
    noBonusStartDay: 8, noBonusEndDay: 15, firstFineRate: 2, firstFineStartDay: 16, firstFineEndDay: 28,
    secondFineRate: 3, secondFineStartDay: 29, calculationPeriodDays: 30
};

window.getBonusFineSettings = (group) => {
    const saved = group.bonusFineSettings || {};
    const fallbackFixed = Number(group.baseShare) || (Number(group.totalValue || 0) / Math.max(1, Number(group.totalMembers || 1))) || window.DEFAULT_BONUS_FINE.fixedChitAmount;
    const savedFixed = Number(saved.fixedChitAmount);
    return {
        ...window.DEFAULT_BONUS_FINE, ...saved,
        fixedChitAmount: (savedFixed > 0 && savedFixed !== Number(group.totalValue)) ? savedFixed : fallbackFixed,
        bonusSlabs: (Array.isArray(saved.bonusSlabs) && saved.bonusSlabs.length > 0) ? saved.bonusSlabs : [
            { startDay: 1, endDay: 1, rate: Number(saved.sameDayBonusRate ?? 2) },
            { startDay: Number(saved.earlyBonusStartDay ?? 2), endDay: Number(saved.earlyBonusEndDay ?? 7), rate: Number(saved.earlyBonusRate ?? 1) }
        ],
        fineSlabs: (Array.isArray(saved.fineSlabs) && saved.fineSlabs.length > 0) ? saved.fineSlabs : [
            { startDay: Number(saved.firstFineStartDay ?? 16), endDay: Number(saved.firstFineEndDay ?? 28), rate: Number(saved.firstFineRate ?? 2) },
            { startDay: Number(saved.secondFineStartDay ?? 29), endDay: null, rate: Number(saved.secondFineRate ?? 3) }
        ]
    };
};

window.renderSlabEditor = (groupId, type, slabs) => `
    <div id="${type}-slabs-${groupId}" class="space-y-2 mt-2">
        ${slabs.map((slab, index) => `<div class="flex gap-2 items-end border border-indigo-100 bg-indigo-50/30 rounded-lg p-2" data-slab-index="${index}">
            <div class="flex-1"><label class="block text-[10px] font-bold text-gray-500 uppercase mb-1">Start Day</label><input type="number" min="1" id="${type}-slab-start-${groupId}-${index}" value="${slab.startDay}" class="w-full border rounded p-1.5 text-sm text-center"></div>
            <div class="flex-1"><label class="block text-[10px] font-bold text-gray-500 uppercase mb-1">End Day</label><input type="number" min="1" id="${type}-slab-end-${groupId}-${index}" value="${slab.endDay ?? ''}" class="w-full border rounded p-1.5 text-sm text-center" placeholder="Onwards"></div>
            <div class="flex-1"><label class="block text-[10px] font-bold text-gray-500 uppercase mb-1">Rate %</label><input type="number" min="0" step="0.01" id="${type}-slab-rate-${groupId}-${index}" value="${slab.rate}" class="w-full border rounded p-1.5 text-sm text-center font-bold text-indigo-700"></div>
            <button type="button" onclick="window.removeBonusFineSlab('${groupId}','${type}',${index})" class="px-2 py-1.5 text-xs font-bold text-red-600 bg-red-50 rounded">✕</button>
        </div>`).join('')}
    </div>
    <button type="button" onclick="window.addBonusFineSlab('${groupId}','${type}')" class="mt-2 px-3 py-1.5 text-xs font-bold text-indigo-700 bg-white border border-indigo-200 rounded-lg">+ Add ${type === 'bonus' ? 'Bonus' : 'Fine'} Slab</button>`;

window.readSlabsFromDOM = (groupId, type) => {
    const container = document.getElementById(`${type}-slabs-${groupId}`);
    if (!container) return null;
    return [...container.querySelectorAll('[data-slab-index]')].map(row => {
        const i = row.dataset.slabIndex;
        const endRaw = document.getElementById(`${type}-slab-end-${groupId}-${i}`).value;
        return {
            startDay: Number(document.getElementById(`${type}-slab-start-${groupId}-${i}`).value),
            endDay: endRaw === '' ? null : Number(endRaw),
            rate: Number(document.getElementById(`${type}-slab-rate-${groupId}-${i}`).value)
        };
    });
};

window.calculateBonusFine = (group, round, paymentDate, biddingAmount) => {
    const settings = window.getBonusFineSettings(group);
    const toUtc = (v) => { const [y, m, d] = String(v || '').split('-').map(Number); return (y && m && d) ? Date.UTC(y, m - 1, d) : NaN; };
    const a = toUtc(round.expectedDate), p = toUtc(paymentDate);
    const day = (Number.isFinite(a) && Number.isFinite(p)) ? Math.floor((p - a) / 86400000) + 1 : null;
    if (!day || day < 1) {
        return { day, bonus: 0, fine: 0, bonusRate: 0, fineRate: 0, error: `Payment date (${paymentDate || 'none'}) cannot be before the auction date (${round.expectedDate}).` };
    }
    let bonusRate = 0, fineRate = 0, bonus = 0, fine = 0;
    const bonusSlab = settings.bonusSlabs.find(s => day >= Number(s.startDay) && (s.endDay == null || day <= Number(s.endDay)));
    const fineSlab = settings.fineSlabs.find(s => day >= Number(s.startDay) && (s.endDay == null || day <= Number(s.endDay)));
    if (bonusSlab) bonusRate = Number(bonusSlab.rate) || 0;
    if (bonusRate > 0) bonus = Number(settings.fixedChitAmount) * bonusRate / 100;
    if (fineSlab) fineRate = Number(fineSlab.rate) || 0;
    if (fineRate > 0) fine = (Number(biddingAmount) || 0) * fineRate * day / (100 * Math.max(1, Number(settings.calculationPeriodDays) || 30));
    return {
        day, bonusRate, fineRate,
        bonus: Math.round(bonus * 100) / 100,
        fine: Math.round(fine * 100) / 100,
        calculationPeriodDays: Number(settings.calculationPeriodDays) || 30,
        fixedChitAmount: Number(settings.fixedChitAmount)
    };
};

// Live preview inside collection form
window.updateLiveBonusFinePreview = (safeId) => {
    const previewEl = document.getElementById(`col-calc-${safeId}`);
    const dateEl = document.getElementById(`col-date-${safeId}`);
    if (!previewEl || !dateEl) return;
    const group = window.organizerData.groups.find(g => g.id === window.currentColGroupId);
    const round = group?.rounds.find(r => r.id === window.currentColRoundId);
    if (!group || !round || !group.enableBonusFine) return;

    const calc = window.calculateBonusFine(group, round, dateEl.value, round.winningBid);
    if (calc.error) {
        previewEl.className = 'mt-3 rounded-lg bg-red-50 border border-red-200 p-2.5 text-xs text-red-700 font-medium';
        previewEl.innerText = `⚠️ ${calc.error}`;
    } else {
        previewEl.className = 'mt-3 rounded-lg bg-indigo-50 border border-indigo-100 p-2.5 text-xs text-indigo-800 font-medium';
        const note = (calc.bonus === 0 && calc.fine === 0) ? ' (Grace period — no bonus or fine)' : '';
        previewEl.innerHTML = `Payment Day: <strong>Day ${calc.day}</strong> (Auction: ${window.formatShortDate(round.expectedDate)}) · Bonus (${calc.bonusRate}%): <strong class="text-green-700">${window.formatMoney(calc.bonus)}</strong> · Fine (${calc.fineRate}%): <strong class="text-red-600">${window.formatMoney(calc.fine)}</strong>${note}`;
    }
};

// Format submitted-by label without duplicating "(Magic Link)"
function formatSubmittedByLabel(payment) {
    if (!payment || typeof payment !== 'object') return 'Unknown';
    const rawName = String(payment.submittedByName || '').replace(/\s*\(Magic Link\)\s*$/i, '').trim();
    return window.getActorLabel(rawName, payment.submittedByEmail || payment.submittedBy);
}

// Format audit trail line
function formatAuditTrail(payment) {
    if (!payment || typeof payment !== 'object') return '';
    const subLabel = formatSubmittedByLabel(payment);
    const appLabel = payment.approvedByEmail || payment.approvedBy
        ? window.getActorLabel(payment.approvedByName, payment.approvedByEmail || payment.approvedBy)
        : '';

    if (payment.approvalStatus === 'pending') {
        return `<span class="block text-[11px] text-amber-700 mt-1">Submitted by: <strong>${subLabel}</strong> (Pending Admin approval)</span>`;
    }
    if (payment.approvalStatus === 'approved' || payment.isPaid) {
        const samePerson = appLabel && subLabel && (
            (payment.submittedByEmail && payment.approvedByEmail && payment.submittedByEmail.toLowerCase() === payment.approvedByEmail.toLowerCase()) ||
            subLabel === appLabel
        );
        if (samePerson || (!appLabel && subLabel)) {
            return `<span class="block text-[11px] text-gray-500 mt-1">Entered & Approved by: <strong>${appLabel || subLabel}</strong></span>`;
        }
        if (subLabel && appLabel) {
            return `<span class="block text-[11px] text-gray-500 mt-1">Submitted by: <strong>${subLabel}</strong> · Approved by: <strong>${appLabel}</strong></span>`;
        }
    }
    return '';
}

// --- COLLECTIONS MODAL ---
window.currentColGroupId = null;
window.currentColRoundId = null;

window.openCollectionsModal = async (groupId, roundId) => {
    window.currentColGroupId = groupId;
    window.currentColRoundId = roundId;
    const group = window.organizerData.groups.find(g => g.id === groupId);
    const round = group.rounds.find(r => r.id === roundId);
    if (!round.collections) round.collections = {};
    if (round.activeCollectorToken && typeof window.syncCollectorSubmissions === 'function') {
        await window.syncCollectorSubmissions(true);
    }
    document.getElementById('collections-round-title').innerText = `Round ${round.roundNumber} Collections`;
    const adminMode = window.isEffectiveAdmin();
    const shareBtn = document.getElementById('btn-share-round-link');
    if (shareBtn) {
        shareBtn.classList.toggle('hidden', !adminMode);
        shareBtn.innerHTML = round.activeCollectorToken
            ? '🔗 Round Link Active'
            : '🔗 Share Round Link';
        shareBtn.className = round.activeCollectorToken
            ? 'bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 py-1.5 rounded-lg text-xs shadow-sm flex items-center gap-1.5'
            : 'bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-3 py-1.5 rounded-lg text-xs shadow-sm flex items-center gap-1.5';
    }
    const todayIso = window.getTodayIso();

    const memberRows = group.members.map(m => {
        if (m.id === round.winnerId) return '';
        const wonRound = group.rounds.find(r => r.winnerId === m.id && r.isConducted);
        const amtDue = (wonRound && wonRound.roundNumber < round.roundNumber) ? round.prizedPayable : round.unprizedPayable;
        const record = round.collections[m.id];
        const payment = (record && typeof record === 'object') ? record : {};
        const status = payment.approvalStatus || (record === true || payment.isPaid ? 'approved' : 'unpaid');
        const isApproved = status === 'approved';
        const isPendingApproval = status === 'pending';
        const safeId = String(m.id).replace(/[^a-zA-Z0-9_-]/g, '_');
        const defaultDate = payment.paymentDate || todayIso;

        const badgeHtml = isApproved
            ? '<span class="px-2.5 py-1 rounded-md text-[10px] font-bold uppercase bg-green-100 text-green-700">Paid</span>'
            : isPendingApproval
                ? '<span class="px-2.5 py-1 rounded-md text-[10px] font-bold uppercase bg-amber-100 text-amber-800">Pending Approval</span>'
                : '<span class="px-2.5 py-1 rounded-md text-[10px] font-bold uppercase bg-gray-100 text-gray-600">Unpaid</span>';

        return `
            <section class="collection-member-row border ${isApproved ? 'border-green-200 bg-green-50/40' : isPendingApproval ? 'border-amber-200 bg-amber-50/40' : 'border-gray-200 bg-white'} rounded-xl overflow-hidden" data-member-name="${String(m.name || '').toLowerCase().replace(/"/g, '&quot;')}" data-member-status="${isApproved ? 'paid' : 'pending'}">
                <button type="button" onclick="window.toggleCollectionForm('${safeId}')" class="w-full flex items-center justify-between gap-3 p-4 text-left hover:bg-gray-50/70">
                    <span class="min-w-0">
                        <span class="block font-bold text-gray-900 truncate text-[15px]">${m.name}</span>
                        <span class="block text-xs text-gray-500 mt-1">Due: ${window.formatMoney(amtDue)}${payment.amountPaid != null ? ` • Entered: ${window.formatMoney(payment.amountPaid)}` : ''}</span>
                        ${formatAuditTrail(payment)}
                    </span>
                    <span class="flex items-center gap-3 shrink-0">${badgeHtml}<span class="text-gray-400 text-sm" id="col-chevron-${safeId}">＋</span></span>
                </button>
                <div id="col-details-${safeId}" class="hidden border-t border-gray-100 p-4 bg-gray-50/50">
                    <form onsubmit="window.reviewCollectionPayment(event, '${m.id}')">
                        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                            <div><label class="block text-[11px] font-bold text-gray-500 uppercase mb-1">Amount Paid (₹)</label><input type="number" id="col-amount-${safeId}" min="0" step="0.01" required value="${payment.amountPaid ?? amtDue}" class="w-full border border-gray-300 rounded-lg p-2.5 text-sm"></div>
                            <div><label class="block text-[11px] font-bold text-gray-500 uppercase mb-1">Payment Date</label><input type="date" id="col-date-${safeId}" required value="${defaultDate}" oninput="window.updateLiveBonusFinePreview('${safeId}')" onchange="window.updateLiveBonusFinePreview('${safeId}')" class="w-full border border-gray-300 rounded-lg p-2.5 text-sm"></div>
                            <div><label class="block text-[11px] font-bold text-gray-500 uppercase mb-1">Receipt Number</label><input type="text" id="col-receipt-${safeId}" value="${payment.receiptNumber || ''}" class="w-full border border-gray-300 rounded-lg p-2.5 text-sm" placeholder="Receipt / ref"></div>
                            <div><label class="block text-[11px] font-bold text-gray-500 uppercase mb-1">Payment Type *</label><select id="col-type-${safeId}" required class="w-full border border-gray-300 rounded-lg p-2.5 text-sm"><option value="">Select type</option>${['Cash','UPI','Bank Transfer','Cheque','Other'].map(t => `<option value="${t}" ${payment.paymentType === t ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
                            <div class="sm:col-span-2"><label class="block text-[11px] font-bold text-gray-500 uppercase mb-1">Comments</label><input type="text" id="col-comments-${safeId}" value="${payment.comments || ''}" class="w-full border border-gray-300 rounded-lg p-2.5 text-sm" placeholder="Optional remarks"></div>
                        </div>
                        ${group.enableBonusFine ? `<div id="col-calc-${safeId}" class="mt-3 rounded-lg bg-indigo-50 border border-indigo-100 p-2.5 text-xs text-indigo-800 font-medium">Calculating bonus/fine...</div>` : ''}
                        <div class="flex justify-end mt-4">
                            <button type="submit" class="px-5 py-2.5 rounded-lg text-sm font-bold text-white ${adminMode ? 'bg-indigo-600 hover:bg-indigo-700' : 'bg-amber-600 hover:bg-amber-700'}">
                                ${adminMode ? (isApproved ? 'Update & Approve' : 'Save & Approve Payment') : 'Submit for Admin Approval'}
                            </button>
                        </div>
                    </form>
                </div>
            </section>`;
    }).join('');

    document.getElementById('collections-list-container').innerHTML = memberRows || '<p class="text-center py-8 text-sm text-gray-500">No members to collect for this round.</p>';
    document.getElementById('collections-search').value = '';
    document.getElementById('collections-filter').value = 'all';
    document.getElementById('collections-modal').classList.remove('hidden');
    window.updateCollectionStats();
    window.filterCollectionMembers();
};

window.toggleCollectionForm = (safeId) => {
    const d = document.getElementById(`col-details-${safeId}`);
    const c = document.getElementById(`col-chevron-${safeId}`);
    if (!d) return;
    const opening = d.classList.contains('hidden');
    d.classList.toggle('hidden', !opening);
    if (c) c.textContent = opening ? '−' : '＋';
    if (opening) window.updateLiveBonusFinePreview(safeId);
};

window.filterCollectionMembers = () => {
    const s = (document.getElementById('collections-search')?.value || '').trim().toLowerCase();
    const f = document.getElementById('collections-filter')?.value || 'all';
    document.querySelectorAll('#collections-list-container .collection-member-row').forEach(r => {
        r.classList.toggle('hidden', !((r.dataset.memberName || '').includes(s) && (f === 'all' || r.dataset.memberStatus === f)));
    });
};

window.reviewCollectionPayment = (event, memberId) => {
    event.preventDefault();
    const group = window.organizerData.groups.find(g => g.id === window.currentColGroupId);
    const round = group.rounds.find(r => r.id === window.currentColRoundId);
    const member = group.members.find(m => m.id === memberId);
    const safeId = String(memberId).replace(/[^a-zA-Z0-9_-]/g, '_');
    const amountPaid = Number(document.getElementById(`col-amount-${safeId}`).value);
    const paymentDate = document.getElementById(`col-date-${safeId}`).value;
    const receiptNumber = document.getElementById(`col-receipt-${safeId}`).value.trim();
    const paymentType = document.getElementById(`col-type-${safeId}`).value;
    const comments = document.getElementById(`col-comments-${safeId}`).value.trim();
    const adminMode = window.isEffectiveAdmin();
    const actor = window.getCurrentActor();

    let bonus = 0, fine = 0, calculation = null;
    if (group.enableBonusFine) {
        calculation = window.calculateBonusFine(group, round, paymentDate, round.winningBid);
        if (calculation.error) { window.showModal('Invalid payment date', calculation.error); return; }
        bonus = calculation.bonus; fine = calculation.fine;
    }

    const msg = `${adminMode ? 'Confirm & approve payment:' : 'Submit payment for Admin approval:'}\n\nMember: ${member.name}\nAmount: ${window.formatMoney(amountPaid)}\nDate: ${window.formatShortDate(paymentDate)}\nType: ${paymentType}\nReceipt: ${receiptNumber || '—'}${group.enableBonusFine ? `\n\nPayment Day: Day ${calculation.day}\nBonus: ${window.formatMoney(bonus)} · Fine: ${window.formatMoney(fine)}` : ''}`;
    window.showModal(adminMode ? 'Confirm Collection' : 'Submit for Approval', msg, true, () => {
        const recordObj = {
            isPaid: adminMode,
            approvalStatus: adminMode ? 'approved' : 'pending',
            submittedBy: actor.email,
            submittedByName: actor.name,
            submittedByEmail: actor.email,
            submittedAt: new Date().toISOString(),
            amountPaid, paymentDate, receiptNumber, paymentType, comments
        };
        if (adminMode) {
            recordObj.approvedBy = actor.email;
            recordObj.approvedByName = actor.name;
            recordObj.approvedByEmail = actor.email;
            recordObj.approvedAt = new Date().toISOString();
        }
        if (group.enableBonusFine) {
            recordObj.bonus = bonus;
            recordObj.fine = fine;
            recordObj.calculation = calculation;
        }
        round.collections[memberId] = recordObj;
        if (round.activeCollectorToken && typeof window.pushGroupRoundToCollectorLink === 'function') {
            window.pushGroupRoundToCollectorLink(group, round);
        }
        window.saveOrganizerData();
        window.openCollectionsModal(window.currentColGroupId, window.currentColRoundId);
    });
};

window.updateCollectionStats = () => {
    const group = window.organizerData.groups.find(g => g.id === window.currentColGroupId);
    const round = group.rounds.find(r => r.id === window.currentColRoundId);
    let collected = 0, total = 0, received = 0;
    group.members.forEach(m => {
        if (m.id === round.winnerId) return;
        total++;
        const r = round.collections[m.id];
        if (r === true || (r && typeof r === 'object' && r.isPaid)) {
            collected++;
            if (typeof r === 'object') received += Number(r.amountPaid) || 0;
        }
    });
    const pct = total === 0 ? 0 : Math.round((collected / total) * 100);
    document.getElementById('collections-stats').innerText = `${collected}/${total} Approved (${pct}%)`;
    document.getElementById('collections-total').innerText = `${window.formatMoney(received)} received`;
};

// --- PENDING APPROVALS QUEUE (GROUPED BY CHIT FUND + EXPANDABLE/COLLAPSIBLE + PER-CHIT CHECK ALL) ---
window.collapsedApprovalGroups = window.collapsedApprovalGroups || new Set();

window.getPendingApprovals = () => {
    const pending = [];
    (window.organizerData.groups || []).forEach(g => {
        (g.rounds || []).forEach(r => {
            if (!r.collections) return;
            Object.entries(r.collections).forEach(([memberId, rec]) => {
                if (rec && typeof rec === 'object' && rec.approvalStatus === 'pending') {
                    const mem = g.members.find(m => m.id === memberId);
                    pending.push({
                        key: `${g.id}|||${r.id}|||${memberId}`,
                        groupId: g.id, groupName: g.name, roundId: r.id, roundNumber: r.roundNumber,
                        memberId, memberName: mem?.name || 'Member', rec
                    });
                }
            });
        });
    });
    return pending;
};

window.toggleApprovalGroup = (groupId) => {
    const safeGroupId = String(groupId).replace(/[^a-zA-Z0-9_-]/g, '_');
    const bodyEl = document.getElementById(`approval-group-items-${safeGroupId}`);
    const chevEl = document.getElementById(`approval-group-chevron-${safeGroupId}`);
    if (!bodyEl) return;
    if (window.collapsedApprovalGroups.has(groupId)) {
        window.collapsedApprovalGroups.delete(groupId);
        bodyEl.classList.remove('hidden');
        if (chevEl) chevEl.textContent = '▾';
    } else {
        window.collapsedApprovalGroups.add(groupId);
        bodyEl.classList.add('hidden');
        if (chevEl) chevEl.textContent = '▸';
    }
};

window.toggleGroupApprovals = (safeGroupId, checked) => {
    document.querySelectorAll(`.approval-checkbox[data-group-id="${safeGroupId}"]`).forEach(cb => {
        cb.checked = checked;
    });
    window.updateBulkApprovalBar();
};

window.toggleSelectAllApprovals = (checked) => {
    document.querySelectorAll('.approval-checkbox').forEach(cb => { cb.checked = checked; });
    document.querySelectorAll('.approval-group-select-all').forEach(cb => {
        cb.checked = checked;
        cb.indeterminate = false;
    });
    window.updateBulkApprovalBar();
};

window.updateBulkApprovalBar = () => {
    const allCbs = [...document.querySelectorAll('.approval-checkbox')];
    const selected = allCbs.filter(cb => cb.checked).length;
    const total = allCbs.length;

    const selectAll = document.getElementById('approvals-select-all');
    if (selectAll) {
        selectAll.checked = total > 0 && selected === total;
        selectAll.indeterminate = false;
    }

    document.querySelectorAll('.approval-group-select-all').forEach(groupCb => {
        const gId = groupCb.dataset.groupId;
        const gCbs = [...document.querySelectorAll(`.approval-checkbox[data-group-id="${gId}"]`)];
        const gSel = gCbs.filter(cb => cb.checked).length;
        groupCb.checked = gCbs.length > 0 && gSel === gCbs.length;
        groupCb.indeterminate = false;
        const badgeEl = document.getElementById(`approval-group-sel-badge-${gId}`);
        if (badgeEl) {
            badgeEl.textContent = gSel > 0 ? `${gSel}/${gCbs.length} selected` : `${gCbs.length} pending`;
        }
    });

    const countEl = document.getElementById('bulk-selected-count');
    if (countEl) countEl.innerText = `${selected} of ${total} selected`;
    const btnApp = document.getElementById('btn-bulk-approve');
    const btnRej = document.getElementById('btn-bulk-reject');
    if (btnApp) btnApp.disabled = selected === 0;
    if (btnRej) btnRej.disabled = selected === 0;
};

window.resolveBulkApprovals = (approve) => {
    const checked = [...document.querySelectorAll('.approval-checkbox:checked')];
    if (checked.length === 0) return;
    const actor = window.getCurrentActor();
    const actionWord = approve ? 'approve' : 'reject';
    window.showModal(
        approve ? 'Bulk Approve' : 'Bulk Reject',
        `Are you sure you want to ${actionWord} ${checked.length} selected collection(s)?`,
        true,
        () => {
            checked.forEach(cb => {
                const [groupId, roundId, memberId] = cb.value.split('|||');
                const g = window.organizerData.groups.find(x => x.id === groupId);
                const r = g?.rounds.find(x => x.id === roundId);
                if (!r || !r.collections[memberId]) return;
                if (approve) {
                    r.collections[memberId].approvalStatus = 'approved';
                    r.collections[memberId].isPaid = true;
                    r.collections[memberId].approvedBy = actor.email;
                    r.collections[memberId].approvedByName = actor.name;
                    r.collections[memberId].approvedByEmail = actor.email;
                    r.collections[memberId].approvedAt = new Date().toISOString();
                } else {
                    r.collections[memberId].approvalStatus = 'rejected';
                    r.collections[memberId].isPaid = false;
                }
            });
            if (typeof window.syncAllActiveCollectorSnapshots === 'function') {
                window.syncAllActiveCollectorSnapshots();
            }
            window.saveOrganizerData();
            window.openApprovalsModal();
        },
        !approve
    );
};

window.openApprovalsModal = async () => {
    if (typeof window.syncCollectorSubmissions === 'function') {
        await window.syncCollectorSubmissions(true);
    }
    const list = window.getPendingApprovals();
    const container = document.getElementById('approvals-list-container');
    const bulkBar = document.getElementById('approvals-bulk-bar');
    if (list.length === 0) {
        if (bulkBar) bulkBar.classList.add('hidden');
        container.innerHTML = '<div class="text-center py-10 text-gray-500 text-sm font-medium">✅ All caught up! No pending approvals.</div>';
    } else {
        if (bulkBar) bulkBar.classList.remove('hidden');

        // Group pending items by chit group
        const grouped = [];
        const groupMap = {};
        list.forEach(item => {
            if (!groupMap[item.groupId]) {
                groupMap[item.groupId] = { groupId: item.groupId, groupName: item.groupName, items: [], totalAmount: 0 };
                grouped.push(groupMap[item.groupId]);
            }
            groupMap[item.groupId].items.push(item);
            groupMap[item.groupId].totalAmount += Number(item.rec.amountPaid) || 0;
        });

        container.innerHTML = grouped.map(grp => {
            const safeGroupId = String(grp.groupId).replace(/[^a-zA-Z0-9_-]/g, '_');
            const isCollapsed = window.collapsedApprovalGroups.has(grp.groupId);

            const itemsHtml = grp.items.map(item => {
                const subLabel = formatSubmittedByLabel(item.rec);
                return `
                    <div class="bg-white border border-amber-100 rounded-xl p-3.5 shadow-sm flex flex-col sm:flex-row justify-between gap-3">
                        <div class="flex items-start gap-3">
                            <input type="checkbox" value="${item.key}" data-group-id="${safeGroupId}" onchange="window.updateBulkApprovalBar()" class="approval-checkbox mt-1 w-4 h-4 text-emerald-600 rounded cursor-pointer">
                            <div class="space-y-1 text-xs">
                                <p class="font-bold text-sm text-gray-900">Round ${item.roundNumber} · ${item.memberName}</p>
                                <p class="text-gray-600">Amount: <strong class="text-emerald-700">${window.formatMoney(item.rec.amountPaid)}</strong> · Type: <strong>${item.rec.paymentType}</strong> · Date: ${window.formatShortDate(item.rec.paymentDate)}</p>
                                <p class="text-gray-500">Receipt: ${item.rec.receiptNumber || '—'} · Comments: ${item.rec.comments || '—'}</p>
                                <p class="text-[11px] text-amber-700 font-semibold">Submitted by: ${subLabel}</p>
                            </div>
                        </div>
                        <div class="flex sm:flex-col gap-2 shrink-0 justify-end">
                            <button onclick="window.resolveApproval('${item.groupId}','${item.roundId}','${item.memberId}', true)" class="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold">✓ Approve</button>
                            <button onclick="window.resolveApproval('${item.groupId}','${item.roundId}','${item.memberId}', false)" class="px-3.5 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 text-xs font-bold">✕ Reject</button>
                        </div>
                    </div>`;
            }).join('');

            return `
                <div class="border border-amber-200 bg-amber-50/40 rounded-2xl overflow-hidden shadow-sm">
                    <div onclick="window.toggleApprovalGroup('${grp.groupId}')" class="px-4 py-3 bg-amber-100/70 hover:bg-amber-100 cursor-pointer flex flex-wrap items-center justify-between gap-3 select-none">
                        <div class="flex items-center gap-2.5">
                            <span id="approval-group-chevron-${safeGroupId}" class="text-amber-900 font-bold text-sm w-4 text-center">${isCollapsed ? '▸' : '▾'}</span>
                            <div>
                                <h4 class="font-bold text-sm text-amber-950">${grp.groupName}</h4>
                                <p class="text-[11px] text-amber-800">Total Pending: <strong>${window.formatMoney(grp.totalAmount)}</strong></p>
                            </div>
                        </div>
                        <div class="flex items-center gap-3" onclick="event.stopPropagation()">
                            <span id="approval-group-sel-badge-${safeGroupId}" class="px-2 py-0.5 rounded-full bg-white text-amber-900 border border-amber-200 text-[10px] font-bold">${grp.items.length} pending</span>
                            <label class="flex items-center gap-1.5 text-xs font-bold text-amber-950 cursor-pointer bg-white px-2.5 py-1 rounded-lg border border-amber-200 hover:bg-amber-50">
                                <input type="checkbox" data-group-id="${safeGroupId}" onchange="window.toggleGroupApprovals('${safeGroupId}', this.checked)" class="approval-group-select-all w-3.5 h-3.5 text-emerald-600 rounded">
                                Select All
                            </label>
                        </div>
                    </div>
                    <div id="approval-group-items-${safeGroupId}" class="${isCollapsed ? 'hidden' : ''} p-3 space-y-2.5">
                        ${itemsHtml}
                    </div>
                </div>`;
        }).join('');
        window.updateBulkApprovalBar();
    }
    document.getElementById('approvals-modal').classList.remove('hidden');
};

window.resolveApproval = (groupId, roundId, memberId, approve) => {
    const group = window.organizerData.groups.find(g => g.id === groupId);
    const round = group?.rounds.find(r => r.id === roundId);
    if (!round || !round.collections[memberId]) return;
    const actor = window.getCurrentActor();
    if (approve) {
        round.collections[memberId].approvalStatus = 'approved';
        round.collections[memberId].isPaid = true;
        round.collections[memberId].approvedBy = actor.email;
        round.collections[memberId].approvedByName = actor.name;
        round.collections[memberId].approvedByEmail = actor.email;
        round.collections[memberId].approvedAt = new Date().toISOString();
    } else {
        round.collections[memberId].approvalStatus = 'rejected';
        round.collections[memberId].isPaid = false;
    }
    if (round.activeCollectorToken && typeof window.pushGroupRoundToCollectorLink === 'function') {
        window.pushGroupRoundToCollectorLink(group, round);
    }
    window.saveOrganizerData();
    window.openApprovalsModal();
};
// --- MAGIC COLLECTOR LINK (ZERO-LOGIN SINGLE-ROUND LINK + OPTIONAL PIN) ---
window.buildCollectorUrl = (token) => {
    const base = window.location.href.split('?')[0].replace(/[^/]*$/, 'collect.html');
    return `${base}?token=${token}`;
};

window.buildCollectorMembersSnapshot = (group, round) => {
    return (group.members || [])
        .filter(m => m.id !== round.winnerId)
        .map(m => {
            const wonRound = group.rounds.find(r => r.winnerId === m.id && r.isConducted);
            const amtDue = (wonRound && wonRound.roundNumber < round.roundNumber) ? round.prizedPayable : round.unprizedPayable;
            const rec = round.collections?.[m.id];
            const p = (rec && typeof rec === 'object') ? rec : {};
            const status = p.approvalStatus || (rec === true || p.isPaid ? 'approved' : 'unpaid');
            return {
                id: m.id,
                name: m.name,
                amountDue: Number(amtDue) || 0,
                status: status === 'rejected' ? 'unpaid' : status,
                amountPaid: (status === 'approved' || status === 'pending') ? (p.amountPaid ?? null) : null,
                paymentDate: (status === 'approved' || status === 'pending') ? (p.paymentDate || '') : '',
                paymentType: (status === 'approved' || status === 'pending') ? (p.paymentType || '') : '',
                receiptNumber: (status === 'approved' || status === 'pending') ? (p.receiptNumber || '') : '',
                comments: (status === 'approved' || status === 'pending') ? (p.comments || '') : '',
                submittedByName: (status === 'approved' || status === 'pending') ? (p.submittedByName || '') : ''
            };
        });
};

window.pushGroupRoundToCollectorLink = async (group, round) => {
    if (!round?.activeCollectorToken || !window.db) return;
    try {
        const membersSnapshot = window.buildCollectorMembersSnapshot(group, round);
        await window.db.collection('collectorLinks').doc(round.activeCollectorToken).update({
            groupName: group.name,
            roundNumber: round.roundNumber,
            auctionDate: round.expectedDate,
            members: membersSnapshot,
            updatedAt: new Date().toISOString()
        });
    } catch (e) {
        console.error('Failed to sync collector link snapshot:', e);
    }
};

window.syncAllActiveCollectorSnapshots = () => {
    (window.organizerData.groups || []).forEach(g => {
        (g.rounds || []).forEach(r => {
            if (r.activeCollectorToken) {
                window.pushGroupRoundToCollectorLink(g, r);
            }
        });
    });
};

window.deactivateCollectorLinkToken = async (token) => {
    if (!token || !window.db) return;
    try {
        await window.db.collection('collectorLinks').doc(token).update({
            active: false,
            closedAt: new Date().toISOString()
        });
    } catch (e) {
        console.error('Failed to deactivate collector link:', e);
    }
};

window.syncCollectorSubmissions = async (silent = true) => {
    if (!window.db || !window.organizerData?.groups) return false;
    let changed = false;

    for (const group of window.organizerData.groups) {
        for (const round of (group.rounds || [])) {
            const token = round.activeCollectorToken;
            if (!token) continue;
            if (!round.collections) round.collections = {};

            try {
                const subSnap = await window.db.collection('collectorLinks').doc(token).collection('submissions').get();
                for (const docSnap of subSnap.docs) {
                    const memberId = docSnap.id;
                    const sub = docSnap.data();
                    if (!sub || sub.status !== 'pending') continue;

                    const existing = round.collections[memberId];
                    if (existing && typeof existing === 'object') {
                        // Do not overwrite already-approved payments
                        if (existing.approvalStatus === 'approved' || existing.isPaid) continue;
                        // Skip if already synced with same submittedAt timestamp
                        if (existing.submittedAt === sub.submittedAt) continue;
                        // Skip if Admin already rejected this exact submission timestamp
                        if (existing.approvalStatus === 'rejected' && existing.submittedAt === sub.submittedAt) continue;
                    }

                    const calc = group.enableBonusFine
                        ? window.calculateBonusFine(group, round, sub.paymentDate, round.winningBid)
                        : null;

                    round.collections[memberId] = {
                        isPaid: false,
                        approvalStatus: 'pending',
                        submittedBy: 'Magic Link',
                        submittedByName: sub.collectorName || 'Collector',
                        submittedByEmail: '',
                        submittedAt: sub.submittedAt || new Date().toISOString(),
                        amountPaid: Number(sub.amountPaid) || 0,
                        paymentDate: sub.paymentDate || window.getTodayIso(),
                        receiptNumber: sub.receiptNumber || '',
                        paymentType: sub.paymentType || 'Cash',
                        comments: sub.comments || '',
                        sourceToken: token,
                        ...(calc && !calc.error ? { bonus: calc.bonus, fine: calc.fine, calculation: calc } : {})
                    };
                    changed = true;
                }
            } catch (e) {
                console.error('Error syncing collector submissions:', e);
            }
        }
    }

    if (changed) {
        await window.saveOrganizerData();
    } else if (!silent) {
        window.showModal('Up to Date', 'No new submissions from the Magic Collector Link.');
    }
    return changed;
};

window.openRoundLinkModal = () => {
    if (!window.isEffectiveAdmin()) return;
    const group = window.organizerData.groups.find(g => g.id === window.currentColGroupId);
    const round = group?.rounds.find(r => r.id === window.currentColRoundId);
    if (!group || !round) return;

    document.getElementById('rl-modal-subtitle').innerText = `${group.name} · Round ${round.roundNumber} (${window.formatShortDate(round.expectedDate)})`;
    const createBox = document.getElementById('rl-create-section');
    const activeBox = document.getElementById('rl-active-section');

    if (round.activeCollectorToken) {
        createBox.classList.add('hidden');
        activeBox.classList.remove('hidden');
        const url = window.buildCollectorUrl(round.activeCollectorToken);
        document.getElementById('rl-url-input').value = url;
        const pinBadge = document.getElementById('rl-pin-status');
        if (round.activeCollectorPin) {
            pinBadge.innerText = `🔒 PIN Protected: ${round.activeCollectorPin}`;
            pinBadge.className = 'inline-block px-2.5 py-1 rounded-md text-xs font-bold bg-amber-100 text-amber-800';
        } else {
            pinBadge.innerText = '🔓 Open Link (No PIN)';
            pinBadge.className = 'inline-block px-2.5 py-1 rounded-md text-xs font-bold bg-emerald-100 text-emerald-800';
        }
    } else {
        activeBox.classList.add('hidden');
        createBox.classList.remove('hidden');
        document.getElementById('rl-pin-input').value = '';
        document.getElementById('rl-label-input').value = '';
    }

    document.getElementById('round-link-modal').classList.remove('hidden');
};

window.handleGenerateRoundLink = async (e) => {
    e.preventDefault();
    if (!window.isEffectiveAdmin()) return;
    const group = window.organizerData.groups.find(g => g.id === window.currentColGroupId);
    const round = group?.rounds.find(r => r.id === window.currentColRoundId);
    if (!group || !round) return;

    const pin = (document.getElementById('rl-pin-input').value || '').trim();
    if (pin && !/^\d{4}$/.test(pin)) {
        window.showModal('Invalid PIN', 'Please enter a 4-digit numeric PIN or leave it blank.');
        return;
    }
    const label = (document.getElementById('rl-label-input').value || '').trim();
    const token = Math.random().toString(36).substring(2, 8).toUpperCase() + Math.random().toString(36).substring(2, 8).toUpperCase();
    const membersSnapshot = window.buildCollectorMembersSnapshot(group, round);

    try {
        await window.db.collection('collectorLinks').doc(token).set({
            token,
            companyId: window.userProfile.companyId,
            companyName: window.userProfile.companyName || 'Chit Fund',
            groupId: group.id,
            groupName: group.name,
            roundId: round.id,
            roundNumber: round.roundNumber,
            auctionDate: round.expectedDate,
            active: true,
            pin: pin || '',
            label: label || 'Field Collector',
            createdBy: window.getCurrentActor().email,
            createdAt: new Date().toISOString(),
            members: membersSnapshot
        });

        round.activeCollectorToken = token;
        round.activeCollectorPin = pin || '';
        await window.saveOrganizerData();
        window.openRoundLinkModal();
        window.openCollectionsModal(group.id, round.id);
    } catch (err) {
        window.showModal('Error', 'Failed to generate collector link: ' + err.message);
    }
};

window.copyRoundCollectorMessage = () => {
    const group = window.organizerData.groups.find(g => g.id === window.currentColGroupId);
    const round = group?.rounds.find(r => r.id === window.currentColRoundId);
    const url = document.getElementById('rl-url-input').value;
    const pinLine = round?.activeCollectorPin ? `\nAccess PIN: ${round.activeCollectorPin}` : '';
    const msg = `${group.name} — Round ${round.roundNumber} Collection Link\nTap below to enter member payments (no login needed):${pinLine}\n${url}`;
    window.copyTextValue(msg, 'Collector link & details copied to clipboard.');
};

window.shareRoundCollectorWhatsApp = () => {
    const group = window.organizerData.groups.find(g => g.id === window.currentColGroupId);
    const round = group?.rounds.find(r => r.id === window.currentColRoundId);
    const url = document.getElementById('rl-url-input').value;
    const pinLine = round?.activeCollectorPin ? `\nAccess PIN: *${round.activeCollectorPin}*` : '';
    const text = encodeURIComponent(`*${group.name} — Round ${round.roundNumber} Collections*\nTap the link below to log member payments (no login required):${pinLine}\n${url}`);
    window.open(`https://wa.me/?text=${text}`, '_blank');
};

window.revokeRoundCollectorLink = () => {
    const group = window.organizerData.groups.find(g => g.id === window.currentColGroupId);
    const round = group?.rounds.find(r => r.id === window.currentColRoundId);
    if (!group || !round || !round.activeCollectorToken) return;

    window.showModal(
        'Revoke Collector Link?',
        'Anyone opening this link will no longer be able to view or submit payments for this round. Any entries already submitted remain safely in your Pending Approvals.',
        true,
        async () => {
            await window.deactivateCollectorLinkToken(round.activeCollectorToken);
            delete round.activeCollectorToken;
            delete round.activeCollectorPin;
            await window.saveOrganizerData();
            document.getElementById('round-link-modal').classList.add('hidden');
            window.openCollectionsModal(group.id, round.id);
        },
        true
    );
};
