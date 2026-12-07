# Nómada Logística

Portal web instalable para gestionar la operación logística de Nómada, desde la preparación de pedidos en bodega hasta el seguimiento de guías, las novedades y las devoluciones.

## Módulos

- **Bodega.** Tablero de guías y despachos, tareas diarias, registro de errores de empaque, mapa de bodega e inventario de insumos con ingresos, egresos y motivos.
- **Seguimiento.** Búsqueda de guías, expediente con historial de estados de Effi y relación de despacho cuando está disponible.
- **Gestión de casos.** Movimientos trans, novedades de Effi, retiros en oficina y cambios de producto, con observaciones y evidencias en los flujos que las admiten.
- **Devoluciones y alertas.** Clasificación de motivos, indicadores por transportadora y consulta de la tasa de devoluciones por fechas.
- **Destinos contraentrega.** Búsqueda de cobertura, configuración de transportadoras habilitadas y efectividad de entrega por municipio y transportadora en los últimos tres meses.
- **Operación diaria.** Pendientes del turno, Logybot, administración de usuarios y sincronización de Effi y Master Key según el rol.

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
| InsForge | Conexión privada a PostgreSQL sobre TLS, migraciones en orden y alta pública desactivada. Crea el primer usuario en Auth y asocia su UUID a un perfil logístico autorizado en `logistica.users`. |
| Evidencias | Bucket privado `nomada-evidencias` y claves disponibles solo en el servidor. El portal protege la descarga por sesión y permisos. |
| Effi | Credencial de consulta e ID de empresa. La sincronización procesa guías, estados y los contactos necesarios para el seguimiento. |
| Google Sheets | Cuenta de servicio con acceso de lectura a Master Key. Configura los rangos de tasa de despacho, avance, meta y fecha de corte, junto con el período. |
| Logybot | Las consultas de texto libre solo se envían al proveedor si habilitas `LOGYBOT_ALLOW_EXTERNAL_TEXT` y configuras la clave del servidor. |

El encabezado permite sincronizar Effi y Master Key según los permisos del usuario. Para automatizar las cargas, usa `POST /api/logistica/sync?fuente=effi` o `POST /api/logistica/sync?fuente=master` con la credencial `SYNC_SECRET` en la cabecera de autorización Bearer.

Para usar Destinos contraentrega con datos operativos, prepara el catálogo fuera del repositorio desde un Excel autorizado. Instala `lxml` en el entorno de Python y ejecuta `python scripts/import-destinations.py "ruta-al-archivo.xlsx"`. Pon el resultado `data/destinos.sqlite` a disposición del servidor como parte del despliegue privado.

El mapa operativo usa `data/plano-bodega.json`. La estructura de cada zona está definida en `lib/warehouse-plan.ts`. Si el despliegue se construye desde Git, guarda una copia privada del plano y del catálogo de destinos en InsForge con `node --env-file=.env.local scripts/publish-operational-data.mts --publish`. Usa `--check` para validar ambos archivos sin conectarte. El portal carga esas copias cuando faltan los archivos locales. Reinicia el servidor después de actualizar el catálogo para que las instancias que ya lo abrieron vuelvan a cargarlo. Los datos de ejemplo del mapa se reservan para la demostración.

## Datos privados

Mantén fuera de Git las credenciales, las claves JSON de Google, los identificadores de recursos privados, las exportaciones, los respaldos y los archivos operativos. Usa datos sintéticos en ejemplos y pruebas. La plantilla de entorno contiene nombres de variables y valores de ejemplo públicos.
