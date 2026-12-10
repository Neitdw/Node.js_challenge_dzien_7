const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Calc = require('../public/js/calc.js');
const { JsonDb } = require('../lib/db');
const { createApp } = require('../lib/app');
const { createWeather, localDate } = require('../lib/weather');

const SEED = path.join(__dirname, '..', 'data', 'db.seed.json');

// Symulowana prognoza: dzień +3 deszczowy, reszta słoneczna. Bez prognozy: fetch rzuca błąd.
function fakeFetch(badOffsets = [3]) {
    return async () => {
        const time = []; const tmax = []; const precip = [];
        for (let i = 0; i < 14; i++) {
            time.push(localDate(i));
            tmax.push(badOffsets.includes(i) ? 14 : 27);
            precip.push(badOffsets.includes(i) ? 8 : 0);
        }
        return { ok: true, json: async () => ({ daily: { time, temperature_2m_max: tmax, precipitation_sum: precip } }) };
    };
}
const offlineFetch = async () => { throw new Error('offline'); };

function startServer(fetchFn = fakeFetch()) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lodziarnia-'));
    const db = new JsonDb(path.join(dir, 'db.json'), SEED);
    const server = createApp(db, { adminPin: '9999', weather: createWeather({ fetchFn }) }).listen(0);
    const base = `http://127.0.0.1:${server.address().port}`;
    const call = async (url, { method = 'GET', body, pin } = {}) => {
        const headers = { 'Content-Type': 'application/json' };
        if (pin) headers['x-admin-pin'] = pin;
        const res = await fetch(base + url, { method, headers, body: body ? JSON.stringify(body) : undefined });
        const text = await res.text();
        return { status: res.status, data: text ? JSON.parse(text) : null };
    };
    return { db, server, call, close: () => server.close() };
}

const tomorrow = () => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

test('recipeStats liczy koszt, alergeny i wartości odżywcze', () => {
    const ing = Calc.indexById([
        { id: 'a', name: 'Mleko', price: 4, allergens: ['mleko'], nutrition: { kcal: 60, fat: 3, carbs: 5, sugar: 5, protein: 3 } },
        { id: 'b', name: 'Cukier', price: 5, allergens: [], nutrition: { kcal: 400, fat: 0, carbs: 100, sugar: 100, protein: 0 } },
    ]);
    const s = Calc.recipeStats({ items: [{ ingredientId: 'a', qty: 3 }, { ingredientId: 'b', qty: 1 }] }, ing);
    assert.strictEqual(s.yieldKg, 4);
    assert.strictEqual(s.cost, 17);
    assert.strictEqual(s.costPerKg, 4.25);
    assert.deepStrictEqual(s.allergens, ['mleko']);
    assert.strictEqual(s.nutrition.kcal, 145); // (3*60 + 1*400) / 4
    assert.strictEqual(s.composition[0].name, 'Mleko');
    assert.strictEqual(s.composition[0].share, 75);
});

test('scaleRecipe skaluje proporcjonalnie', () => {
    const ing = Calc.indexById([{ id: 'a', name: 'A', price: 1 }, { id: 'b', name: 'B', price: 1 }]);
    const scaled = Calc.scaleRecipe({ items: [{ ingredientId: 'a', qty: 3 }, { ingredientId: 'b', qty: 1 }] }, 10, ing);
    assert.deepStrictEqual(scaled.map((x) => x.qty), [7.5, 2.5]);
});

test('katalog publiczny nie ujawnia kosztów, a lody mają alergeny z receptury', async () => {
    const s = startServer();
    try {
        const { status, data } = await s.call('/api/catalog');
        assert.strictEqual(status, 200);
        const pist = data.find((p) => p.id === 'p1');
        assert.ok(pist.allergens.includes('orzechy'));
        assert.ok(pist.allergens.includes('mleko'));
        assert.strictEqual(pist.variants.find((v) => v.id === 'v1').price, 95);
        assert.ok(!JSON.stringify(data).includes('"cost"'));
    } finally { s.close(); }
});

test('zamówienie: ceny liczy serwer, zapis do bazy, walidacja', async () => {
    const s = startServer();
    try {
        const ok = await s.call('/api/orders', {
            method: 'POST',
            body: {
                customer: { name: 'Jan Test', phone: '+48 600 100 200' },
                delivery: { method: 'odbior' },
                pickupDate: tomorrow(),
                items: [
                    { productId: 'p1', variantId: 'v25', qty: 2, note: 'mniej słodkie', unitPrice: 1 },
                    { productId: 'm3', variantId: 'v2', qty: 1 },
                ],
            },
        });
        assert.strictEqual(ok.status, 201);
        // 5 kg pistacji >= 4 kg -> rabat ilościowy 10% na pistację; kubeczki bez rabatu
        assert.strictEqual(ok.data.subtotal, 95 * 2.5 * 2 + 199);
        assert.strictEqual(ok.data.discount, 47.5);
        assert.strictEqual(ok.data.total, 95 * 2.5 * 2 * 0.9 + 199);
        assert.match(ok.data.number, /^ZAM\/\d{4}\/0004$/);
        assert.ok(s.db.data.orders.some((o) => o.id === ok.data.id && o.items[0].note === 'mniej słodkie'));

        const past = await s.call('/api/orders', {
            method: 'POST',
            body: { customer: { name: 'Jan', phone: '600100200' }, pickupDate: '2000-01-01', items: [{ productId: 'p1', variantId: 'v1', qty: 1 }] },
        });
        assert.strictEqual(past.status, 400);

        const badQty = await s.call('/api/orders', {
            method: 'POST',
            body: { customer: { name: 'Jan', phone: '600100200' }, pickupDate: tomorrow(), items: [{ productId: 'p1', variantId: 'v1', qty: -3 }] },
        });
        assert.strictEqual(badQty.status, 400);

        const noAddr = await s.call('/api/orders', {
            method: 'POST',
            body: { customer: { name: 'Jan', phone: '600100200' }, delivery: { method: 'dostawa' }, pickupDate: tomorrow(), items: [{ productId: 'p1', variantId: 'v1', qty: 1 }] },
        });
        assert.strictEqual(noAddr.status, 400);
    } finally { s.close(); }
});

test('panel wymaga PIN-u', async () => {
    const s = startServer();
    try {
        assert.strictEqual((await s.call('/api/admin/orders')).status, 401);
        assert.strictEqual((await s.call('/api/admin/orders', { pin: 'zly' })).status, 401);
        const ok = await s.call('/api/admin/orders', { pin: '9999' });
        assert.strictEqual(ok.status, 200);
        assert.strictEqual(ok.data.length, 3);
    } finally { s.close(); }
});

test('plan produkcji sumuje kg i surowce dla otwartych zamówień', async () => {
    const s = startServer();
    try {
        const { data } = await s.call('/api/admin/production?statuses=nowe,w_realizacji', { pin: '9999' });
        // Przykładowe dane: o1 (5 kg pistacji, 2×2,5 kg wanilii) + o2 (2 kg truskawki, 1 kg czekolady)
        assert.strictEqual(data.totalKg, 13);
        assert.strictEqual(data.flavors[0].name, 'Pistacja sycylijska');
        assert.ok(data.ingredients.length > 0);
        const sumQty = data.ingredients.reduce((a, i) => a + i.qty, 0);
        assert.ok(Math.abs(sumQty - 13) < 0.01);
    } finally { s.close(); }
});

test('nie można usunąć surowca używanego w recepturze', async () => {
    const s = startServer();
    try {
        const res = await s.call('/api/admin/ingredients/i1', { method: 'DELETE', pin: '9999' });
        assert.strictEqual(res.status, 409);
    } finally { s.close(); }
});

test('zmiana statusu zamówienia i edycja receptury', async () => {
    const s = startServer();
    try {
        const st = await s.call('/api/admin/orders/o2', { method: 'PATCH', pin: '9999', body: { status: 'gotowe' } });
        assert.strictEqual(st.data.status, 'gotowe');
        const bad = await s.call('/api/admin/orders/o2', { method: 'PATCH', pin: '9999', body: { status: 'xxx' } });
        assert.strictEqual(bad.status, 400);

        const r = await s.call('/api/admin/recipes', {
            method: 'POST', pin: '9999',
            body: { name: 'Lawenda', items: [{ ingredientId: 'i1', qty: 3 }, { ingredientId: 'i3', qty: 0.7 }] },
        });
        assert.strictEqual(r.status, 201);
        assert.strictEqual(r.data.id, 'r9');
    } finally { s.close(); }
});

test('applyDiscounts: wyższy z rabatów, tylko na lody', () => {
    const promo = { weatherDiscountPct: 15, volumeDiscountPct: 10, volumeThresholdKg: 4 };
    const lines = [
        { productId: 'p1', kg: 2.5, qty: 2, unitPrice: 100 }, // 5 kg -> ilościowy
        { productId: 'p2', kg: 1, qty: 1, unitPrice: 50 }, // 1 kg -> brak
        { productId: 'm1', kg: 0, qty: 1, unitPrice: 80 }, // materiał -> brak
    ];
    const sunny = Calc.applyDiscounts(lines, { promo, badWeather: false });
    assert.deepStrictEqual(sunny.lines.map((l) => l.discountPct), [10, 0, 0]);
    assert.strictEqual(sunny.total, 180 + 50 + 80);
    const rainy = Calc.applyDiscounts(lines, { promo, badWeather: true });
    assert.deepStrictEqual(rainy.lines.map((l) => l.discountPct), [15, 15, 0]);
    assert.strictEqual(rainy.discount, 30 + 7.5);
    const off = Calc.applyDiscounts(lines, { promo: { weatherDiscountPct: 0, volumeDiscountPct: 0 }, badWeather: true });
    assert.strictEqual(off.discount, 0);
});

test('rabat pogodowy z prognozy i z ręcznego ustawienia dnia', async () => {
    const s = startServer();
    try {
        const order = (date) => s.call('/api/orders', {
            method: 'POST',
            body: { customer: { name: 'Ola', phone: '600100200' }, pickupDate: date, items: [{ productId: 'p2', variantId: 'v1', qty: 1 }, { productId: 'm4', variantId: 'v1', qty: 1 }] },
        });
        const rainy = await order(localDate(3)); // deszcz w prognozie
        assert.strictEqual(rainy.data.badWeather, true);
        assert.strictEqual(rainy.data.discount, 7.2); // 10% z 72 zł, łyżeczki bez rabatu
        const sunny = await order(localDate(2));
        assert.strictEqual(sunny.data.discount, 0);

        // Lodziarnia oznacza słoneczny dzień jako „zły” i deszczowy jako „dobry”
        await s.call(`/api/admin/weather/${localDate(2)}`, { method: 'PUT', pin: '9999', body: { mode: 'bad' } });
        await s.call(`/api/admin/weather/${localDate(3)}`, { method: 'PUT', pin: '9999', body: { mode: 'good' } });
        assert.strictEqual((await order(localDate(2))).data.discount, 7.2);
        assert.strictEqual((await order(localDate(3))).data.discount, 0);

        const promo = await s.call('/api/promo');
        assert.strictEqual(promo.data.days.find((d) => d.date === localDate(2)).bad, true);
        assert.strictEqual(promo.data.days.find((d) => d.date === localDate(3)).bad, false);
    } finally { s.close(); }
});

test('bez dostępu do prognozy działają dni ustawione ręcznie', async () => {
    const s = startServer(offlineFetch);
    try {
        const w = await s.call('/api/admin/weather', { pin: '9999' });
        assert.strictEqual(w.data.forecastAvailable, false);
        assert.ok(w.data.days.every((d) => d.bad === false));
        await s.call(`/api/admin/weather/${localDate(5)}`, { method: 'PUT', pin: '9999', body: { mode: 'bad' } });
        const promo = await s.call('/api/promo');
        assert.strictEqual(promo.data.days.find((d) => d.date === localDate(5)).bad, true);
    } finally { s.close(); }
});

test('ustawienia rabatów: zapis i walidacja', async () => {
    const s = startServer();
    try {
        const ok = await s.call('/api/admin/promo', { method: 'PUT', pin: '9999', body: { weatherDiscountPct: 20, volumeDiscountPct: 5, volumeThresholdKg: 6, coldTempC: 16, rainMm: 1, city: 'Kraków', lat: 50.06, lon: 19.94 } });
        assert.strictEqual(ok.status, 200);
        assert.strictEqual(ok.data.volumeThresholdKg, 6);
        const bad = await s.call('/api/admin/promo', { method: 'PUT', pin: '9999', body: { weatherDiscountPct: 150, volumeDiscountPct: 5 } });
        assert.strictEqual(bad.status, 400);
        assert.strictEqual((await s.call('/api/admin/promo', { method: 'PUT', body: {} })).status, 401);
    } finally { s.close(); }
});

test('plan produkcji: smak gotowy od progu kg lub w dzień bez pogody', async () => {
    const s = startServer();
    try {
        const { data } = await s.call('/api/admin/production?statuses=nowe,w_realizacji', { pin: '9999' });
        const byName = Object.fromEntries(data.flavors.map((f) => [f.name, f]));
        assert.strictEqual(data.thresholdKg, 4);
        assert.strictEqual(byName['Pistacja sycylijska'].ready, true); // 5 kg
        assert.strictEqual(byName['Wanilia Bourbon'].ready, true); // 5 kg
        assert.strictEqual(byName['Sorbet truskawkowy'].ready, false); // 2 kg
        assert.strictEqual(byName['Sorbet truskawkowy'].missingKg, 2);

        // Oznacz dzień odbioru zamówienia o2 jako „bez pogody” -> truskawka idzie do produkcji
        const o2 = s.db.data.orders.find((o) => o.id === 'o2');
        await s.call(`/api/admin/weather/${o2.pickupDate}`, { method: 'PUT', pin: '9999', body: { mode: 'bad' } });
        const again = await s.call('/api/admin/production?statuses=nowe,w_realizacji', { pin: '9999' });
        const truskawka = again.data.flavors.find((f) => f.name === 'Sorbet truskawkowy');
        assert.strictEqual(truskawka.ready, true);
        assert.deepStrictEqual(truskawka.reasons, ['zła pogoda']);
    } finally { s.close(); }
});
