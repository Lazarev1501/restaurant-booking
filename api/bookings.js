import { kv } from '@vercel/kv';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ message: 'Method Not Allowed' });
  }

  const { date } = req.query;
  if (!date) {
    return res.status(400).json({ message: 'Параметр date обязателен' });
  }

  // Брони храним в ключе bookings:YYYY-MM-DD как массив
  const bookings = (await kv.get(`bookings:${date}`)) || [];
  return res.status(200).json({ bookings });
}