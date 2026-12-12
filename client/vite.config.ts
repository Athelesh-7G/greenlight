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

/**
 * DEC-308: the voice-activity detector's runtime files, self-hosted at /vad/ (never a CDN): the Silero v5 model, the
 * AudioWorklet, and the onnxruntime-web WASM runtime. Served from node_modules in dev and emitted into the client
 * build; the page fetches them only after "Start listening" (GL_VOICE=1).
 */
const VAD_ASSETS: Readonly<Record<string, string>> = {
  'silero_vad_v5.onnx': '../node_modules/@ricky0123/vad-web/dist/silero_vad_v5.onnx',
  'vad.worklet.bundle.min.js': '../node_modules/@ricky0123/vad-web/dist/vad.worklet.bundle.min.js',
  'ort-wasm-simd-threaded.wasm': '../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm',
  'ort-wasm-simd-threaded.mjs': '../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs',
};
const VAD_TYPES: Readonly<Record<string, string>> = { onnx: 'application/octet-stream', js: 'text/javascript', mjs: 'text/javascript', wasm: 'application/wasm' };
function vadAssets(): Plugin {
  const file = (name: string) => fileURLToPath(new URL(VAD_ASSETS[name]!, import.meta.url));
  return {
    name: 'greenlight-vad-assets',
    configureServer(server) {
      server.middlewares.use('/vad/', (req, res, next) => {
        const name = (req.url ?? '').replace(/^\//, '').split('?')[0] ?? '';
        if (!VAD_ASSETS[name]) return next();
        res.setHeader('Content-Type', VAD_TYPES[name.split('.').pop() ?? ''] ?? 'application/octet-stream');
        res.end(readFileSync(file(name)));
      });
    },
    generateBundle() {
      for (const name of Object.keys(VAD_ASSETS)) this.emitFile({ type: 'asset', fileName: `vad/${name}`, source: readFileSync(file(name)) });
    },
  };
}

export default defineConfig({
  root,
  plugins: [react(), sampleRecord(), vadAssets()],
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
