import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const root = fileURLToPath(new URL('.', import.meta.url));
const seedReceipt = fileURLToPath(new URL('../samples/receipt-seed.json', import.meta.url));
const readme = fileURLToPath(new URL('../README.md', import.meta.url));
const licence = fileURLToPath(new URL('../LICENSE', import.meta.url));
const notice = fileURLToPath(new URL('../NOTICE', import.meta.url));

/**
 * B4: serves samples/receipt-seed.json (synthetic seed record, written by `npm run trace`) at /samples/receipt-seed.json
 * for the /verify "Load the sample record" link: from the dev server, and as a static file in the client build.
 */
function sampleRecord(): Plugin {
  return {
    name: 'greenlight-sample-record',
    configureServer(server) {
      server.middlewares.use('/samples/receipt-seed.json', (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.end(readFileSync(seedReceipt));
      });
      server.middlewares.use('/README.md', (_req, res) => {
        res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
        res.end(readFileSync(readme));
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'samples/receipt-seed.json', source: readFileSync(seedReceipt) });
      // B5: the landing page links the README (limitations) without needing a public repository URL.
      this.emitFile({ type: 'asset', fileName: 'README.md', source: readFileSync(readme) });
      // B7: the home footer links the licence and the NOTICE (fonts, Sarvam audio), served from the build.
      this.emitFile({ type: 'asset', fileName: 'LICENSE.txt', source: `${readFileSync(licence, 'utf8')}\n\n${readFileSync(notice, 'utf8')}` });
    },
  };
}

export default defineConfig({
  root,
  plugins: [react(), sampleRecord()],
  // B7: self-hosted variable fonts from the @fontsource-variable packages (client/src/design/fonts.css).
  resolve: { alias: { '@fonts': fileURLToPath(new URL('../node_modules/@fontsource-variable', import.meta.url)) } },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:3000' },
  },
});
