const loginScreen = document.getElementById('login-screen');
const adminScreen = document.getElementById('admin-screen');
const loginForm = document.getElementById('login-form');
const loginError = document.getElementById('login-error');
const bookingsBody = document.getElementById('bookings-body');
const emptyEl = document.getElementById('empty');
const summary = document.getElementById('summary');
const filterDate = document.getElementById('filter-date');

function showLogin() {
  loginScreen.hidden = false;
  adminScreen.hidden = true;
}
function showAdmin() {
  loginScreen.hidden = true;
  adminScreen.hidden = false;
}

async function api(url, opts = {}) {
  const res = await fetch(url, {
    credentials: 'same-origin',
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || `Ошибка ${res.status}`);
  return data;
}

async function loadBookings() {
  summary.textContent = 'Загрузка...';
  try {
    const date = filterDate.value;
    const qs = date ? `?date=${encodeURIComponent(date)}` : '';
    const { bookings } = await api(`/api/admin/list${qs}`);

    bookingsBody.innerHTML = '';
    if (!bookings.length) {
      emptyEl.hidden = false;
      summary.textContent = 'Броней нет';
      return;
    }
    emptyEl.hidden = true;
    summary.textContent = `Всего: ${bookings.length}`;

    bookings.forEach(b => {
      const tr = document.createElement('tr');
      const status = b.status === 'confirmed'
        ? '<span class="status confirmed">подтверждена</span>'
        : '<span class="status new">новая</span>';

      tr.innerHTML = `
        <td>${b.date}</td>
        <td>${b.time}</td>
        <td>№${String(b.tableId).replace('T', '')}</td>
        <td>${escapeHtml(b.name)}</td>
        <td>
          ${escapeHtml(b.email)}${b.phone ? '<br>' + escapeHtml(b.phone) : ''}
        </td>
        <td>${b.guests}</td>
        <td>${status}</td>
        <td class="row-actions">
          ${b.status !== 'confirmed' ? '<button class="btn-confirm" data-action="confirm">Подтвердить</button>' : ''}
          <button class="btn-cancel" data-action="cancel">Отменить</button>
        </td>
      `;

      tr.querySelectorAll('button[data-action]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const action = btn.dataset.action;
          if (action === 'cancel' && !confirm(`Отменить бронь стола №${b.tableId.replace('T','')} на ${b.date} ${b.time}?`)) {
            return;
          }
          btn.disabled = true;
          try {
            await api('/api/admin/update', {
              method: 'POST',
              body: JSON.stringify({ date: b.date, tableId: b.tableId, action }),
            });
            await loadBookings();
          } catch (e) {
            alert(e.message);
            btn.disabled = false;
          }
        });
      });

      bookingsBody.appendChild(tr);
    });
  } catch (err) {
    summary.textContent = err.message;
    if (err.message.includes('авторизац')) showLogin();
  }
}

function escapeHtml(str = '') {
  return String(str).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  loginError.textContent = '';
  const password = loginForm.password.value;

  try {
    await api('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
    showAdmin();
    await loadBookings();
  } catch (err) {
    loginError.textContent = err.message;
  }
});

document.getElementById('logout-btn').addEventListener('click', async () => {
  await api('/api/admin/logout', { method: 'POST' }).catch(() => {});
  showLogin();
});

document.getElementById('refresh-btn').addEventListener('click', loadBookings);
filterDate.addEventListener('change', loadBookings);
document.getElementById('clear-filter').addEventListener('click', () => {
  filterDate.value = '';
  loadBookings();
});

// На старте: пробуем загрузить список — если 401, показываем логин
(async () => {
  try {
    await loadBookings();
    showAdmin();
  } catch {
    showLogin();
  }
})();