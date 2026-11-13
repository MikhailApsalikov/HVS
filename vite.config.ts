import { defineConfig } from 'vite';
import { execFileSync } from 'node:child_process';
import { statSync, watchFile, unwatchFile } from 'node:fs';
import { resolve } from 'node:path';
import { gameVersion } from './scripts/version.js';

export default defineConfig({
  root: '.',
  define: { __GAME_VERSION__: JSON.stringify(gameVersion(process.cwd())) },
  plugins: [
    {
      name: 'immutable-audio-assets',
      configurePreviewServer({ config, middlewares }) {
        const prefix = `${config.base}${config.build.assetsDir}/`;
        const assets = resolve(config.root, config.build.outDir, config.build.assetsDir);
        middlewares.use((req, res, next) => {
          const path = req.url?.split('?')[0];
          if (path?.startsWith(prefix)) {
            let filename = path.slice(prefix.length);
            try {
              filename = decodeURI(filename);
            } catch {
              return next();
            }
            if (
              /^[^/\\]+-[\w-]{8}\.(?:mp3|wav|ogg)$/.test(filename) &&
              !filename.includes('\0') &&
              statSync(resolve(assets, filename), { throwIfNoEntry: false })?.isFile()
            ) {
              res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            }
          }
          next();
        });
      },
    },
    {
      name: 'game-version-refresh',
      configureServer(server) {
        const root = server.config.root;
        const headLog = execFileSync('git', ['rev-parse', '--git-path', 'logs/HEAD'], {
          cwd: root,
          encoding: 'utf8',
          windowsHide: true,
        }).trim();
        const paths = [resolve(root, headLog), resolve(root, 'game-version.json')];
        let current = gameVersion(root);
        const refresh = () => {
          try {
            const next = gameVersion(root);
            if (next === current) return;
            current = next;
            void server.restart();
          } catch (error) {
            server.config.logger.error(String(error));
          }
        };
        for (const path of paths) watchFile(path, { interval: 500, persistent: false }, refresh);
        server.httpServer?.once('close', () => {
          for (const path of paths) unwatchFile(path, refresh);
        });
      },
    },
  ],
  publicDir: 'public',
  build: {
    outDir: 'dist',
    target: 'es2022',
  },
  assetsInclude: ['**/*.svg'],
});
