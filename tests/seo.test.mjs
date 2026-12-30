import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {services,origin,servicePage} from '../scripts/service-pages.mjs';
import {qaPage} from '../scripts/qa-site.mjs';

const home = readFileSync('index.html','utf8');
const sitemap = readFileSync('sitemap.xml','utf8');
const schema = html => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m=>JSON.parse(m[1]));

test('Local identity and visible answers match structured data',()=>{
  const [business,faq] = schema(home);
  assert.ok(home.includes('tel:'+business.telephone));
  assert.equal(business.address.addressLocality,'Santiago');
  const answers = [...home.matchAll(/<summary>(.*?)<\/summary>\s*<p>(.*?)<\/p>/g)];
  assert.deepEqual(answers.map(m=>[m[1],m[2].replace(/<[^>]+>/g,'')]),faq.mainEntity.map(q=>[q.name,q.acceptedAnswer.text]));
});

for(const item of services) test('Indexable service and protected preview: '+item.slug,()=>{
  const path='/'+item.slug+'/';
  const page=servicePage(item,home);
  const preview=qaPage(item.slug+'/index.html',page);
  assert.ok(home.includes('href="'+path+'"'));
  assert.ok(sitemap.includes('<loc>'+origin+path+'</loc>'));
  assert.ok(page.includes('rel="canonical" href="'+origin+path+'"'));
  assert.equal(page.match(/<h1>/g).length,1);
  assert.doesNotMatch(page,/noindex|CLP|\$[0-9]/);
  assert.match(preview,/noindex,nofollow/);
  assert.doesNotMatch(preview,/googletagmanager/);
  const [provider,service] = schema(page)[0]['@graph'];
  assert.equal(service.provider['@id'],provider['@id']);
  assert.equal(service.url,origin+path);
  assert.ok(page.includes(service.description));
  for(const [,file] of page.matchAll(/(?:src|href)="\/(assets\/[^"]+)"/g)) assert.ok(existsSync(file),file);
});
