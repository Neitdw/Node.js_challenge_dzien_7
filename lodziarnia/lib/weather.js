/*
 * Pogoda: prognoza z Open-Meteo (darmowa, bez klucza API) + ręczne ustawienia lodziarni.
 * Ręczne ustawienie dnia ma pierwszeństwo przed prognozą.
 * Gdy prognoza jest niedostępna (brak internetu), liczą się tylko dni ustawione ręcznie.
 */
const Calc = require('../public/js/calc.js');

const DAYS = 14;

function localDate(offsetDays = 0) {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function createWeather({ fetchFn = globalThis.fetch, ttlMs = 3 * 3600e3, timeoutMs = 6000 } = {}) {
    let cache = { key: '', at: 0, data: null, error: null };

    async function forecast(promo) {
        const key = `${promo.lat},${promo.lon}`;
        if (cache.key === key && Date.now() - cache.at < ttlMs) return cache;
        const url = 'https://api.open-meteo.com/v1/forecast'
            + `?latitude=${encodeURIComponent(promo.lat)}&longitude=${encodeURIComponent(promo.lon)}`
            + `&daily=temperature_2m_max,precipitation_sum&timezone=auto&forecast_days=${DAYS}`;
        try {
            const res = await fetchFn(url, { signal: AbortSignal.timeout(timeoutMs) });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const json = await res.json();
            const d = json.daily || {};
            const data = {};
            (d.time || []).forEach((date, i) => {
                data[date] = { tmax: d.temperature_2m_max[i], precip: d.precipitation_sum[i] };
            });
            cache = { key, at: Date.now(), data, error: null };
        } catch (err) {
            // Przy błędzie spróbuj ponownie za 10 minut, a do tego czasu użyj ostatnich danych
            cache = { key, at: Date.now() - ttlMs + 10 * 60e3, data: cache.key === key ? cache.data : null, error: err.message };
        }
        return cache;
    }

    /** Lista najbliższych dni z oceną pogody. */
    async function days(data) {
        const promo = Object.assign({}, Calc.PROMO_DEFAULTS, data.settings.promo);
        const fc = await forecast(promo);
        const overrides = data.weatherOverrides || {};
        const list = [];
        for (let i = 0; i < DAYS; i++) {
            const date = localDate(i);
            const f = fc.data ? fc.data[date] : null;
            const auto = f ? Calc.isBadForecast(f, promo) : null;
            const override = overrides[date] || null;
            list.push({
                date,
                tmax: f ? f.tmax : null,
                precip: f ? f.precip : null,
                auto,
                override,
                bad: override ? override === 'bad' : auto === true,
            });
        }
        return { days: list, forecastAvailable: !!fc.data, forecastError: fc.error };
    }

    /** Czy w danym dniu jest „brak pogody” (ręcznie lub z prognozy). */
    async function isBadDay(data, date) {
        const override = (data.weatherOverrides || {})[date];
        if (override) return override === 'bad';
        const promo = Object.assign({}, Calc.PROMO_DEFAULTS, data.settings.promo);
        const fc = await forecast(promo);
        return !!(fc.data && fc.data[date] && Calc.isBadForecast(fc.data[date], promo));
    }

    return { days, isBadDay, forecast };
}

module.exports = { createWeather, localDate };
