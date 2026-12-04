'use strict';

// ===== التخزين المحلي (أوفلاين) =====
const STORAGE_KEY = 'paycheck_radar_v1';

const defaultState = () => ({ salary: 0, items: [], archive: [] });
let state = defaultState();

// ===== أدوات مساعدة =====
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[ch]));
}

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function formatMoney(num) {
  return `${Number(num).toLocaleString('ar-EG')} ج.م`;
}

let toastTimer = null;
function showToast(message) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

// تنضيف أي بيانات داخلة (من التخزين أو من ملف استيراد) والتأكد إنها سليمة
function sanitizeItem(raw, isArchive) {
  if (!raw || typeof raw !== 'object') return null;
  const title = String(raw.title ?? '').trim();
  const amount = Number(raw.amount);
  if (!title || !Number.isFinite(amount) || amount <= 0) return null;

  const item = {
    id: raw.id ? String(raw.id) : generateId(),
    title,
    amount,
    priority: raw.priority === 'non_essential' ? 'non_essential' : 'essential',
    recurring: raw.recurring === 'monthly' ? 'monthly' : 'once',
    isPaid: false
  };

  if (isArchive) {
    item.isPaid = true;
    item.isCurrentCycle = raw.isCurrentCycle !== false;
    item.paidDate = String(raw.paidDate ?? '');
  }
  return item;
}

function sanitizeState(raw) {
  const clean = defaultState();
  if (!raw || typeof raw !== 'object') return clean;

  const salary = Number(raw.salary);
  clean.salary = Number.isFinite(salary) && salary > 0 ? salary : 0;

  if (Array.isArray(raw.items)) {
    clean.items = raw.items.map((i) => sanitizeItem(i, false)).filter(Boolean);
  }
  if (Array.isArray(raw.archive)) {
    clean.archive = raw.archive.map((i) => sanitizeItem(i, true)).filter(Boolean);
  }
  return clean;
}

// ===== تحميل وحفظ =====
function loadState() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) state = sanitizeState(JSON.parse(saved));
  } catch (err) {
    console.error('تعذر قراءة البيانات المحفوظة', err);
    state = defaultState();
  }
  document.getElementById('salaryInput').value = state.salary || '';
  render();
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.error('تعذر حفظ البيانات', err);
    showToast('⚠️ تعذر حفظ البيانات على الجهاز');
  }
}

// ===== القبض =====
function updateSalary() {
  const val = parseFloat(document.getElementById('salaryInput').value);
  state.salary = isNaN(val) || val < 0 ? 0 : val;
  saveState();
  render();
  showToast('✅ تم تحديث القبض');
}

document.getElementById('saveSalaryBtn').addEventListener('click', updateSalary);
document.getElementById('salaryInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    updateSalary();
  }
});

// ===== إضافة بند =====
document.getElementById('itemForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const title = document.getElementById('itemTitle').value.trim();
  const amount = parseFloat(document.getElementById('itemAmount').value);
  const priority = document.getElementById('itemPriority').value;
  const recurring = document.getElementById('itemRecurring').value;

  if (!title || isNaN(amount) || amount <= 0) return;

  state.items.push({
    id: generateId(),
    title,
    amount,
    priority,
    recurring,
    isPaid: false
  });

  document.getElementById('itemTitle').value = '';
  document.getElementById('itemAmount').value = '';
  saveState();
  render();
});

// ===== العمليات على البنود =====
// التعليم صح: البند يتشال من القائمة ويروح للأرشيف ويتخصم من الشهر الحالي
function togglePaid(id) {
  const index = state.items.findIndex((item) => item.id === id);
  if (index === -1) return;

  const item = state.items[index];
  state.archive.unshift({
    ...item,
    isPaid: true,
    isCurrentCycle: true,
    paidDate: new Date().toLocaleDateString('ar-EG')
  });
  state.items.splice(index, 1);

  saveState();
  render();
}

// إرجاع بند من الأرشيف للقائمة النشطة
function restoreFromArchive(id) {
  const index = state.archive.findIndex((item) => item.id === id);
  if (index === -1) return;

  const item = state.archive[index];
  state.items.push({
    id: item.id,
    title: item.title,
    amount: item.amount,
    priority: item.priority,
    recurring: item.recurring || 'once',
    isPaid: false
  });
  state.archive.splice(index, 1);

  saveState();
  render();
}

function deleteActiveItem(id) {
  state.items = state.items.filter((item) => item.id !== id);
  saveState();
  render();
}

function deleteArchiveItem(id) {
  state.archive = state.archive.filter((item) => item.id !== id);
  saveState();
  render();
}

document.getElementById('clearArchiveBtn').addEventListener('click', () => {
  if (state.archive.length === 0) return;
  if (confirm('متأكد إنك عايز تمسح كل سجل الأرشيف؟')) {
    state.archive = [];
    saveState();
    render();
  }
});

// ===== بداية شهر جديد =====
document.getElementById('newMonthBtn').addEventListener('click', () => {
  if (!confirm('بداية شهر جديد؟ هيرجع القبض كامل، والالتزامات الشهرية هترجع للقائمة عشان تدفعها من جديد.')) return;

  const monthlyFromArchive = state.archive.filter(
    (i) => i.recurring === 'monthly' && i.isCurrentCycle !== false
  );

  state.archive = state.archive.map((item) => ({ ...item, isCurrentCycle: false }));

  monthlyFromArchive.forEach((item) => {
    state.items.push({
      id: generateId(),
      title: item.title,
      amount: item.amount,
      priority: item.priority,
      recurring: 'monthly',
      isPaid: false
    });
  });

  saveState();
  render();
  showToast('🔄 بدأ شهر جديد');
});

// ===== التبويبات =====
document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach((c) => c.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(btn.dataset.tab).classList.add('active');
  });
});

// ===== التفاعل مع الجداول (بدون onclick داخل HTML) =====
document.getElementById('activeTableBody').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-action]');
  if (btn && btn.dataset.action === 'delete') deleteActiveItem(btn.dataset.id);
});

document.getElementById('activeTableBody').addEventListener('change', (e) => {
  const box = e.target.closest('input[data-action="pay"]');
  if (box) togglePaid(box.dataset.id);
});

document.getElementById('archiveTableBody').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-action]');
  if (!btn) return;
  if (btn.dataset.action === 'restore') restoreFromArchive(btn.dataset.id);
  if (btn.dataset.action === 'delete') deleteArchiveItem(btn.dataset.id);
});

// ===== نسخة احتياطية: تصدير / استيراد =====
document.getElementById('exportBtn').addEventListener('click', () => {
  try {
    const payload = {
      app: 'paycheck-radar',
      version: 1,
      exportedAt: new Date().toISOString(),
      state
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `paycheck-radar-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast('✅ تم تصدير النسخة الاحتياطية');
  } catch (err) {
    console.error(err);
    showToast('⚠️ تعذر تصدير البيانات');
  }
});

const importFile = document.getElementById('importFile');
document.getElementById('importBtn').addEventListener('click', () => importFile.click());

importFile.addEventListener('change', () => {
  const file = importFile.files && importFile.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(reader.result);
      const incoming = sanitizeState(parsed && parsed.state ? parsed.state : parsed);

      if (!confirm(`هيتم استبدال بياناتك الحالية بالنسخة دي (${incoming.items.length} بند في القائمة، ${incoming.archive.length} في الأرشيف). تكمل؟`)) {
        return;
      }

      state = incoming;
      saveState();
      document.getElementById('salaryInput').value = state.salary || '';
      render();
      showToast('✅ تم استيراد البيانات');
    } catch (err) {
      console.error(err);
      showToast('⚠️ الملف غير صالح');
    } finally {
      importFile.value = '';
    }
  };
  reader.onerror = () => {
    showToast('⚠️ تعذر قراءة الملف');
    importFile.value = '';
  };
  reader.readAsText(file);
});

// ===== رسم الواجهة وحساب الأرقام =====
function tagsHtml(item) {
  const isEssential = item.priority === 'essential';
  const isMonthly = (item.recurring || 'once') === 'monthly';
  return {
    priority: `<span class="tag ${isEssential ? 'tag-essential' : 'tag-non-essential'}">${isEssential ? '🔥 مهم' : '✨ غير مهم'}</span>`,
    recurring: `<span class="tag ${isMonthly ? 'tag-monthly' : 'tag-once'}">${isMonthly ? '🔁 كل شهر' : '1️⃣ الشهر ده بس'}</span>`
  };
}

function render() {
  const sortedItems = [...state.items].sort((a, b) => {
    if (a.priority !== b.priority) return a.priority === 'essential' ? -1 : 1;
    return 0;
  });

  const totalPaid = state.archive
    .filter((i) => i.isCurrentCycle !== false)
    .reduce((sum, i) => sum + i.amount, 0);
  const remaining = state.salary - totalPaid;

  const totalEssential =
    state.items.filter((i) => i.priority === 'essential').reduce((sum, i) => sum + i.amount, 0) +
    state.archive
      .filter((i) => i.priority === 'essential' && i.isCurrentCycle !== false)
      .reduce((sum, i) => sum + i.amount, 0);

  document.getElementById('totalSalaryDisplay').textContent = formatMoney(state.salary);
  document.getElementById('totalPaidDisplay').textContent = formatMoney(totalPaid);
  const remEl = document.getElementById('remainingDisplay');
  remEl.textContent = formatMoney(remaining);
  remEl.style.color = remaining < 0 ? '#ef4444' : '#10b981';

  document
    .getElementById('deficitAlert')
    .classList.toggle('hidden', !(state.salary > 0 && totalEssential > state.salary));

  // القائمة النشطة
  const activeBody = document.getElementById('activeTableBody');
  activeBody.innerHTML = '';
  document.getElementById('activeCount').textContent = sortedItems.length;
  document.getElementById('emptyActiveMsg').style.display = sortedItems.length ? 'none' : 'block';

  sortedItems.forEach((item) => {
    const tags = tagsHtml(item);
    const tr = document.createElement('tr');
    if (item.priority === 'non_essential') tr.classList.add('row-non-essential');
    tr.innerHTML = `
      <td><input type="checkbox" class="check-btn" data-action="pay" data-id="${escapeHtml(item.id)}" aria-label="تعليم كمدفوع" /></td>
      <td><strong>${escapeHtml(item.title)}</strong></td>
      <td>${formatMoney(item.amount)}</td>
      <td>${tags.priority}</td>
      <td>${tags.recurring}</td>
      <td><button class="btn btn-danger-outline" data-action="delete" data-id="${escapeHtml(item.id)}">حذف</button></td>
    `;
    activeBody.appendChild(tr);
  });

  // الأرشيف
  const archiveBody = document.getElementById('archiveTableBody');
  archiveBody.innerHTML = '';
  document.getElementById('archiveCount').textContent = state.archive.length;
  document.getElementById('emptyArchiveMsg').style.display = state.archive.length ? 'none' : 'block';

  state.archive.forEach((item) => {
    const tags = tagsHtml(item);
    const cycleLabel = item.isCurrentCycle === false ? ' (شهر سابق)' : '';
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><strong>${escapeHtml(item.title)}</strong><span class="cycle-label">${cycleLabel}</span></td>
      <td>${formatMoney(item.amount)}</td>
      <td>${tags.priority}</td>
      <td>${tags.recurring}</td>
      <td>${escapeHtml(item.paidDate)}</td>
      <td><button class="btn btn-secondary btn-small" data-action="restore" data-id="${escapeHtml(item.id)}">↩️ إرجاع</button></td>
      <td><button class="btn btn-danger-outline" data-action="delete" data-id="${escapeHtml(item.id)}">مسح</button></td>
    `;
    archiveBody.appendChild(tr);
  });
}

// ===== زرار التثبيت (PWA) =====
let deferredPrompt = null;
const installBtn = document.getElementById('installAppBtn');

if (window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone) {
  installBtn.style.display = 'none';
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
});

installBtn.addEventListener('click', async () => {
  if (deferredPrompt) {
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') installBtn.style.display = 'none';
    deferredPrompt = null;
    return;
  }

  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  if (isIOS) {
    alert('لتثبيت التطبيق على آيفون (Safari):\nاضغط زر المشاركة (Share) بالأسفل ثم اختر "إضافة إلى الشاشة الرئيسية" (Add to Home Screen).');
  } else {
    alert('لتثبيت التطبيق:\nافتح قائمة المتصفح (⋮) ثم اختر "Install app" أو "Add to Home screen".');
  }
});

window.addEventListener('appinstalled', () => {
  installBtn.style.display = 'none';
});

// ===== Service Worker (للأوفلاين) =====
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js?v=6').catch(() => {});
}

loadState();
