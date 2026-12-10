/*
 * Wspólne obliczenia (serwer + przeglądarka):
 * koszty receptur, alergeny, wartości odżywcze, ceny wariantów i marże.
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.Calc = factory();
    }
})(typeof self !== 'undefined' ? self : this, function () {
    // 14 alergenów wg rozporządzenia UE 1169/2011
    const ALLERGENS = [
        { id: 'gluten', label: 'Gluten' },
        { id: 'skorupiaki', label: 'Skorupiaki' },
        { id: 'jaja', label: 'Jaja' },
        { id: 'ryby', label: 'Ryby' },
        { id: 'orzeszki', label: 'Orzeszki ziemne' },
        { id: 'soja', label: 'Soja' },
        { id: 'mleko', label: 'Mleko' },
        { id: 'orzechy', label: 'Orzechy' },
        { id: 'seler', label: 'Seler' },
        { id: 'gorczyca', label: 'Gorczyca' },
        { id: 'sezam', label: 'Sezam' },
        { id: 'siarczyny', label: 'Siarczyny' },
        { id: 'lubin', label: 'Łubin' },
        { id: 'mieczaki', label: 'Mięczaki' },
    ];

    const NUTRIENTS = [
        { id: 'kcal', label: 'Wartość energetyczna', unit: 'kcal' },
        { id: 'fat', label: 'Tłuszcz', unit: 'g' },
        { id: 'carbs', label: 'Węglowodany', unit: 'g' },
        { id: 'sugar', label: 'w tym cukry', unit: 'g' },
        { id: 'protein', label: 'Białko', unit: 'g' },
    ];

    const STATUSES = [
        { id: 'nowe', label: 'Nowe' },
        { id: 'w_realizacji', label: 'W realizacji' },
        { id: 'gotowe', label: 'Gotowe do odbioru' },
        { id: 'wydane', label: 'Wydane' },
        { id: 'anulowane', label: 'Anulowane' },
    ];

    const round = (n, d = 2) => {
        const f = Math.pow(10, d);
        return Math.round((Number(n) + Number.EPSILON) * f) / f;
    };

    const indexById = (list) => {
        const map = {};
        (list || []).forEach((x) => { map[x.id] = x; });
        return map;
    };

    const sortAllergens = (ids) => {
        const order = ALLERGENS.map((a) => a.id);
        return Array.from(new Set(ids)).sort((a, b) => order.indexOf(a) - order.indexOf(b));
    };

    /** Koszt, wydajność, alergeny, wartości odżywcze (na 100 g) i skład receptury. */
    function recipeStats(recipe, ingredientsById) {
        let yieldKg = 0;
        let cost = 0;
        const allergens = [];
        const nutrition = { kcal: 0, fat: 0, carbs: 0, sugar: 0, protein: 0 };
        const composition = [];

        (recipe.items || []).forEach((item) => {
            const ing = ingredientsById[item.ingredientId];
            const qty = Number(item.qty) || 0;
            if (!ing || qty <= 0) return;
            yieldKg += qty;
            cost += qty * (Number(ing.price) || 0);
            (ing.allergens || []).forEach((a) => allergens.push(a));
            const n = ing.nutrition || {};
            Object.keys(nutrition).forEach((k) => {
                nutrition[k] += qty * (Number(n[k]) || 0);
            });
            composition.push({ ingredientId: ing.id, name: ing.name, qty });
        });

        Object.keys(nutrition).forEach((k) => {
            nutrition[k] = yieldKg > 0 ? round(nutrition[k] / yieldKg, 1) : 0;
        });

        composition.sort((a, b) => b.qty - a.qty);
        composition.forEach((c) => { c.share = yieldKg > 0 ? round((c.qty / yieldKg) * 100, 1) : 0; });

        return {
            yieldKg: round(yieldKg, 3),
            cost: round(cost),
            costPerKg: yieldKg > 0 ? round(cost / yieldKg) : 0,
            allergens: sortAllergens(allergens),
            nutrition,
            composition,
        };
    }

    /** Przeskalowanie receptury do zadanej masy (kg). */
    function scaleRecipe(recipe, targetKg, ingredientsById) {
        const stats = recipeStats(recipe, ingredientsById);
        const factor = stats.yieldKg > 0 ? targetKg / stats.yieldKg : 0;
        return (recipe.items || [])
            .filter((i) => ingredientsById[i.ingredientId])
            .map((i) => ({
                ingredientId: i.ingredientId,
                name: ingredientsById[i.ingredientId].name,
                qty: round(i.qty * factor, 3),
            }));
    }

    /** Cena sprzedaży wariantu. Lody: cena za kg × masa; materiały: cena wariantu. */
    function variantPrice(product, variant) {
        if (product.category === 'lody') return round((Number(product.pricePerKg) || 0) * (Number(variant.kg) || 0));
        return round(Number(variant.price) || 0);
    }

    /** Pełne dane produktu: ceny, koszty, marże, alergeny, odżywcze. */
    function productStats(product, recipesById, ingredientsById) {
        const out = {
            allergens: sortAllergens(product.allergens || []),
            nutrition: null,
            composition: null,
            costPerKg: null,
            variants: [],
        };
        let recipeCostPerKg = null;
        if (product.category === 'lody' && recipesById[product.recipeId]) {
            const rs = recipeStats(recipesById[product.recipeId], ingredientsById);
            out.allergens = sortAllergens(out.allergens.concat(rs.allergens));
            out.nutrition = rs.nutrition;
            out.composition = rs.composition.map((c) => ({ name: c.name, share: c.share }));
            out.costPerKg = rs.costPerKg;
            recipeCostPerKg = rs.costPerKg;
        }
        out.variants = (product.variants || []).map((v) => {
            const price = variantPrice(product, v);
            const cost = product.category === 'lody'
                ? round((recipeCostPerKg || 0) * (Number(v.kg) || 0))
                : round(Number(v.cost) || 0);
            return Object.assign({}, v, {
                price,
                cost,
                margin: price > 0 ? round(((price - cost) / price) * 100, 1) : 0,
            });
        });
        return out;
    }

    const formatPLN = (n) => (Number(n) || 0).toLocaleString('pl-PL', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    }) + ' zł';

    return {
        ALLERGENS,
        NUTRIENTS,
        STATUSES,
        round,
        indexById,
        recipeStats,
        scaleRecipe,
        variantPrice,
        productStats,
        formatPLN,
    };
});
