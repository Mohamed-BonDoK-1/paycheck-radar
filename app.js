// مفتاح التخزين المحلي أوفلاين
const STORAGE_KEY = 'paycheck_radar_v1';

let state = {
  salary: 0,
  items: [],    // البنود النشطة (مهمة / غير مهمة - شهرية / مرة واحدة)
  archive: []   // سجل المدفوعات / الأرشيف
};

// تحميل البيانات عند فتح التطبيق
function loadState() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    state = JSON.parse(saved);
  }
  document.getElementById('salaryInput').value = state.salary || '';
  render();
}

// حفظ البيانات في المتصفح أوفلاين
function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

// تنسيق الأرقام بالجنيه
function formatMoney(num) {
  return `${Number(num).toLocaleString('ar-EG')} ج.م`;
}

// تحديث القبض
document.getElementById('saveSalaryBtn').addEventListener('click', () => {
  const val = parseFloat(document.getElementById('salaryInput').value);
  state.salary = isNaN(val) || val < 0 ? 0 : val;
  saveState();
  render();
});

// إضافة بند جديد
document.getElementById('itemForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const title = document.getElementById('itemTitle').value.trim();
  const amount = parseFloat(document.getElementById('itemAmount').value);
  const priority = document.getElementById('itemPriority').value; // essential | non_essential
  const recurring = document.getElementById('itemRecurring').value; // monthly | once

  if (!title || isNaN(amount) || amount <= 0) return;

  state.items.push({
    id: Date.now().toString(),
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

// عند التعليم صح جنب أي بند: يتشال من القائمة فورًا ويروح للأرشيف ويتخصم من الشهر الحالي
function togglePaid(id) {
  const index = state.items.findIndex(item => item.id === id);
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

// إرجاع بند من الأرشيف إلى قائمة الأولويات النشطة
function restoreFromArchive(id) {
  const index = state.archive.findIndex(item => item.id === id);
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

// حذف بند من القائمة النشطة قبل الدفع
function deleteActiveItem(id) {
  state.items = state.items.filter(item => item.id !== id);
  saveState();
  render();
}

// حذف عنصر من الأرشيف نهائيًا
function deleteArchiveItem(id) {
  state.archive = state.archive.filter(item => item.id !== id);
  saveState();
  render();
}

// مسح الأرشيف بالكامل
document.getElementById('clearArchiveBtn').addEventListener('click', () => {
  if (state.archive.length === 0) return;
  if (confirm('متأكد إنك عايز تمسح كل سجل الأرشيف؟')) {
    state.archive = [];
    saveState();
    render();
  }
});

// بداية شهر جديد
document.getElementById('newMonthBtn').addEventListener('click', () => {
  if (confirm('بداية شهر جديد؟ هيرجع القبض كامل، والالتزامات الشهرية هترجع للقائمة عشان تدفعها من جديد.')) {
    const monthlyFromArchive = state.archive.filter(i => i.recurring === 'monthly' && i.isCurrentCycle !== false);

    state.archive = state.archive.map(item => ({
      ...item,
      isCurrentCycle: false
    }));

    monthlyFromArchive.forEach(item => {
      state.items.push({
        id: Date.now().toString() + Math.random().toString(36).slice(2, 6),
        title: item.title,
        amount: item.amount,
        priority: item.priority,
        recurring: 'monthly',
        isPaid: false
      });
    });

    state.items.forEach(item => {
      if (item.recurring === 'monthly') {
        item.isPaid = false;
      }
    });

    saveState();
    render();
  }
});

// التنقل بين التبويبات
document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(btn.dataset.tab).classList.add('active');
  });
});

// رسم الواجهة وحساب الأرقام
function render() {
  const sortedItems = [...state.items].sort((a, b) => {
    if (a.priority !== b.priority) {
      return a.priority === 'essential' ? -1 : 1;
    }
    if (a.isPaid !== b.isPaid) {
      return a.isPaid ? 1 : -1;
    }
    return 0;
  });

  const paidActive = state.items
    .filter(i => i.isPaid)
    .reduce((sum, i) => sum + i.amount, 0);

  const paidArchiveCurrentCycle = state.archive
    .filter(i => i.isCurrentCycle !== false)
    .reduce((sum, i) => sum + i.amount, 0);

  const totalPaid = paidActive + paidArchiveCurrentCycle;
  const remaining = state.salary - totalPaid;

  const totalEssential =
    state.items.filter(i => i.priority === 'essential').reduce((sum, i) => sum + i.amount, 0) +
    state.archive.filter(i => i.priority === 'essential' && i.isCurrentCycle !== false).reduce((sum, i) => sum + i.amount, 0);

  document.getElementById('totalSalaryDisplay').textContent = formatMoney(state.salary);
  document.getElementById('totalPaidDisplay').textContent = formatMoney(totalPaid);
  const remEl = document.getElementById('remainingDisplay');
  remEl.textContent = formatMoney(remaining);
  remEl.style.color = remaining < 0 ? '#ef4444' : '#10b981';

  const deficitAlert = document.getElementById('deficitAlert');
  if (state.salary > 0 && totalEssential > state.salary) {
    deficitAlert.classList.remove('hidden');
  } else {
    deficitAlert.classList.add('hidden');
  }

  const activeBody = document.getElementById('activeTableBody');
  activeBody.innerHTML = '';
  document.getElementById('activeCount').textContent = sortedItems.length;
  document.getElementById('emptyActiveMsg').style.display = sortedItems.length ? 'none' : 'block';

  sortedItems.forEach(item => {
    const tr = document.createElement('tr');
    if (item.priority === 'non_essential') tr.classList.add('row-non-essential');

    tr.innerHTML = `
      <td>
        <input type="checkbox" class="check-btn" ${item.isPaid ? 'checked' : ''} onchange="togglePaid('${item.id}')" />
      </td>
      <td><strong>${item.title}</strong></td>
      <td>${formatMoney(item.amount)}</td>
      <td>
        <span class="tag ${item.priority === 'essential' ? 'tag-essential' : 'tag-non-essential'}">
          ${item.priority === 'essential' ? '🔥 مهم' : '✨ غير مهم'}
        </span>
      </td>
      <td>
        <span class="tag ${item.recurring === 'monthly' ? 'tag-monthly' : 'tag-once'}">
          ${item.recurring === 'monthly' ? '🔁 كل شهر' : '1️⃣ الشهر ده بس'}
        </span>
      </td>
      <td>
        <button class="btn btn-danger-outline" onclick="deleteActiveItem('${item.id}')">حذف</button>
      </td>
    `;
    activeBody.appendChild(tr);
  });

  const archiveBody = document.getElementById('archiveTableBody');
  archiveBody.innerHTML = '';
  document.getElementById('archiveCount').textContent = state.archive.length;
  document.getElementById('emptyArchiveMsg').style.display = state.archive.length ? 'none' : 'block';

  state.archive.forEach(item => {
    const tr = document.createElement('tr');
    const isMonthly = (item.recurring || 'once') === 'monthly';
    const cycleLabel = item.isCurrentCycle === false ? ' (شهر سابق)' : '';
    tr.innerHTML = `
      <td><strong>${item.title}</strong><span style="color: #94a3b8; font-size: 0.8rem;">${cycleLabel}</span></td>
      <td>${formatMoney(item.amount)}</td>
      <td>
        <span class="tag ${item.priority === 'essential' ? 'tag-essential' : 'tag-non-essential'}">
          ${item.priority === 'essential' ? '🔥 مهم' : '✨ غير مهم'}
        </span>
      </td>
      <td>
        <span class="tag ${isMonthly ? 'tag-monthly' : 'tag-once'}">
          ${isMonthly ? '🔁 كل شهر' : '1️⃣ الشهر ده بس'}
        </span>
      </td>
      <td>${item.paidDate}</td>
      <td>
        <button class="btn btn-secondary" style="padding: 6px 10px; font-size: 0.8rem; width: auto;" onclick="restoreFromArchive('${item.id}')">
          ↩️ إرجاع
        </button>
      </td>
      <td>
        <button class="btn btn-danger-outline" onclick="deleteArchiveItem('${item.id}')">مسح</button>
      </td>
    `;
    archiveBody.appendChild(tr);
  });
}

// برمجة زرار التثبيت (PWA Install)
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
    if (outcome === 'accepted') {
      installBtn.style.display = 'none';
    }
    deferredPrompt = null;
    return;
  }

  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  if (isIOS) {
    alert('لتثبيت التطبيق على آيفون (Safari):\nاضغط زر المشاركة (Share) بالأسفل ثم اختر "إضافة إلى الشاشة الرئيسية" (Add to Home Screen).');
  } else {
    alert('لتثبيت التطبيق:\nافتح قائمة المتصفح (⋮) ثم اختر "Install app" أو "Add to Home screen" (أو "Create shortcut").');
  }
});

window.addEventListener('appinstalled', () => {
  installBtn.style.display = 'none';
});

// تسجيل Service Worker عشان يشتغل أوفلاين
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js?v=5').catch(() => {});
}

loadState();
