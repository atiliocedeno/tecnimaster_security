import pg from 'pg';
import {transaction} from './transactions.mjs';
let pool;

// Poolers can reuse connections across requests. Scope every statement to the live schema.
// Never fall back to public, which contains the previous demonstration dataset.
export function productionStore(source){
 const run=fn=>transaction(source,async tx=>{
  await tx.query('SET LOCAL search_path TO tm_cobranza');
  return fn(tx);
 });
 return {transaction:run,query:(...args)=>run(tx=>tx.query(...args)),end:()=>source.end()};
}
export function database(){
 if(!process.env.DATABASE_URL)throw Error('DATABASE_URL no configurada');
 return pool??=productionStore(new pg.Pool({connectionString:process.env.DATABASE_URL,max:3}));
}
