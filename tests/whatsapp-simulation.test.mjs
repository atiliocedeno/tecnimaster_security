import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {chat,reminders} from '../cobranza/preview/chat.mjs';

test('Simulator validates eligibility, review, state transitions, isolation and replies',async t=>{
 const db=new PGlite();t.after(()=>db.close());
 await db.exec(`CREATE TABLE clients(id text primary key,name text,active integer);
 CREATE TABLE invoices(id text,"clientId" text,amount integer,paid integer,period text,kind text,due text,review integer,voided boolean);
 INSERT INTO clients VALUES('a','Demo A',1),('b','Demo B',0);
 INSERT INTO invoices VALUES
 ('1','a',15000,5000,'2020-05','monthly','2020-05-31',0,false),
 ('2','a',16000,0,'2099-05','monthly','2099-05-31',0,false),
 ('3','b',15000,0,'2020-05','monthly','2020-05-31',0,false),
 ('4','a',15000,0,'2020-05','monthly','2020-05-31',1,false),
 ('5','a',15000,0,'2020-05','monthly','2020-05-31',0,true),
 ('6','a',25000,0,'2099','renewal','2099-12-30',0,false)`);
 const clients=(await db.query('SELECT * FROM clients')).rows;
 const invoices=(await db.query('SELECT * FROM invoices')).rows;
 const list=k=>reminders(clients,invoices,k);
 assert.deepEqual(list('Mora').map(x=>x.invoice),['1']);
 assert.match(list('Mora')[0].text,/10\.000/);
 assert.match(list('Mensualidad')[0].text,/Demo A.*16\.000.*31\/05\/2099/);
 assert.equal(list('Renovación').length,1);
 const send={type:'confirm',items:list('Mora'),approved:true};
 await assert.rejects(chat(db,{...send,approved:false}));
 await assert.rejects(chat(db,{...send,items:[...send.items,...send.items]}));
 const [m]=await chat(db,send);
 const status=state=>chat(db,{type:'status',seq:m.seq,state});
 const reply={type:'reply',body:'Pago confirmado',client:'a'};
 await assert.rejects(chat(db,reply));
 await assert.rejects(status('Leído'));
 await status('Entregado');await status('Leído');
 await chat(db,reply);
 const failed=(await chat(db,send)).at(-1);
 await chat(db,{type:'status',seq:failed.seq,state:'Fallido'});
 assert.deepEqual((await chat(db)).map(h=>h.state),['Leído','Recibido','Fallido']);
 assert.deepEqual((await db.query('SELECT * FROM invoices')).rows,invoices);
 await db.exec("UPDATE invoices SET paid=amount WHERE id='1'");
 await assert.rejects(chat(db,send),/cambió/);
 assert.equal((await chat(db)).length,3);
});
