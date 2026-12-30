import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';

function matchApiRoute(pathname) {
  const clean = pathname.replace(/^\/api\/?/, '').replace(/\/+$/, '');
  const segments = clean ? clean.split('/') : [];

  const apiRoot = path.resolve(process.cwd(), 'api');
  if (segments.length === 1 && segments[0] === 'health') {
    return { file: path.join(apiRoot, 'health.js'), params: {} };
  }
  if (segments.length === 2 && segments[0] === 'hackathons' && segments[1] === 'join') {
    return { file: path.join(apiRoot, 'hackathons', 'join.js'), params: {} };
  }
  if (segments[0] === 'teams') {
    if (segments.length === 1) {
      return { file: path.join(apiRoot, 'teams', 'index.js'), params: {} };
    }
    if (segments.length === 2) {
      return { file: path.join(apiRoot, 'teams', '[id].js'), params: { id: segments[1] } };
    }
  }
  if (segments[0] === 'hackathons') {
    const resource = segments[0];
    if (segments.length === 1) {
      return { file: path.join(apiRoot, resource, 'index.js'), params: {} };
    }
    if (segments.length === 2) {
      return { file: path.join(apiRoot, resource, '[id]', 'index.js'), params: { id: segments[1] } };
    }
    if (segments.length === 3) {
      const target = path.join(apiRoot, resource, '[id]', `${segments[2]}.js`);
      if (fs.existsSync(target)) {
        return { file: target, params: { id: segments[1] } };
      }
    }
  }
  return null;
}

function readNodeBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function localApiPlugin() {
  return {
    name: 'hackbase-local-api',
    configureServer(server) {
      const env = loadEnv(server.config.mode, process.cwd(), '');
      for (const [key, value] of Object.entries(env)) {
        if (!process.env[key]) {
          process.env[key] = value;
        }
      }

      server.middlewares.use('/api', async (req, res, next) => {
        try {
          const url = new URL(req.originalUrl || req.url, 'http://127.0.0.1');
          const match = matchApiRoute(url.pathname);
          if (!match || !fs.existsSync(match.file)) {
            res.statusCode = 404;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'API route not found' }));
            return;
          }

          const method = (req.method || 'GET').toUpperCase();
          const mod = await server.ssrLoadModule(match.file);
          const handler = mod[method];

          if (typeof handler !== 'function') {
            res.statusCode = 405;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: `Method ${method} not allowed` }));
            return;
          }

          const headers = new Headers();
          for (const [key, val] of Object.entries(req.headers)) {
            if (Array.isArray(val)) {
              for (const item of val) headers.append(key, item);
            } else if (val !== undefined) {
              headers.set(key, String(val));
            }
          }

          const hasBody = method !== 'GET' && method !== 'HEAD';
          const body = hasBody ? await readNodeBody(req) : undefined;
          const webReq = new Request(url.toString(), {
            method,
            headers,
            body: hasBody && body?.length ? body : undefined,
          });

          const webRes = await handler(webReq, { params: match.params });
          res.statusCode = webRes.status;
          webRes.headers.forEach((value, key) => {
            res.setHeader(key, value);
          });
          const buf = Buffer.from(await webRes.arrayBuffer());
          res.end(buf);
        } catch (err) {
          console.error('[local-api]', err);
          if (!res.headersSent) {
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: err?.message || 'Internal server error' }));
          } else {
            next(err);
          }
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), localApiPlugin()],
});
