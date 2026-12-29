import test from 'node:test';
import assert from 'node:assert/strict';
import {checkToken} from '../scripts/check-whatsapp-token.mjs';
const env={WHATSAPP_TEST_ACCESS_TOKEN:'fixture-token',META_APP_SECRET:'fixture-secret'};
test('read-only token check distinguishes missing, dated and zero expiration',async()=>{
  for(const [expires_at,expected] of [[undefined,/no informada/],[0,/sin fecha/],[1900000000,/Chile/]]){
    const calls=[];
    const report=await checkToken(env,async(url,options)=>{
      calls.push([url.host,url.pathname,options.method??'GET',options.redirect]);
      return Response.json(url.pathname.endsWith('/debug_token')?
        {data:{is_valid:true,app_id:'40238707175714411',expires_at,scopes:['whatsapp_business_messaging']}}:
        {id:'1565326460317190',display_phone_number:'+56 9 4409 5631'});
    });
    assert.match(report[2],expected);
    assert.match(report.at(-1),/5631: confirmado/);
    assert.deepEqual(calls,['debug_token','1565326460317190'].map(p=>['graph.facebook.com','/v25.0/'+p,'GET','error']));
  }
});
test('credentials never appear in reports, including API errors and exceptions',async()=>{
  const secret=JSON.stringify(env);
  for(const transport of [async()=>{throw Error(secret)},async()=>Response.json({error:{code:190,message:secret}},{status:400})]){
    const report=(await checkToken(env,transport)).join(' ');
    assert.doesNotMatch(report,/fixture|5631: confirmado/);
  }
  assert.match((await checkToken({},()=>assert.fail()))[0],/Falta/);
});
