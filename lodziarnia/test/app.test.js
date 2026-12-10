const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Calc = require('../public/js/calc.js');
const { JsonDb } = require('../lib/db');
const { createApp } = require('../lib/app');

const SEED = path.join(__dirname, '..', 'data', 'db.seed.json');

function startServer() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lodziarnia-'));
    const db = new JsonDb(path.join(dir, 'db.json'), SEED);
    const server = createApp(db, { adminPin: '9999' }).listen(0);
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
        assert.strictEqual(ok.data.total, 95 * 2.5 * 2 + 199);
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
