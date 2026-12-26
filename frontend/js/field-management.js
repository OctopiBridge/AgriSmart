/* Field Management page backed by Python Flask /api/fields endpoints */
document.addEventListener('DOMContentLoaded', () => {
    'use strict';

    const API_BASE = (window.AGRISMART_CONFIG && window.AGRISMART_CONFIG.API_BASE_URL) || 'http://localhost:5001';
    const $ = id => document.getElementById(id);

    let fields = [];
    let page = 1;
    let pageSize = Number($('fieldPageSize')?.value) || 10;
    let toastTimer;

    function showToast(message, type = 'success') {
        if (window.AgriAlert) {
            window.AgriAlert.toast(message, type);
            return;
        }
        const toast = $('fieldToast');
        toast.textContent = message;
        toast.classList.add('is-visible');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 3200);
    }

    async function api(path, method = 'GET', body) {
        const opts = { method, headers: { 'Content-Type': 'application/json' } };
        if (body !== undefined) opts.body = JSON.stringify(body);
        const res = await fetch(API_BASE + path, opts);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Request failed');
        return data;
    }

    function formatDate(value) {
        if (!value) return '—';
        const normalized = value.includes('T') ? value : value.replace(' ', 'T') + 'Z';
        const date = new Date(normalized);
        if (Number.isNaN(date.getTime())) return value;
        return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
    }

    function filteredFields() {
        const query = $('fieldSearch').value.trim().toLowerCase();
        if (!query) return fields;
        return fields.filter(f => `${f.id} ${f.name} ${f.plants || ''} ${f.description || ''}`.toLowerCase().includes(query));
    }

    function renderTable() {
        const rows = filteredFields();
        const pages = Math.max(1, Math.ceil(rows.length / pageSize));
        page = Math.min(page, pages);

        const tbody = $('fieldTableBody');
        tbody.replaceChildren();

        rows.slice((page - 1) * pageSize, page * pageSize).forEach(field => {
            const tr = document.createElement('tr');

            const idCell = document.createElement('td');
            idCell.className = 'tabular-nums';
            idCell.textContent = field.id;

            const nameCell = document.createElement('td');
            const strong = document.createElement('strong');
            strong.textContent = field.name;
            nameCell.append(strong);

            const plantsCell = document.createElement('td');
            plantsCell.textContent = field.plants || '—';

            const descCell = document.createElement('td');
            descCell.textContent = field.description || '—';

            const createdCell = document.createElement('td');
            createdCell.textContent = formatDate(field.createdAt);

            const updatedCell = document.createElement('td');
            updatedCell.textContent = formatDate(field.updatedAt);

            const actions = document.createElement('td');
            actions.className = 'dm-actions';

            const editBtn = document.createElement('button');
            editBtn.type = 'button';
            editBtn.className = 'fm-icon-action';
            editBtn.title = `Edit ${field.name}`;
            editBtn.setAttribute('aria-label', `Edit ${field.name}`);
            editBtn.dataset.action = 'edit';
            editBtn.dataset.fieldId = String(field.id);
            const editIcon = document.createElement('span');
            editIcon.className = 'material-symbols-outlined';
            editIcon.setAttribute('aria-hidden', 'true');
            editIcon.textContent = 'edit';
            editBtn.append(editIcon);

            const delBtn = document.createElement('button');
            delBtn.type = 'button';
            delBtn.className = 'fm-icon-action danger';
            delBtn.title = `Delete ${field.name}`;
            delBtn.setAttribute('aria-label', `Delete ${field.name}`);
            delBtn.dataset.action = 'delete';
            delBtn.dataset.fieldId = String(field.id);
            const delIcon = document.createElement('span');
            delIcon.className = 'material-symbols-outlined';
            delIcon.setAttribute('aria-hidden', 'true');
            delIcon.textContent = 'delete';
            delBtn.append(delIcon);

            actions.append(editBtn, delBtn);
            tr.append(idCell, nameCell, plantsCell, descCell, createdCell, updatedCell, actions);
            tbody.append(tr);
        });

        $('fieldEmpty').classList.toggle('hidden', rows.length > 0);
        renderPagination(rows.length, pages);
    }

    function renderPagination(total, pages) {
        const nav = $('fieldPagination');
        nav.replaceChildren();
        const summary = document.createElement('span');
        summary.className = 'dm-pagination-label';
        summary.textContent = total ? `Showing ${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} of ${total}` : '0 fields';
        nav.append(summary);

        const addPage = (label, next, disabled, current = false) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'dm-page-btn';
            btn.textContent = label;
            btn.disabled = disabled;
            if (current) btn.setAttribute('aria-current', 'page');
            btn.addEventListener('click', () => { page = next; renderTable(); });
            nav.append(btn);
        };

        addPage('‹ Previous', page - 1, page <= 1);
        for (let i = 1; i <= pages; i += 1) addPage(String(i), i, false, i === page);
        addPage('Next ›', page + 1, page >= pages);
    }

    function openModal(field = null) {
        $('fieldForm').reset();
        $('fieldFormError').textContent = '';
        $('editingFieldId').value = field ? String(field.id) : '';
        $('fieldModalTitle').textContent = field ? 'Edit field' : 'Add field';
        if (field) {
            $('fieldName').value = field.name;
            $('fieldPlants').value = field.plants || '';
            $('fieldDescription').value = field.description || '';
        }
        $('fieldModalOverlay').classList.remove('hidden');
        $('fieldModal').classList.remove('hidden');
        document.body.classList.add('sidebar-open');
        setTimeout(() => $('fieldName').focus(), 0);
    }

    function closeModal() {
        $('fieldModal').classList.add('hidden');
        $('fieldModalOverlay').classList.add('hidden');
        document.body.classList.remove('sidebar-open');
    }

    async function loadFields() {
        try {
            fields = await api('/api/fields');
            renderTable();
        } catch (err) {
            showToast('Could not load fields: ' + err.message);
        }
    }

    $('fieldSearch').addEventListener('input', () => { page = 1; renderTable(); });
    $('fieldPageSize').addEventListener('change', event => {
        pageSize = Number(event.target.value) || 10;
        page = 1;
        renderTable();
    });
    $('addFieldBtn').addEventListener('click', () => openModal());
    $('fieldModalOverlay').addEventListener('click', closeModal);
    document.querySelectorAll('[data-close-modal]').forEach(btn => btn.addEventListener('click', closeModal));

    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && !$('fieldModal').classList.contains('hidden')) {
            closeModal();
        }
    });

    $('fieldTableBody').addEventListener('click', async event => {
        const button = event.target.closest('[data-action]');
        if (!button) return;
        const field = fields.find(f => String(f.id) === button.dataset.fieldId);
        if (!field) return;

        if (button.dataset.action === 'edit') {
            openModal(field);
        } else if (button.dataset.action === 'delete') {
            const ok = await window.AgriAlert.confirm({
                title: 'Delete field?',
                text: `Are you sure you want to delete "${field.name}"? This cannot be undone.`,
                confirmText: 'Yes, delete',
                icon: 'danger'
            });
            if (!ok) return;
            try {
                await api(`/api/fields/${field.id}`, 'DELETE');
                fields = fields.filter(f => f.id !== field.id);
                renderTable();
                showToast(`${field.name} deleted.`);
            } catch (err) {
                showToast(err.message || 'Could not delete field.', 'error');
            }
        }
    });

    $('fieldForm').addEventListener('submit', async event => {
        event.preventDefault();
        const error = $('fieldFormError');
        error.textContent = '';

        const editingId = $('editingFieldId').value;
        const name = $('fieldName').value.trim();
        const plants = $('fieldPlants').value.trim();
        const description = $('fieldDescription').value.trim();

        if (!name) {
            error.textContent = 'Enter a field name.';
            $('fieldName').focus();
            return;
        }

        try {
            if (editingId) {
                const updated = await api(`/api/fields/${editingId}`, 'PUT', { name, plants, description });
                fields = fields.map(f => String(f.id) === editingId ? updated : f);
                showToast('Field updated.');
            } else {
                const created = await api('/api/fields', 'POST', { name, plants, description });
                fields.push(created);
                showToast('Field added.');
            }
            closeModal();
            renderTable();
        } catch (err) {
            error.textContent = err.message || 'Failed to save field.';
        }
    });

    loadFields();
});
