// Shared Firebase setup, Auth/Role/Status guards, Formatting, and UI Modals
// Uses Firebase Compat SDK so all files work via 1-click desktop launch AND GitHub Pages.

(function () {
    const SUPER_ADMIN_EMAIL = "vinith321a@gmail.com";

    const myFirebaseConfig = {
        apiKey: "AIzaSyDB9fqidvgimmzeR88Sck56yvC5l-pG0Ks",
        authDomain: "chit-tracker-2k26.firebaseapp.com",
        projectId: "chit-tracker-2k26",
        storageBucket: "chit-tracker-2k26.firebasestorage.app",
        messagingSenderId: "848988374395",
        appId: "1:848988374395:web:55d0cbbba559baf7faa9de",
        measurementId: "G-N046MFF6LZ"
    };

    if (!firebase.apps.length) {
        firebase.initializeApp(myFirebaseConfig);
    }

    window.SUPER_ADMIN_EMAIL = SUPER_ADMIN_EMAIL;
    window.auth = firebase.auth();
    window.db = firebase.firestore();

    window.currentUser = null;
    window.userProfile = null;
    window.previewAsEmployee = sessionStorage.getItem('previewAsEmployee') === 'true';

    // --- ROLE & DISPLAY HELPERS ---
    window.isEffectiveAdmin = () => {
        if (!window.userProfile) return false;
        if (window.previewAsEmployee) return false;
        return window.userProfile.role === 'admin' || window.userProfile.role === 'super_admin';
    };

    window.getActorLabel = (name, email) => {
        const cleanName = String(name || '').trim();
        const cleanEmail = String(email || '').trim();
        if (cleanName && cleanEmail && cleanName.toLowerCase() !== cleanEmail.toLowerCase()) {
            return `${cleanName} (${cleanEmail})`;
        }
        return cleanName || cleanEmail || 'Unknown';
    };

    window.getCurrentActor = () => ({
        name: window.userProfile?.name || window.currentUser?.email?.split('@')[0] || 'User',
        email: window.currentUser?.email || ''
    });

    window.initUserProfile = async (user) => {
        const userRef = window.db.collection('users').doc(user.uid);
        const snap = await userRef.get();
        if (snap.exists) {
            window.userProfile = snap.data();
            if (user.email.toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase() && window.userProfile.role !== 'super_admin') {
                window.userProfile.role = 'super_admin';
                await userRef.set(window.userProfile, { merge: true });
            }
        } else if (user.email.toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase()) {
            const defaultCompanyId = `comp-owner-${user.uid.slice(0, 6)}`;
            window.userProfile = {
                email: user.email,
                name: 'Super Admin',
                role: 'super_admin',
                status: 'Active',
                companyId: defaultCompanyId,
                companyName: 'My Chit Workspace (Owner)'
            };
            await userRef.set(window.userProfile);
            await window.db.collection('companies').doc(defaultCompanyId).set({
                name: 'My Chit Workspace (Owner)',
                adminName: 'Super Admin',
                adminEmail: user.email,
                status: 'Active',
                createdAt: new Date().toISOString()
            }, { merge: true });
        } else {
            window.userProfile = { email: user.email, name: user.email.split('@')[0], role: 'employee', status: 'Active', companyId: null, companyName: 'Unassigned' };
        }

        // Check if user is disabled
        if (window.userProfile.role !== 'super_admin' && window.userProfile.status === 'Disabled') {
            return { blocked: true, reason: 'Your account has been disabled by your Company Admin. Please contact them for access.' };
        }

        // Check if company is disabled (blocks both Company Admin and Employees)
        if (window.userProfile.role !== 'super_admin' && window.userProfile.companyId) {
            try {
                const compSnap = await window.db.collection('companies').doc(window.userProfile.companyId).get();
                if (compSnap.exists && compSnap.data().status === 'Disabled') {
                    return { blocked: true, reason: 'This company workspace has been disabled by the platform administrator.' };
                }
            } catch (e) { console.error("Company status check error:", e); }
        }

        return { blocked: false, profile: window.userProfile };
    };

    // --- FORMATTING UTILITIES ---
    window.formatMoney = (amount) =>
        new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(amount || 0);

    window.parseIndianNumber = (value) =>
        Number(String(value ?? '').replace(/,/g, '').replace(/[^0-9.]/g, '')) || 0;

    window.formatIndianNumberInput = (input) => {
        const raw = input.value || '';
        const cursor = input.selectionStart ?? raw.length;
        const digitsBeforeCursor = raw.slice(0, cursor).replace(/[^0-9]/g, '').length;
        const digits = raw.replace(/[^0-9]/g, '');
        const formatted = digits ? new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(Number(digits)) : '';
        input.value = formatted;
        let nextCursor = 0, seenDigits = 0;
        while (nextCursor < formatted.length && seenDigits < digitsBeforeCursor) {
            if (/\d/.test(formatted[nextCursor])) seenDigits++;
            nextCursor++;
        }
        try { input.setSelectionRange(nextCursor, nextCursor); } catch (e) {}
    };

    window.formatShortDate = (dateStr) =>
        dateStr ? new Date(dateStr).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'N/A';

    window.getTodayIso = () => {
        const now = new Date();
        const y = now.getFullYear();
        const m = String(now.getMonth() + 1).padStart(2, '0');
        const d = String(now.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    };

    // --- INVITE LINK HELPERS ---
    window.buildInviteUrl = (inviteCode) => {
        const base = window.location.href.split('?')[0].replace(/[^/]*$/, 'index.html');
        return `${base}?invite=${inviteCode}`;
    };

    window.copyTextValue = (text, successMsg = 'Invite link copied to clipboard.') => {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(() => window.showModal('Copied!', successMsg)).catch(() => fallbackCopyText(text, successMsg));
        } else {
            fallbackCopyText(text, successMsg);
        }
    };

    function fallbackCopyText(text, successMsg) {
        const ta = document.createElement('textarea');
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
        window.showModal('Copied!', successMsg);
    }

    window.copyInviteLink = (inputId) => {
        const el = document.getElementById(inputId);
        if (el) window.copyTextValue(el.value);
    };

    window.shareInviteUrlWhatsApp = (url, roleLabel) => {
        const text = encodeURIComponent(`You've been invited as ${roleLabel} to Chit Fund Tracker.\n\nClick this one-time link to set your password and log in:\n${url}`);
        window.open(`https://wa.me/?text=${text}`, '_blank');
    };

    window.shareInviteWhatsApp = (inputId, roleLabel) => {
        const el = document.getElementById(inputId);
        if (el) window.shareInviteUrlWhatsApp(el.value, roleLabel);
    };

    // --- SHARED ALERT / CONFIRM MODAL ---
    function ensureSharedModal() {
        if (document.getElementById('custom-modal')) return;
        const div = document.createElement('div');
        div.id = 'custom-modal';
        div.className = 'hidden fixed inset-0 bg-black bg-opacity-50 z-[150] flex items-center justify-center transition-opacity';
        div.innerHTML = `
            <div class="bg-white rounded-xl shadow-lg p-6 max-w-sm w-full mx-4">
                <h3 id="modal-title" class="text-lg font-bold text-gray-900 mb-2">Notice</h3>
                <p id="modal-message" class="text-sm text-gray-600 mb-6 whitespace-pre-wrap">Message goes here.</p>
                <div class="flex justify-end gap-3">
                    <button id="modal-cancel" class="hidden px-5 py-2.5 text-sm font-bold text-gray-700 bg-white border border-gray-300 hover:bg-gray-50 rounded-xl transition-all shadow-sm">Cancel</button>
                    <button id="modal-confirm" class="px-5 py-2.5 text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl transition-all shadow-sm">Confirm</button>
                </div>
            </div>`;
        document.body.prepend(div);
    }

    window.showModal = (title, message, isConfirm = false, onConfirm = null, isDanger = false) => {
        ensureSharedModal();
        document.getElementById('modal-title').innerText = title;
        document.getElementById('modal-message').innerText = message;
        const modal = document.getElementById('custom-modal');
        const cancelBtn = document.getElementById('modal-cancel');
        const confirmBtn = document.getElementById('modal-confirm');

        cancelBtn.className = isConfirm ? 'px-5 py-2.5 text-sm font-bold text-gray-700 bg-white border border-gray-300 hover:bg-gray-50 rounded-xl transition-all shadow-sm' : 'hidden';
        if (isConfirm) cancelBtn.onclick = () => modal.classList.add('hidden');

        confirmBtn.className = isDanger
            ? 'px-5 py-2.5 text-sm font-bold text-white bg-red-600 hover:bg-red-700 rounded-xl transition-all shadow-sm'
            : 'px-5 py-2.5 text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl transition-all shadow-sm';

        confirmBtn.onclick = () => { modal.classList.add('hidden'); if (onConfirm) onConfirm(); };
        modal.classList.remove('hidden');
    };

    // --- SHARED HEADER & AUTH GUARD ---
    window.handleSignOut = () => {
        sessionStorage.removeItem('previewAsEmployee');
        window.auth.signOut().then(() => {
            window.location.href = 'index.html';
        });
    };

    window.togglePreviewAsEmployee = () => {
        window.previewAsEmployee = !window.previewAsEmployee;
        sessionStorage.setItem('previewAsEmployee', String(window.previewAsEmployee));
        window.updateSharedHeaderBadge();
        if (typeof window.onPreviewRoleChanged === 'function') {
            window.onPreviewRoleChanged();
        }
    };

    window.updateSharedHeaderBadge = () => {
        const badge = document.getElementById('user-role-badge');
        if (!badge || !window.userProfile) return;
        badge.innerText = window.previewAsEmployee ? 'PREVIEW: EMPLOYEE' : (window.userProfile.role || 'employee').replace('_', ' ');
    };

    window.renderSharedHeader = (activePage) => {
        ensureSharedModal();
        const headerEl = document.getElementById('global-header');
        if (!headerEl || !window.currentUser || !window.userProfile) return;
        const role = window.userProfile.role || 'employee';

        headerEl.className = 'bg-indigo-900 text-white p-5 shadow-md flex-shrink-0 z-50 relative';
        headerEl.innerHTML = `
            <div class="max-w-7xl mx-auto flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                <div>
                    <a href="${role === 'employee' ? 'organizer.html' : 'index.html'}" class="text-2xl font-bold tracking-tight hover:text-indigo-200 transition-colors flex items-center gap-2">
                        <span class="text-3xl">🏦</span> Chit Fund Tracker Hub
                    </a>
                    <p class="text-indigo-200 text-xs mt-1 flex items-center gap-2 flex-wrap">
                        <span class="w-2 h-2 rounded-full bg-green-400"></span>
                        <span id="user-display-email" class="font-semibold">${window.getActorLabel(window.userProfile.name, window.currentUser.email)}</span>
                        <span id="user-role-badge" class="px-2 py-0.5 rounded bg-indigo-800 border border-indigo-600 text-[10px] font-bold uppercase tracking-wider"></span>
                    </p>
                </div>
                <div class="flex flex-wrap items-center gap-2">
                    ${activePage !== 'hub' && role !== 'employee' ? `<a href="index.html" class="text-xs font-bold bg-indigo-800 hover:bg-indigo-700 px-3.5 py-2 rounded-lg border border-indigo-700">🏠 Hub</a>` : ''}
                    ${activePage === 'super-admin' ? `<a href="organizer.html" class="text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white px-3.5 py-2 rounded-lg border border-emerald-500 shadow-sm">📊 Organizer Dashboard</a>` : ''}
                    ${role === 'super_admin' && activePage !== 'super-admin' ? `<a href="super-admin.html" class="text-xs font-bold bg-amber-500 hover:bg-amber-400 text-amber-950 px-3.5 py-2 rounded-lg shadow-sm">🏢 Manage Companies</a>` : ''}
                    ${role === 'super_admin' && activePage === 'organizer' ? `<button onclick="window.togglePreviewAsEmployee()" class="text-xs font-bold bg-purple-600 hover:bg-purple-500 text-white px-3.5 py-2 rounded-lg border border-purple-400 shadow-sm">👁️ Preview As Employee</button>` : ''}
                    ${activePage === 'portfolio' ? `
                        <input type="file" id="import-file" accept=".json" class="hidden" onchange="window.importData(event)">
                        <button onclick="document.getElementById('import-file').click()" class="bg-indigo-700 hover:bg-indigo-600 border border-indigo-500 px-3.5 py-2 rounded-lg font-medium text-xs text-white">📂 Import JSON</button>
                        <div class="relative group">
                            <button class="bg-emerald-600 hover:bg-emerald-500 border border-emerald-500 px-3.5 py-2 rounded-lg font-medium text-xs text-white">Export ▾</button>
                            <div class="absolute right-0 mt-2 w-52 bg-white rounded-xl shadow-lg border border-gray-100 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-50 p-2 space-y-1">
                                <button onclick="window.exportData()" class="w-full text-left px-3 py-2 text-xs font-medium text-gray-700 hover:bg-indigo-50 rounded-lg">💾 Download Backup (JSON)</button>
                                <button onclick="window.exportCSV()" class="w-full text-left px-3 py-2 text-xs font-medium text-gray-700 hover:bg-emerald-50 rounded-lg">📊 Download Excel (CSV)</button>
                                <button onclick="window.copyForGoogleSheets()" class="w-full text-left px-3 py-2 text-xs font-medium text-gray-700 hover:bg-emerald-50 rounded-lg">📋 Copy for Google Sheets</button>
                                <button onclick="window.shareCSV()" class="w-full text-left px-3 py-2 text-xs font-medium text-gray-700 hover:bg-blue-50 rounded-lg">📤 Share Excel Report</button>
                            </div>
                        </div>
                    ` : ''}
                    <button onclick="window.handleSignOut()" class="bg-red-600 hover:bg-red-500 border border-red-500 px-3.5 py-2 rounded-lg font-bold text-xs text-white">Sign Out</button>
                </div>
            </div>`;
        window.updateSharedHeaderBadge();
    };

    window.requireAuth = ({ page, allowRoles, onReady }) => {
        ensureSharedModal();
        window.auth.onAuthStateChanged(async (user) => {
            if (!user) {
                window.location.href = 'index.html';
                return;
            }
            window.currentUser = user;
            const res = await window.initUserProfile(user);
            if (res.blocked) {
                window.showModal('Access Disabled', res.reason, false, () => window.handleSignOut(), true);
                return;
            }
            if (allowRoles && !allowRoles.includes(window.userProfile.role)) {
                window.location.href = window.userProfile.role === 'employee' ? 'organizer.html' : 'index.html';
                return;
            }
            window.renderSharedHeader(page);
            if (onReady) await onReady(user, window.userProfile);
        });
    };
})();
