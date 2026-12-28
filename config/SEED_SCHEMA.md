# Esquema del seed de configuración

> El archivo real (`hya-controles-config.seed.json`, 22 clientes) vive en la raíz del repo y se publica con la app — ver `DECISIONS.md` D-010. El ejemplo anonimizado que existió en `config/hya-controles-config.example.json` se borró (D-012); este documento describe el esquema para referencia, y los tests que necesitan un seed de prueba lo arman en memoria.

## Campos de nivel raíz

| Campo | Tipo | Descripción |
|---|---|---|
| `schemaVersion` | number | Versión de la estructura del archivo. Un import rechaza el archivo si no coincide con lo que la app sabe leer. |
| `configVersion` | number | Versión del contenido (sube cada vez que Willy exporta desde admin). Un import avisa si el archivo es más viejo que el ya cargado. |
| `updatedAt` | string (`YYYY-MM-DD`) | Fecha del último export. |
| `updatedBy` | string | Quién lo exportó. |
| `_about` | string | Nota libre, no la lee la app. El export la conserva. |
| `sourceSystems` | array | Catálogo de sistemas de origen soportados (`meta4`, `axton`). |
| `teams` | array | Equipos de analistas (`code`, `lead` — `lead` puede ser `null` si el equipo todavía no tiene referente asignado). |
| `consultants` | array | Catálogo de consultores/as conocidos (`{ name }`), incluye a quienes todavía no tienen un cliente asignado. Se usa para autocompletar el alta de cliente. |
| `clients` | array | Los clientes de la cartera — ver abajo. |
| `controlConfigs` | array | Configuración de controles por cliente (T5 de `PLAN_v2.md`). Forma en las notas de abajo. |
| `catalogs` | array | Catálogos de conceptos por cliente, si se distribuyen por seed en vez de por import individual. |
| `_pendingReview` | array | Notas de lo que falta relevar o confirmar. No la lee la app — es para uso humano. El export la conserva, igual que cualquier otro campo de este nivel que la app no conozca. |

## Cliente (`clients[]`)

| Campo | Tipo | Descripción |
|---|---|---|
| `code` | string | Identidad estable (D-004). Mayúsculas, sin espacios. **No se renombra una vez distribuido.** |
| `name` | string | Nombre para mostrar. |
| `team` | string | `code` de un equipo en `teams[]`. |
| `consultant` | string | Consultor/a asignado. |
| `complexity` | number | 1-5, informativo. |
| `pays` | number | Dotación (cantidad de legajos). Si no es un número, el import la deja vacía y lo avisa. |
| `ccts` | string[] | Convenios colectivos aplicables — usado por controles `scope: 'convenio'`. |
| `entityCount` | number | Cantidad de entidades legales. `1` si el cliente es una sola razón social. |
| `sourceSystem` | `"meta4"` \| `"axton"` | Determina qué adaptador de parsing usa. |
| `vistaResultados` | object | Con qué arranca el Detalle de los controles del paquete (D-221): `vista` (`categoria`, `cuadro`, `todo`), `respondo` (`categoria`, `legajo`) y `rojoPct` (0 a 100). Lo que falta vale `categoria`, `categoria` y `5`. |
| `migratedAt` | string \| null | Fecha de migración de sistema de origen, si aplica. |
| `active` | boolean | Si el cliente está activo en la cartera publicada. Ocultar un cliente es de cada navegador (D-150): el export deja este valor como vino en el último seed, y el cliente oculto sale igual. Uno que sólo existe en el navegador de quien exporta y está oculto no sale. |
| `attributes` | object | Booleanos que alimentan `appliesWhen` de los controles (T4): `paymentUsd`, `pluriempleo`, `holding`, `retroactividad`, `confidential`, `downloadF572`. (`f1359` se sacó del modelo — no correspondía a ningún control real, ver D-012.) |

## Notas

- El import (T3) hace upsert de `clients`, `sourceSystems` y `teams` por `code` — nunca toca `controlRuns`, `controlRunFiles`, `controlRunResults` ni `clientCatalogs` (ver ARCHITECTURE §6).
- **Los datos de empleados no viajan.** Cada configuración declara en el registry qué campos son de personas (`personalFields`: los legajos que van a otra área, los jubilados del Control de Netos, el mail de contacto del PAF), y los parámetros del paquete Meta4 en `PARAMS_SOLO_LOCALES`, con su motivo. El export los saca. El import no los toma aunque el archivo los traiga (y lo avisa), no los cuenta como diferencia y conserva los que haya en el navegador.
- Los motivos de los demás parámetros y los de los controles forzados sí viajan: son texto libre, y antes de exportar se muestran todos para revisarlos.
- Los campos de un cliente que la app no conoce (`complexity`, `migratedAt`, o uno nuevo) se conservan al exportar.
- `controlConfigs[]` tiene la forma `{ clientCode, controlId, status, overrideReason, params }` — ver ARCHITECTURE §4 y T5 de `PLAN_v2.md`.
