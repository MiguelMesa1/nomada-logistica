# Nómada Logística

Portal web para administrar inventario de insumos, guías, PQRS, devoluciones y retiros en oficina. Incluye cobertura contraentrega por transportadora, un tablero de tareas y un panel de ventas por Post ID.

## Ejecutar en local

Requiere Node.js 22.18 o posterior.

```sh
npm ci
npm run dev
```

Abre [la aplicación local](http://127.0.0.1:3000). Sin credenciales de integración, el desarrollo usa cuentas y registros de demostración. Las operaciones de la demostración se guardan en memoria hasta reiniciar el servidor. El catálogo de ejemplo contiene coberturas ficticias.

```sh
npm run check
npm test
npm run build
```

## Instalar en el celular

Abre la aplicación publicada por HTTPS. En Android, usa **Instalar aplicación** en Chrome. En iPhone, abre Safari, toca **Compartir** y elige **Agregar a Inicio**. Si aparece **Abrir como app web**, actívalo antes de agregar. Se requiere conexión para consultar datos y guardar cambios.

## Configuración operativa

Copia `.env.example` a `.env.local` para desarrollo o configura las variables en el gestor de secretos del alojamiento. Usa `NOMADA_DEMO=false` con datos operativos.

| Integración | Configuración |
| --- | --- |
| InsForge | Conexión privada a PostgreSQL sobre TLS, migraciones en orden y alta pública desactivada. Crea el primer usuario en Auth y asocia su UUID a un perfil autorizado en `logistica.users` o `nomada.profiles`. |
| Evidencias | Bucket privado `nomada-evidencias` y claves disponibles solo en el servidor. El portal protege la descarga por sesión y permisos. |
| Effi | Credencial de consulta e ID de empresa. La sincronización procesa guías, estados y los contactos necesarios para el seguimiento. |
| Google Sheets | Cuenta de servicio con acceso de lectura a las hojas de ventas y Master Key. Configura las pestañas, los rangos y el período en las variables de entorno. |
| Logybot | Las consultas de texto libre solo se envían al proveedor si habilitas `LOGYBOT_ALLOW_EXTERNAL_TEXT` y configuras la clave del servidor. |

Para programar cargas, envía `POST /api/sync` para ventas y `POST /api/logistica/sync?fuente=effi` o `?fuente=master` para logística. Envía la credencial `SYNC_SECRET` en la cabecera de autorización Bearer.

Para usar Destinos contraentrega con datos operativos, prepara el catálogo fuera del repositorio desde un Excel autorizado. Instala `lxml` en el entorno de Python y ejecuta `python scripts/import-destinations.py "ruta-al-archivo.xlsx"`. Pon el resultado `data/destinos.sqlite` a disposición del servidor como parte del despliegue privado.

El mapa incluye una distribución de ejemplo. Para usar un plano operativo, entrega `data/plano-bodega.json` al servidor de forma privada. La estructura de cada zona está definida en `lib/warehouse-plan.ts`.

## Formato de las hojas de ventas

| Pestaña | Campos |
| --- | --- |
| `VENTAS` | `pedido_id`, `fecha_venta`, `post_id`, `ciudad`, `valor_total`, `estado`. Opcionales `departamento` y `actualizado_en`. |
| `CATALOGO_POST_IDS` | `post_id` y `nombre_creativo`. Opcionales `campana`, `producto` y `activo`. |
| `ALIAS_CIUDADES` | Opcional. `alias`, `ciudad_canonica` y `departamento`. |

Guarda los Post ID como texto para preservar los ceros iniciales. Usa fechas comerciales de Colombia y montos en COP.

## Datos privados

Mantén fuera de Git las credenciales, las claves JSON de Google, los identificadores de recursos privados, las exportaciones, los respaldos y los archivos operativos. Usa datos sintéticos en ejemplos y pruebas. La plantilla de entorno contiene nombres de variables y valores de ejemplo públicos.
