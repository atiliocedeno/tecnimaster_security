import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {qaPage} from '../scripts/qa-site.mjs';
import {qaStore,qaConfig} from '../server/qa-store.mjs';
import {manualEnabled} from '../server/manual.mjs';

test('QA routes contact to a local confirmation without transmitting form values',async()=>{
 const src=await readFile('index.html','utf8');
 assert.match(src,/Matta 130/);
 assert.match(src,/action="\/contacto.php"/);
 const html=qaPage('index.html',src);
 assert.doesNotMatch(html,/googletagmanager|contacto\.php|formsubmit\.co|4877/);
 assert.match(html,/Simular envío/);
 assert.doesNotMatch(html.match(/<form class="contact-form"[\s\S]*?<\/form>/)[0],/ name=/);
 assert.match(qaPage('confirmacion.html',await readFile('confirmacion.html','utf8')),/Simulación completada/);
});
test('QA retains no messaging credentials and cannot share tables with other schemas',async t=>{
 const config=qaConfig({HOSTGATOR_MANUAL_WHATSAPP:'true',WHATSAPP_ACCESS_TOKEN:'dummy',WHATSAPP_TEST_ENABLED:'true',SESSION_SECRET:'a'.repeat(36)});
 assert.equal(manualEnabled(config),false);
 assert.equal(config.WHATSAPP_ACCESS_TOKEN,undefined);
 assert.equal(config.WHATSAPP_TEST_ENABLED,'false');
 const db=new PGlite();t.after(()=>db.close());
 await db.exec('CREATE SCHEMA tm_cobranza; CREATE TABLE tm_cobranza.clients(id text); CREATE TABLE public.clients(id text)');
 const qa=qaStore(db);
 assert.equal((await qa.query('SELECT * FROM clients')).rows.length,0);
 await qa.query("INSERT INTO clients(id,name,phone,cars,notes) VALUES('qa','Ficha ficticia','','','')");
 assert.equal((await qaStore(db).query('SELECT * FROM clients')).rows.length,1);
 for(const schema of ['public','tm_cobranza'])assert.equal((await db.query('SELECT * FROM '+schema+'.clients')).rows.length,0);
});
