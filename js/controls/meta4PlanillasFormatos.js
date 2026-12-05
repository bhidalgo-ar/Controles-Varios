// meta4PlanillasFormatos.js — Cómo se lee la planilla de novedades de cada cliente
//
// Son DATOS, no lógica: los usa `meta4PaquetePlanillas.js` (controles 10 y 12
// cliente del paquete Meta4). Es el mismo contenido, con la misma estructura y
// los mismos nombres, que `planillas_novedades.json` del script de Python
// (`correr_entregables_v3.py`, carpeta de Migraciones): así el formato de un
// cliente se puede comparar entre los dos lados.
//
// Un cliente nuevo = agregar su bloque acá, con su `como_se_dedujo` en cada
// mapeo hecho a mano. Deuda anotada: más adelante, un editor en pantalla.
//
// Lo que NO puede haber acá: datos de personas. Sólo códigos de concepto,
// letras de columna, títulos de hoja y cantidades de casos ("los 5 con el
// concepto cargado"). Un legajo, un nombre o un importe real no entra.
//
// Los `criterios` de cada cliente son la semilla de los parámetros por cliente
// (`PARAMETROS_PLANILLAS`): valen mientras el analista no cargue otra cosa en
// la pantalla de parámetros. Todos fueron decididos sin Guille el 05/12/2026:
// están marcados "a revisar".

export const FORMATOS_PLANILLAS = {
  _que_es: 'Cómo se lee la planilla de novedades de cada cliente (controles 10 y 12 de correr_entregables_v3.py). Un cliente nuevo se suma acá, sin tocar el código. Si una planilla no coincide con ningún formato de su cliente, el control avisa \'no reconozco esta planilla\' y no la lee: nunca adivina.',
  _como_se_escribe: [
    'La clave de cada cliente es su código como sale en el resultado (PIANO, FINADIET, COPETRO, CAMPARI). Cada cliente tiene una lista de \'formatos\'; un archivo es de un formato si su nombre coincide con \'archivo\' (opcional) y tiene todas las \'hojas\' que no son \'opcional\'.',
    'Los textos de \'archivo\', \'hoja\', \'encabezados\' y \'encabezado\' son patrones (expresiones regulares) que se comparan sin tildes, en minúsculas y con los espacios juntos.',
    'tipo \'ancho\': una fila por empleado y una columna por concepto. \'fila_codigos\' es la fila donde la planilla trae el código de Meta4 de cada columna. Si la planilla no trae códigos, \'columnas\' dice qué concepto es cada columna (con \'encabezado\' para verificar que la columna no se movió, \'factor\' si lo cargado es lo de la planilla por una cuenta, y \'como_se_dedujo\').',
    'tipo \'largo\': una fila por novedad, con \'col_legajo\', \'col_codigo\' y \'col_valor\'. \'concepto_fijo\' si toda la hoja es de un solo concepto. \'col_fecha\' es la fecha de imputación de la fila (si es de otro mes, la novedad se busca en ese mes). \'catalogo\' es la lista de conceptos que trae la misma plantilla: son los conceptos que la planilla cubre. \'solo_fechas\': las filas no suman, sólo dicen desde (\'col_desde\') y hasta (\'col_hasta\').',
    '\'fila_encabezados\' es la fila de los títulos; los datos empiezan en la siguiente (o en \'fila_datos\'). \'encabezados\' son los títulos que tienen que estar para dar la hoja por reconocida: \'C\' es la columna C de la fila de encabezados y \'O12\' es esa celda.',
    'Una fila es de datos si la celda de \'col_legajo\' es un número de legajo. Los subtotales se reconocen con \'filas_no_datos\' (columna y patrón). El legajo se compara sin ceros a la izquierda.',
    '\'columnas_informativas\': columnas con título que no son novedades de carga (nombre, comentarios, desgloses de otra columna); llevan el porqué. Una columna con título, sin concepto y que no está acá sale en la nota, y si tiene datos sale como hallazgo. Una columna SIN título y sin concepto que tiene números en filas de datos también sale en la nota y como hallazgo: si es un desglose o un total, se declara acá con su porqué.',
    '\'columnas_ausencia\' (ancho) y \'conceptos_ausencia\' (largo): lo que además mira la mitad cliente del control 12.',
    '\'valores_texto\': qué hacer con una celda que no es un número. \'marca\' = hay novedad (se compara contra \'hay carga\', sin valor); \'nada\' = no hay novedad. Cualquier otro texto sale como aviso.',
    '\'rango_columnas\' (\'B:D\'): cuando en una hoja hay dos tablas lado a lado, cada una se describe como una hoja aparte con su rango.',
    '\'equivalencia_legajo\': cuando la planilla trae el número de empleado del cliente y no el legajo de Meta4, de qué hoja y columnas de la misma planilla sale la equivalencia.',
    '\'mes\': dónde dice la planilla de qué mes es, para compararlo con el período de la corrida (si no coincide o no se puede leer, sale como hallazgo). Dentro de una hoja: {\'donde\': \'nombre_hoja\'} (la hoja se llama NOVIEMBRE) o {\'donde\': \'celda\', \'celda\': \'B2\'}, con \'patron\' y \'rotulo\' opcionales para verificar el rótulo que acompaña al mes (\'rotulo\' es la celda del rótulo; sin \'rotulo\', el patrón se busca en la misma celda). A nivel del formato: {\'donde\': \'nombre_archivo\'}. El mes se lee de una fecha, de un nombre de mes (\'Noviembre 2026\', \'Nov26\') o de números con año (\'2026_11\', \'11-2026\'). Si el formato no declara \'mes\', la nota dice que no se comparó: nunca se adivina.',
    '\'criterios\': decisiones de criterio que se pueden cambiar sin tocar el código. Se escriben en tres lugares y gana el más específico: dentro de un formato ("criterios" al lado de "hojas"), dentro del cliente ("criterios" al lado de "formatos") o en "criterios_generales" (para todos los clientes). Lo que no está escrito en ningún lado toma el valor de "criterios_generales". Cada criterio lleva al lado, con un guion bajo adelante, la explicación de qué hace. \'ausencias_incluyen_vacaciones\' y \'comparar_fechas_ausencia\' se leen del cliente o de los generales (no por formato). Un criterio con un nombre o un valor que el script no conoce frena la lectura de la planilla y lo avisa: no se ignora.',
  ],
  criterios_generales: {
    _que_es: 'Valor de cada criterio para todos los clientes, salvo que el cliente o el formato diga otra cosa en su propio "criterios". Todos fueron decididos sin Guille el 05/12/2026 para poder avanzar: revisar.',
    versiones: 'se_suman',
    _versiones: 'Qué pasa cuando hay dos planillas del mismo formato y la misma novedad (mismo legajo, mismo concepto, mismo mes de imputación) está en las dos. "se_suman": se suman las dos (sirve cuando las planillas se complementan: quincenas, mensual). "la_ultima_reemplaza": vale sólo la de la planilla más nueva y la otra queda anotada en la nota y en el texto del hallazgo. Más nueva = la que tiene el número de versión más alto en el nombre del archivo (V2 le gana a V1; un archivo sin número cuenta como el original); a igual número, la que está dentro de una carpeta MODIF. Si con eso no se puede saber cuál es más nueva, se suman y sale un aviso. Decidido sin Guille el 05/12, revisar.',
    leer_debajo_del_total: true,
    _leer_debajo_del_total: 'Hojas con una fila por empleado: qué pasa con las filas con legajo que están debajo de la última fila de total de la hoja. true: se leen y se controlan igual, y el hallazgo dice \'fila debajo del total de la planilla\'. false: no se leen, y la nota de la hoja dice cuántas son y en qué filas están. Decidido sin Guille el 05/12, revisar.',
    ausencias_incluyen_vacaciones: false,
    _ausencias_incluyen_vacaciones: 'Control 12, la parte que mira la planilla del cliente. false: las vacaciones (conceptos cuyo nombre en Meta4 dice \'vacac\') no se cuentan en el 12, igual que la parte de Meta4 del mismo control, que las deja para el 05; se siguen comparando en el 10. true: el 12 también las mira. Decidido sin Guille el 05/12, revisar.',
    comparar_fechas_ausencia: true,
    _comparar_fechas_ausencia: 'Control 12, cuando la planilla trae el desde y el hasta de una ausencia. true: las fechas se comparan contra la vigencia cargada en Meta4 y contra la tabla de ausentismos. false: se compara sólo la cantidad de días y las fechas de la planilla van a la nota como dato. Decidido sin Guille el 05/12, revisar.',
    no_son_ausencia: [],
    _no_son_ausencia: 'Códigos de concepto que la planilla trae en columnas marcadas como ausencia y que no son una ausencia del empleado. Salen del 12 y se siguen comparando en el 10. Decidido sin Guille el 05/12, revisar.',
  },
  FINADIET: {
    criterios: {
      versiones: 'la_ultima_reemplaza',
      _versiones: 'La plantilla V2 (carpeta MODIF) es una modificación de la V1, no un complemento: cuando una novedad (mismo legajo, concepto y mes de imputación) está en las dos, vale la de la V2 y la de la V1 no se cuenta. Con "se_suman" se vuelven a sumar las dos. Decidido sin Guille el 05/12, revisar.',
    },
    formatos: [
      {
        nombre: 'Plantilla de novedades incidencia (largo, con código de Meta4)',
        archivo: 'plantilla novedades incidencia',
        hojas: [
          {
            hoja: '^novedades$',
            tipo: 'largo',
            fila_encabezados: 76,
            encabezados: { C: '^legajo$', H: '^codigo de concepto$', K: '^valor$', M: '^fecha de imputacion$' },
            col_legajo: 'C',
            col_codigo: 'H',
            col_valor: 'K',
            col_fecha: 'M',
            mes: {
              donde: 'celda',
              celda: 'B2',
              rotulo: 'A2',
              patron: '^mes de liquidacion',
              como_se_dedujo: 'Noviembre de 2026, plantilla V1 y complemento V2: A2 dice \'Mes de liquidación:\' y B2 trae la fecha 01/11/2026.',
            },
            catalogo: { fila_titulo: 4, col_codigo: 'A', titulo: '^id conceptos' },
            conceptos_ausencia: [
              430,
              435,
              440,
              445,
              465,
              478,
              479,
              480,
              500,
              520,
              525,
              528,
              531,
              532,
              540,
              3550,
              4110,
              4115,
              4149,
              4150,
              4154,
              4156,
              4161,
              4164,
              4166,
              4550,
            ],
            _conceptos_ausencia: 'Elegidos por el nombre en la lista de conceptos de la plantilla (días u horas de examen, fallecimiento, nacimiento, matrimonio, mudanza, ausencias, suspensión, enfermedad, accidente, donación de sangre, licencia gremial, vacaciones, permisos con descuento, impuntualidad, falta con aviso). Revisar con Guille.',
          },
        ],
      },
    ],
  },
  COPETRO: {
    formatos: [
      {
        nombre: 'Novedades de jornalizados por quincena (ancho, códigos en la fila 1)',
        archivo: 'novedades',
        mes: {
          donde: 'nombre_archivo',
          como_se_dedujo: 'La hoja no dice el mes en ninguna celda fija; el archivo se llama \'NOVEDADES JORNALIZ 1 Q Noviembre 2026\' y \'... 2 Q Noviembre 2026\'.',
        },
        criterios: {
          no_son_ausencia: [1091, 4530],
          _no_son_ausencia: '1091 Franco Compensatorio y 4530 HS. CAÍDAS no son ausencias del empleado (descanso compensatorio y horas caídas por la empresa): salen del 12 y se siguen comparando en el 10. Para volver a contarlos como ausencia, dejar la lista vacía: []. Decidido sin Guille el 05/12, revisar.',
        },
        hojas: [
          {
            hoja: '^novedades quincena$',
            tipo: 'ancho',
            fila_codigos: 1,
            fila_encabezados: 2,
            encabezados: { B: '^legajo$' },
            col_legajo: 'B',
            filas_no_datos: [{ columna: 'C', patron: '^total' }],
            columnas_informativas: {
              C: 'nombre',
              F: 'desglose (A) del total de horas extras al 50 % de la columna E',
              W: 'desglose (B) del total de horas extras al 50 % de la columna E',
              Z: 'comentarios',
            },
            columnas_ausencia: ['N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U'],
            unidad: 'horas',
            unidades: { Y: 'pesos' },
          },
        ],
      },
      {
        nombre: 'Novedades mensuales de planta (ancho, códigos en la fila 3)',
        archivo: 'novedades',
        criterios: {
          no_son_ausencia: [1091, 4530],
          _no_son_ausencia: '1091 Franco Compensatorio y 4530 HS. CAÍDAS no son ausencias del empleado (descanso compensatorio y horas caídas por la empresa): salen del 12 y se siguen comparando en el 10. Para volver a contarlos como ausencia, dejar la lista vacía: []. Decidido sin Guille el 05/12, revisar.',
        },
        hojas: [
          {
            hoja: '^overtime & leave$',
            tipo: 'ancho',
            mes: {
              donde: 'celda',
              celda: 'A2',
              patron: '^horas del mes',
              como_se_dedujo: 'Noviembre de 2026: A2 dice \'HORAS DEL MES Noviembre 2026 (16/10/2026 AL 15/11/2026)\'. Se toma el mes escrito con nombre, no las fechas del paréntesis.',
            },
            fila_codigos: 3,
            fila_encabezados: 4,
            encabezados: { A: '^legajo$' },
            col_legajo: 'A',
            columnas_informativas: { B: 'nombre', R: 'comentarios' },
            columnas_ausencia: ['K', 'L', 'M', 'N', 'O'],
          },
        ],
      },
      {
        nombre: 'Planilla de novedades mensual confidencial (hojas Ausentismos y Conceptos)',
        archivo: 'novedades',
        hojas: [
          {
            hoja: '^ausentismos$',
            tipo: 'ancho',
            mes: {
              donde: 'celda',
              celda: 'B3',
              patron: '^proceso',
              como_se_dedujo: 'Noviembre de 2026: B3 dice \'Proceso: 2026_11_M\' (y F4/F5, fecha de inicio y de fin, son 01/11 y 30/11).',
            },
            fila_codigos: 6,
            fila_encabezados: 9,
            encabezados: { B: '^legajo$' },
            col_legajo: 'B',
            filas_no_datos: [{ columna: 'C', patron: '^total' }],
            columnas_informativas: { C: 'nombre' },
            columnas_ausencia: ['D', 'E', 'F', 'G', 'H', 'I', 'J'],
            unidad: 'días',
          },
          {
            hoja: '^conceptos$',
            tipo: 'ancho',
            fila_codigos: 8,
            fila_encabezados: 9,
            encabezados: { B: '^legajo$' },
            col_legajo: 'B',
            filas_no_datos: [{ columna: 'C', patron: '^total' }],
            columnas_informativas: { C: 'nombre' },
          },
        ],
      },
    ],
  },
  CAMPARI: {
    criterios: {
      leer_debajo_del_total: true,
      _leer_debajo_del_total: 'La hoja del mes trae empleados debajo de las filas de total (en noviembre de 2026, tres legajos que ya estaban de baja). Se siguen leyendo y controlando, y el hallazgo dice \'fila debajo del total de la planilla\' además de la baja. Con false esas filas no se leen y la nota dice cuáles son. Decidido sin Guille el 05/12, revisar.',
    },
    formatos: [
      {
        nombre: 'Novedades del mes, efectivos (ancho, códigos en la fila 1)',
        archivo: 'novedades',
        hojas: [
          {
            hoja: '^(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)$',
            tipo: 'ancho',
            mes: {
              donde: 'nombre_hoja',
              como_se_dedujo: 'La hoja principal lleva el nombre del mes (NOVIEMBRE en la planilla de noviembre de 2026). No dice el año.',
            },
            fila_codigos: 1,
            fila_encabezados: 2,
            encabezados: { B: '^leg' },
            col_legajo: 'B',
            valores_texto: { SI: 'marca', NO: 'nada', X: 'nada' },
            _valores_texto: 'Columnas 311 y 312 (asistencia y puntualidad perfecta): en noviembre de 2026 los 37 y 34 legajos con SI son exactamente los que tienen el concepto cargado con valor 1; ninguno de los que tienen X o NO lo tiene cargado.',
            columnas_informativas: {
              A: 'número de empleado del cliente (CID)',
              C: 'centro de costo',
              E: 'ID del cliente',
              F: 'nombre',
              G: 'código de vendor',
              AM: 'observaciones',
            },
            columnas_ausencia: ['H', 'J', 'K', 'M'],
          },
          {
            hoja: '^descuento be[bv]idas$',
            opcional: true,
            tipo: 'ancho',
            fila_codigos: 1,
            fila_encabezados: 2,
            encabezados: { A: '^leg' },
            col_legajo: 'A',
            columnas_informativas: { B: 'nombre' },
          },
          {
            hoja: '^bono productividad$',
            opcional: true,
            tipo: 'ancho',
            fila_codigos: 1,
            fila_encabezados: 2,
            encabezados: { C: '^leg' },
            col_legajo: 'C',
            columnas_informativas: { A: 'número de empleado del cliente (CID)', B: 'nombre' },
          },
          {
            hoja: '^vacaciones$',
            opcional: true,
            tipo: 'ancho',
            rango_columnas: 'B:D',
            fila_encabezados: 3,
            encabezados: { B: '^leg' },
            col_legajo: 'B',
            columnas: {
              D: {
                concepto: 3550,
                encabezado: '^dias a gozar$',
                como_se_dedujo: 'La hoja no trae código. Probado con noviembre de 2026: las 25 filas coinciden legajo por legajo y valor por valor con el concepto 3550 (Unidades vacaciones para pago) cargado en el mes, y son los 25 legajos que lo tienen cargado. Ningún otro concepto coincide.',
              },
            },
            columnas_informativas: { C: 'nombre' },
            columnas_ausencia: ['D'],
            unidad: 'días',
          },
          {
            hoja: '^vacaciones$',
            opcional: true,
            tipo: 'ancho',
            rango_columnas: 'G:J',
            fila_encabezados: 3,
            encabezados: { G: '^legajo$' },
            col_legajo: 'G',
            columnas: {
              J: {
                concepto: 8005,
                encabezado: '^descuento$',
                como_se_dedujo: 'La hoja no trae código. Probado con noviembre de 2026: las 6 filas coinciden legajo por legajo y valor por valor con el concepto 8005 cargado en el mes, y son los 6 legajos que lo tienen cargado. Ningún otro concepto coincide.',
              },
            },
            columnas_informativas: { H: 'nombre', I: 'días solicitados (los días ya están en la tabla de la izquierda)' },
            unidad: 'pesos',
          },
          {
            hoja: '^varios$',
            opcional: true,
            tipo: 'ancho',
            rango_columnas: 'M:R',
            fila_codigos: 12,
            fila_encabezados: 13,
            encabezados: { O12: '^8500$', O13: '^descuento$' },
            _encabezados: 'Bloque suelto de la hoja Varios: el código 8500 está escrito arriba de la columna O y el legajo en la columna M, sin título. Si el bloque cambia de lugar, la hoja no se reconoce y se avisa.',
            col_legajo: 'M',
            columnas: {
              N: {
                concepto: 1999,
                como_se_dedujo: 'La columna no tiene título ni código (por eso no lleva \'encabezado\' para verificar). Probado con noviembre de 2026: las 6 filas del bloque (14 a 19, Commitment Bonus) coinciden legajo por legajo y valor por valor con el concepto 1999 cargado en el mes, y son los 6 legajos que lo tienen cargado. Ningún otro concepto coincide 6 de 6. Es el monto bruto que nombra el texto de la columna B de la misma fila; la columna O (8500) es el 70 % de esta.',
              },
            },
            columnas_informativas: {
              P: 'sin título: parte del bono sin SAC (en noviembre de 2026, P + Q = R en las 6 filas; no coincide con ningún concepto cargado)',
              Q: 'sin título: SAC sobre la columna P (Q = P / 12 en las 6 filas; no coincide con ningún concepto cargado)',
              R: 'sin título: total P + Q, igual a la columna N en las 6 filas (el mismo 1999; si se leyera también, se sumaría dos veces)',
            },
          },
        ],
      },
    ],
  },
  PIANO: {
    criterios: {
      comparar_fechas_ausencia: false,
      _comparar_fechas_ausencia: 'Meta4 guarda la novedad con vigencia de un solo día (la fecha de la novedad, no el período de la ausencia), así que comparar el desde y el hasta de la planilla daría un hallazgo todos los meses. Se compara la cantidad de días y las fechas de la planilla van a la nota como dato. Con true se vuelven a comparar las fechas. Decidido sin Guille el 05/12, revisar.',
    },
    formatos: [
      {
        nombre: 'Novedades Piano (ancho, sin códigos: columnas mapeadas a mano con prueba)',
        archivo: 'novedades',
        mes: {
          donde: 'nombre_archivo',
          como_se_dedujo: 'Las hojas NOVEDADES y VACACIONES no dicen el mes en una celda fija; el archivo se llama \'novedades piano november 2026\'.',
        },
        hojas: [
          {
            hoja: '^novedades$',
            tipo: 'ancho',
            fila_encabezados: 1,
            encabezados: { A: '^employee number$' },
            col_legajo: 'A',
            equivalencia_legajo: {
              hoja: '^salarios$',
              col_clave: 'A',
              col_legajo: 'R',
              fila_desde: 2,
              de_donde: 'El número de empleado del cliente (Employee Number) no es el legajo de Meta4. La equivalencia está anotada en la misma planilla: hoja SALARIOS, columna A (Employee Number) y columna R (sin título, legajo de Meta4 de 4 dígitos). En noviembre de 2026 trae los 21 empleados de la hoja NOVEDADES y los 21 legajos están en empleados.csv.',
            },
            columnas: {
              M: {
                concepto: 2149,
                encabezado: '^bono transporte$',
                como_se_dedujo: 'Noviembre de 2026: los 5 legajos con importe en la columna son los 5 que tienen cargado el 2149 (precio Bono Transporte) en el mes, con el mismo valor. Ningún otro concepto coincide.',
              },
              I: {
                concepto: 3139,
                encabezado: '^on call',
                como_se_dedujo: 'Noviembre de 2026: el único legajo con importe en la columna es el único con el 3139 (Precio Bono discrecional) cargado en el mes, con el mismo valor. Es un solo caso: volver a mirar cuando haya más.',
              },
              N: {
                concepto: 3550,
                encabezado: '^vacaciones$',
                como_se_dedujo: 'Noviembre de 2026: el único legajo con días en la columna es el único con el 3550 (Unidades vacaciones para pago) cargado en el mes, con el mismo valor. Es un solo caso: volver a mirar cuando haya más.',
              },
              L: {
                concepto: 4450,
                encabezado: '^feriado trabajado \\(hs\\)$',
                factor: '1/8',
                _factor: 'Cuenta específica del cliente, deducida de los datos (no sale de una regla escrita): queda, y la nota del control 10 la marca así. Decidido sin Guille el 05/12, revisar.',
                como_se_dedujo: 'Noviembre de 2026: los 4 legajos con horas en la columna son los 4 con el 4450 (Número de días Feriados) cargado en el mes, y en los 4 lo cargado es las horas dividido 8 (16 horas = 2 días, 8 horas = 1 día). La hoja FERIADOS de la misma planilla trae esos mismos días. No es valor por valor: es horas / 8.',
              },
              H: {
                concepto: 3119,
                encabezado: '^bono$',
                factor: '13/12',
                _factor: 'Cuenta específica del cliente, deducida de los datos (no sale de una regla escrita): queda, y la nota del control 10 la marca así. Decidido sin Guille el 05/12, revisar.',
                como_se_dedujo: 'Noviembre de 2026: los 5 legajos con importe en la columna son los 5 con el 3119 (Precio Bono especial) cargado en el mes, y en los 5 lo cargado es el importe más el SAC (importe por 13/12). La hoja BONO de la misma planilla hace esa cuenta y la rotula \'conc 3119\'. No es valor por valor: un bono que no lleve SAC adicional va a salir como diferencia.',
              },
            },
            columnas_informativas: {
              B: 'nombre',
              C: 'departamento',
              D: 'fecha de alta (no es una novedad de val_incidencia)',
              E: 'fecha de baja (no es una novedad de val_incidencia)',
              O: 'fechas de las vacaciones en texto (las fechas se leen de la hoja VACACIONES)',
              Q: 'cambio de puesto (texto)',
              R: 'marca de ajuste de salario (texto \'si\': el sueldo no se carga por val_incidencia)',
            },
            _sin_mapear: 'Quedan sin concepto porque no se pudo probar con los datos: F Adicional Fijo, G Bono Extraordinario (neto), J Horas extras 50%, K Horas extras 100% y P Leave of Absence (sin datos en noviembre de 2026), y S Extra Salary (13 legajos con importe y ningún concepto de val_incidencia del mes que coincida). Extra Salary queda así: sale como aviso y no se le inventa un concepto. Decidido sin Guille el 05/12, revisar.',
            columnas_ausencia: ['N', 'P'],
          },
          {
            hoja: '^vacaciones$',
            opcional: true,
            tipo: 'largo',
            solo_fechas: true,
            ausencia: true,
            concepto_fijo: 3550,
            fila_encabezados: 1,
            encabezados: { A: '^employee number$', E: '^fecha inicio$', F: '^fecha final' },
            col_legajo: 'A',
            col_valor: 'C',
            col_desde: 'E',
            col_hasta: 'F',
            unidad: 'días',
            equivalencia_legajo: { hoja: '^salarios$', col_clave: 'A', col_legajo: 'R', fila_desde: 2 },
          },
        ],
      },
    ],
  },
};
