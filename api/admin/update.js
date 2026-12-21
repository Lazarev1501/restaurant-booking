import { kv } from '@vercel/kv';
import { isAdmin } from './_auth.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method Not Allowed' });
  }
  if (!isAdmin(req)) {
    return res.status(401).json({ message: 'Требуется авторизация' });
  }

  const { date, tableId, action } = req.body || {};
  if (!date || !tableId || !['confirm', 'cancel'].includes(action)) {
    return res.status(400).json({ message: 'Некорректные параметры' });
  }

  const key = `bookings:${date}`;
  const bookings = (await kv.get(key)) || [];
  const idx = bookings.findIndex(b => b.tableId === tableId);

  if (idx === -1) {
    return res.status(404).json({ message: 'Бронь не найдена' });
  }

  if (action === 'confirm') {
    bookings[idx].status = 'confirmed';
  } else {
    // Отмена: полностью удаляем запись — стол освобождается
    bookings.splice(idx, 1);
  }

  await kv.set(key, bookings);
  return res.status(200).json({ ok: true });
}