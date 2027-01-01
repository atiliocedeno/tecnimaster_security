import {publicAsset} from './public-asset.mjs';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {proxyAddress} from '../server/access.mjs';
import {createHandler} from '../server/handler.mjs';
import {receiveTestStatus} from '../server/receive-test-status.mjs';
import {migrate} from '../server/migrations.mjs';

const env=process.env;
const origin=new URL(env.PUBLIC_ORIGIN);
if(origin.protocol!=='https:'||env.NODE_ENV!=='production'||!env.STATE_DIRECTORY||!env.SESSION_SECRET)throw Error('Revisa la configuración de producción');
const db=new PGlite(env.STATE_DIRECTORY+'/db');
await migrate(db);
const handle=createHandler(db);
const server=createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Referrer-Policy','no-referrer');
  const finish=status=>{res.writeHead(status);res.end()};
  try{
    const url=new URL(req.url,origin);
    if(url.origin!==origin.origin)return finish(400);
    if(url.pathname==='/internal/whatsapp-status'){
      await receiveTestStatus(req,res,db,{META_APP_SECRET:env.META_APP_SECRET,WHATSAPP_TEST_ENABLED:'true'});
      return;
    }
    if(req.headers.host!==origin.host)return finish(403);
    if(url.pathname==='/api/cobranza'){
      if(!['GET','POST'].includes(req.method))return finish(405);
      if(req.method==='POST'&&req.headers.origin!==origin.origin)return finish(403);
      const chunks=[];let size=0;
      for await(const chunk of req){size+=chunk.length;if(size>8000000)return finish(413);chunks.push(chunk)}
      const source=proxyAddress(req,env.TEC_NGINX_CLIENT_IP==='1');
      if(!source)return finish(503);
      const r=await handle(new Request(url,{method:req.method,headers:req.headers,body:req.method==='POST'?Buffer.concat(chunks):undefined}),source);
      res.writeHead(r.status,Object.fromEntries(r.headers));
      res.end(await r.text());return;
    }
    if(!['GET','HEAD'].includes(req.method))return finish(405);
    const file=url.pathname==='/cobranza/'?'/cobranza/index.html':url.pathname;
    const contentType=publicAsset(file);
    if(!contentType)return finish(404);
    const bytes=await readFile('dist'+file);
    res.setHeader('Content-Type',contentType);
    res.end(bytes);
  }catch(e){finish(e.code==='ENOENT'?404:500)}
});
server.listen(8790,'127.0.0.1');
process.on('SIGTERM',()=>server.close(async()=>{await db.close();process.exit(0)}));
