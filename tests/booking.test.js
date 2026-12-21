import { describe, it, expect, vi, beforeEach } from 'vitest';
import sendHandler from '../api/send.js';
import bookingsHandler from '../api/bookings.js';

// Мокаем @vercel/kv: простой in-memory Map вместо реального Redis
const { store, kvMock } = vi.hoisted(() => {
  const store = new Map();
  return {
    store,
    kvMock: {
      get: vi.fn(async (key) => store.get(key) ?? null),
      set: vi.fn(async (key, value) => {
        store.set(key, value);
        return 'OK';
      }),
    },
  };
});

vi.mock('@vercel/kv', () => ({ kv: kvMock }));

function createRes() {
  return {
    statusCode: 200,
    body: null,
    headers: {},
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    },
    setHeader(name, value) {
      this.headers[name] = value;
    },
  };
}

const validPayload = {
  name: 'Иван',
  email: 'ivan@example.com',
  phone: '+79990001122',
  guests: 4,
  date: '2026-12-25',
  time: '19:00',
  tableId: 'T7',
  message: 'У окна',
};

describe('POST /api/send — создание брони', () => {
  beforeEach(() => {
    store.clear();
    vi.clearAllMocks();

    process.env.TELEGRAM_BOT_TOKEN = 'test-token';
    process.env.TELEGRAM_CHAT_ID = '445866512';

    global.fetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({ ok: true }),
      text: async () => 'ok',
    }));
  });

  it('отклоняет не-POST запрос (405)', async () => {
    const req = { method: 'GET', body: {} };
    const res = createRes();

    await sendHandler(req, res);

    expect(res.statusCode).toBe(405);
  });

  it('возвращает 400, если не заполнены обязательные поля', async () => {
    const req = { method: 'POST', body: { name: 'Иван' } };
    const res = createRes();

    await sendHandler(req, res);

    expect(res.statusCode).toBe(400);
    expect(res.body.message).toMatch(/заполните/i);
  });

  it('отклоняет несуществующий номер стола (например, T26)', async () => {
    const req = {
      method: 'POST',
      body: { ...validPayload, tableId: 'T26' },
    };
    const res = createRes();

    await sendHandler(req, res);

    expect(res.statusCode).toBe(400);
    expect(res.body.message).toMatch(/стола/i);
  });

  it('отклоняет время не по слотам :00/:30 (например, 12:15)', async () => {
    const req = {
      method: 'POST',
      body: { ...validPayload, time: '12:15' },
    };
    const res = createRes();

    await sendHandler(req, res);

    expect(res.statusCode).toBe(400);
    expect(res.body.message).toMatch(/:00|:30/i);
  });

  it('создаёт бронь, сохраняет в KV и отправляет уведомление в Telegram', async () => {
    const req = { method: 'POST', body: validPayload };
    const res = createRes();

    await sendHandler(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.ok).toBe(true);

    const saved = store.get('bookings:2026-12-25');
    expect(saved).toHaveLength(1);
    expect(saved[0].tableId).toBe('T7');
    expect(saved[0].time).toBe('19:00');

    expect(global.fetch).toHaveBeenCalledTimes(1);
    const [url, options] = global.fetch.mock.calls[0];
    expect(url).toContain('api.telegram.org/bottest-token/sendMessage');
    expect(JSON.parse(options.body).chat_id).toBe('445866512');
  });

  it('блокирует стол на весь день: если занят в 20:00, то в 14:00 тоже нельзя (409)', async () => {
    // Сначала бронируем T7 на 20:00
    const firstReq = {
      method: 'POST',
      body: { ...validPayload, time: '20:00' },
    };
    const firstRes = createRes();
    await sendHandler(firstReq, firstRes);
    expect(firstRes.statusCode).toBe(200);

    // Пытаемся занять тот же стол раньше — на 14:00
    const secondReq = {
      method: 'POST',
      body: { ...validPayload, time: '14:00' },
    };
    const secondRes = createRes();
    await sendHandler(secondReq, secondRes);

    expect(secondRes.statusCode).toBe(409);
    expect(secondRes.body.message).toMatch(/уже забронирован/i);
  });

  it('разрешает бронь того же стола на другую дату', async () => {
    const day1 = createRes();
    await sendHandler({ method: 'POST', body: validPayload }, day1);
    expect(day1.statusCode).toBe(200);

    const day2 = createRes();
    await sendHandler(
      { method: 'POST', body: { ...validPayload, date: '2026-12-26' } },
      day2
    );
    expect(day2.statusCode).toBe(200);
  });

  it('если Telegram недоступен — бронь всё равно сохраняется', async () => {
    global.fetch = vi.fn(async () => ({
      ok: false,
      text: async () => 'Bad Gateway',
    }));

    const req = { method: 'POST', body: validPayload };
    const res = createRes();

    await sendHandler(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(store.get('bookings:2026-12-25')).toHaveLength(1);
  });
});

describe('GET /api/bookings — чтение броней на дату', () => {
  beforeEach(() => {
    store.clear();
    vi.clearAllMocks();
  });

  it('возвращает 400 без параметра date', async () => {
    const req = { method: 'GET', query: {} };
    const res = createRes();

    await bookingsHandler(req, res);

    expect(res.statusCode).toBe(400);
  });

  it('возвращает список броней для выбранной даты', async () => {
    store.set('bookings:2026-12-25', [
      { tableId: 'T7', time: '19:00', name: 'Иван' },
    ]);

    const req = { method: 'GET', query: { date: '2026-12-25' } };
    const res = createRes();

    await bookingsHandler(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.bookings).toHaveLength(1);
    expect(res.body.bookings[0].tableId).toBe('T7');
  });

  it('возвращает пустой массив, если на дату броней нет', async () => {
    const req = { method: 'GET', query: { date: '2026-12-31' } };
    const res = createRes();

    await bookingsHandler(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.bookings).toEqual([]);
  });
});