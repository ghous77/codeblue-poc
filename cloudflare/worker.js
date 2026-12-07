// Cloudflare entry. Static pages come from Workers Assets (public/); every API call, the live stream
// and the login go to ONE Durable Object that runs the unchanged server.js, so all screens share one
// state and one clock, exactly like the local Node server. State is saved in Durable Object storage.
import { DurableObject } from 'cloudflare:workers';
import nodeCrypto from 'node:crypto';
import nodePath from 'node:path';
import { boot } from './core.gen.js';

const enc = new TextEncoder();

function sessionOk(request, env) {
  if (!env.CB_PASSWORD) return true;
  const want = nodeCrypto.createHmac('sha256', env.CB_PASSWORD).update('codeblue-session-v1').digest('hex');
  const m = (request.headers.get('cookie') || '').match(/(?:^|;\s*)cb_auth=([^;]+)/);
  const got = m ? m[1] : '';
  return got.length === want.length && nodeCrypto.timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url); const p = url.pathname;
    const toDO = p === '/healthz' || p === '/login' || p.startsWith('/api/') || p.startsWith('/media/');
    const signedIn = sessionOk(request, env);
    // already signed in and opening /login again: go to the start page instead
    if (p === '/login' && request.method === 'GET' && signedIn && env.CB_PASSWORD) return Response.redirect(url.origin + '/', 303);
    if (!toDO && signedIn) {
      // Workers Assets maps "/" to index.html and "/hmis" to hmis.html itself; asking for
      // "/index.html" makes it redirect back to "/", which looped. So pass the path through.
      const res = await env.ASSETS.fetch(request);
      const out = new Response(res.body, res); out.headers.set('Cache-Control', 'no-cache');
      return out;
    }
    const stub = env.CODEBLUE.get(env.CODEBLUE.idFromName('main'));
    return stub.fetch(request); // not signed in: the Durable Object answers with the login page
  },
};

// ---------------------------------------------------------------- the server, inside one Durable Object
export class CodeBlue extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.files = new Map(); // virtual files: state.json in one key, audit.log as one key per line
    ctx.blockConcurrencyWhile(async () => {
      const st = await ctx.storage.get('file:state.json');
      if (st) this.files.set('/data/state.json', st);
      const lines = [...(await ctx.storage.list({ prefix: 'audit:' })).values()];
      if (lines.length) this.files.set('/data/audit.log', lines.join(''));
      this.auditN = lines.length;
      this.handler = null;
      boot(this.shim());
    });
  }

  shim() {
    const self = this; const storage = this.ctx.storage;
    const nf = (f) => Object.assign(new Error('ENOENT: ' + f), { code: 'ENOENT' });
    const norm = (f) => '/data/' + nodePath.basename(String(f));
    const fs = {
      mkdirSync() {}, existsSync: () => false, readdirSync(d) { throw nf(d); }, renameSync(a) {
        // demo reset archives the audit log: drop its lines
        if (norm(a) === '/data/audit.log') { self.files.delete('/data/audit.log'); self.auditN = 0; storage.list({ prefix: 'audit:' }).then((m) => storage.delete([...m.keys()])); }
      },
      readFileSync(f) { const v = self.files.get(norm(f)); if (v == null) throw nf(f); return v; },
      writeFile(f, data, cb) { const k = norm(f); self.files.set(k, String(data)); storage.put('file:' + nodePath.basename(k), String(data)).then(() => cb && cb(null), (e) => cb && cb(e)); },
      appendFileSync(f, data) {
        const k = norm(f); self.files.set(k, (self.files.get(k) || '') + data);
        if (k === '/data/audit.log') storage.put('audit:' + String(self.auditN++).padStart(9, '0'), String(data));
      },
      stat(f, cb) { cb(nf(f)); }, readFile(f, cb) { cb(nf(f)); }, createReadStream() { throw nf('stream'); },
    };
    const http = { createServer(h) { self.handler = h; return { listen() {} }; } };
    const os = { networkInterfaces: () => ({}) };
    const mods = { http, fs, os, path: nodePath, crypto: nodeCrypto };
    return { require: (m) => mods[m], process: { env: { CB_PASSWORD: this.env.CB_PASSWORD || '', DATA_DIR: '/data', PORT: '443' } } };
  }

  async fetch(request) {
    const url = new URL(request.url);
    const bodyText = request.method === 'POST' || request.method === 'PUT' ? await request.text() : '';
    const headers = {}; for (const [k, v] of request.headers) headers[k] = v;
    headers['x-forwarded-proto'] = url.protocol.replace(':', '');
    // node-style req
    const listeners = { data: [], end: [], close: [] };
    let closed = false; const fireClose = () => { if (!closed) { closed = true; listeners.close.forEach((f) => f()); } };
    const req = {
      url: url.pathname + url.search, method: request.method, headers,
      on(ev, f) { (listeners[ev] = listeners[ev] || []).push(f); if (ev === 'end') queueMicrotask(() => { if (bodyText) listeners.data.forEach((g) => g(bodyText)); f(); }); return req; },
      destroy() {}, async *[Symbol.asyncIterator]() { if (bodyText) yield bodyText; },
    };
    // node-style res, streamed out as a Response (needed for the live SSE stream)
    let resolveResp; const resp = new Promise((r) => (resolveResp = r));
    const ts = new TransformStream(); const w = ts.writable.getWriter();
    let started = false; let pending = Promise.resolve();
    const start = (code, hdrs) => {
      if (started) return; started = true;
      const h = new Headers(); for (const [k, v] of Object.entries(hdrs || {})) if (!/^(connection|content-length)$/i.test(k)) h.set(k, String(v));
      resolveResp(new Response(code === 204 || code === 304 ? null : ts.readable, { status: code, headers: h }));
    };
    const put = (c) => { if (c == null || closed) return; const b = typeof c === 'string' ? enc.encode(c) : c; pending = pending.then(() => w.write(b)).catch(fireClose); };
    const res = {
      statusCode: 200, _h: {},
      setHeader(k, v) { this._h[k] = v; },
      writeHead(code, hdrs) { this.statusCode = code; start(code, { ...this._h, ...(hdrs || {}) }); return res; },
      write(c) { start(this.statusCode, this._h); put(c); return true; },
      end(c) { start(this.statusCode, this._h); put(c); pending = pending.then(() => w.close()).catch(() => {}); },
    };
    if (request.signal) request.signal.addEventListener('abort', fireClose);
    try { await this.handler(req, res); } catch (e) { if (!started) { start(500, { 'Content-Type': 'text/plain' }); put('Server error'); res.end(); } }
    return resp;
  }
}
