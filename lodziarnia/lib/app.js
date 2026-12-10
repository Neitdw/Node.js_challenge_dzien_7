const path = require('path');
const crypto = require('crypto');
const express = require('express');
const Calc = require('../public/js/calc.js');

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

function createApp(db, { adminPin = '1234' } = {}) {
    const app = express();
    app.use(express.json({ limit: '200kb' }));
    app.use(express.static(path.join(__dirname, '..', 'public')));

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

    app.get('/api/settings', (req, res) => res.json(D().settings));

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

    app.post('/api/orders', wrap(async (req, res) => {
        const order = buildOrder(req.body || {}, D());
        D().orders.push(order);
        await db.save();
        res.status(201).json({ id: order.id, number: order.number, total: order.total, pickupDate: order.pickupDate });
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
    admin.get('/production', (req, res) => {
        const statuses = String(req.query.statuses || 'nowe,w_realizacji').split(',');
        res.json(productionPlan(D(), statuses));
    });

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
function buildOrder(body, data) {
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
            total: Calc.round(unitPrice * qty),
            note: str(it.note, 200),
        };
    });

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
        items,
        total: Calc.round(items.reduce((s, i) => s + i.total, 0)),
    };
}

/** Ile kg każdego smaku i ile surowców potrzeba na zamówienia o podanych statusach. */
function productionPlan(data, statuses) {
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
                productId: it.productId, name: it.name, recipeId: p ? p.recipeId : null, kg: 0, orders: new Set(),
            });
            f.kg += it.kg * it.qty;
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
        return { productId: f.productId, name: f.name, kg: Calc.round(f.kg, 2), cost: Calc.round(cost), orders: Array.from(f.orders) };
    }).sort((a, b) => b.kg - a.kg);

    return {
        statuses,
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
    return { id: '', name, price, allergens: cleanAllergens(b.allergens), nutrition };
}

function cleanRecipe(b = {}, data) {
    const name = str(b.name, 120);
    if (!name) throw new HttpError(400, 'Podaj nazwę receptury.');
    const ids = new Set(data.ingredients.map((i) => i.id));
    const items = (Array.isArray(b.items) ? b.items : [])
        .map((it) => ({ ingredientId: String(it.ingredientId), qty: num(it.qty) }))
        .filter((it) => ids.has(it.ingredientId) && it.qty > 0);
    if (!items.length) throw new HttpError(400, 'Dodaj co najmniej jeden surowiec z ilością > 0.');
    return { id: '', name, notes: str(b.notes, 1000), items };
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

module.exports = { createApp, buildOrder, productionPlan, HttpError };
