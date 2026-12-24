# Planilla Sindicato de Perfumistas — COTY (Axton)

> Estado: **construida** (2026-12-15; spec confirmada por Willy el mismo día, con merge en verde). Verificada con el
> Tabulado real de 11-2026: 51 legajos y los cinco totales iguales a la planilla armada con el script. Falta que Coni la
> suba al portal. Pantalla y formato aprobados por Willy el 2026-12-15 en la
> spec visual (`SPEC-Coty-Sindicato-Perfumistas-v1.html`, cuatro decisiones con la opción sugerida). Reglas
> de filas, columnas y avisos aprobadas antes, en el brief del 2026-12-01. Ticket TKT-05031.

## 1. Qué es

Un **generador** (modo "Generar Reporte"), sólo para COTY. Arma desde el Tabulado General de Axton la
planilla que COTY sube todos los meses al portal del Sindicato de Perfumistas, con el formato que ese portal
acepta: el `.xls` (Excel 97-2003) que armaba Meta4, con encabezado amarillo en negrita y la hoja `Ayuda`.
Hoy se arma a mano copiando del Tabulado a la planilla vieja de Meta4, porque el portal no toma el export de
Axton.

No cruza contra otro reporte. Lo que controla es que el armado no pierda plata: los totales de la planilla
contra los del Tabulado filtrado (§5).

## 2. Archivo de entrada

**Tabulado General de Axton del mes** (`COTY - Tabulado Gral MM-AAAA.xlsx`), en un casillero propio del
control, leído con el lector tolerante existente (`readTabAxton`) a través de `leerLibro()`. No el export
"Perfumistas" de Axton.

Columnas obligatorias, buscadas por nombre: `Legajo`, `CUIL`, `Convenio`, `Categoría`, `Ingreso`, `Bruto`.
Si falta alguna, **no arma nada** y dice cuál falta y qué columnas trae el archivo.

Los conceptos se buscan por **prefijo de código** del encabezado (`600000 - ...`). Un concepto que no está
como columna vale 0 (en el mes no se liquidó), salvo el caso del aviso de §4.

## 3. Reglas de filas y columnas (aprobadas, no se tocan)

- **Filtro:** sólo filas con convenio `157/91 Perfumistas`, aplicado **antes** de sumar: el 600000 es también
  la cuota de Viajantes.
- **Una fila por legajo**, sumando todos los recibos del mes de ese legajo (`groupRowsByLegajo` +
  `sumColumn`, clave `makeLegajoKey(mapping.legajoKeyMode)`). Entran las bajas y los legajos con bruto 0.
  Sin fila de totales. Orden ascendente por legajo.
- **16 columnas**, con los encabezados literales de la planilla aceptada:

| # | Encabezado | De dónde sale | Tipo de celda |
|---|---|---|---|
| 1 | `Legajo` | Legajo del Tabulado | número |
| 2 | `Apellido y Nombre` | Tabulado | texto |
| 3 | `CUIL` | Tabulado, sin guiones | número |
| 4 | `RAZON SOCIAL - EMPLEADOR` | fijo `Coty Argentina S.A.` | texto |
| 5 | `Lugar de trabajo` | fijo `Av.del Libertador 8620 Piso 6 ` (con el espacio final) | texto |
| 6 | `CATEGORIA` | `Categoría` del Tabulado | texto |
| 7 | `SUELDO BRUTO` | `Bruto` | número |
| 8 | `SUELDO BASICO` | 1000 + 3513 | número |
| 9 | `ANTIGÜEDAD` | `Ingreso` (fecha) | fecha |
| 10 | `Cuota Sindical $` | 600000: el descuento sale en positivo y la devolución en negativo (D-169) | número |
| 11 | `Cuota Solidaria $` | 600015 | número |
| 12 | `Contribucion Empresa $` | 880104 | número |
| 13 | `Sind. Optativo Perfumistas s/SAC` | 600004 | número |
| 14 | `Vacaciones` | 2250 | número |
| 15 | `S.A.C.` | 2804 + 2805 + 2808 + 2809 (no el 503320) | número |
| 16 | `Observaciones` | vacía | — |

- **Códigos fijos** en el módulo (`DEFAULT_PERFUMISTAS_CONFIG`), como Saldo de vacaciones: sin editor en el
  Paso 2. Una renumeración se arregla en ese único lugar.
- La hoja `Ayuda` dice para ANTIGÜEDAD "En cantidad de meses", pero la planilla lleva la fecha de ingreso
  (decisión 1 del brief: es lo que mandaba Meta4 y el portal aceptó). Se copia tal cual.

## 4. Avisos (no frenan la descarga)

- Legajo con S.A.C. y cuota sindical pero sin 600004: el 600004 sale en 0 y se avisa.
- Un concepto `28xx` de aguinaldo que no está en la lista del S.A.C. (puede faltar plata en la columna).
- Legajo sin `Categoría` o sin `Ingreso`: la celda queda vacía (no se inventa) y se avisa.

**[cambió el 24/12/2026; ver D-145]**
- **Cuota devuelta:** sale en negativo y se nombra al empleado. Antes salía en positivo. Willy confirmó
  que va en negativo. Con qué signo vienen los descuentos lo dice el archivo: el de COTY los trae en positivo (D-169).
- **Un importe que no se puede leer:** el titular dice «No la subas todavía» y el aviso nombra la celda.
- **Dos columnas del mismo concepto** se suman y se avisa.
- **Un total que no cierra contra el Tabulado:** el titular dice «No la subas todavía» y no «lista para descargar». La
  descarga no se frena.

## 5. Pantalla y archivo

- **Tarjeta** "Planilla Sindicato Perfumistas" en COTY → Generar Reporte, junto a Saldo de vacaciones.
- **Resultado:** resumen con cantidad de legajos y totales de control (bruto, básico, las tres cuotas, 600004,
  vacaciones, S.A.C.) de la planilla contra el Tabulado filtrado, los avisos, y la planilla en pantalla.
  Piezas estándar (Resumen + Planilla).
- **Archivo:** `Sindicato Perfumistas MM-AAAA.xls`, Excel 97-2003. Hoja `Datos` con fila 1 de encabezados
  en negrita, fuente Arial, fondo amarillo; hoja `Ayuda` con las 15 filas de la planilla aceptada (texto
  genérico, sin datos de personas). Como SheetJS no escribe estilos en `.xls` y ExcelJS no escribe `.xls`,
  la app lleva un escritor propio de `.xls` (BIFF8) acotado a lo que esta planilla usa: dos hojas, texto,
  número, fecha y un formato de encabezado.
- Período: sale del Tabulado; si no coincide con el elegido en la app, avisa y usa el del archivo.

## 6. Guardrails

- Se puede tocar: el módulo nuevo del control, su parser o lector si hace falta, su ficha en
  `js/ui/fileTypes.js`, su entrada en `js/controls/registry.js`, el escritor `.xls` nuevo en
  `js/exports/`, tests y fixture nuevos, la cadena `test:unit`, el conteo de `controlsRegistryScope`,
  `ESTADO.md`, `CHANGELOG.md` y esta spec.
- No se toca: `readTabAxton`, `leerLibro()`, `consolidate.js`, `fileUpload.js`, `controlsWizard.js`, ni
  ningún otro control. Si hace falta cambiar algo compartido, se para y se consulta.
- Ningún archivo real de COTY entra al repo. Tests y fixture con datos inventados (jugadores de Banfield).

## 7. Comportamientos a preservar

- `npm run test:unit` completo en verde, y los e2e que corren en fixture.
- Los otros controles de COTY (Saldo de vacaciones, Contabilidad Desglosada) se siguen ofreciendo igual y
  ningún otro cliente ve la tarjeta nueva.

## 8. Evals

1. Test unitario con Tabulado inventado: filtro de convenio con un legajo de Viajantes que tiene 600000 y no
   entra; legajo con dos recibos que se suman; baja y bruto 0 que entran; concepto ausente que vale 0; cada
   uno de los tres avisos; columna obligatoria faltante que corta con el nombre de la columna.
2. Test del escritor `.xls`: el archivo se vuelve a leer (SheetJS) con las dos hojas, los 16 encabezados,
   tipos de celda (número, fecha, texto) y la fila 1 en negrita con fondo amarillo.
3. Contra el Tabulado real de noviembre 2026 (fuera del repo): 51 filas y totales iguales a la planilla
   generada por el script y a la manual: bruto 131.127.666,06; básico 88.398.359,38; cuota sindical
   179.978,43; solidaria 1.654.267,21; contribución 883.983,58. Diferencias conocidas con la manual: el S.A.C.
   de un legajo de baja (la manual lo tenía en 0), categorías y la fecha de antigüedad.
4. El `.xls` generado se abre en LibreOffice sin aviso de formato.

## 9. Autonomía

- Decido solo: nombres internos, estructura del módulo, cómo se arma el BIFF8, textos de ayuda de la tarjeta.
- Consulto: cualquier cambio a las reglas de §3 y §4, un dato del Tabulado de noviembre que no cierre con los
  totales de §8, o tocar algo de la lista "No se toca".

## 10. Condición de salida

Paro cuando pasan los evals 1, 2 y 4, el 3 da los totales de §8, y el PR está mergeado en `main` con CI en
verde (como pide el repo). No sigo con la columna "Financiación Proveeduría", con un editor de códigos, con
el cálculo de antigüedad en meses ni con otro cliente. Queda afuera de esta spec y abierto: cómo descuenta
Axton el 600004 sobre el aguinaldo de diciembre (consulta con Moni) y la prueba de Coni en el portal, que es
lo que cierra el ticket.
