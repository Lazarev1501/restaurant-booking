import { kv } from '@vercel/kv';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method Not Allowed' });
  }

  const { name, email, phone, guests, date, time, tableId, message } = req.body || {};

  if (!name || !email || !guests || !date || !time || !tableId) {
    return res.status(400).json({ message: 'Заполните все обязательные поля' });
  }

  // Проверка занятости: любая бронь на дату = стол занят на весь день
  const key = `bookings:${date}`;
  const bookings = (await kv.get(key)) || [];
  const isTaken = bookings.some(b => b.tableId === tableId);

  if (isTaken) {
    return res.status(409).json({ message: 'Этот стол уже забронирован на выбранную дату' });
  }

  // Сохраняем бронь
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

  // Отправляем в Telegram
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  const tableLabel = `№${String(tableId).replace('T', '')}`;

  const text = `
🍽️ *Новая бронь*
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
      // Бронь уже сохранена — не откатываем, просто предупреждаем
      return res.status(200).json({ ok: true, warning: 'Telegram недоступен' });
    }
  } catch (e) {
    console.error('Telegram request failed:', e);
  }

  return res.status(200).json({ ok: true, message: 'Бронь создана!' });
}