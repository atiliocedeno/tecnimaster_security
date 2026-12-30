export const origin = 'https://tecnimastersecurity.com';
export const services = [
  {
    slug:'gps-vehicular', title:'GPS vehicular autogestionable', image:'equipos/gps-app-phone.webp',
    intro:'Consulta la ubicación de tu auto desde el celular y recibe alertas en tiempo real. Tú haces el seguimiento desde la plataforma GPS 4G.',
    details:[
      ['¿Qué incluye el primer año?', 'El equipo GPS, un año de acceso a la plataforma y un año de datos para el dispositivo. Consulta las condiciones de renovación antes de contratar.'],
      ['¿Puedo usarlo para más de un auto?', 'Indica cuántos vehículos necesitas rastrear para que el equipo confirme los dispositivos y accesos necesarios.'],
      ['¿Cuándo elegir monitoreo?', 'Si quieres asistencia de un operador ante un robo, revisa el plan de monitoreo 24/7. La autogestión está pensada para quien prefiere revisar el mapa y las alertas por su cuenta.']
    ]
  },
  {
    slug:'monitoreo-gps-24-7', title:'Monitoreo GPS 24/7', image:'portada/auto-3.webp',
    intro:'Cuenta con un equipo de atención de emergencias a cualquier hora. Ante un robo, puedes solicitar apoyo para el seguimiento GPS de tu vehículo.',
    details:[
      ['¿Qué cambia frente al GPS autogestionable?', 'Con la autogestión consultas el mapa por tu cuenta. El plan de monitoreo incorpora atención de emergencias para ayudarte a gestionar el incidente.'],
      ['¿Qué hago si me roban el auto?', 'Ponte a salvo y avisa a las autoridades. Llama al +56 9 5610 0303 con la patente y el modelo para solicitar seguimiento. Evita perseguir el vehículo.'],
      ['¿Sirve mi GPS actual?', 'Indica la marca y el modelo del equipo instalado para revisar su compatibilidad con la plataforma y el plan.']
    ]
  },
  {
    slug:'inmovilizador-biometrico', title:'Inmovilizador biométrico', image:'equipos/biometrico-caja.webp',
    intro:'Autoriza el arranque con tu huella. El cortacorriente biométrico añade una segunda comprobación para que tener la llave no sea suficiente.',
    details:[
      ['¿Cómo funciona al subir al auto?', 'El lector comprueba tu huella para habilitar el arranque. No tienes que memorizar una clave ni llevar un chip adicional.'],
      ['¿Qué pasa si comparto el vehículo?', 'Indica cuántas personas conducen habitualmente para confirmar el registro de huellas y las opciones de acceso del equipo Aiotec EN-14.'],
      ['¿También muestra la ubicación?', 'La biometría controla el arranque. Para consultar la ubicación del auto desde el celular necesitas un sistema GPS.']
    ]
  },
  {
    slug:'antiportonazo-chip-presencia', title:'Antiportonazo con chip de presencia', image:'equipos/antiportonazo-caja.webp',
    intro:'El inmovilizador reconoce un chip que llevas contigo. Al guardarlo separado de las llaves, añades una barrera si alguien se las lleva.',
    details:[
      ['¿Dónde llevo el chip?', 'Llévalo contigo, por ejemplo en un bolsillo separado del llavero. Si lo dejas dentro del vehículo, pierde la ventaja de separarlo de las llaves.'],
      ['¿En qué se diferencia del lector de huella?', 'El chip se detecta por proximidad. El biométrico requiere presentar una huella autorizada. La elección depende de cómo prefieres identificarte.'],
      ['¿Qué debo consultar antes de instalarlo?', 'Confirma la compatibilidad con el tipo de encendido de tu vehículo, el procedimiento ante la pérdida del chip y las opciones para conductores adicionales.']
    ]
  },
  {
    slug:'laminas-seguridad', title:'Láminas de seguridad para autos', image:'equipos/lamina-rollo.webp',
    intro:'La lámina se adhiere al vidrio y ayuda a retener los fragmentos en caso de rotura. Reduce la dispersión de cristales hacia el interior del auto.',
    details:[
      ['¿Qué vidrios cubre la instalación?', 'La propuesta contempla cuatro ventanas laterales y la luneta trasera. Si tu auto tiene cristales fijos adicionales, consulta la cobertura para tu modelo.'],
      ['¿La lámina evita que se rompa el vidrio?', 'El vidrio puede romperse. La función de la película es ayudar a mantener los fragmentos unidos tras el impacto.'],
      ['¿Qué datos hacen falta para cotizar?', 'Comparte marca, modelo, año y cantidad de puertas. Si ya tienes una película instalada, indícalo para evaluar si es necesario retirarla.']
    ]
  }
];

export function servicePage(item, home) {
  const {slug,title,image,intro,details} = item;
  const url = origin+'/'+slug+'/';
  const heading = title+' en Santiago';
  const business = JSON.parse(home.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  const graph = {'@context':'https://schema.org','@graph':[
    business,
    {'@type':'Service','@id':url+'#servicio',name:title,serviceType:title,url,description:intro,
      provider:{'@id':business['@id']},areaServed:'Santiago, Chile',image:origin+'/assets/img/'+image},
    {'@type':'BreadcrumbList',itemListElement:['Inicio','Equipos',title].map((name,i)=>({
      '@type':'ListItem',position:i+1,name,item:[origin+'/',origin+'/#features',url][i]
    }))}
  ]};
  const visual = slug==='gps-vehicular'
    ? home.match(/<div class="gear-device">[\s\S]*?<\/div>/)[0].replace('src="assets','src="/assets').replace('loading="lazy"','fetchpriority="high"')
    : '<img class="photo" src="/assets/img/'+image+'" alt="'+title+'" fetchpriority="high">';
  return `<!doctype html>
<html lang="es-CL"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${heading} | TecniMaster</title>
<meta name="description" content="${intro}">
<link rel="canonical" href="${url}">
<link rel="icon" href="/assets/img/favicon.png">
<meta property="og:locale" content="es_CL"><meta property="og:type" content="website">
<meta property="og:title" content="${heading} | TecniMaster">
<meta property="og:description" content="${intro}"><meta property="og:url" content="${url}">
<meta property="og:image" content="${origin}/assets/img/${slug==='gps-vehicular'?'portada/auto-3.webp':image}">
<meta name="twitter:card" content="summary_large_image">
<link rel="stylesheet" href="/assets/css/service.css">
<script type="application/ld+json">${JSON.stringify(graph)}</script>
</head><body>
<header><a href="/"><img src="/assets/img/portada/logo.webp" width="132" height="60" alt="TecniMaster Security"></a><a href="/#features">← Volver a equipos</a></header>
<main><section class="intro"><div><small>Seguridad vehicular · Santiago</small>
<h1>${heading}</h1><p>${intro}</p>
<a class="cta" href="https://wa.me/56956100303?text=${encodeURIComponent('Hola, TecniMaster. Quiero cotizar '+title+'. Mi vehículo es: ')}" rel="noopener noreferrer" target="_blank">Cotizar por WhatsApp ↗</a>
</div>${visual}</section>
<section class="questions">${details.map(([q,a])=>`<article><h2>${q}</h2><p>${a}</p></article>`).join('')}</section>
<nav aria-label="Otros servicios"><h2>Otras soluciones para tu vehículo</h2>
${services.filter(s=>s!==item).map(s=>`<a href="/${s.slug}/">${s.title} →</a>`).join('')}</nav>
</main><footer><strong>TecniMaster Security</strong><p>Av. Manuel Antonio Matta 130, Santiago, Chile</p>
<a href="tel:+56956100303">+56 9 5610 0303</a> · <a href="/#contact">Consultar disponibilidad</a></footer>
</body></html>`;
}
