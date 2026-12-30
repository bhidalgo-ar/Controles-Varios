// packageB.js — La Guía de los controles del Paquete Meta4 (13, 14, 09, 11, 22, 08, 12, 10 y 20). Forma de cada entrada: ../content.js.

export const GUIDE_PACKAGE_B = {
  m4p_siradig: {
    crosses: {
      sentence: 'Compara lo que cada empleado declaró en el formulario 572 de ARCA contra lo que quedó importado en Meta4.',
      a: { name: 'F.572 de ARCA', detail: 'El ZIP que baja el empleador, la última presentación de cada empleado' },
      b: { name: 'SIRADIG importado en Meta4', detail: 'Las deducciones y los otros empleos del año, en el paquete' },
      key: 'CUIL del empleado',
      compares: ['Fecha de la presentación', 'Cada deducción, total del año', 'Otros empleos: ganancia bruta', 'Otros empleos: SAC', 'Otros empleos: retención', 'Quién está de un solo lado'],
      output: null,
    },
    screens: [null, null, 'result'],
    config: null,
    example: {
      title: 'Una presentación nueva que falta importar',
      columns: ['Legajo', 'Rubro', 'Declarado en ARCA', 'Importado en Meta4', 'Diferencia'],
      rows: [
        { cells: ['7', 'Presentación', 'nro 2 · 2026-03-10', '2026-03-10', '-'], state: 'ok' },
        { cells: ['9', 'Presentación', 'nro 3 · 2026-11-20', '2026-09-05', '-'], state: 'diff' },
        { cells: ['9', 'Gastos de educación (tipo 32)', '900.000', '600.000', '300.000'], state: 'diff' },
        { cells: ['12', 'Personal doméstico (tipo 8)', '500.000', '700.000', '-'], state: 'warn' },
      ],
      reading: 'El segundo empleado presentó de nuevo después de la importación: por eso en educación ARCA tiene 300.000 más que Meta4. El último queda sin comparar, porque el ZIP es más viejo que lo importado.',
    },
    onDiff: [
      'Mirá primero la columna Caso. Si dice "Posterior a la importación: reimportar", reimportá y volvé a correr: las diferencias de cada rubro suelen salir de ahí.',
      'Si dice "Sin presentación en el ZIP" o "El ZIP es más viejo que la importación", conseguí la bajada que falta y sumala en "Archivos pendientes" junto con las otras.',
      'Si dice "Cambió desde el mes anterior", el empleado declaró algo distinto de lo que tenía en el ZIP anterior. No es un error: confirmá que el cambio sea el que esperás. Para verlo hacen falta los dos ZIP, el de este mes y el del anterior.',
      'Si dice "No quedó importado", Meta4 no tiene nada de ese empleado en el año: revisá la importación. Si aparece un CUIL que no está en Meta4, resolvelo primero: no suma como legajo, pero alcanza para dejar el control en rojo.',
    ],
    limits: [
      'Mide la importación. No mira qué deducción tomó Ganancias en la liquidación ni si pasó el tope.',
      'La diferencia es ARCA menos Meta4: en positivo, el empleado declaró más de lo que está importado. Hasta un peso no se marca.',
      'Lo que sale "sin comparar" no cuenta como legajo para revisar, pero impide el verde: el control queda en amarillo.',
      'Las cargas de familia no están acá, van en el control Cargas de familia. Quien presentó, no quedó importado y tiene baja sale sólo como aviso.',
      'Si un legajo tiene varias importaciones del año, vale la última. Si hay dos con la misma fecha y distintos importes, queda sin comparar.',
    ],
  },

  m4p_cargas_familia: {
    crosses: {
      sentence: 'Compara los familiares declarados en ARCA contra los importados en Meta4, y la deducción que corresponde contra la que computó Ganancias.',
      a: { name: 'F.572 de ARCA', detail: 'El ZIP: parentesco, meses y porcentaje de cada familiar' },
      b: { name: 'Meta4', detail: 'Los familiares importados y la deducción del último pago del mes' },
      key: 'CUIL del empleado',
      compares: ['Parentesco', 'Mes desde y mes hasta', 'Porcentaje', 'Deducción por cónyuge', 'Deducción por hijos'],
      output: null,
    },
    screens: [null, null, 'result'],
    config: null,
    example: {
      title: 'Dos hijos declarados y uno solo computado',
      columns: ['Legajo', 'Cargas en ARCA', 'Corresponde', 'Computada', 'Diferencia'],
      rows: [
        { cells: ['7', '2', '4.800.000', '4.800.000', '0'], state: 'ok' },
        { cells: ['9', '2', '4.800.000', '2.400.000', '-2.400.000'], state: 'diff' },
        { cells: ['12', '-', '-', '2.400.000', '-'], state: 'diff' },
      ],
      reading: 'En la deducción por hijos, al segundo le computaron 2.400.000 de menos: declaró dos y Ganancias tomó uno. El tercero tiene la deducción y no está en ningún ZIP cargado, así que no se puede verificar.',
    },
    onDiff: [
      'Leé la Observación: arranca por el familiar. "Carga no importada" o "Carga distinta" se arreglan reimportando el F.572; recién después mirá el importe.',
      'Si dice "Quedó el número de ARCA, no la letra", el parentesco quedó sin traducir en Meta4: reimportá y volvé a correr.',
      'Si los familiares coinciden y el importe no, revisá la columna "Meses hasta" (sale de la fecha de pago de Ganancias), los meses declarados y el porcentaje.',
      'Si tiene deducción computada y no está en ningún ZIP, buscá la bajada que falta antes de tocar la liquidación.',
    ],
    limits: [
      'La diferencia es lo computado menos lo que corresponde: en negativo, Ganancias dedujo de menos. Es el signo contrario al del control SIRADIG.',
      'La deducción es acumulada del año: se mira la del último pago del mes, no la suma de los pagos. Se tolera un peso.',
      'El hijo de 18 a 24 años no es carga de familia y no suma importe. Si en Meta4 está igual, sale como aviso y no cuenta para el color. Si no está importado o está distinto, sale marcado.',
      'El importe se calcula sólo si está cargada la tabla de ARCA de ese año (hoy, 2026). Para otro año compara sólo los familiares, y quien los declaró sale para revisar.',
    ],
  },

  m4p_novedades: {
    crosses: {
      sentence: 'Busca cada novedad cargada para el mes en lo que se liquidó, y marca las que no salieron en ningún concepto.',
      a: { name: 'Novedades cargadas', detail: 'Las del mes con valor distinto de cero. En Axton, la Consulta de novedades' },
      b: { name: 'Lo liquidado', detail: 'Todas las pagas del mes, sumadas por legajo' },
      key: 'Legajo y novedad',
      compares: ['Si la novedad se liquidó', 'El valor (sólo con Axton)', 'Novedad en un legajo sin paga'],
      output: null,
    },
    screens: [null, 'result'],
    config: null,
    example: {
      title: 'Horas extra cargadas que no se liquidaron',
      columns: ['Legajo', 'Novedad', 'Valor cargado', 'Conceptos donde se busca', 'Con importe en el mes'],
      rows: [
        { cells: ['7', '1200 HORAS EXTRA', '10', '1200, 1210', '1210: 150.000'], state: 'ok' },
        { cells: ['9', '1200 HORAS EXTRA', '8', '1200, 1210', '-'], state: 'diff' },
        { cells: ['12', '1300 PREMIO', '-', '-', '-'], state: 'diff' },
      ],
      reading: 'Al segundo le cargaron 8 horas extra y ninguno de los conceptos que las usan tiene importe: no se pagaron. El tercero tiene un premio cargado y ninguna paga en el mes.',
    },
    onDiff: [
      'Mirá en "Conceptos donde se busca" dónde tendría que haber salido la novedad y abrí el recibo para confirmar que ese concepto no está.',
      'Si muchos legajos fallan con la misma novedad, empezá por el concepto y su fórmula. Si es un solo legajo, por su carga: valor y vigencia.',
      'Si la observación dice que el legajo no tiene ninguna paga en el mes, fijate si quedó afuera de la liquidación o si la novedad se cargó a otra persona.',
    ],
    limits: [
      'Con Meta4 controla que la novedad se liquidó, no por cuánto: 10 horas cargadas y 1 hora pagada pasan como liquidadas. Con Axton compara también la cantidad o el importe.',
      'Con Meta4, alcanza con que uno de los conceptos que usan la novedad tenga importe. Si ese concepto se pagó por otro motivo, la falta no se ve.',
      'Con Meta4, las novedades que ninguna fórmula usa y que no se guardan en lo liquidado no se pueden controlar: se listan en las notas, no se marcan.',
      'Con Axton, si nadie cobró una novedad con el valor cargado (tres legajos o más), sale un aviso del concepto: el sistema la calcula con otros datos.',
      'Con Meta4, sin las fórmulas en el paquete no corre: hay que volver a pedir la extracción.',
    ],
  },

  m4p_forzados: {
    crosses: {
      sentence: 'Compara el valor que está fijo en cada legajo, casi siempre el sueldo, contra lo que salió en cada paga del mes.',
      a: { name: 'Valor fijo del legajo', detail: 'En Meta4, el de la fase de alta. En Axton, el Reporte de Conceptos' },
      b: { name: 'Lo liquidado, paga por paga', detail: 'El mismo concepto en cada paga del mes, sin retroactivos' },
      key: 'Legajo y concepto',
      compares: ['Valor cargado contra cada paga', 'Valor cargado que no se usa', 'Valor vacío o ilegible'],
      output: null,
    },
    screens: [null, 'result'],
    config: null,
    example: {
      title: 'Un sueldo cargado que no es el que se pagó',
      columns: ['Legajo', 'Concepto', 'Valor cargado', 'Desde', 'Liquidado por paga'],
      rows: [
        { cells: ['7', '1000 SUELDO BASICO', '900.000', '2026-08-01', 'paga 2026-11-30: 900.000'], state: 'ok' },
        { cells: ['9', '1000 SUELDO BASICO', '950.000', '2026-11-01', 'paga 2026-11-30: 900.000'], state: 'diff' },
        { cells: ['-', '1450 ADICIONAL FIJO', '-', '2023-05-01', 'sin importe en ninguna paga'], state: 'warn' },
      ],
      reading: 'El segundo tiene 950.000 cargados desde noviembre y la paga salió con 900.000. El adicional fijo está cargado desde 2023 y no se usó en ninguna paga: es un aviso, no un legajo para revisar.',
    },
    onDiff: [
      'Compará la columna Desde con la fecha de la paga: si el valor cambió hace poco, fijate si la liquidación se corrió antes de cargarlo.',
      'Si en "Liquidado por paga" el importe es una parte del valor cargado, mirá si el legajo entró, salió o tuvo días sin goce de sueldo en el mes.',
      'Los avisos por concepto (un valor que no se usa) se ven en el filtro "Todos", con el legajo vacío, o en Resumen. La Observación lista los legajos desde el cargado hace más tiempo: puede ser un dato viejo o un pago que falta.',
    ],
    limits: [
      'El control pide que al menos una paga tenga el valor exacto, al centavo, y no suma las quincenas. Si una sola lo tiene, el legajo pasa aunque las otras no.',
      'Con Meta4 mira el valor cargado en la fase de alta. No controla las novedades permanentes ni las fórmulas forzadas.',
      'Con Axton, el Reporte de Conceptos trae lo que está fijo el día que se baja: si algo se cambió después de liquidar, sale distinto.',
      'Un valor cargado que no se usa no suma legajos para revisar, pero no deja el control en verde: queda en amarillo como mínimo.',
      'Si el sistema calcula el concepto con otros datos y el valor cargado no coincide en ningún legajo (tres o más), sale un solo aviso con el concepto y no una marca por legajo.',
    ],
  },

  m4p_sac: {
    crosses: {
      sentence: 'Recalcula el aguinaldo de cada legajo con su mejor remuneración del semestre y sus días, y lo compara contra lo que se pagó.',
      a: { name: 'SAC pagado del semestre', detail: 'La mensual, la liquidación final y los ajustes, hasta el mes controlado' },
      b: { name: 'SAC recalculado', detail: 'Mejor remuneración mensual / 360 × días trabajados' },
      key: 'Legajo y semestre',
      compares: ['Importe del SAC', 'Mejor mes del semestre', 'Días trabajados', 'Quien no cobró SAC', 'Ajuste por un retroactivo'],
      output: null,
    },
    screens: [null, 'result', null],
    config: null,
    example: {
      title: 'Un SAC que no tomó el mejor mes',
      columns: ['Legajo', 'Mejor remuneración', 'Días', 'SAC recalculado', 'SAC pagado'],
      rows: [
        { cells: ['2', '1.800.000 (06/2026)', '180', '900.000', '900.000'], state: 'ok' },
        { cells: ['5', '2.000.000 (04/2026)', '180', '1.000.000', '900.000'], state: 'diff' },
        { cells: ['8', '1.200.000 (06/2026)', '15', '50.000', '100.000'], state: 'warn' },
      ],
      reading: 'El legajo 5 tuvo su mejor mes en abril y el SAC salió con otro: le faltan 100.000. El 8 trabajó 15 días y cobró un mes entero de SAC: algunos clientes pagan ese mínimo, y el control lo dice.',
    },
    onDiff: [
      'La observación trae la cuenta completa (remuneración, mes y días): rehacela con el recibo antes de corregir nada.',
      'Si dice que falta el ajuste del SAC, fijate si ya está previsto en la liquidación siguiente. En junio y diciembre es lo normal cuando el último mes resultó el mejor.',
      'Si dice que coincide sacando las vacaciones, o con todo lo remunerativo, el cliente está usando otra base: confirmá que esté acordada así.',
    ],
    limits: [
      'La remuneración de cada mes es la que Meta4 guarda como base del SAC. Si a esa base le falta sumar un concepto, el control no lo ve.',
      'Una diferencia de un día o menos no se marca: sale contada en las notas.',
      'Necesita todos los meses del semestre en el paquete. Si falta uno, no corre y dice cuál.',
      'La cuenta sigue los artículos 121 a 123 de la LCT. Un convenio o un acuerdo puede decir otra cosa: lo tiene que validar un profesional.',
    ],
  },

  m4p_concepto_falta: {
    crosses: {
      sentence: 'Busca lo que alguien cobró los tres meses anteriores y este mes no.',
      a: { name: 'Haberes de los tres meses anteriores', detail: 'Los conceptos que cobró en cada uno de los tres' },
      b: { name: 'Haberes del mes', detail: 'Todas las pagas del mes juntas' },
      key: 'Legajo y concepto',
      compares: ['Concepto que dejó de cobrar', 'A cuántos les falta', 'Concepto que apareció en su lugar', 'Ausencias del mes'],
      output: null,
    },
    screens: [null, 'result', null],
    config: { panel: 'Parámetros del cliente', fields: ['Conceptos que no se cobran todos los meses'] },
    example: {
      title: 'Una antigüedad que no salió',
      columns: ['Legajo', 'Concepto', 'Último importe', 'Le falta a', 'Sugerencia del control'],
      rows: [
        { cells: ['2', '1100 ANTIGUEDAD', '180.000', '1 de 120', 'Probablemente real'], state: 'diff' },
        { cells: ['5', '1200 PRESENTISMO', '95.000', '3 de 118', 'Tiene explicación'], state: 'warn' },
        { cells: ['-', '1300 SUMA FIJA ACUERDO', '-', '110 de 120', 'aviso'], state: 'warn' },
      ],
      reading: 'Al legajo 2 le falta la antigüedad y a los otros 119 no: parece un olvido. El 5 perdió el presentismo en un mes con ausencias. La suma fija le falta a casi todos: es el fin del acuerdo, y sale una sola vez.',
    },
    onDiff: [
      'Mirá primero los que dicen "Probablemente real": les falta a muy pocos de los que lo cobran.',
      'Si dice que aparece otro concepto en su lugar, compará los dos importes: puede ser un cambio de código.',
      'Si es un concepto que en ese cliente se cobra un mes sí y otro no, cargalo en los parámetros del cliente y corré de nuevo.',
    ],
    limits: [
      'Mira si el concepto está, no si el importe es correcto. Para los importes está Variación de netos.',
      'No ve lo que alguien tendría que haber empezado a cobrar este mes, ni lo que no cobró alguno de los tres meses anteriores.',
      'Qué va y viene lo decide por el nombre del concepto. Con un nombre raro puede marcar de más: para eso está el parámetro del cliente.',
      'No mira a los egresos del mes ni a quien ingresó hace menos de tres meses.',
    ],
  },

  m4p_ganancias: {
    crosses: {
      sentence: 'Compara lo que se liquidó en el mes contra lo que tomó Ganancias, renglón por renglón.',
      a: { name: 'Conceptos liquidados', detail: 'Cada uno sumado en el renglón de Ganancias al que va' },
      b: { name: 'Lo que tomó Ganancias', detail: 'El acumulado de Meta4, o el Reporte de Acumuladores de Axton' },
      key: 'Legajo y renglón',
      compares: ['Bruto', 'SAC (sólo con Axton)', 'Aportes y obra social', 'Retención del mes', 'Conceptos para revisar'],
      output: null,
    },
    screens: [null, 'result', null],
    config: null,
    example: {
      title: 'Un concepto que Ganancias no tomó',
      columns: ['Legajo', 'Renglón', 'Liquidado', 'Tomado', 'Qué dice'],
      rows: [
        { cells: ['2', 'Bruto', '1.500.000', '1.500.000', '-'], state: 'ok' },
        { cells: ['5', 'Bruto', '1.800.000', '1.600.000', 'Es el 1400 Premio'], state: 'diff' },
        { cells: ['-', 'Concepto 1483 Acuerdo', '300.000', '-', 'No entra a Ganancias'], state: 'warn' },
      ],
      reading: 'Al legajo 5 le falta en Ganancias el premio de 200.000. El concepto 1483 no da diferencia, porque el sistema usa esa misma configuración de los dos lados, pero es un haber y alguien tiene que confirmar que no tribute.',
    },
    onDiff: [
      'Si el mismo concepto aparece en muchos legajos, mirá si se cambió después de liquidar. En Axton, bajá de nuevo el Reporte de conceptos ganancias: puede ser anterior al último cambio.',
      'Si difieren varios renglones de un mismo legajo, fijate si se recalculó después de bajar los datos.',
      'Si un concepto está mal configurado se corrige en el sistema, y hay que ver qué pasó con él en los meses anteriores del año.',
    ],
    limits: [
      'No recalcula el impuesto ni mira las deducciones personales: sólo que Ganancias haya tomado lo que se liquidó.',
      'Mira el mes, no lo acumulado del año.',
      'En Axton, el Reporte de Acumuladores no dice de qué mes es. Si la jubilación no coincide en al menos la mitad de los legajos, el control no corre; si coincide en menos del 90 %, avisa.',
      'En Meta4 no compara el SAC pagado, que se reparte en el año. El aporte sobre el SAC lo controla en el último pago del año o de la baja: hay bases que lo toman recién ahí.',
      'En Meta4, de lo que se paga una vez y entra en cuotas mira que Ganancias haya tomado una cuota en el mes, no de cuánto es.',
    ],
  },

  m4p_ganancias_impuesto: {
    crosses: {
      sentence: 'Rehace el impuesto de cada legajo y lo compara con el que liquidó el sistema.',
      a: { name: 'Tablas de ARCA y F.572', detail: 'El mínimo, la escala y los límites de ARCA, con lo que cada empleado declaró' },
      b: { name: 'Lo que tomó Ganancias', detail: 'El acumulado de Meta4, o el Control de Ganancias de Axton' },
      key: 'Empleado (CUIL)',
      compares: ['Deducciones y cargas de familia', 'Otros empleos', 'Ganancia sujeta a impuesto', 'Impuesto determinado', 'Retención del mes y tope del 35 %'],
      output: null,
    },
    screens: [null, 'result', null],
    config: null,
    example: {
      title: 'Una carga de familia que no se tomó',
      columns: ['Legajo', 'Dónde se separa', 'Corresponde', 'Tomó el sistema', 'Qué dice'],
      rows: [
        { cells: ['1', '-', '-', '-', 'Coincide'], state: 'ok' },
        { cells: ['2', 'Ganancia sujeta', '1.200.000', '1.550.000', 'Hijos: no se tomaron'], state: 'diff' },
        { cells: ['3', 'Deducciones', '-', '-', 'Seguro de vida en el mes'], state: 'warn' },
      ],
      reading: 'El legajo 2 declaró hijos en el F.572 y el sistema no los dedujo: pagó impuesto sobre 350.000 de más. En el 3 el sistema tomó en el mes una deducción que la norma deja para la anual.',
    },
    onDiff: [
      'Mirá primero el control de SIRADIG: si falta importar la última presentación, la diferencia sale de ahí.',
      'Si dice que usó otra tabla de deducciones, el sistema liquidó con el mes equivocado: fijate la fecha de pago de Ganancias.',
      'Si la suma no da y ningún rubro difiere, revisá si alguien forzó un importe en ese legajo.',
    ],
    limits: [
      'Sin el ZIP del F.572 no comprueba las deducciones, las cargas de familia ni los otros empleos.',
      'No mira si el bruto y los aportes están bien: eso lo hace «Ganancias: lo liquidado contra lo tomado». Sólo tiene las tablas de 2026.',
      'El tope del 35 % lo mira en cada pago, sobre todo lo que se cobró en él. Si el sistema topó sobre menos (Meta4 no cuenta el aguinaldo ni el reintegro por trabajo en casa), es un aviso: lo que falta se retiene después.',
      'Los pagos a cuenta (impuesto al cheque, percepciones), los ajustes de otro empleador y el retiro de un aporte a una SGR no los calcula: ese legajo queda sin comparar.',
      'Un aviso no cuenta como legajo para revisar, y deja el control en amarillo: por ejemplo, una deducción distinta que este mes no cambia el impuesto.',
    ],
  },

  m4p_ganancias_variaciones: {
    crosses: {
      sentence: 'Compara lo que Ganancias tomó este mes con lo que tomó los meses anteriores para la misma persona.',
      a: { name: 'Ganancias del mes', detail: 'El acumulado de Meta4, o el Control de Ganancias de Axton' },
      b: { name: 'Los meses anteriores del año', detail: 'El último mes con dato y el promedio' },
      key: 'Empleado (CUIL) y renglón',
      compares: ['Bruto y SAC presunto', 'Aportes', 'Deducciones y cargas de familia', 'Impuesto determinado', 'Retención'],
      output: null,
    },
    screens: [null, 'result', null],
    config: null,
    example: {
      title: 'La retención sube más que el sueldo',
      columns: ['Legajo', 'Renglón', 'Último mes', 'Este mes', 'Qué dice'],
      rows: [
        { cells: ['1', 'Impuesto retenido', '150.000', '160.000', '-'], state: 'ok' },
        { cells: ['2', 'Impuesto retenido', '150.000', '255.000', 'Subió el bruto'], state: 'warn' },
        { cells: ['3', 'Cargas de familia', '350.000', '0', 'Sin causa'], state: 'diff' },
      ],
      reading: 'Al legajo 2 le sube 70 % la retención porque le subió el sueldo y la escala es progresiva: tiene sentido. Al 3 le desaparecieron las cargas de familia y nada en los datos lo explica: ése es el que hay que mirar.',
    },
    onDiff: [
      'Empezá por los que dicen «no se encontró una causa».',
      'La causa que propone es posible, no segura: confirmala antes de descartar el legajo.',
      'Si muchos legajos se movieron igual, buscá qué cambió para todos: una tabla, un concepto o la fecha de pago.',
    ],
    limits: [
      'Que algo no se marque no quiere decir que esté bien: un error repetido todos los meses no se ve.',
      'Compara dentro del mismo año. En enero no corre.',
      'Los aportes del mes con aguinaldo no se comparan contra un mes común.',
      'En Axton, sin el Totales de Concepto y el Reporte de conceptos ganancias no dice qué concepto cambió.',
      'En julio cambia la tabla de ARCA y el impuesto de casi todos se mueve. Desde ahí el promedio del impuesto usa sólo los meses del segundo semestre.',
    ],
  },

  m4p_aumento_sin_retro: {
    crosses: {
      sentence: 'Busca aumentos cargados con vigencia desde un mes que ya se pagó y cuya diferencia nadie liquidó.',
      a: { name: 'Valores cargados en la fase de alta', detail: 'Los que tienen vigencia en el mes o en los tres anteriores' },
      b: { name: 'Lo liquidado para ese mes', detail: 'Con los retroactivos que se pagaron después' },
      key: 'Legajo y concepto',
      compares: ['Aumento cargado tras la paga', 'Aumento pagado desde un mes tarde', 'Diferencia estimada'],
      output: null,
    },
    screens: [null, 'result', null],
    config: null,
    example: {
      title: 'Un aumento cargado después de liquidar',
      columns: ['Legajo', 'Valor cargado', 'Vigencia', 'Liquidado en el mes', 'Diferencia estimada'],
      rows: [
        { cells: ['2', '1.100.000', '2026-11-01', '1.100.000', '0'], state: 'ok' },
        { cells: ['5', '1.100.000', '2026-11-01', '1.000.000', '100.000'], state: 'diff' },
        { cells: ['8', '900.000', '2026-09-01', '800.000 en septiembre', '100.000'], state: 'diff' },
      ],
      reading: 'Al legajo 5 le cargaron el aumento el 30, después de la paga del 25: la diferencia de noviembre se debe. Al 8 se lo cargaron con vigencia septiembre, cobra el sueldo nuevo desde octubre y septiembre quedó sin ajustar.',
    },
    onDiff: [
      'Si el aumento es del mes controlado, anotalo para la liquidación siguiente: la diferencia sale como retroactivo.',
      'Si es de un mes anterior, fijate si el retroactivo se pagó por fuera del sistema o con un concepto sin mes de imputación. Si no, se debe.',
      'Si aparecen muchos legajos juntos con la misma vigencia, es un aumento masivo cargado tarde: se resuelve una vez para todos.',
    ],
    limits: [
      'Controla que lo liquidado se haya movido, no que el importe del retroactivo sea el correcto.',
      'La diferencia es una estimación: lo pagado en el mes por el porcentaje del aumento, en bruto y de un solo mes. No incluye antigüedad, presentismo ni aportes que se calculan sobre el sueldo.',
      'Si en el mismo mes hubo otro cambio que movió el sueldo (días sin trabajar, otro concepto), el aumento sin pagar puede no verse.',
      'Sólo mira los valores que se cargan en la fase de alta. Un aumento por tabla de convenio no pasa por ahí.',
    ],
  },

  m4p_desglosada: {
    crosses: {
      sentence: 'Controla que la contabilidad de la liquidación balancee, y que el neto que quedó a pagar sea igual al neto liquidado.',
      a: { name: 'Contabilidad desglosada', detail: 'La que guarda Meta4, o el Asiento de Sueldos de Axton' },
      b: { name: 'Neto liquidado', detail: 'El de cada legajo en esa misma fecha de pago. En Axton, el del mes' },
      key: 'Legajo y fecha de pago',
      compares: ['Debe igual a haber, por paga', 'Línea del neto, por legajo', 'Pagas que no se contabilizaron', 'Contabilizado y no liquidado'],
      output: null,
    },
    screens: [null, 'result'],
    config: { panel: 'Parámetros del cliente', fields: ['Neto en un concepto distinto del 9000'] },
    example: {
      title: 'Una paga que no balancea y el legajo que lo explica',
      columns: ['Legajo', 'Fecha de pago', 'Neto en la desglosada', 'Neto liquidado', 'Diferencia'],
      rows: [
        { cells: ['-', '2026-11-30', '-', '-', '-30.000'], state: 'diff' },
        { cells: ['7', '2026-11-30', '900.000', '900.000', '0'], state: 'ok' },
        { cells: ['9', '2026-11-30', '850.000', '820.000', '30.000'], state: 'diff' },
        { cells: ['-', '2026-11-15', '-', '4.000.000', '-'], state: 'warn' },
      ],
      reading: 'La paga del 30 tiene 30.000 más en el haber que en el debe, y en esa misma paga hay un legajo con 30.000 de más en el neto. La paga del 15 no está en la desglosada: es un aviso.',
    },
    onDiff: [
      'Empezá por la paga que no balancea y buscá en esa misma fecha los legajos con diferencia en el neto: fijate si el importe es el mismo.',
      'Si un legajo dice "sin línea de neto en la desglosada", se liquidó y no se contabilizó su neto: fijate si la contabilidad se generó antes de la última corrida.',
      'Si una paga entera no está en la desglosada, confirmá si falta contabilizarla o si se contabiliza por otro lado. Es un aviso: si la tabla arranca en "Con diferencia", tocá "Todos" para verlo.',
      'Si los legajos de una empresa salen todos con diferencia, revisá en "Parámetros del cliente" si el neto se paga por otro concepto.',
    ],
    limits: [
      'Con Meta4 no lee el asiento que se le entrega al cliente: controla sólo la desglosada que guarda la base.',
      'Con Axton se compara el mes entero, porque el asiento no trae la fecha de pago. Lo que se le debe a cada legajo sale de la cuenta de sueldos a pagar, que la app reconoce sola y nombra en las notas.',
      'Una sola paga que no balancea por más de un peso pone el control en rojo, aunque ningún legajo tenga diferencia. En esa fila la diferencia es debe menos haber; en un legajo, desglosada menos liquidado.',
      'En la línea del neto se tolera un centavo. No mira en qué cuenta ni en qué centro de costo cayó cada concepto. Las líneas sin legajo se cuentan aparte y no cambian el color.',
      'Un legajo contabilizado sin ninguna paga en el paquete sale para revisar: puede ser una paga que se anuló después de contabilizar. Quien se comprueba que es de otra empresa de la base queda afuera.',
    ],
  },

  m4p_contribuciones: {
    crosses: {
      sentence: 'Compara la ART, el seguro de vida y los aportes sindicales liquidados contra los valores cargados en Meta4 y contra el mes anterior.',
      a: { name: 'Lo liquidado', detail: 'ART, seguro de vida obligatorio y conceptos sindicales, paga por paga' },
      b: { name: 'Los valores cargados en Meta4', detail: 'Los de la empresa, la sociedad, el sindicato y el convenio' },
      key: 'Legajo y fecha de pago',
      compares: ['ART fija', 'ART variable', 'Seguro de vida obligatorio', 'Aportes sindicales', 'Cambios contra el mes anterior', 'Legajos sin seguro de vida'],
      output: null,
    },
    screens: [null, 'result'],
    config: { panel: 'Parámetros del cliente', fields: ['Valor sindical según el convenio'] },
    example: {
      title: 'ART duplicada, cuota sindical y seguro que falta',
      columns: ['Legajo', 'Concepto', 'Liquidado', 'Esperado', 'Diferencia'],
      rows: [
        { cells: ['7', 'ART fija', '2.000', '1.000', '1.000'], state: 'diff' },
        { cells: ['9', 'CUOTA SINDICAL (3010)', '18.000', '20.000', '-2.000'], state: 'diff' },
        { cells: ['12', 'SEGURO DE VIDA OBLIG (3050)', '-', '-', '-'], state: 'diff' },
        { cells: ['-', '% CONTRIB PATRONAL (3070)', '-', '-', '-'], state: 'warn' },
      ],
      reading: 'El primero tiene la ART fija dos veces en la misma paga. Al segundo le liquidaron 2.000 menos de cuota sindical. El tercero no tiene seguro de vida. La última fila es un porcentaje que cambió para todos sin confirmar.',
    },
    onDiff: [
      'Mirá primero las filas sin legajo, que están al final de la tabla: si un valor cambió para todos y Meta4 no lo confirma, resolvé eso antes de ir persona por persona.',
      'En la ART y lo sindical, la Observación dice de dónde salió el valor esperado (empresa, sociedad, sindicato o convenio). Fijate si hay que corregir ese valor cargado o la liquidación.',
      'Si lo sindical no cierra, confirmá el sindicato y el convenio del legajo a la fecha de pago: primero vale el valor del sindicato y después el del convenio.',
      'Abrí las notas y leé "Qué parte corrió": ahí dice si algo no se pudo recalcular porque falta una tabla o una fórmula.',
    ],
    limits: [
      'No valida que lo cargado en Meta4 sea la alícuota de tu contrato de ART ni el valor del convenio colectivo: compara contra lo que está cargado.',
      'El legajo que ya tenía un porcentaje o un fijo distinto del resto el mes pasado y lo mantiene no se marca por eso: queda nombrado en las notas.',
      'Lo sindical se mira sólo en las pagas donde el concepto se liquidó. Si a un afiliado no le retuvieron la cuota, acá no aparece.',
      'La tabla muestra sólo lo que hay para mirar: los legajos que cierran no tienen fila.',
    ],
  },

  m4p_ausentismo: {
    crosses: {
      sentence: 'Compara las ausencias cargadas para el mes contra las que tomó la liquidación, en días u horas.',
      a: { name: 'Ausencias cargadas en Meta4', detail: 'Enfermedad, faltas, licencias, accidente, examen; sin vacaciones' },
      b: { name: 'Lo liquidado', detail: 'El mismo concepto en las pagas imputadas al mes' },
      key: 'Legajo y ausencia',
      compares: ['Cargada y no liquidada', 'Liquidada y no cargada', 'Cantidad distinta', 'Falta el importe que la acompaña'],
      output: null,
    },
    screens: [null, 'result'],
    config: { panel: 'Parámetros del cliente', fields: ['Ausencias liquidadas como concepto', 'Conceptos que no son ausencia'] },
    example: {
      title: 'Días cargados que la liquidación no tomó',
      columns: ['Legajo', 'Novedad de ausencia', 'Cargado', 'Liquidado', 'Diferencia'],
      rows: [
        { cells: ['7', 'ENFERMEDAD (2010)', '3', '3', '0'], state: 'ok' },
        { cells: ['9', 'ENFERMEDAD (2010)', '5', '3', '-2'], state: 'diff' },
        { cells: ['12', 'LICENCIA POR EXAMEN (2030)', '2', '-', '-'], state: 'diff' },
        { cells: ['15', 'FALTA INJUSTIFICADA (2050)', '-', '1', '-'], state: 'diff' },
      ],
      reading: 'Al segundo le cargaron 5 días de enfermedad y se liquidaron 3. El tercero tiene 2 días de examen que la liquidación no tomó. Al último le liquidaron una falta que nadie cargó.',
    },
    onDiff: [
      'Si está cargada y no se liquidó, fijate si la carga entró después de liquidar y si el concepto se paga por otro nombre en este cliente.',
      'Si está liquidada y nadie la cargó, leé la Observación: cuando la tabla de ausentismos tiene una licencia del mismo tipo, sale como probablemente explicado.',
      'Si dice que falta un importe, los días están y el pago o el descuento que siempre los acompaña no: abrí el recibo y buscá ese concepto.',
      'Si marca algo que no es una ausencia (un franco compensatorio, por ejemplo), cargá el concepto en "Parámetros del cliente" y volvé a correr.',
    ],
    limits: [
      'Reconoce la ausencia por el nombre del concepto. Lo liquidado sin cargar se marca sólo si ese concepto aparece alguna vez entre las novedades cargadas del paquete: si nunca se cargó, no sale.',
      'No mira las vacaciones. El control de vacaciones cruza los días pagos con los descontados, no lo cargado con lo liquidado: eso lo mira Novedades cargadas contra liquidadas, sin comparar la cantidad.',
      'El importe que acompaña a cada ausencia lo deduce de los meses anteriores. Con menos de 5 pagas con esa ausencia no lo exige, y la columna dice "historia insuficiente".',
      'Lo que sale probablemente explicado igual cuenta como legajo para revisar.',
      'Una licencia que cruza de mes se compara en todos los meses que toca, dando por hecho que la cantidad cargada es la de toda la licencia. Si el mes cierra pero en total se liquidó más, avisa en amarillo.',
    ],
  },

  m4p_planilla_novedades: {
    crosses: {
      sentence: 'Compara lo que el cliente pidió en su planilla de novedades contra lo que quedó cargado en Meta4.',
      a: { name: 'Planilla de novedades del cliente', detail: 'El Excel del mes, sumado por legajo y concepto' },
      b: { name: 'Novedades cargadas en Meta4', detail: 'Las que tienen vigencia en el mes, sumadas igual' },
      key: 'Legajo y concepto',
      compares: ['Pedido y no cargado', 'Cargado y no pedido', 'Cargado con otro valor', 'Legajo que no está en Meta4', 'Novedad con fecha de otro mes'],
      output: null,
    },
    screens: [null, null, 'result'],
    config: { panel: 'Parámetros del cliente', fields: ['La última planilla reemplaza a la anterior', 'Incluir los legajos debajo del total'] },
    example: {
      title: 'Un premio que pudo ir a otra persona',
      columns: ['Legajo', 'Concepto', 'En la planilla', 'Cargado en Meta4', 'Diferencia'],
      rows: [
        { cells: ['7', '1200 HORAS EXTRA', '10', '10', '0'], state: 'ok' },
        { cells: ['9', '1200 HORAS EXTRA', '12', '8', '-4'], state: 'diff' },
        { cells: ['12', '1300 PREMIO', '100.000', '-', '-'], state: 'diff' },
        { cells: ['15', '1300 PREMIO', '-', '100.000', '-'], state: 'diff' },
      ],
      reading: 'Al segundo le cargaron 4 horas menos de las pedidas. El tercero no tiene cargado su premio, y el cuarto tiene uno por el mismo importe que el cliente no pidió: puede ser el mismo premio, cargado en otro legajo.',
    },
    onDiff: [
      'La columna "Dónde está en la planilla" te da el archivo, la hoja y la celda: abrí la planilla ahí antes de tocar la carga.',
      'Si hay un pedido sin cargar y otro cargado sin pedir con el mismo concepto e importe, pensá primero en un legajo equivocado.',
      'Si algo está cargado sin estar en la planilla, buscá si el cliente lo pidió por mail, en otra planilla o en la de bajas. La de bajas se lee sólo si el cliente tiene ese formato cargado: si no, miralo a mano.',
      'Leé los avisos de lectura en Resumen, o tocá "Todos" en la tabla: lo que el control no pudo leer de la planilla no se comparó, y hay que mirarlo a mano.',
    ],
    limits: [
      'Compara lo pedido contra lo cargado, y la diferencia es cargado menos planilla. Si después se liquidó, lo dice el control Novedades cargadas contra liquidadas. Las ausencias, con las vacaciones, van en su propio control.',
      'Lee la planilla con el formato que el cliente tiene cargado. Una planilla que no coincide, o una hoja con datos que el formato no conoce, no se lee: lo avisa y no sale en verde.',
      'Con la planilla estándar de novedades no hace falta el formato, y compara también sueldos nuevos y retroactivos. Subila junto con la del cliente: el control comprueba que cada dato sea el de la celda que cita y que no falte ninguno.',
      'Lo cargado sin pedir se marca sólo en los conceptos que la planilla trae. Un pedido para quien ya era baja antes del mes sale "probablemente explicado", y cuenta igual como legajo para revisar.',
      'Si cargaste la planilla y su corrección, mirá "La última planilla reemplaza a la anterior" en "Parámetros del cliente": si no está tildado, las dos se suman y salen diferencias que no existen.',
    ],
  },

  m4p_planilla_ausencias: {
    crosses: {
      sentence: 'Compara las ausencias que el cliente informó en su planilla, vacaciones incluidas, contra las que quedaron cargadas en Meta4.',
      a: { name: 'Ausencias de la planilla del cliente', detail: 'Las columnas o conceptos que su formato marca como ausencia' },
      b: { name: 'Novedades cargadas en Meta4', detail: 'Los mismos conceptos, con vigencia en el mes' },
      key: 'Legajo y concepto',
      compares: ['Informada y no cargada', 'Cargada y no informada', 'Cargada con otra cantidad', 'Cantidad distinta entre dos hojas'],
      output: null,
    },
    screens: [null, null, 'result'],
    config: { panel: 'Parámetros del cliente', fields: ['Controlar las vacaciones como ausencia', 'Comparar las fechas de las ausencias'] },
    example: {
      title: 'Días de enfermedad y vacaciones sin cargar',
      columns: ['Legajo', 'Concepto', 'En la planilla', 'Cargado en Meta4', 'Qué pasó'],
      rows: [
        { cells: ['7', '2010 ENFERMEDAD', '3', '3', 'Igual'], state: 'ok' },
        { cells: ['9', '2010 ENFERMEDAD', '5', '3', 'Cargado con otro valor'], state: 'diff' },
        { cells: ['12', '2100 VACACIONES', '14', '-', 'En la planilla y no cargado'], state: 'diff' },
      ],
      reading: 'Al segundo el cliente le informó 5 días de enfermedad y se cargaron 3. El tercero tiene 14 días de vacaciones en la planilla y ninguno cargado.',
    },
    onDiff: [
      'Andá a la celda que dice "Dónde está en la planilla" y confirmá los días antes de corregir la carga.',
      'Si la ausencia cruza dos meses, fijate si el cliente informó el total y vos cargaste sólo los días de este mes. Las fechas que mandó están en las notas.',
      'Si dice "Con fechas y sin la novedad en la hoja principal", el cliente anotó la ausencia en una sola hoja de su planilla: preguntale cuál vale.',
      'Si hay avisos de lectura, el detalle está en el control de la planilla de novedades.',
    ],
    limits: [
      'Compara la cantidad, no las fechas: el desde y el hasta van a las notas. Se comparan sólo si el cliente lo tiene prendido en sus parámetros.',
      'Llega hasta la carga. Si las ausencias se liquidaron, lo dice Ausentismo cargado contra liquidado. Las vacaciones no están ahí: Novedades cargadas contra liquidadas dice si salieron, no cuántos días.',
      'Si la planilla no trae ausencias y tampoco hay ninguna cargada, dice que no aplica y queda en amarillo. Si Meta4 tiene cargada una que la planilla no trae, sale marcada y el control va a rojo.',
      'Si trae ausencias y ninguna se pudo comparar, sale "Sin controlar", que no cuenta como aprobado. Pasa a rojo si además quedó algún legajo marcado.',
    ],
  },

  m4p_acreditacion: {
    crosses: {
      sentence: 'Compara el neto de cada paga, y el CBU que el empleado tiene en Meta4, contra el archivo que se le manda al banco.',
      a: { name: 'Neto liquidado', detail: 'El de cada paga del mes, y el CBU vigente a la fecha de pago' },
      b: { name: 'Archivo de acreditación del banco', detail: 'El TXT del banco, o un Excel con encabezados' },
      key: 'Legajo o CUIL, y el importe de la paga',
      compares: ['Importe acreditado', 'CBU', 'Neto sin acreditación', 'Acreditación sin neto', 'Pago que parece repetido', 'Total de control del archivo', 'Fecha del archivo'],
      output: null,
    },
    screens: [null, null, 'result'],
    config: { panel: 'Parámetros del cliente', fields: ['Sin archivo de acreditación', 'Neto en un concepto distinto del 9000'] },
    example: {
      title: 'Un importe distinto y un neto que no va al banco',
      columns: ['Legajo', 'Fecha de pago', 'Neto liquidado', 'Acreditado', 'Diferencia'],
      rows: [
        { cells: ['7', '2026-11-30', '900.000', '900.000', '0'], state: 'ok' },
        { cells: ['9', '2026-11-30', '850.000', '800.000', '-50.000'], state: 'diff' },
        { cells: ['12', '2026-11-30', '700.000', '-', '-'], state: 'diff' },
        { cells: ['-', '2026-11-15', '4.000.000', '-', '-'], state: 'warn' },
      ],
      reading: 'Al segundo el archivo le paga 50.000 menos que su neto. El tercero cobra y no está en el archivo. La paga del 15 no figura en ninguno de los archivos cargados: puede faltar uno.',
    },
    onDiff: [
      'Si una paga entera no aparece, cargá su archivo en "Archivos pendientes" y volvé a correr antes de mirar los legajos.',
      'Si el CBU no coincide, la Observación dice cuántos dígitos difieren o cuáles. Confirmá con el cliente cuál es el correcto: puede que el empleado haya cambiado de cuenta.',
      'Si un neto no tiene acreditación, mirá la forma de pago que aparece en la Observación: puede cobrar en cheque o en efectivo.',
      'Si el detalle no coincide con el registro de control, o el control avisa que falta, generalo de nuevo antes de mandarlo: puede estar cortado. Credicoop, el de Bonafide y los Excel nunca lo traen.',
    ],
    limits: [
      'La diferencia es acreditado menos neto: en negativo, el banco paga de menos. Se tolera un centavo, o un peso si el banco manda pesos enteros.',
      'Lee los formatos de Santander, BBVA, Provincia, Credicoop, Piano, Bonafide y el de CUIL e importe, y los Excel con encabezados. Otro formato no se controla, y lo avisa.',
      'El CBU se compara sólo si viene en el archivo. Si falta en Meta4, lo dicen las notas; si el archivo no lo trae, no avisa.',
      'Si la fecha del archivo de Santander o BBVA parece de otro mes, avisa, compara igual y no sale en verde. Un TXT vuelto a guardar no se lee, salvo el de Santander que sólo perdió los espacios del final.',
      'El resultado es para vos: no arma ningún archivo para Finanzas.',
    ],
  },
};
