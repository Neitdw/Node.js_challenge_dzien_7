/*
 * Bilansowanie receptur lodów (serwer + przeglądarka).
 *
 * Każdy surowiec ma skład na 100 g (comp): woda, beztłuszczowa sucha masa mleka (msnf), laktoza,
 * POD (siła słodzenia, cukier = 100) i PAC (siła obniżania temperatury zamarzania, cukier = 100).
 * Tłuszcz, cukry i białko bierzemy z wartości odżywczych surowca.
 *
 * Wartości mieszanki liczymy jako średnią ważoną. PAC wymagany dla temperatury podawania ≈ 2 × |T|
 * (np. −13°C → 26): wyższy PAC = lody bardziej miękkie, niższy = twardsze.
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.Balance = factory();
    }
})(typeof self !== 'undefined' ? self : this, function () {
    // Rodzaj surowca – decyduje, czy „dobierz proporcje” może zmieniać jego ilość
    const KINDS = [
        { id: 'mleko', label: 'Nabiał', adjustable: true },
        { id: 'cukier', label: 'Cukry i słodziki', adjustable: true },
        { id: 'roslinne', label: 'Baza roślinna', adjustable: true },
        { id: 'woda', label: 'Woda', adjustable: true },
        { id: 'owoc', label: 'Owoce', adjustable: false },
        { id: 'smak', label: 'Smak (pasty, czekolada…)', adjustable: false },
        { id: 'jaja', label: 'Jaja', adjustable: false },
        { id: 'stabilizator', label: 'Stabilizator / błonnik', adjustable: false },
        { id: 'inne', label: 'Inne', adjustable: false },
    ];

    // Zakresy docelowe [min, max] w % masy mieszanki (słodycz = POD)
    const TYPES = {
        gelato: {
            label: 'Gelato mleczne',
            temp: -12,
            ranges: { sweet: [16, 19], fat: [6, 10], protein: [3, 5], lactose: [4, 6.5], msnf: [8, 11], solids: [34, 40] },
        },
        crema: {
            label: 'Lody z jajkiem (crema)',
            temp: -12,
            ranges: { sweet: [16, 19], fat: [7, 12], protein: [3.5, 5.5], lactose: [3.5, 6], msnf: [7, 10], solids: [36, 42] },
        },
        sorbet: {
            label: 'Sorbet owocowy',
            temp: -12,
            pacOffset: 4, // sorbety podaje się nieco bardziej miękkie
            ranges: { sweet: [22, 28], fat: [0, 2], protein: [0, 1.5], lactose: [0, 0.5], fruit: [20, 70], solids: [28, 34] },
        },
        vegan: {
            label: 'Wegańskie (roślinne)',
            temp: -12,
            ranges: { sweet: [17, 21], fat: [4, 10], protein: [1, 4], lactose: [0, 0.5], solids: [30, 38] },
        },
    };

    const TEMPS = [
        { value: -11, label: '−11°C (witryna, miękkie)' },
        { value: -12, label: '−12°C (witryna)' },
        { value: -13, label: '−13°C (witryna)' },
        { value: -14, label: '−14°C (witryna, twardsze)' },
        { value: -16, label: '−16°C (zamrażarka sklepowa)' },
        { value: -18, label: '−18°C (kubki na wynos / zamrażarka)' },
    ];

    const METRICS = [
        { id: 'sweet', label: 'Słodycz', unit: '' },
        { id: 'lactose', label: 'Laktoza', unit: '%' },
        { id: 'fat', label: 'Tłuszcze', unit: '%' },
        { id: 'protein', label: 'Białka', unit: '%' },
        { id: 'msnf', label: 'Sucha masa mleka', unit: '%' },
        { id: 'fruit', label: 'Owoce', unit: '%' },
        { id: 'solids', label: 'Ciała stałe', unit: '%' },
    ];

    const round = (n, d = 1) => {
        const f = Math.pow(10, d);
        return Math.round((Number(n) + Number.EPSILON) * f) / f;
    };
    const kindOf = (id) => KINDS.find((k) => k.id === id) || KINDS[KINDS.length - 1];
    const typeOf = (id) => TYPES[id] || TYPES.gelato;
    const pacTarget = (temp, type) => round(Math.abs(Number(temp) || -12) * 2 + ((TYPES[type] && TYPES[type].pacOffset) || 0), 0);
    const isAdjustable = (ing) => !!ing && kindOf(ing.kind).adjustable;

    /** Wartości mieszanki. items: [{ ingredientId, qty }] (dowolna jednostka masy). */
    function mixValues(items, ingredientsById) {
        const v = { total: 0, water: 0, fat: 0, sugar: 0, protein: 0, lactose: 0, msnf: 0, sweet: 0, pac: 0, fruit: 0, stabilizer: 0 };
        (items || []).forEach((it) => {
            const ing = ingredientsById[it.ingredientId];
            const q = Number(it.qty) || 0;
            if (!ing || q <= 0) return;
            const c = ing.comp || {};
            const n = ing.nutrition || {};
            v.total += q;
            v.water += q * (Number(c.water) || 0);
            v.fat += q * (Number(n.fat) || 0);
            v.sugar += q * (Number(n.sugar) || 0);
            v.protein += q * (Number(n.protein) || 0);
            v.lactose += q * (Number(c.lactose) || 0);
            v.msnf += q * (Number(c.msnf) || 0);
            v.sweet += q * (Number(c.pod) || 0);
            v.pac += q * (Number(c.pac) || 0);
            if (ing.kind === 'owoc') v.fruit += q * 100;
            if (ing.kind === 'stabilizator') v.stabilizer += q * 100;
        });
        const out = { total: v.total };
        ['water', 'fat', 'sugar', 'protein', 'lactose', 'msnf', 'sweet', 'pac', 'fruit', 'stabilizer'].forEach((k) => {
            out[k] = v.total > 0 ? v[k] / v.total : 0;
        });
        out.solids = v.total > 0 ? 100 - out.water : 0;
        return out;
    }

    /** Ocena odchylenia (0 = idealnie). */
    function penalty(mix, type, temp) {
        const t = typeOf(type);
        let p = Math.pow((mix.pac - pacTarget(temp, type)) / 1.5, 2) * 3;
        Object.keys(t.ranges).forEach((k) => {
            const [lo, hi] = t.ranges[k];
            const span = Math.max(hi - lo, 0.5);
            const val = mix[k];
            if (val < lo) p += Math.pow((lo - val) / span, 2) * 40;
            else if (val > hi) p += Math.pow((val - hi) / span, 2) * 40;
            p += Math.pow((val - (lo + hi) / 2) / span, 2) * 0.5;
        });
        return p;
    }

    function status(val, lo, hi) {
        if (val >= lo && val <= hi) return 'ok';
        const span = Math.max(hi - lo, 0.5);
        const d = val < lo ? lo - val : val - hi;
        return d <= span * 0.25 ? 'near' : 'bad';
    }

    /** Pełna analiza receptury: wskaźniki, plastyczność, podpowiedzi. */
    function analyze(recipe, ingredientsById) {
        const type = TYPES[recipe.type] ? recipe.type : 'gelato';
        const temp = Number(recipe.servingTemp) || TYPES[type].temp;
        const t = TYPES[type];
        const mix = mixValues(recipe.items, ingredientsById);
        const target = pacTarget(temp, type);
        const softness = round(mix.pac - target, 1); // < 0 twarde, > 0 miękkie
        const metrics = METRICS.filter((m) => t.ranges[m.id]).map((m) => {
            const [lo, hi] = t.ranges[m.id];
            return { id: m.id, label: m.label, unit: m.unit, value: round(mix[m.id], 1), min: lo, max: hi, status: status(mix[m.id], lo, hi) };
        });
        const plasticity = {
            pac: round(mix.pac, 1),
            target,
            softness,
            status: Math.abs(softness) <= 2 ? 'ok' : Math.abs(softness) <= 4 ? 'near' : 'bad',
            label: Math.abs(softness) <= 2 ? 'w sam raz' : softness < 0 ? 'za twarde' : 'za miękkie',
        };
        return { type, temp, mix, metrics, plasticity, hints: hints(recipe, mix, type, temp, ingredientsById), score: round(penalty(mix, type, temp), 2) };
    }

    function hints(recipe, mix, type, temp, byId) {
        const t = TYPES[type];
        const out = [];
        const has = (pred) => (recipe.items || []).some((it) => byId[it.ingredientId] && (Number(it.qty) || 0) > 0 && pred(byId[it.ingredientId]));
        const hasDextrose = has((i) => /dekstroz/i.test(i.name));
        const r = (k) => t.ranges[k];
        const soft = mix.pac - pacTarget(temp, type);
        if (!mix.total) return ['Dodaj surowce, aby zobaczyć ocenę receptury.'];
        if (soft < -2) {
            out.push(`Za twarde w ${temp}°C. Zamień część cukru na dekstrozę${hasDextrose ? '' : ' (dodaj ją do receptury)'} albo podawaj w wyższej temperaturze.`);
        } else if (soft > 2) {
            out.push(`Za miękkie w ${temp}°C – będą się topić. Zamień część dekstrozy na cukier lub syrop glukozowy w proszku.`);
        }
        if (mix.sweet > r('sweet')[1]) out.push('Za słodkie. Zmniejsz cukier – twardość wyrównaj dekstrozą albo zwiększ suchą masę inuliną lub syropem glukozowym.');
        if (mix.sweet < r('sweet')[0]) out.push('Mało słodkie. Dodaj cukru (to poprawi też miękkość).');
        if (r('fat') && mix.fat < r('fat')[0]) out.push(type === 'vegan' ? 'Mało tłuszczu – dodaj mleczka kokosowego lub pasty orzechowej.' : 'Mało tłuszczu – lody będą wodniste. Zamień część mleka na śmietankę.');
        if (r('fat') && mix.fat > r('fat')[1]) out.push(type === 'sorbet' ? 'Sorbet nie powinien mieć tłuszczu – sprawdź składniki.' : 'Za dużo tłuszczu – lody będą ciężkie i maślane. Zamień część śmietanki na mleko.');
        if (r('msnf') && mix.msnf > r('msnf')[1]) out.push('Za dużo suchej masy mleka – ryzyko „piaszczystych” lodów. Zmniejsz mleko w proszku.');
        if (r('msnf') && mix.msnf < r('msnf')[0]) out.push('Mało suchej masy mleka – dodaj mleka w proszku (lepsza struktura i kremowość).');
        if (r('lactose') && mix.lactose > r('lactose')[1]) out.push(type === 'vegan' || type === 'sorbet' ? 'Receptura zawiera laktozę – sprawdź, czy nie ma w niej nabiału.' : 'Za dużo laktozy – może krystalizować (piasek w ustach).');
        if (mix.solids < r('solids')[0]) out.push('Za mało suchej masy – lody będą lodowate (kryształki). Dodaj mleka w proszku, inuliny albo dekstrozy.');
        if (mix.solids > r('solids')[1]) out.push('Za dużo suchej masy – lody będą gęste i ciężkie. Dodaj płynu (mleka, wody lub soku).');
        if (r('fruit') && mix.fruit < r('fruit')[0]) out.push('Za mało owoców w sorbecie – smak będzie słaby. Dodaj owoców kosztem wody.');
        if (mix.stabilizer < 0.1) out.push('Brak stabilizatora – dodaj 0,1–0,5% (guma tara ok. 0,15%, mączka chleba świętojańskiego 0,3–0,5%).');
        else if (mix.stabilizer > 0.8) out.push('Za dużo stabilizatora – lody mogą być gumowate. Zalecane 0,1–0,5%.');
        if (!out.length) out.push('Receptura zbilansowana – wszystkie wskaźniki w normie.');
        return out;
    }

    /**
     * „Automatycznie dobierz proporcje”: zmienia tylko odblokowane pozycje, zachowuje masę wsadu
     * i ilości zablokowanych (np. owoce, pasty). Zwraca nowe items.
     */
    function autoBalance(recipe, ingredientsById) {
        const type = TYPES[recipe.type] ? recipe.type : 'gelato';
        const temp = Number(recipe.servingTemp) || TYPES[type].temp;
        const items = (recipe.items || []).map((it) => Object.assign({}, it, { qty: Math.max(0, Number(it.qty) || 0) }));
        const free = items.map((it, i) => (!it.locked && ingredientsById[it.ingredientId] ? i : -1)).filter((i) => i >= 0);
        const total = items.reduce((s, it) => s + it.qty, 0);
        if (free.length < 2 || total <= 0) return { items, changed: false, reason: 'Odblokuj co najmniej dwa surowce bazowe (np. mleko i cukier).' };

        const score = () => penalty(mixValues(items, ingredientsById), type, temp);
        let best = score();
        const start = best;
        let step = total * 0.05;
        const minStep = total * 0.0002;
        let guard = 0;
        while (step >= minStep && guard < 4000) {
            let improved = false;
            for (const a of free) {
                for (const b of free) {
                    if (a === b) continue;
                    const d = Math.min(step, items[b].qty);
                    if (d <= 0) continue;
                    items[a].qty += d;
                    items[b].qty -= d;
                    const s = score();
                    guard++;
                    if (s < best - 1e-9) { best = s; improved = true; } else { items[a].qty -= d; items[b].qty += d; }
                }
            }
            if (!improved) step /= 2;
        }
        items.forEach((it) => { it.qty = round(it.qty, 4); });
        return { items, changed: best < start - 1e-6, before: round(start, 2), after: round(best, 2) };
    }

    /**
     * Kalkulator „ile tracisz” na gotowej bazie:
     * baza dodawana w dawce doseG na 1 kg mieszanki, kupowana po basePrice zł/kg,
     * zastąpiona własnymi suchymi składnikami o koszcie ownPrice zł/kg.
     */
    function baseLoss({ kgPerDay, days, basePrice, doseG, ownPrice }) {
        const kgMix = (Number(kgPerDay) || 0) * (Number(days) || 0);
        const powderKg = kgMix * (Number(doseG) || 0) / 1000;
        const diff = (Number(basePrice) || 0) - (Number(ownPrice) || 0);
        const loss = powderKg * diff;
        return {
            kgMix: round(kgMix, 0),
            powderKg: round(powderKg, 1),
            loss: round(loss, 0),
            perKg: kgMix > 0 ? round(loss / kgMix, 2) : 0,
            perDay: (Number(days) || 0) > 0 ? round(loss / days, 0) : 0,
        };
    }

    return { KINDS, TYPES, TEMPS, METRICS, pacTarget, isAdjustable, kindOf, mixValues, analyze, autoBalance, baseLoss, round };
});
