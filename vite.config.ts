import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const ART_DIR = path.resolve(process.cwd(), '.local-evidence', 'art-direction');
const PUBLIC_ASSETS_DIR = path.resolve(process.cwd(), 'public', 'assets');

const MIME_MAP: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.gif': 'image/gif',
};

function walkPublicAssets(dir: string): Array<{ path: string; ext: string; bytes: number }> {
  const out: Array<{ path: string; ext: string; bytes: number }> = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkPublicAssets(full));
      continue;
    }
    const ext = path.extname(entry.name).toLowerCase();
    if (!MIME_MAP[ext]) continue;
    const rel = path.relative(path.resolve(process.cwd(), 'public'), full).replace(/\\/g, '/');
    out.push({ path: `/${rel}`, ext, bytes: fs.statSync(full).size });
  }
  out.sort((a, b) => b.bytes - a.bytes || a.path.localeCompare(b.path));
  return out;
}

/** 仅在 `vite` 开发态生效的只读审阅台接口，不进入生产打包 dist/ */
function studioDevMiddleware(): Plugin {
  return {
    name: 'mtr-studio-dev-readonly',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const rawUrl = (req.url ?? '').split('?')[0];
        if (rawUrl === '/studio' || rawUrl === '/studio/') {
          res.statusCode = 302;
          res.setHeader('Location', '/studio.html');
          res.end();
          return;
        }
        if (rawUrl === '/__studio/public-assets') {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ files: walkPublicAssets(PUBLIC_ASSETS_DIR) }));
          return;
        }
        if (rawUrl === '/__studio/art-direction') {
          const files = fs.existsSync(ART_DIR)
            ? fs
                .readdirSync(ART_DIR, { withFileTypes: true })
                .filter((d) => d.isFile() && MIME_MAP[path.extname(d.name).toLowerCase()])
                .map((d) => {
                  const full = path.join(ART_DIR, d.name);
                  return {
                    name: d.name,
                    url: `/__studio/art-direction/${encodeURIComponent(d.name)}`,
                    bytes: fs.statSync(full).size,
                  };
                })
                .sort((a, b) => a.name.localeCompare(b.name))
            : [];
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ files }));
          return;
        }
        if (rawUrl.startsWith('/__studio/art-direction/')) {
          const requested = decodeURIComponent(rawUrl.slice('/__studio/art-direction/'.length));
          const safeName = path.basename(requested);
          const ext = path.extname(safeName).toLowerCase();
          const mime = MIME_MAP[ext];
          const full = path.join(ART_DIR, safeName);
          if (!mime || safeName !== requested || !fs.existsSync(full)) {
            res.statusCode = 404;
            res.end('Not found');
            return;
          }
          res.setHeader('Content-Type', mime);
          fs.createReadStream(full).pipe(res);
          return;
        }
        next();
      });
    },
  };
}

export default defineConfig({
  root: '.',
  plugins: [react(), studioDevMiddleware()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
    rollupOptions: {
      input: path.resolve(process.cwd(), 'index.html'),
    },
  },
});
