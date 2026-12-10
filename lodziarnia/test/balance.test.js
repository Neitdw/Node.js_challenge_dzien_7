const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Calc = require('../public/js/calc.js');
const Balance = require('../public/js/balance.js');
const { JsonDb } = require('../lib/db');
const { createApp, migrateBalance } = require('../lib/app');
const { createWeather } = require('../lib/weather');

const SEED_PATH = path.join(__dirname, '..', 'data', 'db.seed.json');
const seed = () => JSON.parse(fs.readFileSync(SEED_PATH, 'utf8'));

test('analiza: PAC wymagany rośnie przy niższej temperaturze, cukier = 100', () => {
    const d = seed();
    const by = Calc.indexById(d.ingredients);
    assert.strictEqual(Balance.pacTarget(-12, 'gelato'), 24);
    assert.strictEqual(Balance.pacTarget(-18, 'gelato'), 36);
    assert.strictEqual(Balance.pacTarget(-12, 'sorbet'), 28);
    // 800 g wody + 200 g cukru: słodycz i PAC = 20, sucha masa 20%
    const m = Balance.mixValues([{ ingredientId: 'i17', qty: 0.8 }, { ingredientId: 'i3', qty: 0.2 }], by);
    assert.strictEqual(Calc.round(m.sweet, 1), 20);
    assert.strictEqual(Calc.round(m.pac, 1), 20);
    assert.strictEqual(Calc.round(m.solids, 1), 20);
});

test('wszystkie receptury startowe są zbilansowane', () => {
    const d = seed();
    const by = Calc.indexById(d.ingredients);
    const starters = d.recipes.filter((r) => r.starter);
    assert.ok(starters.length >= 10);
    const types = new Set(starters.map((r) => r.type));
    ['gelato', 'crema', 'sorbet', 'vegan'].forEach((t) => assert.ok(types.has(t), t));
    starters.forEach((r) => {
        const a = Balance.analyze(r, by);
        assert.strictEqual(a.plasticity.status, 'ok', `${r.name}: plastyczność`);
        a.metrics.forEach((m) => assert.notStrictEqual(m.status, 'bad', `${r.name}: ${m.label} ${m.value}`));
    });
});

test('auto-dobór: trzyma masę wsadu i zablokowane surowce, poprawia wynik', () => {
    const d = seed();
    const by = Calc.indexById(d.ingredients);
    const recipe = {
        type: 'gelato',
        servingTemp: -13,
        items: [
            { ingredientId: 'i1', qty: 0.7, locked: false },
            { ingredientId: 'i2', qty: 0.05, locked: false },
            { ingredientId: 'i3', qty: 0.2, locked: false },
            { ingredientId: 'i4', qty: 0.01, locked: false },
            { ingredientId: 'i5', qty: 0.01, locked: false },
            { ingredientId: 'i7', qty: 0.08, locked: true },
            { ingredientId: 'i16', qty: 0.004, locked: true },
        ],
    };
    const before = Balance.analyze(recipe, by);
    assert.ok(before.metrics.some((m) => m.status !== 'ok'));
    const res = Balance.autoBalance(recipe, by);
    assert.ok(res.changed);
    const total = (items) => items.reduce((s, it) => s + it.qty, 0);
    assert.ok(Math.abs(total(res.items) - total(recipe.items)) < 0.001);
    assert.strictEqual(res.items[5].qty, 0.08);
    assert.strictEqual(res.items[6].qty, 0.004);
    const after = Balance.analyze({ ...recipe, items: res.items }, by);
    assert.strictEqual(after.plasticity.status, 'ok');
    assert.ok(after.score < before.score);
    assert.match(Balance.autoBalance({ items: [{ ingredientId: 'i1', qty: 1 }] }, by).reason, /Odblokuj/);
});

test('kalkulator „ile tracisz”', () => {
    const r = Balance.baseLoss({ kgPerDay: 100, days: 50, basePrice: 70, doseG: 100, ownPrice: 15 });
    assert.strictEqual(r.kgMix, 5000);
    assert.strictEqual(r.powderKg, 500);
    assert.strictEqual(r.loss, 27500);
    assert.strictEqual(r.perDay, 550);
    assert.strictEqual(r.perKg, 5.5);
});

test('migracja starej bazy: skład surowców, nowe surowce i receptury, bez ruszania zmian lodziarni', () => {
    const d = seed();
    // Stan bazy z poprzedniej wersji: bez składu, receptur startowych i nowych surowców
    const old = {
        settings: d.settings,
        products: d.products,
        orders: [{ id: 'o1' }],
        ingredients: d.ingredients.filter((i) => Number(i.id.slice(1)) <= 17).map(({ kind, comp, ...rest }) => rest),
        recipes: d.recipes.filter((r) => !r.starter).map(({ type, servingTemp, portionG, ...rest }) => ({ ...rest, items: rest.items.map(({ locked, ...it }) => it) })),
    };
    old.ingredients[2].price = 3.99; // zmiana ceny przez lodziarnię
    old.ingredients.push({ id: 'i18', name: 'Własny surowiec', price: 1, allergens: [], nutrition: {} }); // zajęte id
    assert.strictEqual(migrateBalance(old), true);
    assert.strictEqual(migrateBalance(old), false, 'tylko raz');
    assert.strictEqual(old.ingredients[2].price, 3.99);
    assert.strictEqual(old.ingredients.find((i) => i.id === 'i18').name, 'Własny surowiec');
    const inulina = old.ingredients.find((i) => i.name === 'Inulina z cykorii');
    assert.ok(inulina && inulina.id !== 'i18');
    assert.strictEqual(old.ingredients.find((i) => i.id === 'i1').kind, 'mleko');
    const vegan = old.recipes.find((r) => r.id === 'rs8');
    assert.ok(vegan.items.every((it) => old.ingredients.some((i) => i.id === it.ingredientId)));
    assert.strictEqual(old.recipes.find((r) => r.id === 'r3').type, 'crema');
    assert.strictEqual(old.orders.length, 1);
    const by = Calc.indexById(old.ingredients);
    Balance.analyze(vegan, by); // nie rzuca błędem
});

test('API: zapis receptury z rodzajem, temperaturą i blokadami; surowiec ze składem', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lodziarnia-'));
    const db = new JsonDb(path.join(dir, 'db.json'), SEED_PATH);
    const server = createApp(db, { adminPin: '9999', weather: createWeather({ fetchFn: async () => { throw new Error('x'); } }) }).listen(0);
    const base = `http://127.0.0.1:${server.address().port}`;
    const call = async (url, method = 'GET', body) => {
        const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', 'x-admin-pin': '9999' }, body: body && JSON.stringify(body) });
        return { status: res.status, data: await res.json() };
    };
    try {
        const list = await call('/api/admin/recipes');
        assert.ok(list.data.some((r) => r.id === 'rs1' && r.type === 'gelato'));
        const saved = await call('/api/admin/recipes', 'POST', {
            name: 'Test', type: 'sorbet', servingTemp: -14, portionG: 100,
            items: [{ ingredientId: 'i17', qty: 0.6, locked: false }, { ingredientId: 'i12', qty: 0.4, locked: true }],
        });
        assert.strictEqual(saved.status, 201);
        assert.strictEqual(saved.data.type, 'sorbet');
        assert.strictEqual(saved.data.servingTemp, -14);
        assert.strictEqual(saved.data.items[1].locked, true);
        const bad = await call('/api/admin/recipes', 'POST', { name: 'X', type: 'zly', servingTemp: 40, items: [{ ingredientId: 'i1', qty: 1 }] });
        assert.strictEqual(bad.data.type, 'gelato');
        assert.strictEqual(bad.data.servingTemp, -12);
        const ing = await call('/api/admin/ingredients', 'POST', { name: 'Erytrytol', price: 20, kind: 'cukier', comp: { water: 0, pod: 70, pac: 280 } });
        assert.strictEqual(ing.data.kind, 'cukier');
        assert.strictEqual(ing.data.comp.pac, 280);
    } finally {
        server.close();
    }
});
