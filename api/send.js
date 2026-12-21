// api/send.js
export default async function handler(req, res) {
  // Разрешаем только POST-запросы
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method Not Allowed' });
  }

  // Vercel автоматически парсит JSON-тело запроса в req.body[reference:3]
  const { name, email, phone, guests, date, time, message } = req.body || {};

  // Простая валидация на сервере (фронту не доверяем)
  if (!name || !email || !guests || !date || !time) {
    return res.status(400).json({ message: 'Пожалуйста, заполните все обязательные поля' });
  }

  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;

  // Формируем текст сообщения для менеджера
  const text = `
🍽️ *Новая бронь столика*
👤 Имя: ${name}
📧 Email: ${email}
📞 Телефон: ${phone || '—'}
👥 Гостей: ${guests}
📅 Дата: ${date}
⏰ Время: ${time}
💬 Сообщение: ${message || '—'}
  `.trim();

  try {
    const tgResponse = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: text,
        parse_mode: 'Markdown',
      }),
    });

    if (!tgResponse.ok) {
      // Если Telegram вернул ошибку, логируем её для отладки
      const errorData = await tgResponse.json();
      console.error('Telegram API error:', errorData);
      return res.status(502).json({ message: 'Не удалось отправить бронь. Попробуйте позже.' });
    }

    return res.status(200).json({ ok: true, message: 'Бронь успешно отправлена!' });
  } catch (error) {
    console.error('Server error:', error);
    return res.status(500).json({ message: 'Внутренняя ошибка сервера' });
  }
}