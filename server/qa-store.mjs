import pg from 'pg';
import {transaction} from './transactions.mjs';
import {migrate} from './migrations.mjs';

let store;
export function qaDatabase(){
  if(!process.env.DATABASE_URL)throw Error('Falta la conexión de QA');
  return store??=qaStore(new pg.Pool({connectionString:process.env.DATABASE_URL,max:3}));
}

// Only Vercel uses this adapter. No fallback to production or public.
export function qaStore(pool){
  let ready;
  const scope=async tx=>{
    await tx.query('SET LOCAL search_path TO tm_cobranza_qa');
    const {rows}=await tx.query('SELECT current_schema() AS schema');
    if(rows[0]?.schema!=='tm_cobranza_qa')throw Error('Esquema QA no disponible');
  };
  const init=()=>transaction(pool,async tx=>{
    await tx.query('SELECT pg_advisory_xact_lock(726311582)');
    await tx.query('CREATE SCHEMA IF NOT EXISTS tm_cobranza_qa');
    await scope(tx);
    await migrate({transaction:fn=>fn(tx)});
  });
  async function run(fn){
    await (ready??=init().catch(e=>{ready=undefined;throw e}));
    return transaction(pool,async tx=>{await scope(tx);return fn(tx)});
  }
  return {transaction:run,query:(...args)=>run(tx=>tx.query(...args))};
}

export function qaConfig(env){
  return {
    VERCEL_ENV:env.VERCEL_ENV==='preview'?'preview':'production',
    NODE_ENV:'production',
    COBRANZA_USERNAME:env.COBRANZA_USERNAME,
    COBRANZA_PASSWORD_HASH:env.COBRANZA_PASSWORD_HASH,
    SESSION_SECRET:env.SESSION_SECRET?.length>=32?'tec-qa-v1|'+env.SESSION_SECRET:'',
    WHATSAPP_TEST_ENABLED:'false',HOSTGATOR_MANUAL_WHATSAPP:'false'
  };
}
