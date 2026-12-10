const path = require('path');
const { JsonDb } = require('./lib/db');
const { createApp } = require('./lib/app');

const PORT = process.env.PORT || 3000;
const ADMIN_PIN = process.env.ADMIN_PIN || '1234';

const db = new JsonDb(
    path.join(__dirname, 'data', 'db.json'),
    path.join(__dirname, 'data', 'db.seed.json'),
);

createApp(db, { adminPin: ADMIN_PIN }).listen(PORT, () => {
    console.log(`Lodziarnia działa: http://localhost:${PORT}`);
    if (!process.env.ADMIN_PIN) console.log('PIN panelu: 1234 (zmień zmienną ADMIN_PIN)');
});
