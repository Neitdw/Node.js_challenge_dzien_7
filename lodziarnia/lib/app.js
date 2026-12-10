const path = require('path');
const crypto = require('crypto');
const express = require('express');
const Calc = require('../public/js/calc.js');
const Balance = require('../public/js/balance.js');
const seed = require('../data/db.seed.json');
const { createWeather } = require('./weather');

const ALLERGEN_IDS = Calc.ALLERGENS.map((a) => a.id);
const STATUS_IDS = Calc.STATUSES.map((s) => s.id);

const str = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const num = (v) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : NaN;
};

class HttpError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

function normalizeData(data) {
    // Uzupełnij brakujące ustawienia (np. w bazie z poprzedniej wersji)
    data.settings.promo = Object.assign({}, Calc.PROMO_DEFAULTS, data.settings.promo);
    data.weatherOverrides = data.weatherOverrides || {};
    return migrateBalance(data);
}

/**
 * Jednorazowa migracja bazy z wersji bez bilansowania: dodaje skład surowców (comp, kind),
 * nowe surowce i receptury startowe. Nie rusza zamówień ani zmian wprowadzonych przez lodziarnię.
 * Zwraca true, gdy coś zmieniono (trzeba zapisać).
 */
function migrateBalance(data) {
    data.meta = data.meta || {};
    if (data.meta.balanceV1) return false;
    const seedById = Calc.indexById(seed.ingredients);
    const idMap = {};
    data.ingredients.forEach((i) => {
        const s = seedById[i.id];
        const same = s && s.name === i.name;
        if (!i.kind) i.kind = same ? s.kind : 'inne';
        if (!i.comp) i.comp = same ? Object.assign({}, s.comp) : { water: 0, msnf: 0, lactose: 0, pod: 0, pac: 0 };
    });
    const nextNum = () => 1 + Math.max(0, ...data.ingredients.map((x) => parseInt(String(x.id).slice(1), 10)).filter((n) => !Number.isNaN(n)));
    seed.ingredients.forEach((s) => {
        const byName = data.ingredients.find((i) => i.name.toLowerCase() === s.name.toLowerCase());
        if (byName) { idMap[s.id] = byName.id; return; }
        const id = data.ingredients.some((i) => i.id === s.id) ? `i${nextNum()}` : s.id;
        data.ingredients.push(Object.assign(JSON.parse(JSON.stringify(s)), { id }));
        idMap[s.id] = id;
    });
    const seedRecipes = Calc.indexById(seed.recipes);
    data.recipes.forEach((r) => {
        const s = seedRecipes[r.id];
        if (!r.type) r.type = s && s.name === r.name ? s.type : 'gelato';
        if (!r.servingTemp) r.servingTemp = -12;
        if (!r.portionG) r.portionG = 80;
        r.items.forEach((it) => {
            if (typeof it.locked !== 'boolean') {
                const ing = data.ingredients.find((i) => i.id === it.ingredientId);
                it.locked = !Balance.isAdjustable(ing);
            }
        });
    });
    seed.recipes.filter((r) => r.starter && !data.recipes.some((x) => x.id === r.id)).forEach((r) => {
        const copy = JSON.parse(JSON.stringify(r));
        copy.items.forEach((it) => { it.ingredientId = idMap[it.ingredientId] || it.ingredientId; });
        data.recipes.push(copy);
    });
    data.meta.balanceV1 = true;
    return true;
}

function createApp(db, { adminPin = '1234', weather = createWeather(), testMode = false, serveStatic = true } = {}) {
    const app = express();
    app.use(express.json({ limit: '200kb' }));
    if (serveStatic) app.use(express.static(path.join(__dirname, '..', 'public')));
    app.use('/api', (req, res, next) => {
        Promise.resolve(db.ready())
            .then(() => (normalizeData(db.data) ? db.save() : null))
            .then(() => next(), next);
    });

    const D = () => db.data;
    const maps = () => ({
        ingredientsById: Calc.indexById(D().ingredients),
        recipesById: Calc.indexById(D().recipes),
    });

    const pinOk = (given) => {
        const a = Buffer.from(String(given || ''));
        const b = Buffer.from(String(adminPin));
        return a.length === b.length && crypto.timingSafeEqual(a, b);
    };
    const requireAdmin = (req, res, next) => {
        if (pinOk(req.get('x-admin-pin'))) return next();
        return res.status(401).json({ error: 'Wymagany poprawny PIN panelu.' });
    };
    const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

    // ---------- Publiczne ----------

    app.get('/api/settings', (req, res) => res.json(Object.assign({}, D().settings, { testMode })));

    app.get('/api/catalog', (req, res) => {
        const { ingredientsById, recipesById } = maps();
        const catalog = D().products.filter((p) => p.active).map((p) => {
            const s = Calc.productStats(p, recipesById, ingredientsById);
            return {
                id: p.id,
                category: p.category,
                name: p.name,
                description: p.description,
                image: p.image,
                pricePerKg: p.category === 'lody' ? p.pricePerKg : null,
                allergens: s.allergens,
                nutrition: s.nutrition,
                composition: s.composition,
                variants: s.variants.map((v) => ({ id: v.id, label: v.label, kg: v.kg || 0, price: v.price })),
            };
        });
        res.json(catalog);
    });

    app.get('/api/promo', wrap(async (req, res) => {
        const p = D().settings.promo;
        const w = await weather.days(D());
        res.json({
            weatherDiscountPct: p.weatherDiscountPct,
            volumeDiscountPct: p.volumeDiscountPct,
            volumeThresholdKg: p.volumeThresholdKg,
            city: p.city,
            days: w.days.map((d) => ({ date: d.date, bad: d.bad, tmax: d.tmax, precip: d.precip })),
        });
    }));

    app.post('/api/orders', wrap(async (req, res) => {
        const order = await buildOrder(req.body || {}, D(), (date) => weather.isBadDay(D(), date));
        D().orders.push(order);
        await db.save();
        res.status(201).json({ id: order.id, number: order.number, subtotal: order.subtotal, discount: order.discount, total: order.total, pickupDate: order.pickupDate, badWeather: order.badWeather });
    }));

    app.post('/api/admin/login', (req, res) => {
        if (pinOk(req.body && req.body.pin)) return res.json({ ok: true });
        return res.status(401).json({ error: 'Niepoprawny PIN.' });
    });

    // ---------- Panel lodziarni ----------

    const admin = express.Router();
    admin.use(requireAdmin);

    // Zamówienia
    admin.get('/orders', (req, res) => {
        const list = D().orders.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        res.json(list);
    });
    admin.patch('/orders/:id', wrap(async (req, res) => {
        const order = findOr404(D().orders, req.params.id, 'Zamówienie');
        if (req.body.status !== undefined) {
            if (!STATUS_IDS.includes(req.body.status)) throw new HttpError(400, 'Nieznany status.');
            order.status = req.body.status;
        }
        if (req.body.internalNote !== undefined) order.internalNote = str(req.body.internalNote, 500);
        order.updatedAt = new Date().toISOString();
        await db.save();
        res.json(order);
    }));
    admin.delete('/orders/:id', wrap(async (req, res) => {
        removeOr404(D().orders, req.params.id, 'Zamówienie');
        await db.save();
        res.status(204).end();
    }));

    // Plan produkcji dla wybranych statusów
    admin.get('/production', wrap(async (req, res) => {
        const statuses = String(req.query.statuses || 'nowe,w_realizacji').split(',');
        const dates = Array.from(new Set(D().orders.filter((o) => statuses.includes(o.status)).map((o) => o.pickupDate)));
        const badDates = new Set();
        for (const d of dates) {
            // eslint-disable-next-line no-await-in-loop
            if (await weather.isBadDay(D(), d)) badDates.add(d);
        }
        res.json(productionPlan(D(), statuses, badDates));
    }));

    // Pogoda i rabaty
    admin.get('/weather', wrap(async (req, res) => {
        res.json(Object.assign({ promo: D().settings.promo }, await weather.days(D())));
    }));
    admin.put('/weather/:date', wrap(async (req, res) => {
        const date = req.params.date;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new HttpError(400, 'Niepoprawna data.');
        const mode = req.body && req.body.mode;
        if (mode === 'bad' || mode === 'good') D().weatherOverrides[date] = mode;
        else if (mode === 'auto') delete D().weatherOverrides[date];
        else throw new HttpError(400, 'Tryb: auto, bad lub good.');
        await db.save();
        res.json({ date, mode });
    }));
    admin.put('/promo', wrap(async (req, res) => {
        D().settings.promo = cleanPromo(req.body || {});
        await db.save();
        res.json(D().settings.promo);
    }));

    // Oferta (pełne dane z kosztami i marżą)
    admin.get('/products', (req, res) => {
        const { ingredientsById, recipesById } = maps();
        res.json(D().products.map((p) => Object.assign({}, p, { stats: Calc.productStats(p, recipesById, ingredientsById) })));
    });
    admin.post('/products', wrap(async (req, res) => {
        const p = cleanProduct(req.body, D());
        p.id = db.nextId('products', p.category === 'lody' ? 'p' : 'm');
        D().products.push(p);
        await db.save();
        res.status(201).json(p);
    }));
    admin.put('/products/:id', wrap(async (req, res) => {
        const idx = indexOr404(D().products, req.params.id, 'Produkt');
        const p = cleanProduct(req.body, D());
        p.id = req.params.id;
        D().products[idx] = p;
        await db.save();
        res.json(p);
    }));
    admin.delete('/products/:id', wrap(async (req, res) => {
        removeOr404(D().products, req.params.id, 'Produkt');
        await db.save();
        res.status(204).end();
    }));

    // Receptury
    admin.get('/recipes', (req, res) => {
        const { ingredientsById } = maps();
        res.json(D().recipes.map((r) => Object.assign({}, r, { stats: Calc.recipeStats(r, ingredientsById) })));
    });
    admin.post('/recipes', wrap(async (req, res) => {
        const r = cleanRecipe(req.body, D());
        r.id = db.nextId('recipes', 'r');
        D().recipes.push(r);
        await db.save();
        res.status(201).json(r);
    }));
    admin.put('/recipes/:id', wrap(async (req, res) => {
        const idx = indexOr404(D().recipes, req.params.id, 'Receptura');
        const r = cleanRecipe(req.body, D());
        r.id = req.params.id;
        D().recipes[idx] = r;
        await db.save();
        res.json(r);
    }));
    admin.delete('/recipes/:id', wrap(async (req, res) => {
        const used = D().products.find((p) => p.recipeId === req.params.id);
        if (used) throw new HttpError(409, `Receptura jest używana w produkcie „${used.name}”.`);
        removeOr404(D().recipes, req.params.id, 'Receptura');
        await db.save();
        res.status(204).end();
    }));

    // Surowce
    admin.get('/ingredients', (req, res) => res.json(D().ingredients));
    admin.post('/ingredients', wrap(async (req, res) => {
        const i = cleanIngredient(req.body);
        i.id = db.nextId('ingredients', 'i');
        D().ingredients.push(i);
        await db.save();
        res.status(201).json(i);
    }));
    admin.put('/ingredients/:id', wrap(async (req, res) => {
        const idx = indexOr404(D().ingredients, req.params.id, 'Surowiec');
        const i = cleanIngredient(req.body);
        i.id = req.params.id;
        D().ingredients[idx] = i;
        await db.save();
        res.json(i);
    }));
    admin.delete('/ingredients/:id', wrap(async (req, res) => {
        const used = D().recipes.find((r) => r.items.some((it) => it.ingredientId === req.params.id));
        if (used) throw new HttpError(409, `Surowiec jest używany w recepturze „${used.name}”.`);
        removeOr404(D().ingredients, req.params.id, 'Surowiec');
        await db.save();
        res.status(204).end();
    }));

    app.use('/api/admin', admin);

    app.use('/api', (req, res) => res.status(404).json({ error: 'Nie znaleziono.' }));

    // eslint-disable-next-line no-unused-vars
    app.use((err, req, res, next) => {
        if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
        if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Niepoprawny JSON.' });
        console.error(err);
        return res.status(500).json({ error: 'Błąd serwera.' });
    });

    return app;
}

// ---------- Pomocnicze ----------

function indexOr404(list, id, what) {
    const idx = list.findIndex((x) => x.id === id);
    if (idx === -1) throw new HttpError(404, `${what} nie istnieje.`);
    return idx;
}
function findOr404(list, id, what) {
    return list[indexOr404(list, id, what)];
}
function removeOr404(list, id, what) {
    list.splice(indexOr404(list, id, what), 1);
}

function localDate(offsetDays = 0) {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Buduje zamówienie z danych klienta. Ceny zawsze liczone po stronie serwera. */
async function buildOrder(body, data, isBadDay = async () => false) {
    const c = body.customer || {};
    const customer = {
        name: str(c.name, 120),
        phone: str(c.phone, 30),
        email: str(c.email, 120),
        company: str(c.company, 120),
        nip: str(c.nip, 20),
    };
    if (customer.name.length < 2) throw new HttpError(400, 'Podaj imię i nazwisko lub nazwę firmy.');
    if (!/^[+0-9 ()-]{9,20}$/.test(customer.phone)) throw new HttpError(400, 'Podaj poprawny numer telefonu.');
    if (customer.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email)) throw new HttpError(400, 'Niepoprawny adres e-mail.');

    const d = body.delivery || {};
    const delivery = { method: d.method === 'dostawa' ? 'dostawa' : 'odbior', address: str(d.address, 200) };
    if (delivery.method === 'dostawa' && delivery.address.length < 5) throw new HttpError(400, 'Podaj adres dostawy.');

    const pickupDate = str(body.pickupDate, 10);
    const minDate = localDate(Number(data.settings.minLeadDays) || 0);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(pickupDate) || Number.isNaN(Date.parse(pickupDate))) {
        throw new HttpError(400, 'Podaj datę odbioru.');
    }
    if (pickupDate < minDate) throw new HttpError(400, `Najwcześniejszy termin realizacji to ${minDate}.`);

    if (!Array.isArray(body.items) || body.items.length === 0) throw new HttpError(400, 'Koszyk jest pusty.');
    if (body.items.length > 50) throw new HttpError(400, 'Zbyt wiele pozycji w zamówieniu.');

    const productsById = Calc.indexById(data.products);
    const items = body.items.map((it) => {
        const p = productsById[it && it.productId];
        if (!p || !p.active) throw new HttpError(400, 'Produkt jest niedostępny.');
        const v = (p.variants || []).find((x) => x.id === it.variantId);
        if (!v) throw new HttpError(400, `Wybierz opakowanie dla „${p.name}”.`);
        const qty = num(it.qty);
        if (!Number.isInteger(qty) || qty < 1 || qty > 100) throw new HttpError(400, 'Ilość musi być liczbą od 1 do 100.');
        const unitPrice = Calc.variantPrice(p, v);
        return {
            productId: p.id,
            name: p.name,
            variantId: v.id,
            variantLabel: v.label,
            kg: p.category === 'lody' ? Number(v.kg) : 0,
            qty,
            unitPrice,
            note: str(it.note, 200),
        };
    });

    const badWeather = await isBadDay(pickupDate);
    const priced = Calc.applyDiscounts(items, { promo: data.settings.promo, badWeather });

    const year = new Date().getFullYear();
    const sameYear = data.orders.filter((o) => String(o.number).includes(`/${year}/`)).length;
    const id = 'o' + (Date.now().toString(36) + crypto.randomBytes(3).toString('hex'));

    return {
        id,
        number: `ZAM/${year}/${String(sameYear + 1).padStart(4, '0')}`,
        createdAt: new Date().toISOString(),
        status: 'nowe',
        customer,
        delivery,
        pickupDate,
        notes: str(body.notes, 1000),
        badWeather,
        items: priced.lines.map((l) => ({
            productId: l.productId, name: l.name, variantId: l.variantId, variantLabel: l.variantLabel, kg: l.kg,
            qty: l.qty, unitPrice: l.unitPrice, total: l.total,
            discountPct: l.discountPct, discountReason: l.discountReason, discount: l.discount, note: l.note,
        })),
        subtotal: priced.subtotal,
        discount: priced.discount,
        total: priced.total,
    };
}

/** Ile kg każdego smaku i ile surowców potrzeba na zamówienia o podanych statusach. */
function productionPlan(data, statuses, badDates = new Set()) {
    const threshold = Number((data.settings.promo || {}).volumeThresholdKg) || 0;
    const ingredientsById = Calc.indexById(data.ingredients);
    const recipesById = Calc.indexById(data.recipes);
    const productsById = Calc.indexById(data.products);
    const orders = data.orders.filter((o) => statuses.includes(o.status));

    const flavors = {};
    const materials = {};
    orders.forEach((o) => o.items.forEach((it) => {
        const p = productsById[it.productId];
        if (it.kg > 0) {
            const f = flavors[it.productId] || (flavors[it.productId] = {
                productId: it.productId, name: it.name, recipeId: p ? p.recipeId : null, kg: 0, orders: new Set(), badKg: 0,
            });
            f.kg += it.kg * it.qty;
            if (badDates.has(o.pickupDate)) f.badKg += it.kg * it.qty;
            f.orders.add(o.number);
        } else {
            const key = `${it.productId}|${it.variantId}`;
            const m = materials[key] || (materials[key] = { name: it.name, variantLabel: it.variantLabel, qty: 0 });
            m.qty += it.qty;
        }
    }));

    const needs = {};
    const flavorList = Object.values(flavors).map((f) => {
        const recipe = recipesById[f.recipeId];
        let cost = 0;
        if (recipe) {
            Calc.scaleRecipe(recipe, f.kg, ingredientsById).forEach((s) => {
                const n = needs[s.ingredientId] || (needs[s.ingredientId] = { name: s.name, qty: 0, cost: 0 });
                const c = s.qty * (Number(ingredientsById[s.ingredientId].price) || 0);
                n.qty += s.qty;
                n.cost += c;
                cost += c;
            });
        }
        const reasons = [];
        if (threshold > 0 && f.kg >= threshold) reasons.push(`min. ${threshold} kg`);
        if (f.badKg > 0) reasons.push('zła pogoda');
        return {
            productId: f.productId,
            name: f.name,
            kg: Calc.round(f.kg, 2),
            cost: Calc.round(cost),
            orders: Array.from(f.orders),
            ready: threshold <= 0 || reasons.length > 0,
            reasons,
            missingKg: threshold > 0 ? Calc.round(Math.max(0, threshold - f.kg), 2) : 0,
        };
    }).sort((a, b) => b.kg - a.kg);

    return {
        statuses,
        thresholdKg: threshold,
        ordersCount: orders.length,
        flavors: flavorList,
        ingredients: Object.values(needs)
            .map((n) => ({ name: n.name, qty: Calc.round(n.qty, 3), cost: Calc.round(n.cost) }))
            .sort((a, b) => b.qty - a.qty),
        materials: Object.values(materials).sort((a, b) => a.name.localeCompare(b.name, 'pl')),
        totalKg: Calc.round(flavorList.reduce((s, f) => s + f.kg, 0), 2),
        totalCost: Calc.round(flavorList.reduce((s, f) => s + f.cost, 0)),
    };
}

function cleanPromo(b) {
    const n = (v, min, max, def) => {
        const x = num(v);
        return Number.isFinite(x) && x >= min && x <= max ? x : def;
    };
    const d = Calc.PROMO_DEFAULTS;
    if ([b.weatherDiscountPct, b.volumeDiscountPct].some((v) => !(num(v) >= 0 && num(v) <= 90))) {
        throw new HttpError(400, 'Rabat musi być liczbą od 0 do 90%.');
    }
    return {
        weatherDiscountPct: num(b.weatherDiscountPct),
        volumeDiscountPct: num(b.volumeDiscountPct),
        volumeThresholdKg: n(b.volumeThresholdKg, 0, 1000, d.volumeThresholdKg),
        coldTempC: n(b.coldTempC, -30, 40, d.coldTempC),
        rainMm: n(b.rainMm, 0, 200, d.rainMm),
        city: str(b.city, 60) || d.city,
        lat: n(b.lat, -90, 90, d.lat),
        lon: n(b.lon, -180, 180, d.lon),
    };
}

function cleanAllergens(list) {
    return Array.isArray(list) ? Array.from(new Set(list.filter((a) => ALLERGEN_IDS.includes(a)))) : [];
}

function cleanIngredient(b = {}) {
    const name = str(b.name, 120);
    const price = num(b.price);
    if (!name) throw new HttpError(400, 'Podaj nazwę surowca.');
    if (!(price >= 0)) throw new HttpError(400, 'Cena musi być liczbą ≥ 0.');
    const n = b.nutrition || {};
    const nutrition = {};
    ['kcal', 'fat', 'carbs', 'sugar', 'protein'].forEach((k) => {
        const v = num(n[k]);
        nutrition[k] = v >= 0 ? v : 0;
    });
    const c = b.comp || {};
    const comp = {};
    [['water', 0, 100], ['msnf', 0, 100], ['lactose', 0, 100], ['pod', 0, 400], ['pac', 0, 1000]].forEach(([k, min, max]) => {
        const v = num(c[k]);
        comp[k] = v >= min && v <= max ? v : 0;
    });
    const kind = Balance.KINDS.some((k) => k.id === b.kind) ? b.kind : 'inne';
    return { id: '', name, price, allergens: cleanAllergens(b.allergens), nutrition, kind, comp };
}

function cleanRecipe(b = {}, data) {
    const name = str(b.name, 120);
    if (!name) throw new HttpError(400, 'Podaj nazwę receptury.');
    const ids = new Set(data.ingredients.map((i) => i.id));
    const items = (Array.isArray(b.items) ? b.items : [])
        .map((it) => ({ ingredientId: String(it.ingredientId), qty: num(it.qty), locked: it.locked === true }))
        .filter((it) => ids.has(it.ingredientId) && it.qty > 0);
    if (!items.length) throw new HttpError(400, 'Dodaj co najmniej jeden surowiec z ilością > 0.');
    const type = Balance.TYPES[b.type] ? b.type : 'gelato';
    const temp = num(b.servingTemp);
    const portion = num(b.portionG);
    return {
        id: '',
        name,
        notes: str(b.notes, 1000),
        type,
        servingTemp: temp >= -25 && temp <= -5 ? temp : Balance.TYPES[type].temp,
        portionG: portion >= 10 && portion <= 1000 ? portion : 80,
        items,
    };
}

function cleanProduct(b = {}, data) {
    const category = b.category === 'lody' ? 'lody' : 'materialy';
    const name = str(b.name, 120);
    if (!name) throw new HttpError(400, 'Podaj nazwę produktu.');
    const p = {
        id: '',
        category,
        name,
        description: str(b.description, 400),
        image: /^img\/[a-z0-9-]+\.svg$/.test(b.image) ? b.image : 'img/placeholder.svg',
        active: b.active !== false,
        variants: [],
    };
    const variants = Array.isArray(b.variants) ? b.variants : [];
    if (category === 'lody') {
        if (!data.recipes.some((r) => r.id === b.recipeId)) throw new HttpError(400, 'Wybierz recepturę.');
        const ppk = num(b.pricePerKg);
        if (!(ppk >= 0)) throw new HttpError(400, 'Cena za kg musi być liczbą ≥ 0.');
        p.recipeId = b.recipeId;
        p.pricePerKg = ppk;
        p.variants = variants.map((v, i) => ({ id: str(v.id, 20) || `v${i + 1}`, label: str(v.label, 60), kg: num(v.kg) }))
            .filter((v) => v.label && v.kg > 0);
    } else {
        p.allergens = cleanAllergens(b.allergens);
        p.variants = variants.map((v, i) => ({
            id: str(v.id, 20) || `v${i + 1}`, label: str(v.label, 60), price: num(v.price), cost: num(v.cost) || 0,
        })).filter((v) => v.label && v.price >= 0);
    }
    if (!p.variants.length) throw new HttpError(400, 'Dodaj co najmniej jedno opakowanie.');
    return p;
}

module.exports = { createApp, buildOrder, productionPlan, migrateBalance, HttpError };
