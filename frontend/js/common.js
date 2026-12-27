/* ==========================================================================
   SmartAgri / AgriSmart — Common Layout Loader & Shared UI Behavior
   ========================================================================== */

(function () {
    'use strict';

    function getStoredUser() {
        for (const storage of [localStorage, sessionStorage]) {
            try {
                const parsed = JSON.parse(storage.getItem('user') || 'null');
                if (parsed && parsed.username) return parsed;
            } catch (e) { /* ignore */ }
        }
        return null;
    }

    function clearStoredUser() {
        try { localStorage.removeItem('user'); } catch (e) { /* ignore */ }
        try { sessionStorage.removeItem('user'); } catch (e) { /* ignore */ }
    }

    // Redirect unauthenticated visitors to the login page.
    if (!getStoredUser()) {
        window.location.replace('login.html');
        return;
    }

    const MOBILE_BREAKPOINT = 1023;
    let clockIntervalId = null;

    /**
     * Fetch an HTML partial and inject it into the matching container element.
     */
    async function loadPartial(containerId, partialPath) {
        const container = document.getElementById(containerId);
        if (!container) return false;

        try {
            const response = await fetch(partialPath, { cache: 'no-cache' });
            if (!response.ok) {
                throw new Error(`HTTP ${response.status} while loading ${partialPath}`);
            }
            container.innerHTML = await response.text();
            return true;
        } catch (error) {
            console.error(`[SmartAgri] Failed to load ${partialPath}:`, error);
            return false;
        }
    }

    /**
     * Update header breadcrumb based on active page key or data-breadcrumb attribute.
     */
    function updateBreadcrumb(pageKey) {
        const currentEl = document.getElementById('breadcrumbCurrent');
        if (!currentEl) return;

        const customLabel = document.body.getAttribute('data-breadcrumb');
        if (customLabel) {
            currentEl.textContent = customLabel.trim();
            return;
        }

        const normalized = String(pageKey || '').trim().toLowerCase();
        const activeLink = document.querySelector(
            `#appSidebar .sidebar-nav-link[data-page="${normalized}"] .sidebar-nav-label`
        );
        if (activeLink) {
            currentEl.textContent = activeLink.textContent.trim();
        } else if (normalized) {
            currentEl.textContent = normalized.charAt(0).toUpperCase() + normalized.slice(1);
        }
    }

    /**
     * Highlight the sidebar link matching the active page key.
     */
    function setActivePage(pageKey) {
        if (!pageKey) return;
        const normalized = String(pageKey).trim().toLowerCase();
        const links = document.querySelectorAll('#appSidebar .sidebar-nav-link[data-page]');

        links.forEach((link) => {
            const isMatch = link.getAttribute('data-page').toLowerCase() === normalized;
            link.classList.toggle('active', isMatch);
            if (isMatch) {
                link.setAttribute('aria-current', 'page');
            } else {
                link.removeAttribute('aria-current');
            }
        });

        updateBreadcrumb(pageKey);
    }

    /**
     * Format current Sri Lanka time (Asia/Colombo, UTC+05:30) as HH:MM:SS +05:30.
     */
    const slDateTimeFormatter = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Colombo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false
    });

    function updateSriLankaClock() {
        const clockEl = document.getElementById('liveSriLankaClock');
        if (!clockEl) return;

        const parts = Object.fromEntries(
            slDateTimeFormatter.formatToParts(new Date()).map((p) => [p.type, p.value])
        );
        const dateStr = `${parts.year}-${parts.month}-${parts.day}`;
        const hourStr = parts.hour === '24' ? '00' : parts.hour;
        const timeStr = `${hourStr}:${parts.minute}:${parts.second}`;

        clockEl.textContent = `${dateStr} ${timeStr}`;
        clockEl.setAttribute('datetime', `${dateStr}T${timeStr}+05:30`);
        clockEl.setAttribute('title', `${dateStr} ${timeStr} +05:30 (Sri Lanka)`);
    }

    function startSriLankaClock() {
        if (clockIntervalId !== null) {
            clearInterval(clockIntervalId);
        }
        updateSriLankaClock();
        clockIntervalId = setInterval(updateSriLankaClock, 1000);
    }

    /**
     * Mobile sidebar drawer controls.
     */
    function setSidebarOpen(isOpen) {
        const sidebar = document.getElementById('appSidebar');
        const backdrop = document.getElementById('sidebarBackdrop');
        const toggleBtn = document.getElementById('sidebarToggleBtn');

        if (!sidebar) return;

        const shouldOpen = Boolean(isOpen);
        sidebar.classList.toggle('is-open', shouldOpen);
        if (backdrop) backdrop.classList.toggle('is-visible', shouldOpen);
        if (toggleBtn) toggleBtn.setAttribute('aria-expanded', String(shouldOpen));
        document.body.classList.toggle('sidebar-open', shouldOpen);
    }

    function openSidebar() {
        setSidebarOpen(true);
    }

    function closeSidebar() {
        setSidebarOpen(false);
    }

    function toggleSidebar() {
        const sidebar = document.getElementById('appSidebar');
        if (!sidebar) return;
        setSidebarOpen(!sidebar.classList.contains('is-open'));
    }

    /**
     * Wire up sidebar drawer toggle, close button, backdrop, nav click, and resize.
     */
    function initSidebarControls() {
        const toggleBtn = document.getElementById('sidebarToggleBtn');
        const closeBtn = document.getElementById('sidebarCloseBtn');
        const backdrop = document.getElementById('sidebarBackdrop');
        const sidebar = document.getElementById('appSidebar');

        if (toggleBtn) {
            toggleBtn.addEventListener('click', toggleSidebar);
        }
        if (closeBtn) {
            closeBtn.addEventListener('click', closeSidebar);
        }
        if (backdrop) {
            backdrop.addEventListener('click', closeSidebar);
        }

        if (sidebar) {
            sidebar.addEventListener('click', (event) => {
                const navLink = event.target.closest('.sidebar-nav-link');
                if (navLink && window.innerWidth <= MOBILE_BREAKPOINT) {
                    closeSidebar();
                }
            });
        }

        window.addEventListener('resize', () => {
            if (window.innerWidth > MOBILE_BREAKPOINT) {
                closeSidebar();
            }
        });
    }

    /**
     * Wire up header user profile dropdown toggle.
     */
    function initProfileDropdown() {
        const profileWrapper = document.getElementById('headerProfile');
        const profileBtn = document.getElementById('headerProfileBtn');
        const dropdown = document.getElementById('headerProfileDropdown');

        if (!profileWrapper || !profileBtn || !dropdown) return;

        function setDropdownOpen(isOpen) {
            dropdown.classList.toggle('is-open', isOpen);
            profileBtn.setAttribute('aria-expanded', String(isOpen));
        }

        profileBtn.addEventListener('click', (event) => {
            event.stopPropagation();
            const isOpen = dropdown.classList.contains('is-open');
            setDropdownOpen(!isOpen);
        });

        document.addEventListener('click', (event) => {
            if (!profileWrapper.contains(event.target)) {
                setDropdownOpen(false);
            }
        });

        document.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') {
                setDropdownOpen(false);
                closeSidebar();
            }
        });

        const signOutLink = document.getElementById('headerSignOut');
        if (signOutLink) {
            signOutLink.addEventListener('click', () => {
                clearStoredUser();
            });
        }
    }

    /**
     * Fill header profile info with the logged-in user from storage.
     */
    function applyLoggedInUser() {
        const user = getStoredUser();
        if (!user || !user.username) return;

        const name = String(user.username);
        const initials = name.slice(0, 2).toUpperCase();

        const nameEl = document.querySelector('.header-profile-name');
        if (nameEl) nameEl.textContent = name;

        const avatarEl = document.querySelector('.header-profile-avatar');
        if (avatarEl) avatarEl.textContent = initials;

        const dropdownNameEl = document.querySelector('.header-dropdown-header strong');
        if (dropdownNameEl) dropdownNameEl.textContent = name;
    }

    /**
     * Sidebar hash links: highlight the clicked section and clear stored user on logout.
     */
    function initSidebarNav() {
        const sidebar = document.getElementById('appSidebar');
        if (sidebar) {
            sidebar.addEventListener('click', (event) => {
                const navLink = event.target.closest('.sidebar-nav-link');
                if (navLink) {
                    setActivePage(navLink.getAttribute('data-page'));
                }
                const logoutLink = event.target.closest('.sidebar-logout-link');
                if (logoutLink) {
                    clearStoredUser();
                }
            });
        }
    }

    /**
     * Live header notifications dropdown backed by /api/alerts.
     */
    function initHeaderNotifications() {
        const API_BASE = (window.AGRISMART_CONFIG && window.AGRISMART_CONFIG.API_BASE_URL) || 'http://localhost:5001';
        const wrap = document.getElementById('headerNotif');
        const btn = document.getElementById('headerNotifBtn');
        const dropdown = document.getElementById('headerNotifDropdown');
        const badge = document.getElementById('headerNotifBadge');
        const sidebarBadge = document.getElementById('sidebarAlertBadge');
        const countText = document.getElementById('headerNotifCountText');
        const list = document.getElementById('headerNotifList');
        if (!wrap || !btn || !dropdown || !list) return;

        function setOpen(isOpen) {
            dropdown.classList.toggle('is-open', isOpen);
            btn.setAttribute('aria-expanded', String(isOpen));
        }

        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const profileDropdown = document.getElementById('headerProfileDropdown');
            if (profileDropdown) profileDropdown.classList.remove('is-open');
            setOpen(!dropdown.classList.contains('is-open'));
        });

        document.addEventListener('click', (e) => {
            if (!wrap.contains(e.target)) setOpen(false);
        });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') setOpen(false);
        });

        async function refreshNotifications() {
            try {
                const res = await fetch(`${API_BASE}/api/alerts?status=active&limit=10`);
                if (!res.ok) throw new Error('Failed');
                const alerts = await res.json();
                const count = Array.isArray(alerts) ? alerts.length : 0;

                if (badge) {
                    badge.textContent = String(count);
                    badge.classList.toggle('hidden', count === 0);
                }
                if (sidebarBadge) {
                    sidebarBadge.textContent = String(count);
                    sidebarBadge.classList.toggle('hidden', count === 0);
                    sidebarBadge.setAttribute('aria-label', `${count} active alerts`);
                }
                btn.setAttribute('aria-label', `Notifications: ${count} active alerts`);
                if (countText) countText.textContent = count ? `${count} active` : 'All clear';

                list.replaceChildren();
                if (!count) {
                    const empty = document.createElement('div');
                    empty.className = 'header-notif-empty';
                    empty.textContent = 'No active alerts.';
                    list.append(empty);
                    return;
                }

                alerts.forEach(alert => {
                    const item = document.createElement('div');
                    item.className = 'header-notif-item';

                    const dot = document.createElement('span');
                    dot.className = `header-notif-dot${alert.severity === 'critical' ? ' is-critical' : ''}`;

                    const main = document.createElement('div');
                    main.className = 'header-notif-item-main';
                    const title = document.createElement('strong');
                    title.textContent = alert.message;
                    const meta = document.createElement('span');
                    meta.textContent = `${alert.field_name} · ${alert.category}`;
                    main.append(title, meta);

                    const ack = document.createElement('button');
                    ack.type = 'button';
                    ack.className = 'header-notif-ack';
                    ack.textContent = 'Ack';
                    ack.addEventListener('click', async (ev) => {
                        ev.stopPropagation();
                        try {
                            const r = await fetch(`${API_BASE}/api/alerts/${alert.id}`, {
                                method: 'PATCH',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ status: 'acknowledged' })
                            });
                            if (!r.ok) throw new Error('Failed');
                            if (window.AgriAlert) window.AgriAlert.toast('Alert acknowledged.');
                            await refreshNotifications();
                            document.dispatchEvent(new CustomEvent('smartagri:alerts-updated'));
                        } catch (err) {
                            if (window.AgriAlert) window.AgriAlert.toast('Could not acknowledge alert.', 'error');
                        }
                    });

                    item.append(dot, main, ack);
                    list.append(item);
                });
            } catch (err) {
                if (countText) countText.textContent = 'Unavailable';
            }
        }

        refreshNotifications();
        document.addEventListener('smartagri:alerts-updated', refreshNotifications);
    }

    /**
     * Initialize shared layout partials and interactive controls.
     */
    async function initCommonLayout() {
        const activePage = document.body.getAttribute('data-active-page') || '';

        await Promise.all([
            loadPartial('sidebar-container', 'common/sidebar.html'),
            loadPartial('header-container', 'common/header.html'),
            loadPartial('footer-container', 'common/footer.html')
        ]);

        setActivePage(activePage);
        applyLoggedInUser();
        initSidebarControls();
        initSidebarNav();
        initProfileDropdown();
        initHeaderNotifications();
        startSriLankaClock();

        const footerYearEl = document.getElementById('footerYear');
        if (footerYearEl) {
            footerYearEl.textContent = String(new Date().getFullYear());
        }

        document.dispatchEvent(
            new CustomEvent('smartagri:layout-ready', { detail: { activePage } })
        );
    }

    // SweetAlert-style confirm modal and toast notifications
    const ICON_MAP = {
        warning: 'warning',
        danger: 'delete_forever',
        success: 'check_circle',
        info: 'info'
    };

    function swalConfirm({
        title = 'Are you sure?',
        text = '',
        confirmText = 'Confirm',
        cancelText = 'Cancel',
        icon = 'warning'
    } = {}) {
        return new Promise((resolve) => {
            const overlay = document.createElement('div');
            overlay.className = 'agri-swal-overlay';
            overlay.setAttribute('role', 'alertdialog');
            overlay.setAttribute('aria-modal', 'true');

            const box = document.createElement('div');
            box.className = 'agri-swal-box';

            const iconWrap = document.createElement('div');
            iconWrap.className = `agri-swal-icon is-${icon}`;
            const iconEl = document.createElement('span');
            iconEl.className = 'material-symbols-outlined';
            iconEl.setAttribute('aria-hidden', 'true');
            iconEl.textContent = ICON_MAP[icon] || 'help';
            iconWrap.append(iconEl);

            const titleEl = document.createElement('h3');
            titleEl.className = 'agri-swal-title';
            titleEl.textContent = title;

            const textEl = document.createElement('p');
            textEl.className = 'agri-swal-text';
            textEl.textContent = text;

            const actions = document.createElement('div');
            actions.className = 'agri-swal-actions';

            const cancelBtn = document.createElement('button');
            cancelBtn.type = 'button';
            cancelBtn.className = 'agri-swal-btn is-cancel';
            cancelBtn.textContent = cancelText;

            const confirmBtn = document.createElement('button');
            confirmBtn.type = 'button';
            confirmBtn.className = `agri-swal-btn is-confirm${icon === 'danger' ? ' is-danger' : ''}`;
            confirmBtn.textContent = confirmText;

            actions.append(cancelBtn, confirmBtn);
            box.append(iconWrap, titleEl, textEl, actions);
            overlay.append(box);
            document.body.append(overlay);

            const finish = (result) => {
                document.removeEventListener('keydown', onKeyDown);
                overlay.remove();
                resolve(result);
            };
            const onKeyDown = (e) => {
                if (e.key === 'Escape') finish(false);
            };

            document.addEventListener('keydown', onKeyDown);
            overlay.addEventListener('click', (e) => { if (e.target === overlay) finish(false); });
            cancelBtn.addEventListener('click', () => finish(false));
            confirmBtn.addEventListener('click', () => finish(true));
            confirmBtn.focus();
        });
    }

    function swalToast(message, type = 'success') {
        let stack = document.getElementById('agriSwalToastStack');
        if (!stack) {
            stack = document.createElement('div');
            stack.id = 'agriSwalToastStack';
            stack.className = 'agri-swal-toast-stack';
            document.body.append(stack);
        }
        const toast = document.createElement('div');
        toast.className = `agri-swal-toast${type === 'error' ? ' is-error' : ''}`;
        toast.setAttribute('role', 'status');

        const icon = document.createElement('span');
        icon.className = 'material-symbols-outlined';
        icon.setAttribute('aria-hidden', 'true');
        icon.textContent = type === 'error' ? 'error' : 'check_circle';

        const text = document.createElement('span');
        text.textContent = message;

        toast.append(icon, text);
        stack.append(toast);
        setTimeout(() => toast.remove(), 3200);
    }

    window.AgriAlert = {
        confirm: swalConfirm,
        toast: swalToast
    };

    // Expose a minimal API for page-specific scripts
    window.SmartAgriLayout = {
        setActivePage,
        openSidebar,
        closeSidebar,
        toggleSidebar
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initCommonLayout);
    } else {
        initCommonLayout();
    }
})();
