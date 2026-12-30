import {test} from 'node:test';
import assert from 'node:assert/strict';
import {countries,splitPhone} from '../cobranza/dial-codes.mjs';

test('Phone fields default to Chile and recognize national and international formats',()=>{
 assert.deepEqual(splitPhone(),{iso:'CL',number:''});
 assert.deepEqual(splitPhone('912345678'),{iso:'CL',number:'912345678'});
 for(const text of ['+56 9 1234 5678','56912345678','0056 9 1234 5678'])
  assert.deepEqual(splitPhone(text),{iso:'CL',number:'912345678'});
 assert.deepEqual(splitPhone('+58 412-555-0123'),{iso:'VE',number:'4125550123'});
 assert.deepEqual(splitPhone('+507 6123 4567'),{iso:'PA',number:'61234567'});
});
test('Every country has a unique option and stored numbers retain their calling code',()=>{
 assert.equal(new Set(countries.map(c=>c.iso)).size,countries.length);
 for(const c of countries){
  const parts=splitPhone(c.code+'123456789');
  assert.equal(countries.find(x=>x.iso===parts.iso).code,c.code);
  assert.equal(parts.number,'123456789');
 }
});
