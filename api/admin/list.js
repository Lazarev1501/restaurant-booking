import { kv } from '@vercel/kv';
import { isAdmin } from './_auth.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ message: 'Method Not Allowed' });
  }
  if (!isAdmin(req)) {
    return res.status(401).json({ message: 'Требуется авторизация' });
  }

  const { date } = req.query;

  try {
    let keys = [];
    if (date) {
      keys = [`bookings:${date}`];
    } else {
      // В KV нет удобного «получить все ключи по префиксу» без scan —
      // используем SCAN через @vercel/kv (метод scanIterator)
      for await (const key of kv.scanIterator({ match: 'bookings:*' })) {
        keys.push(key);
      }
    }

    const all = [];
    for (const key of keys) {
      const list = (await kv.get(key)) || [];
      for (const b of list) {
        all.push({ ...b, date: b.date || key.replace('bookings:', '') });
      }
    }

    all.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));

    return res.status(200).json({ bookings: all });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'Ошибка чтения данных' });
  }
}