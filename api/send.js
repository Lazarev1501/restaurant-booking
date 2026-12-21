import { kv } from '@vercel/kv';

const ALLOWED_TABLES = new Set(Array.from({ length: 25 }, (_, i) => `T${i + 1}`));
const ALLOWED_TIMES = new Set();
for (let h = 12; h <= 22; h++) {
  ALLOWED_TIMES.add(`${String(h).padStart(2, '0')}:00`);
  ALLOWED_TIMES.add(`${String(h).padStart(2, '0')}:30`);
}
ALLOWED_TIMES.add('23:00');

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method Not Allowed' });
  }

  const { name, email, phone, guests, date, time, tableId, message } = req.body || {};

  if (!name || !email || !guests || !date || !time || !tableId) {
    return res.status(400).json({ message: 'Заполните все обязательные поля' });
  }

  if (!ALLOWED_TABLES.has(tableId)) {
    return res.status(400).json({ message: 'Некорректный номер стола' });
  }

  if (!ALLOWED_TIMES.has(time)) {
    return res.status(400).json({ message: 'Бронь доступна только на :00 или :30 (с 12:00 до 23:00)' });
  }

  const key = `bookings:${date}`;
  const bookings = (await kv.get(key)) || [];
  const isTaken = bookings.some(b => b.tableId === tableId);

  if (isTaken) {
    return res.status(409).json({ message: 'Этот стол уже забронирован на выбранную дату' });
  }

  const newBooking = {
    tableId,
    name,
    email,
    phone: phone || null,
    guests,
    date,
    time,
    message: message || null,
    createdAt: new Date().toISOString(),
  };
  bookings.push(newBooking);
  await kv.set(key, bookings);

  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  const tableLabel = `№${tableId.replace('T', '')}`;

  const text = `
🍽️ *Новая бронь — Дом, в котором*
🪑 Стол: ${tableLabel}
👤 Имя: ${name}
📧 Email: ${email}
📞 Телефон: ${phone || '—'}
👥 Гостей: ${guests}
📅 Дата: ${date}
⏰ Время: ${time}
💬 Сообщение: ${message || '—'}
  `.trim();

  try {
    const tgRes = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'Markdown' }),
    });
    if (!tgRes.ok) {
      console.error('Telegram error:', await tgRes.text());
      return res.status(200).json({ ok: true, warning: 'Telegram недоступен' });
    }
  } catch (e) {
    console.error('Telegram request failed:', e);
  }

  return res.status(200).json({ ok: true, message: 'Бронь создана!' });
}