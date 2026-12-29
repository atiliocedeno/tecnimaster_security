# TecniMaster · Entornos

## Vercel para QA

La rama main alimenta el sitio de pruebas en https://tecnimaster-security.vercel.app/. La configuración de Vercel compila con VITE_TEC_QA=1. El formulario valida en el navegador y abre una confirmación simulada. No se incluye PHP en dist. Los enlaces externos de contacto siguen siendo reales.

La aplicación de Cobranza usa las variables propias del proyecto en Vercel (DATABASE_URL, SESSION_SECRET, COBRANZA_USERNAME y COBRANZA_PASSWORD_HASH). El alias estable usa la configuración del entorno Production de Vercel. Los previews de ramas no permiten acceder a Cobranza. El adaptador crea el esquema tm_cobranza_qa si no existe y aplica migraciones en el primer uso de base de datos. Requiere permisos para crear el esquema o que el administrador lo prepare antes. No usa las tablas de tm_cobranza ni de public. Usar solo datos ficticios. No transportar claves desde la VPS ni copiar un Excel real a QA.

Para verificar, ejecutar npm ci, npm test, npx tsc --noEmit y VITE_TEC_QA=1 npm run build. Comprobar el distintivo PRUEBAS, el flujo Simular envío y el acceso de QA en /cobranza/. No probar llamadas, envíos de WhatsApp ni pagos reales.

## HostGator para producción

El sitio público de HostGator utiliza los HTML de la raíz, assets, robots.txt, sitemap.xml y contacto.php. Conservar el bloque PHP gestionado por cPanel en .htaccess. Respaldar antes de publicar. Nunca copiar el repositorio completo a public_html.

Cobranza en la VPS usa scripts/hostgator.mjs, su propio estado persistente y el servicio tec-cobranza. Compilar con Vite sin VITE_TEC_QA. Los scripts de instalación inicial no están diseñados para actualizar servidores existentes. La configuración y las credenciales permanecen en la VPS.
