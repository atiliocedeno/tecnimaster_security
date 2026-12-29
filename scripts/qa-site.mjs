// The public hosting package stays untouched. Only transform the Vercel build.
export function qaPage(page,html){
  const badge='<div style="position:fixed;bottom:0;left:0;z-index:1031;background:#352005;color:#fff;padding:4px 10px;font:bold 12px Arial;pointer-events:none">PRUEBAS · Solo datos ficticios</div>';
  let out=html.replace(/<!-- Google tag[\s\S]*?<!--Final Google tag \(gtag.js\) -->/,'')
    .replace(/<meta name="robots"[^>]*>/gi,'')
    .replace('</head>','<meta name="robots" content="noindex,nofollow"></head>')
    .replace('<title>','<title>[QA] ')
    .replace('</body>',badge+'</body>');
  if(page==='index.html'){
    if(!out.includes('action="/contacto.php"'))throw Error('Revisar formulario QA');
    out=out.replace('action="/contacto.php" method="POST"','action="/confirmacion.html" method="GET"')
      .replace(/<form class="contact-form"[\s\S]*?<\/form>/,form=>form
        .replace(/ name="[^"]+"/g,'')
        .replace('Enviar solicitud','Simular envío')
        .replace('<div class="form-grid">','<p><strong>Prueba local.</strong> No se envían datos ni correos.</p><div class="form-grid">'));
  }
  if(page==='confirmacion.html'){
    out=out.replace(/<h1 id="confirmation-title">[\s\S]*?(?=<div class="confirmation-actions")/,
      '<h1 id="confirmation-title">Simulación completada</h1><p>No se enviaron correos ni se guardaron datos.</p>')
      .replaceAll('Solicitud enviada','Simulación de solicitud');
  }
  return out;
}
