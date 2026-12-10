/*
 * Prosta baza w pliku JSON: dane trzymane w pamięci, zapis atomowy
 * (plik tymczasowy + rename) i kolejkowany, żeby równoległe zapisy się nie nadpisywały.
 */
const fs = require('fs');
const path = require('path');

function sampleOrders() {
    const day = (offset) => {
        const d = new Date();
        d.setDate(d.getDate() + offset);
        return d.toISOString().slice(0, 10);
    };
    const year = new Date().getFullYear();
    return [
        {
            id: 'o1', number: `ZAM/${year}/0001`, createdAt: new Date(Date.now() - 2 * 864e5).toISOString(),
            status: 'w_realizacji',
            customer: { name: 'Kawiarnia Pod Lipą', phone: '+48 501 111 222', email: 'kontakt@podlipa.example', company: 'Pod Lipą s.c.', nip: '' },
            delivery: { method: 'dostawa', address: 'ul. Lipowa 4, Warszawa' }, pickupDate: day(1),
            notes: 'Proszę o etykiety z alergenami na każdej kuwecie.',
            items: [
                { productId: 'p1', name: 'Pistacja sycylijska', variantId: 'v5', variantLabel: 'Kuweta 5 kg', kg: 5, qty: 1, unitPrice: 475, total: 475, note: '' },
                { productId: 'p3', name: 'Wanilia Bourbon', variantId: 'v25', variantLabel: 'Kuweta 2,5 kg', kg: 2.5, qty: 2, unitPrice: 170, total: 340, note: 'Mniej słodkie' },
                { productId: 'm1', name: 'Wafle - rożki klasyczne', variantId: 'v1', variantLabel: 'Karton 240 szt.', kg: 0, qty: 1, unitPrice: 89, total: 89, note: '' },
            ],
            total: 904,
        },
        {
            id: 'o2', number: `ZAM/${year}/0002`, createdAt: new Date(Date.now() - 864e5).toISOString(),
            status: 'nowe',
            customer: { name: 'Anna Nowak', phone: '+48 600 222 333', email: 'anna@example.com', company: '', nip: '' },
            delivery: { method: 'odbior', address: '' }, pickupDate: day(2),
            notes: 'Na urodziny – 20 osób.',
            items: [
                { productId: 'p4', name: 'Sorbet truskawkowy', variantId: 'v1', variantLabel: 'Pojemnik 1 kg', kg: 1, qty: 2, unitPrice: 62, total: 124, note: '' },
                { productId: 'p2', name: 'Czekolada belgijska 70%', variantId: 'v1', variantLabel: 'Pojemnik 1 kg', kg: 1, qty: 1, unitPrice: 72, total: 72, note: '' },
                { productId: 'm6', name: 'Polewa malinowa', variantId: 'v1', variantLabel: 'Butelka 1 l', kg: 0, qty: 1, unitPrice: 32, total: 32, note: '' },
            ],
            total: 228,
        },
        {
            id: 'o3', number: `ZAM/${year}/0003`, createdAt: new Date(Date.now() - 5 * 864e5).toISOString(),
            status: 'wydane',
            customer: { name: 'Hotel Bursztyn', phone: '+48 22 555 66 77', email: 'kuchnia@bursztyn.example', company: 'Hotel Bursztyn sp. z o.o.', nip: '5250000000' },
            delivery: { method: 'dostawa', address: 'al. Nadmorska 12, Warszawa' }, pickupDate: day(-2),
            notes: '',
            items: [
                { productId: 'p5', name: 'Słony karmel', variantId: 'v5', variantLabel: 'Kuweta 5 kg', kg: 5, qty: 1, unitPrice: 370, total: 370, note: '' },
                { productId: 'p7', name: 'Sorbet mango', variantId: 'v25', variantLabel: 'Kuweta 2,5 kg', kg: 2.5, qty: 1, unitPrice: 165, total: 165, note: '' },
            ],
            total: 535,
        },
    ];
}

class JsonDb {
    constructor(file, seedFile) {
        this.file = file;
        if (!fs.existsSync(file)) {
            const seed = JSON.parse(fs.readFileSync(seedFile, 'utf8'));
            seed.orders = sampleOrders();
            fs.mkdirSync(path.dirname(file), { recursive: true });
            fs.writeFileSync(file, JSON.stringify(seed, null, 2));
        }
        this.data = JSON.parse(fs.readFileSync(file, 'utf8'));
        this.queue = Promise.resolve();
    }

    // Dane są już w pamięci; wersja w Netlify (BlobDb) wczytuje je tu przy każdym żądaniu.
    async ready() {}

    save() {
        const snapshot = JSON.stringify(this.data, null, 2);
        const tmp = `${this.file}.tmp`;
        this.queue = this.queue
            .then(() => fs.promises.writeFile(tmp, snapshot))
            .then(() => fs.promises.rename(tmp, this.file))
            .catch((err) => { console.error('Błąd zapisu bazy:', err); throw err; });
        return this.queue;
    }

    nextId(collection, prefix) {
        const nums = this.data[collection]
            .map((x) => parseInt(String(x.id).replace(prefix, ''), 10))
            .filter((n) => !Number.isNaN(n));
        return prefix + ((nums.length ? Math.max(...nums) : 0) + 1);
    }
}

module.exports = { JsonDb, sampleOrders };
