**Estado:** implementado — control `piano_asiento` del `CONTROL_REGISTRY`, cubierto por
`tests/pianoAsientoControl.test.js` (datos ficticios). Verificado el 2026-12-04 contra el "Totales de
Concepto" real de noviembre 2026 y las dos tablas maestras reales (ver §6). Falta que lo use un analista
con un mes nuevo y que Piano reciba el archivo.

# Asiento Piano (Axton)

**Qué es:** un control de **generación** (`mode: 'Generar Reporte'`, `tabRequired: false`), sólo para el
cliente de código `PIANO`. Entra el "Totales de Concepto" de Axton y sale el asiento contable mensual de
sueldos con el layout que Piano ya recibe (`asiento_piano_MM-AAAA`). Lo único que controla —porque es lo
único controlable sin otro archivo— es que el asiento **cierre** (DEBE = HABER al centavo) y que cada línea
de resultado tenga función y departamento.

Viene de un prototipo HTML standalone que armó el equipo (`docs/traspaso-controles-equipo.md`). El
prototipo, su guía y el LEEME **no van al repo**: traen datos del cliente.

## 1. Alcance y asignación

- `scope: 'cliente'`, `scopeMeta.clients: ['PIANO']`. Por código y **no por sistema de origen**: lo pidió
  Willy, para que lo vea Piano se haya dado de alta como Meta4 o como Axton.
- Nada confidencial de Piano en el repo: ni la razón social, ni el plan de cuentas, ni los nombres de
  sectores o calificaciones, ni importes. Los tests usan cuentas, sectores y montos inventados.

## 2. Archivos

1. **Totales de Concepto** (`totales_concepto_asiento_file`), bajado de Axton con **"Liquidación: Todas"**
   para que entre también la liquidación de provisiones. Mismo reporte que la Contabilidad Desglosada de
   COTY, pero leído con `parseTotalesConceptoAsiento`, que además exige `Codigo Debe`, `Codigo Haber`,
   `Sector Interno` y `Cal. Profesional`. Si las dos columnas de código vienen vacías en todas las filas
   (el export se bajó sin ellas), corta con un error que lo dice.
2. **Tablas maestras de Axton** — Sector Interno (da la función, `ID_FU`) y Calificación Profesional (da el
   departamento, `DEPTO`). No son archivos de la corrida: se suben una vez en el recuadro "Tablas de Piano"
   del Paso 2 y quedan en `controlConfigs` (`piano_asiento_config`), que viaja con el seed. Arriba del
   recuadro hay un cartel **siempre visible**, en cada carga: si en Axton se creó un sector o una
   calificación nueva, hay que reemplazar la tabla antes de generar (pedido de Willy).
   - El código se toma de la columna "Reducido" cuyos valores son todos numéricos (en Sector Interno es
     una y en Calificación Profesional es otra). Si ninguna lo es, o si un nombre aparece dos veces con
     códigos distintos, la tabla no se acepta.

## 3. Reglas del armado

1. **Qué filas entran.** Todas, salvo: "Nada al asiento" en alguna cuenta; la misma cuenta al Debe y al
   Haber (no mueve saldo); sin código de cuenta en un lado (casi siempre cantidades); importe ilegible. Cada
   excluida sale en Planilla › Excluidas con su motivo. Una fila sin legajo pero con cuentas entra; una de
   totales del export, no.
2. **Imputación.** El importe va al Debe del `Codigo Debe` y al Haber del `Codigo Haber`, con su signo (el
   menos puede venir adelante o al final). Se agrupa por cuenta + centro de costo + función + departamento
   y cada grupo se netea: saldo deudor a DEBE, acreedor a HABER. Un grupo que netea en cero queda con 0 y 0.
3. **Dimensiones.** Centro de costo a 4 dígitos. Cuentas patrimoniales (empiezan con 1, 2 o 3): función
   `00` "Desconocido" y departamento vacío. Cuentas de resultado: función y departamento (2 dígitos) de las
   tablas. Un sector o calificación que no esté en la tabla **no se completa**: la línea sale sin código y
   listada, y el control no sale verde.
4. **Nombre de cuenta.** Si un código viene con dos nombres, todas sus líneas salen con el primero y se
   avisa.
5. **Importes en centavos**, para que el total del Resumen sea exactamente el del archivo.

## 4. Resultado y semáforo

- `unit: 'cuenta'` (línea del asiento). `unitsWithDiff` = líneas sin código si cierra; todas si no cierra.
- `semaforoFloor: 'warn'` mientras haya líneas sin función o departamento, movimientos sin centro de
  costo (D-107) o filas con sus dos cuentas y sin importe legible (D-140). Las filas sin cuenta en un lado no
  cambian el color: el Resumen las lista por concepto y dice qué cuenta falta. Cero filas imputables es `{ error }`, no un asiento vacío que "cierra" (D-046 p5).
- `ownTolerance`: un asiento cuadra al centavo; no usa el monto de diferencia del cliente.

## 5. Exportes

- **Asiento Piano** `asiento_piano_MM-AAAA.xlsx` (contrato `piano_asiento`, `audience: 'finanzas'`):
  CUENTA, NOMBRE_CUENTA, C COSTO, ID_FU, NOMBRE_FUNCION, DEPTO, NOMBRE_DEPTO, DEBE, HABER, una fila en
  blanco y la de totales. Sin legajo ni nombres. Willy eligió `.xlsx` en vez del `.xls` del prototipo.
- **Respaldo del cálculo** `asiento_piano_MM-AAAA_control.xlsx` (`payroll`, lleva legajos): Asiento,
  Detalle (cada movimiento con su lado y su línea), Excluidas y Observaciones.

## 6. Verificación

Contra el export real de noviembre 2026 y las dos tablas reales: el módulo da el **mismo asiento que el
prototipo**, línea por línea y al centavo (misma cantidad de líneas, claves, nombres e importes), cierra, y
sin la liquidación de provisiones reproduce exacto las cifras que el equipo dejó en su LEEME. Auditado por
separado con una reimplementación independiente desde el HTML del prototipo. Los números del caso no se
escriben acá: Piano es confidencial y el repo es público.

## 7. Abierto

- Confirmar contra el `asiento_piano_11-2026` que recibió Piano que las cuentas de provisiones (que entran
  con "Liquidación: Todas") van en el asiento, como dice la guía del equipo.
- Si el sistema contable de Piano necesita el `.xls` viejo o el formato de importe con "$", en vez del
  `.xlsx` actual.
- ~~Si el analista vuelve a guardar el Totales como `.xlsx` con formato de miles sin decimales, el lector
  compartido toma el texto formateado (deuda del parser común, también de COTY).~~ **[resuelto el 24/12/2026: el
  lector toma el número de la celda; ver D-143]**. Ese `.xlsx` puede no traer el período, y ahí la app no puede avisar
  si es de otro mes.
