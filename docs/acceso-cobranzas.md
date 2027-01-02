# TecniMaster Cobranzas · Control de acceso

Parche de desarrollo para los archivos de acceso de la versión 8c64b06. El ZIP contiene el parche y una copia de los archivos modificados. Aplicar solo una de las dos opciones. No es un instalador de producción.

## Validación en una rama limpia

Desde la raíz del repositorio y con el parche extraído fuera de la carpeta de trabajo, ajustar la ruta del archivo.

```bash
git apply --check ../acceso.patch && git apply ../acceso.patch
node --test --test-concurrency=2 tests/*.test.mjs
node_modules/.bin/tsc --noEmit
npm run build
python3 tests/access-ui.py
```

El último paso requiere Playwright para Python y su instalación de Chromium. Quedó pendiente la ejecución visual de escritorio y móvil. Usa respuestas simuladas. La demo de Vercel conserva su acceso a datos ficticios y omite el login, por lo que la validación del acceso requiere la compilación normal con un servidor de pruebas aislado.

## Política

- Una cuenta administrativa. Cada inicio genera una sesión independiente. Cerrar sesión revoca la sesión actual.
- 15 minutos sin actividad con aviso durante el último minuto. El botón de continuación mantiene el formulario abierto. Las lecturas periódicas no renuevan el plazo. A las 8 horas se exige volver a entrar. Guardar antes de ese límite.
- Cinco fallos por origen dentro de una ventana fija de 15 minutos activan 15 minutos de bloqueo desde el quinto fallo. El acceso correcto reinicia los fallos del origen y de la cuenta. No desbloquea otros orígenes.
- Cuando los fallos del acceso administrativo suman al menos cinco y superan los del origen actual, se añade una pausa compartida de 10 segundos. El bloqueo por origen sigue teniendo prioridad.
- Los registros de control usan identificadores derivados y el identificador aleatorio de sesión. El servidor limpia registros expirados al iniciar sesión. El arranque crea access_sessions de forma aditiva. Las sesiones anteriores al cambio requerirán volver a ingresar.

## Antes de desplegar en HostGator

Verificar copia recuperable y probar primero en un entorno aislado. El servicio Node debe seguir escuchando en 127.0.0.1. En el bloque HTTPS de cobranza.tecnimastersecurity.com, dentro de la ubicación existente de /api/cobranza, añadir la línea siguiente conservando las demás cabeceras efectivas. Si se heredan desde otro bloque, revisar la herencia de proxy_set_header.

```nginx
proxy_set_header X-Tec-Client-IP $remote_addr;
```

Validar con nginx -t. Solo tras confirmar que Nginx sobrescribe la cabecera con la dirección del cliente, configurar TEC_NGINX_CLIENT_IP=1 en el entorno privado del servicio. Sin esa opción todos los clientes detrás de Nginx comparten el límite. Con la opción activa, una cabecera ausente o inválida provoca HTTP 503. Si hay otro proxy delante, revisar antes el origen de la dirección.

Desplegar juntos el servidor y el frontend compilado de Cobranzas. Verificar acceso, cierre y API protegida en un entorno de prueba. El webhook y la portada quedan fuera del cambio. Para revertir, volver a la versión previa de ambos componentes y la configuración anterior, sin borrar tablas ni restaurar datos financieros. La versión anterior no consulta la revocación de sesiones, por lo que se debe planificar la invalidación de cookies antes de revertir.
