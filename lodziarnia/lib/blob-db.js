/*
 * Baza dla wersji na Netlify: cały stan w jednym dokumencie JSON w Netlify Blobs.
 * Przy każdym żądaniu dane są wczytywane na nowo (spójność „strong”), a zmiany zapisywane.
 * Wystarcza do testów; przy dużym ruchu lepiej przejść na prawdziwą bazę danych.
 */
const seed = require('../data/db.seed.json');
const { sampleOrders } = require('./db');

const KEY = 'db';

class BlobDb {
    // getStore z @netlify/blobs przekazuje funkcja Netlify (import ESM), żeby bundler dołączył bibliotekę
    constructor(getStore, storeName = 'lodziarnia') {
        this.getStore = getStore;
        this.storeName = storeName;
        this.data = null;
    }

    store() {
        return this.getStore({ name: this.storeName, consistency: 'strong' });
    }

    async ready() {
        let data = await this.store().get(KEY, { type: 'json' });
        if (!data) {
            data = JSON.parse(JSON.stringify(seed));
            data.orders = sampleOrders();
            await this.store().setJSON(KEY, data);
        }
        this.data = data;
    }

    async save() {
        await this.store().setJSON(KEY, this.data);
    }

    nextId(collection, prefix) {
        const nums = this.data[collection]
            .map((x) => parseInt(String(x.id).replace(prefix, ''), 10))
            .filter((n) => !Number.isNaN(n));
        return prefix + ((nums.length ? Math.max(...nums) : 0) + 1);
    }
}

module.exports = { BlobDb };
