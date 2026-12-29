// Generate the SQL for a NEW, isolated store. Existing schemas are never reset.
import {readFile} from 'node:fs/promises';
import {SERVICE_NAMES} from '../server/services.mjs';
const read=name=>readFile(new URL('../server/'+name,import.meta.url),'utf8');
const versions=['001_collections','002_client_status','003_services'];
const quote=s=>"'"+s.replaceAll("'","''")+"'";
const ddl=[await read('schema.sql'),...await Promise.all(versions.map(v=>read('migrations/'+v+'.sql')))];
const sql=`DO $tm_bootstrap$
BEGIN
 CREATE SCHEMA tm_cobranza;
 SET LOCAL search_path TO tm_cobranza;
 IF current_schema() IS DISTINCT FROM 'tm_cobranza' THEN RAISE EXCEPTION 'Esquema incorrecto'; END IF;
 ${ddl.map(s=>'EXECUTE $tm_ddl$'+s+'$tm_ddl$;').join('\n')}
 CREATE TABLE collection_migrations(id TEXT PRIMARY KEY,applied_at TIMESTAMPTZ NOT NULL DEFAULT now());
 INSERT INTO collection_migrations(id) VALUES ${versions.map(v=>'('+quote(v)+')').join(',')};
 INSERT INTO service_catalog(id,name) VALUES ${SERVICE_NAMES.map((name,i)=>"('service-"+(i+1)+"',"+quote(name)+")").join(',')};
END $tm_bootstrap$;`;
console.log(sql);
