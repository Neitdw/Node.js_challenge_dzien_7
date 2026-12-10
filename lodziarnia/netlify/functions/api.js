/*
 * Netlify Function: całe API aplikacji (Express) działające bez serwera.
 * Strona statyczna (public/) jest serwowana przez Netlify, a /api/* trafia tutaj.
 */
const express = require('express');
const serverless = require('serverless-http');
const { connectLambda } = require('@netlify/blobs');
const { createApp } = require('../../lib/app');
const { BlobDb } = require('../../lib/blob-db');

const app = createApp(new BlobDb(), {
    adminPin: process.env.ADMIN_PIN || '1234',
    testMode: process.env.TEST_MODE === '1',
    serveStatic: false,
});

const outer = express();
// Ścieżka może przyjść jako /api/... (przekierowanie) lub /.netlify/functions/api/...
outer.use((req, res, next) => {
    let url = req.url.replace(/^\/\.netlify\/functions\/api/, '/api');
    if (!url.startsWith('/api')) url = '/api' + (url.startsWith('/') ? url : `/${url}`);
    req.url = url;
    next();
});
outer.use(app);

const handler = serverless(outer);

exports.handler = async (event, context) => {
    connectLambda(event); // dane dostępowe do Netlify Blobs
    return handler(event, context);
};
