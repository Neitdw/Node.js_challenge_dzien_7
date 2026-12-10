/*
 * Netlify Function (format v2): całe API aplikacji (Express) działające bez serwera.
 * Strona statyczna (public/) jest serwowana przez Netlify, a /api/* trafia tutaj.
 * W formacie v2 Netlify sam konfiguruje dostęp do Netlify Blobs.
 */
import express from 'express';
import serverless from 'serverless-http';
import { getStore } from '@netlify/blobs';
import appModule from '../../lib/app.js';
import blobDbModule from '../../lib/blob-db.js';

const { createApp } = appModule;
const { BlobDb } = blobDbModule;

const app = createApp(new BlobDb(getStore), {
    adminPin: process.env.ADMIN_PIN || '1234',
    testMode: process.env.TEST_MODE === '1',
    serveStatic: false,
});

const outer = express();
outer.use((req, res, next) => {
    if (!req.url.startsWith('/api')) req.url = '/api' + (req.url.startsWith('/') ? req.url : `/${req.url}`);
    next();
});
outer.use(app);
const lambda = serverless(outer);

// Zamiana Request (Web API) na zdarzenie w stylu Lambda dla serverless-http i z powrotem
export default async (req) => {
    const url = new URL(req.url);
    const headers = {};
    req.headers.forEach((v, k) => { headers[k] = v; });
    const body = ['GET', 'HEAD'].includes(req.method) ? null : await req.text();
    const result = await lambda({
        httpMethod: req.method,
        path: url.pathname,
        headers,
        queryStringParameters: Object.fromEntries(url.searchParams),
        body,
        isBase64Encoded: false,
    }, {});
    const out = new Headers();
    Object.entries(result.headers || {}).forEach(([k, v]) => out.set(k, String(v)));
    Object.entries(result.multiValueHeaders || {}).forEach(([k, vs]) => vs.forEach((v) => out.append(k, String(v))));
    const resBody = result.isBase64Encoded ? Buffer.from(result.body, 'base64') : result.body;
    return new Response(result.statusCode === 204 ? null : resBody, { status: result.statusCode, headers: out });
};

export const config = { path: '/api/*' };
