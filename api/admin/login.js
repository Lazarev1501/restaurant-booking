import crypto from 'node:crypto';

function sign(value, secret) {
  return crypto.createHmac('sha256', secret).update(value).digest('hex');
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method Not Allowed' });
  }

  const { password } = req.body || {};
  const expected = process.env.ADMIN_PASSWORD;
  const secret = process.env.ADMIN_SECRET;

  if (!expected || !secret) {
    return res.status(500).json({ message: 'ADMIN_PASSWORD / ADMIN_SECRET не настроены' });
  }

  if (!password || password !== expected) {
    return res.status(401).json({ message: 'Неверный пароль' });
  }

  const token = sign('admin', secret);
  // httpOnly — JS не может прочитать; secure — только по HTTPS; sameSite — защита от CSRF
  res.setHeader(
    'Set-Cookie',
    `admin_token=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=86400`
  );

  return res.status(200).json({ ok: true });
}