import { kv } from '@vercel/kv';
import { isAdmin } from './_auth.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method Not Allowed' });
  }
  if (!isAdmin(req)) {
    return res.status(401).json({ message: 'Требуется авторизация' });
  }

  const { date, tableId } = req.body || {};
  if (!date || !tableId) {
    return res.status(400).json({ message: 'Некорректные параметры' });
  }

  const key = `bookings:${date}`;
  const bookings = (await kv.get(key)) || [];
  const filtered = bookings.filter(b => b.tableId !== tableId);
  await kv.set(key, filtered);

  return res.status(200).json({ ok: true });
}