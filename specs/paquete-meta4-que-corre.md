# Paquete Meta4: qué puede correr y qué pide cada control

Estado: construido (04/12/2026)

## Para qué

Hoy la pantalla Paquete Meta4 ya lee la carpeta, lista las tablas y marca cada control como "listo" o "no puede correr". Le faltan tres cosas para que el analista la use solo:

1. Distinguir el control que corre igual pero sin mirar algo (le falta una tabla que no es imprescindible) del que tiene todo. Hoy los dos dicen "listo" y la diferencia aparece recién en las notas del resultado.
2. Pedir ahí mismo lo que se puede completar en el momento (un concepto, un archivo del período) en vez de dejar el control en "no puede".
3. Mostrar, dentro de cada control, qué parámetros del cliente usa y con qué valor, para que el analista vea antes de correr si algo está fuera de la norma.

## Los cuatro estados

Se calculan con lo que ya declara cada control en `NECESIDADES` más tres datos nuevos por control.

| Estado | Cuándo | Qué ve el analista | ¿Corre? |
|---|---|---|---|
| Listo | Tiene todas las tablas, columnas, meses y conceptos, y todas las tablas optativas. | Nada más que el nombre y los parámetros que usa. | Sí, tildado. |
| Listo con menos | Tiene lo obligatorio, pero falta una tabla o columna optativa. | Una línea con lo que no va a mirar ("el banco va a salir sin nombre"). La misma línea sale en el resultado. | Sí, tildado (P4). |
| Necesita un dato | Lo único que falta se puede completar en la pantalla: el concepto del neto, o un archivo del período. | El campo para completarlo, dentro del control. | Cuando se completa. |
| No puede | Falta algo que sólo da una extracción nueva: tabla, columna, meses de pagos, sociedad en el acumulado. | El motivo y qué hacer ("pedilo de nuevo en monday con versión nueva"). | No. |

Datos nuevos en `NECESIDADES` de cada control:

- `opcionales`: tabla o columna → texto de lo que no mira sin ella. Hoy esos textos están sueltos en cada `runM4p*` como notas; se suben a la declaración para poder mostrarlos antes de correr. Lista inicial en la tabla de abajo.
- `pide`: lo que se puede completar en pantalla. Por ahora uno solo: el concepto del neto (01 y 17), que se guarda como el parámetro `neto_por_concepto` que ya existe (P3). Otros conceptos faltantes (jubilación, ley, obra social del 02) siguen siendo "no puede": no hay parámetro para ellos y no se inventa uno.
- `archivos`: archivos del período que no vienen en el paquete. Vacío para los nueve controles de hoy; el primero sería el TXT de SICORE del 15. **Desde el 05/12/2026** lo usan el 10, el 12 de la planilla (`planilla`) y el 20 (`acreditacion`): sin el archivo el control queda en "necesita un dato" y la pantalla lo pide en la zona "Archivos del período" (spec del importador §15.2).

**Desde el 24/12/2026 (D-144):** una tabla que llegó cortada, o que siempre tiene datos y vino vacía, cuenta como que no vino. Los controles que la necesitan no corren.

`evaluarNecesidades` pasa de devolver una lista de motivos a devolver `{ estado, motivos, sinMirar, pide }`. Al correr, cada control sigue revalidando como hoy.

## Qué usa cada control (los nueve de hoy)

| Control | Optativas y qué no mira sin ellas | Pide | Parámetros que muestra |
|---|---|---|---|
| 01 Variación de netos | fases de alta (no reconoce altas ni egresos del mes); netos y empresas de toda la base, si el portero cortó por empresa | concepto del neto | neto_por_concepto |
| 02 Aportes con tope | condición (no reconoce jubilados); tipo de empleado + modalidad (no reconoce pasantías); fórmulas vigentes (SAC sobre acuerdos) | | tope_proporcional_ingreso_baja, obra_social_en_dos_columnas |
| 04 Sobregiros | historia de sobregiros (mira sólo los meses del acumulado) | | |
| 05 Vacaciones | tipo de pago en el acumulado (compara todo junto) | | |
| 06 Datos bancarios | bancos (banco sin nombre); ID_BANCO, NUM_CUENTA, FEC_ULT_ACTUALIZAC en datos de pago | | los 5 de bancos (las excepciones de cuenta sueldo marcadas "sólo en esta PC") y neto_por_concepto (el 06 toma el neto igual que el 01 y el 17) |
| 07 Dotación | netos y empresas de toda la base; sociedad en historia de empresas | | |
| 16 Vencimientos | fases de alta (no excluye egresos); tipo de empleado + modalidad (calcula prueba a todos). Desde el 24/12/2026: contratos sin filas (no mira contratos; corre con una salvedad y no sale en verde) | | |
| 17 Netos imposibles | | concepto del neto | neto_por_concepto |
| 18 Negativos | ausentismos (presentismo negativo sólo contra el egreso) | | columnas_negativas_por_diseno, ausencias_en_liquidacion |

Los parámetros se muestran con su origen: norma, cliente o empresa. El botón "cambiar" de cada control abre el editor de parámetros del cliente (el mismo que ya existe en la pantalla), donde se cambia el valor y se carga el motivo.

## Reconocer el paquete

Ya se lee `resumen.json` (cliente, período, empresa, meses). Se agrega: tipo y versión desde el nombre de la carpeta (`<AAAA-MM> <Tipo> v<N>`), y el período a controlar se completa solo con el del paquete. Si el cliente del paquete no es el elegido, la propuesta es frenar (P1).

## Fuera de alcance

Construir los controles 08, 09, 10, 11, 12, 15, 20, 21 y 22. (Actualización 05/12/2026: ya están 08, 09, 10, 11, 12, 20 y 22; faltan el 15 y el 21.) Para que 09, 11 y 22 entren, el lector del paquete tiene que reconocer val_incidencia, val_fase_alta, contab_desg, empleados, rl_fechas y el mapeo de novedades, y el acumulado tiene que traer `id_concepto` [FALTA: confirmar contra un acumulado real del portero que trae las dos columnas, `columna` e `id_concepto`].

## Preguntas abiertas (también en el mockup)

- P1. Paquete de otro cliente: ¿frena o avisa? Sugerido: frena.
- P2. Paquete de jornal (1Q/2Q): ¿mismos controles? Sugerido: por ahora sí.
- P3. El concepto del neto completado en pantalla: ¿se guarda para el cliente? Sugerido: sí, con motivo.
- P4. "Listos con menos": ¿tildados por defecto? Sugerido: sí.
- P5. Controles que todavía no están: ¿se muestran? Sugerido: sí, al final y plegados.
