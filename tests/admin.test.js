import { describe, it, expect, vi, beforeEach } from 'vitest';
import crypto from 'node:crypto';

import loginHandler from '../api/admin/login.js';
import logoutHandler from '../api/admin/logout.js';
import listHandler from '../api/admin/list.js';
import updateHandler from '../api/admin/update.js';
import deleteHandler from '../api/admin/delete.js';

// Мокаем @vercel/kv: in-memory Map + scanIterator для list.js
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
      scanIterator: vi.fn(({ match } = {}) => {
        const prefix = (match || '*').replace('*', '');
        const keys = [...store.keys()].filter((k) => k.startsWith(prefix));
        return (async function* () {
          for (const key of keys) yield key;
        })();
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
      this.headers[name.toLowerCase()] = value;
    },
  };
}

function sign(value, secret) {
  return crypto.createHmac('sha256', secret).update(value).digest('hex');
}

function makeValidCookie() {
  return `admin_token=${sign('admin', process.env.ADMIN_SECRET)}`;
}

describe('Админка: авторизация', () => {
  beforeEach(() => {
    store.clear();
    vi.clearAllMocks();
    process.env.ADMIN_PASSWORD = 'secret-password';
    process.env.ADMIN_SECRET = 'super-secret-sign-key';
  });

  it('login возвращает 500, если ADMIN_PASSWORD/ADMIN_SECRET не заданы', async () => {
    delete process.env.ADMIN_PASSWORD;
    const req = { method: 'POST', body: { password: 'secret-password' } };
    const res = createRes();

    await loginHandler(req, res);

    expect(res.statusCode).toBe(500);
  });

  it('login возвращает 401 при неверном пароле и не ставит cookie', async () => {
    const req = { method: 'POST', body: { password: 'wrong' } };
    const res = createRes();

    await loginHandler(req, res);

    expect(res.statusCode).toBe(401);
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('login ставит httpOnly+Secure+SameSite=Lax cookie при верном пароле', async () => {
    const req = { method: 'POST', body: { password: 'secret-password' } };
    const res = createRes();

    await loginHandler(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.ok).toBe(true);

    const cookie = res.headers['set-cookie'];
    expect(cookie).toContain(`admin_token=${sign('admin', process.env.ADMIN_SECRET)}`);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Max-Age=86400');
  });

  it('logout очищает cookie (Max-Age=0)', async () => {
    const req = { method: 'POST' };
    const res = createRes();

    await logoutHandler(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.headers['set-cookie']).toContain('Max-Age=0');
  });

  it('list возвращает 401 без cookie', async () => {
    const req = { method: 'GET', headers: {}, query: {} };
    const res = createRes();

    await listHandler(req, res);

    expect(res.statusCode).toBe(401);
  });

  it('list возвращает 401 при подделанной подписи cookie', async () => {
    const req = {
      method: 'GET',
      headers: { cookie: 'admin_token=deadbeef' },
      query: {},
    };
    const res = createRes();

    await listHandler(req, res);

    expect(res.statusCode).toBe(401);
  });
});

describe('Админка: список и действия с бронями', () => {
  beforeEach(() => {
    store.clear();
    vi.clearAllMocks();
    process.env.ADMIN_PASSWORD = 'secret-password';
    process.env.ADMIN_SECRET = 'super-secret-sign-key';
  });

  it('list отдаёт брони по конкретной дате', async () => {
    store.set('bookings:2026-12-25', [
      { tableId: 'T1', time: '19:00', name: 'Иван' },
    ]);

    const req = {
      method: 'GET',
      headers: { cookie: makeValidCookie() },
      query: { date: '2026-12-25' },
    };
    const res = createRes();

    await listHandler(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.bookings).toHaveLength(1);
    expect(res.body.bookings[0].date).toBe('2026-12-25');
  });

  it('list без даты собирает брони по всем датам и сортирует по дате/времени', async () => {
    store.set('bookings:2026-12-26', [{ tableId: 'T2', time: '14:00' }]);
    store.set('bookings:2026-12-25', [{ tableId: 'T1', time: '20:00' }]);

    const req = {
      method: 'GET',
      headers: { cookie: makeValidCookie() },
      query: {},
    };
    const res = createRes();

    await listHandler(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.bookings.map((b) => `${b.date} ${b.time}`)).toEqual([
      '2026-12-25 20:00',
      '2026-12-26 14:00',
    ]);
  });

  it('update confirm меняет статус брони на confirmed', async () => {
    store.set('bookings:2026-12-25', [
      { tableId: 'T7', time: '19:00', name: 'Иван' },
    ]);

    const req = {
      method: 'POST',
      headers: { cookie: makeValidCookie() },
      body: { date: '2026-12-25', tableId: 'T7', action: 'confirm' },
    };
    const res = createRes();

    await updateHandler(req, res);

    expect(res.statusCode).toBe(200);
    const updated = store.get('bookings:2026-12-25');
    expect(updated[0].status).toBe('confirmed');
  });

  it('update cancel удаляет бронь и освобождает стол', async () => {
    store.set('bookings:2026-12-25', [
      { tableId: 'T7', time: '19:00', name: 'Иван' },
    ]);

    const req = {
      method: 'POST',
      headers: { cookie: makeValidCookie() },
      body: { date: '2026-12-25', tableId: 'T7', action: 'cancel' },
    };
    const res = createRes();

    await updateHandler(req, res);

    expect(res.statusCode).toBe(200);
    expect(store.get('bookings:2026-12-25')).toEqual([]);
  });

  it('update возвращает 404, если бронь не найдена', async () => {
    store.set('bookings:2026-12-25', []);

    const req = {
      method: 'POST',
      headers: { cookie: makeValidCookie() },
      body: { date: '2026-12-25', tableId: 'T99', action: 'cancel' },
    };
    const res = createRes();

    await updateHandler(req, res);

    expect(res.statusCode).toBe(404);
  });

  it('update отклоняет неизвестное действие (400)', async () => {
    const req = {
      method: 'POST',
      headers: { cookie: makeValidCookie() },
      body: { date: '2026-12-25', tableId: 'T7', action: 'hack' },
    };
    const res = createRes();

    await updateHandler(req, res);

    expect(res.statusCode).toBe(400);
  });

  it('delete удаляет бронь по дате и столу', async () => {
    store.set('bookings:2026-12-25', [
      { tableId: 'T7', time: '19:00', name: 'Иван' },
      { tableId: 'T8', time: '20:00', name: 'Пётр' },
    ]);

    const req = {
      method: 'POST',
      headers: { cookie: makeValidCookie() },
      body: { date: '2026-12-25', tableId: 'T7' },
    };
    const res = createRes();

    await deleteHandler(req, res);

    expect(res.statusCode).toBe(200);
    const remaining = store.get('bookings:2026-12-25');
    expect(remaining).toHaveLength(1);
    expect(remaining[0].tableId).toBe('T8');
  });
});