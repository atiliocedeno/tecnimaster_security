import {cp,mkdir,readFile,writeFile} from 'node:fs/promises';
import {qaPage} from './qa-site.mjs';
await mkdir('dist',{recursive:true});
for(const file of ['index.html','mision-vision.html','confirmacion.html','robots.txt','sitemap.xml','assets'])await cp(file,`dist/${file}`,{recursive:true});
if(process.env.VERCEL==='1'||process.env.VITE_TEC_QA==='1'){
  for(const file of ['index.html','mision-vision.html','confirmacion.html','cobranza/index.html']){
    const dest='dist/'+file;
    await writeFile(dest,qaPage(file,await readFile(dest,'utf8')));
  }
  await writeFile('dist/robots.txt','User-agent: *\nDisallow: /\n');
  await writeFile('dist/sitemap.xml','<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"/>');
}
