const form = document.getElementById('booking-form');
const dateInput = document.getElementById('date-input');
const timeSelect = document.getElementById('time-select');
const statusDiv = document.getElementById('status');
const submitBtn = document.getElementById('submit-btn');
const selectedInfo = document.getElementById('selected-table');

let currentDate = null;
let selectedTableId = null;

// Генерируем слоты времени: 12:00, 12:30, …, 23:00
(function fillTimeSlots() {
  for (let h = 12; h <= 22; h++) {
    for (const m of ['00', '30']) {
      const val = `${String(h).padStart(2, '0')}:${m}`;
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = val;
      timeSelect.appendChild(opt);
    }
  }
  const last = document.createElement('option');
  last.value = '23:00';
  last.textContent = '23:00';
  timeSelect.appendChild(last);
})();

function setStatus(text, color = '') {
  statusDiv.textContent = text;
  statusDiv.style.color = color;
}

function clearSelection() {
  selectedTableId = null;
  document.querySelectorAll('.table').forEach(t => t.classList.remove('selected'));
  selectedInfo.textContent = 'не выбран — кликните по столу на карте';
}

async function loadBookings(date) {
  clearSelection();
  document.querySelectorAll('.table').forEach(t => t.classList.remove('booked'));

  try {
    const res = await fetch(`/api/bookings?date=${encodeURIComponent(date)}`);
    if (!res.ok) throw new Error('Не удалось загрузить брони');
    const { bookings } = await res.json();

    bookings.forEach(b => {
      const el = document.querySelector(`.table[data-id="${b.tableId}"]`);
      if (el) el.classList.add('booked');
    });

    if (bookings.length > 0) {
      setStatus(`На ${date} занято столов: ${bookings.length}`, '#8b6f47');
    } else {
      setStatus(`На ${date} все столы свободны`, '#2f8f4e');
    }
  } catch (err) {
    console.error(err);
    setStatus('Ошибка загрузки броней: ' + err.message, '#d9534f');
  }
}

dateInput.addEventListener('change', () => {
  currentDate = dateInput.value;
  if (currentDate) loadBookings(currentDate);
});

document.querySelectorAll('.table').forEach(t => {
  t.addEventListener('click', () => {
    if (t.classList.contains('booked')) return;
    if (!currentDate) {
      setStatus('Сначала выберите дату', '#d9534f');
      return;
    }
    document.querySelectorAll('.table').forEach(x => x.classList.remove('selected'));
    t.classList.add('selected');
    selectedTableId = t.dataset.id;
    selectedInfo.textContent = `Стол №${t.dataset.id.replace('T', '')}`;
    setStatus('', '');
  });
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();

  if (!selectedTableId) {
    setStatus('Выберите стол на карте', '#d9534f');
    return;
  }

  submitBtn.disabled = true;
  setStatus('Отправляем...', '#8b6f47');

  const fd = new FormData(form);
  const data = Object.fromEntries(fd.entries());
  data.tableId = selectedTableId;

  try {
    const res = await fetch('/api/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.message || 'Ошибка');

    setStatus(`✅ ${result.message || 'Бронь создана!'}`, '#2f8f4e');
    form.reset();
    clearSelection();

    if (currentDate) await loadBookings(currentDate);
  } catch (err) {
    setStatus('❌ ' + err.message, '#d9534f');
  } finally {
    submitBtn.disabled = false;
  }
});