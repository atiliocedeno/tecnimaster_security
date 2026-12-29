import {defineConfig} from 'vite';
import {fileURLToPath} from 'node:url';

// Only the preview branch build needs the in-browser data adapter.
const preview=process.env.VERCEL_ENV==='preview' ||
  (!process.env.VERCEL && process.env.COBRANZA_LOCAL_PREVIEW==='1');
const shim=fileURLToPath(new URL('./cobranza/preview/platform.mjs',import.meta.url));
export default defineConfig({
 root:'cobranza',base:'/cobranza/',
 define:{'import.meta.env.COBRANZA_PREVIEW':JSON.stringify(preview)},
 resolve:{alias:preview?{'node:crypto':shim,'node:util':shim}:{}},
 build:{outDir:'../dist/cobranza',emptyOutDir:true}
});
