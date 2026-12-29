import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

test('production asset routing returns the Vite WebP logo and restricts other extensions', async ()=>{
 const {publicAsset}=await import('../scripts/public-asset.mjs');
 assert.equal(publicAsset('/cobranza/assets/logo-xZWBQ9Pd.webp'),'image/webp');
 assert.equal(publicAsset('/cobranza/assets/app.css'),'text/css');
 assert.equal(publicAsset('/cobranza/assets/app.js'),'text/javascript');
 assert.equal(publicAsset('/cobranza/index.html'),'text/html; charset=utf-8');
 assert.equal(publicAsset('/cobranza/assets/logo.webp.bak'),undefined);
 assert.equal(publicAsset('/cobranza/assets/sub/logo.webp'),undefined);
 assert.equal(publicAsset('/cobranza/assets/.env'),undefined);
 assert.match(await readFile(new URL('../cobranza/main.tsx',import.meta.url),'utf8'),/logo\.webp/);
});
