// clients.js — La Guía de los controles propios de cada cliente. Forma de cada entrada: ../content.js.

export const GUIDE_CLIENTS = {
  variaciones_sueldos: {
    crosses: {
      sentence: 'Compara dos Tabulados, el del período anterior y el actual, y muestra cuánto se movió el sueldo de cada empleado.',
      a: { name: 'Tabulado del período anterior', detail: 'Meta4, el sueldo de cada empleado en ese período' },
      b: { name: 'Tabulado del período actual', detail: 'Meta4, el mismo archivo del período que controlás' },
      key: 'Legajo',
      compares: ['Jornales (899999)', 'Mensuales (1000)'],
      output: 'El reporte de variación, en PDF A4 horizontal para el cliente o en .xlsx.',
    },
    screens: ['files', 'config', 'result', 'export'],
    config: {
      panel: 'Conceptos a comparar',
      fields: ['Jornales, en cada período', 'Mensuales, en cada período', 'No se liquidó en este período'],
    },
    example: {
      title: 'Un aumento, un alta y uno que no se movió',
      columns: ['Empleado', 'Período anterior', 'Período actual', 'Variación', 'Variación %'],
      rows: [
        { cells: ['ALBELLA GUSTAVO', '600.000', '600.000', '0', '0,00%'], state: 'ok' },
        { cells: ['SANGUINETTI JAVIER', '800.000', '880.000', '▲ +80.000', '+10,00%'], state: 'diff' },
        { cells: ['URZI AGUSTIN', 'sin dato', '500.000', '▲ +500.000', 's/base'], state: 'diff' },
      ],
      reading: 'Sanguinetti subió 80.000, un diez por ciento. Urzi no estaba en el período anterior: su variación es el sueldo entero y no tiene porcentaje, porque no hay base contra qué calcularlo.',
    },
    onDiff: [
      'En la solapa Planilla hacé clic en el encabezado Variación: el primer clic pone arriba los aumentos más grandes y el segundo, las bajas más grandes. Mirá los dos extremos.',
      'Con el filtro Marcas separá a los que no estaban en el período anterior y a los que ya no están en el actual. Son altas y bajas: ahí la variación es todo el sueldo.',
      'Al resto buscale el motivo: paritaria, cambio de categoría o un retroactivo. Lo que no tenga motivo se pregunta al cliente antes de mandar el reporte.',
    ],
    limits: [
      'En los jornales compara el 899999, la base de escala de la categoría y no lo que cobró el empleado: con menos horas igual da cero. Si un empleado tiene dos liquidaciones en el período, la base se suma dos veces y parece un aumento.',
      'Un concepto que no está en un archivo cuenta como cero y se avisa; si falta en los dos, o si marcaste que no se liquidó y trae importe, queda en amarillo. Una columna mal elegida se ve igual que una baja de sueldo de toda la gente.',
      'El período lo dice cada archivo, no el casillero: si los subís al revés, los ordena por fecha y te avisa. Con dos archivos de la misma quincena no compara.',
    ],
  },

  variaciones_conceptos: {
    crosses: {
      sentence: 'Compara dos Tabulados, el del período anterior y el actual, y muestra cómo cambió cada premio, empleado por empleado.',
      a: { name: 'Tabulado del período anterior', detail: 'Meta4, los premios de cada empleado en ese período' },
      b: { name: 'Tabulado del período actual', detail: 'Meta4, el mismo archivo del período que controlás' },
      key: 'Legajo',
      compares: ['Premio de progreso (2517)', 'Premio productividad (2519)', 'Baja de escalón', 'Ausencias que la explican'],
      output: 'El reporte de variación por premio, en PDF A4 horizontal para el cliente o en .xlsx.',
    },
    screens: ['files', 'config', 'result', 'export'],
    config: {
      panel: 'Conceptos a comparar',
      fields: ['Premio de progreso, en cada período', 'Premio productividad, en cada período', 'No se liquidó en este período'],
    },
    example: {
      title: 'Dos bajaron de escalón, uno tiene motivo',
      columns: ['Empleado', 'Escalón', 'Variación', 'Ausencia cargada'],
      rows: [
        { cells: ['CVITANICH DARIO', '100% → 100%', '0', 'ninguna'], state: 'ok' },
        { cells: ['ERVITI WALTER', '100% → 70%', '▼ -30.000', 'ninguna'], state: 'diff' },
        { cells: ['DATOLO JESUS', '100% → 50%', '▼ -50.000', '40.000'], state: 'warn' },
      ],
      reading: 'Erviti y Datolo cobraron menos premio que el período anterior. Datolo tiene una ausencia cargada, así que la baja se explica. Erviti no tiene nada: ese es el que hay que preguntar.',
    },
    onDiff: [
      'Empezá por «Legajos para poder explicar», en «Planilla completa»: arriba van los que bajaron de escalón sin nada cargado. Muestra 10 como máximo: para verlos todos, usá en Fichas la marca «Bajó de escalón sin causa visible».',
      'Abrí la ficha del empleado: compara los dos premios en los dos períodos y al pie te dice si hay algo para preguntar.',
      'A los que bajaron sin motivo, preguntale al cliente por qué antes de cerrar. Guiate por el escalón. Si la app no lo pudo calcular, guiate por los importes de cada período.',
    ],
    limits: [
      'Reconoce el escalón sólo si el premio se paga con pocos importes que se repiten. Si el valor del premio cambió, mide cada período contra el suyo y lo avisa. Si no puede saber si cambió, no muestra porcentajes.',
      'Que haya una ausencia cargada no prueba que la baja esté bien: dice que hay un motivo posible, no que el porcentaje sea el que corresponde.',
      'Las ausencias se buscan en una lista fija de conceptos y tienen que sumar en positivo. Una licencia con otro código, o cargada como descuento en negativo, no se reconoce: ese empleado sale como baja sin motivo.',
      'La Planilla esconde el premio que no tuvo ninguna variación. Si te falta uno, no es un error: no se movió para nadie. Un premio marcado «No se liquidó» que igual trae importe queda en 0,00 y en amarillo.',
    ],
  },

  finadiet_asiento: {
    crosses: {
      sentence: 'Arma el asiento de remuneraciones con los movimientos que trae el excel de Meta4 y controla que el Debe sea igual al Haber.',
      a: { name: 'FINADIET CONCEPTOS', detail: 'Meta4, un renglón por movimiento, con sus dos cuentas' },
      b: null,
      key: 'Cuenta contable y centro de costo',
      compares: ['Debe contra Haber', 'Cuentas fuera de la tabla', 'Centros de costo fuera de la tabla', 'Filas sin centro de costo', 'Fecha de emisión cargada'],
      output: 'Un .xlsx con tres solapas: el asiento, las cuentas por centro de costo y las cuentas generales.',
    },
    screens: ['download', 'files', 'config', 'export'],
    config: {
      panel: 'Cuentas contables y centros de costo · fecha de emisión',
      fields: ['Fecha de emisión del asiento', 'Cuentas contables', 'Centros de costo'],
    },
    example: {
      title: 'Una cuenta nueva que no está en la tabla',
      columns: ['Cuenta', 'Debe', 'Haber', 'Qué dice la ficha'],
      rows: [
        { cells: ['Sueldos · Administración', '1.000.000', '0', 'El asiento no cierra'], state: 'diff' },
        { cells: ['Cargas sociales · Ventas', '300.000', '0', 'El asiento no cierra'], state: 'diff' },
        { cells: ['Sueldos a pagar', '0', '1.000.000', 'El asiento no cierra'], state: 'diff' },
        { cells: ['Cuenta nueva', 'sin dato', 'sin dato', 'Quedó afuera del asiento'], state: 'warn' },
      ],
      reading: 'El Debe supera al Haber en 300.000: es lo que iba a la cuenta nueva, que quedó afuera. Mientras el asiento no cierre, todas las cuentas salen marcadas, aunque estén bien.',
    },
    onDiff: [
      'Empezá por «Qué quedó afuera del asiento», en «Planilla completa»: nombra cada cuenta y cada centro de costo que no está en la tabla y en cuántos movimientos aparece.',
      'Agregá lo que falta en el panel del Paso 2 y volvé a ejecutar. La cuenta va con su tipo, Resultado o Patrimonial, y la Patrimonial necesita además su categoría.',
      'Si faltan centros de costo en algunas filas, corregilas en el excel de origen: sin centro, la cuenta de Resultado no se puede armar.',
      'Si no quedó nada afuera y sigue sin cerrar, buscá en el excel los movimientos que traen un solo código de cuenta: suman de un lado y no del otro.',
    ],
    limits: [
      'No compara contra el Tabulado: si a Meta4 le faltó un concepto, el asiento cierra igual.',
      'Un movimiento sin importe, sin centro de costo o con sus dos cuentas fuera de la tabla falta de los dos lados, y el asiento cierra igual. En esos casos el control no sale en verde: leé en el Resumen qué quedó afuera.',
      'La fecha de emisión queda guardada: el mes siguiente aparece la anterior y el panel viene cerrado. Abrilo y cambiala antes de ejecutar.',
      'Las filas sin ninguna cuenta no van al asiento ni cambian el color: el Resumen las lista por concepto. Las que tienen la misma cuenta en el Debe y en el Haber se descartan, y también las lista.',
    ],
  },

  conta_desglosada: {
    crosses: {
      sentence: 'Arma la contabilidad del mes con los Totales de Concepto de Axton y le pone a cada cuenta el código que informa el cliente.',
      a: { name: 'Totales de Concepto', detail: 'Axton, un renglón por concepto liquidado a cada empleado' },
      b: { name: 'Reporte de Cuentas de Redefinición', detail: 'Del cliente, opcional: el nombre y el código de cada cuenta' },
      key: 'Nombre de cuenta y centro de costo',
      compares: ['Debe y Haber de la desglosada', 'Debe y Haber del asiento', 'Cuentas sin código', 'Filas sin importe', 'Conceptos sin número de Meta4'],
      output: 'Dos .xlsx: la Contabilidad Desglosada y el Asiento Contable.',
    },
    exportAs: 'Asiento Contable (.xlsx)',
    screens: ['download', 'download', 'files', 'export'],
    stepFiles: {
      1: ['Reporte de Cuentas de Redefinición del cliente'],
      2: ['Totales de Concepto (export de Axton)', 'Reporte de Cuentas de Redefinición del cliente'],
    },
    config: {
      panel: 'Contabilidad Desglosada · neto, legajo, números de Meta4',
      fields: ['Cuenta del neto a pagar', 'Legajo sin los ceros de la izquierda', 'Números de concepto de Meta4', 'Excepciones de código'],
    },
    example: {
      title: 'Cierra, pero una cuenta no tiene número',
      columns: ['Nro Cuenta', 'Nombre de cuenta', 'Centro de costo', 'NETO DEBE', 'NETO HABER'],
      rows: [
        { cells: ['2001', 'Sueldos a pagar', '0', '0', '750.000'], state: 'ok' },
        { cells: ['2002', 'Retenciones a pagar', '0', '0', '270.000'], state: 'ok' },
        { cells: ['6001', 'Sueldos y jornales', '10', '900.000', '0'], state: 'ok' },
        { cells: ['sin código', 'Premio anual', '10', '120.000', '0'], state: 'warn' },
      ],
      reading: 'El asiento cierra: 1.020.000 de cada lado. Pero Premio anual no está en el reporte de cuentas del cliente y sale sin número. Contaduría no puede cargar esa línea hasta que tenga código.',
    },
    onDiff: [
      'Filtrá las fichas por «Sin comparar»: son las cuentas sin código. Pedile al cliente el reporte de cuentas actualizado y volvé a ejecutar.',
      'Si el cliente te confirma el código y su reporte no lo trae, cargalo en el panel del Paso 2 como excepción: nombre de cuenta, centro de costo y código.',
      'Si no cierra, mirá los chequeos del Resumen: dicen si el descuadre viene de la desglosada, del asiento en bruto o del asiento neteado. No mandes ningún archivo así.',
      'Si avisa conceptos sin equivalencia en Meta4, cargá el número en el mismo panel. No descuadra nada, pero la columna sale vacía en el archivo que recibe el cliente.',
    ],
    limits: [
      'Que cierre no dice que los importes estén bien: controla que el Debe sea igual al Haber, no lo que Axton liquidó. Si el Totales trae su período y es de otro mes, avisa y no sale en verde. Uno con más de un mes no se lee.',
      'Una fila con la misma cuenta en el Debe y en el Haber no aparece en ningún archivo, porque entra y sale del mismo lugar.',
      'El neto a pagar sale en un solo renglón por empleado. Si se reparte entre dos centros de costo, el renglón muestra el primero y te lo avisa.',
      'Las filas sin importe salen en cero en el .xlsx, iguales a las que valen cero. Se distinguen sólo en la pantalla: el aviso dice cuántas son y en la Planilla tienen un guion en Importe. Con una sola, el control no sale en verde.',
      'Los conceptos sin cuenta contable no van al asiento ni cambian el color. El Resumen los lista: si alguno es nuevo y tendría que ir, cargale las cuentas en Axton.',
    ],
  },

  saldo_vacaciones: {
    crosses: {
      sentence: 'Junta por legajo el reporte de Vacaciones y el de Liquidaciones de Axton, y arma el Saldo de vacaciones del mes.',
      a: { name: 'Reporte de Vacaciones', detail: 'Axton: ingreso, egreso, días que corresponden y gozados' },
      b: { name: 'Reporte de Liquidaciones', detail: 'Axton: provisión del mes, vacaciones gozadas y no gozadas' },
      key: 'Legajo',
      compares: ['Saldo y provisión del mes', 'Días que corresponden', 'Días gozados', 'Días de la baja', 'Suma contra el TOTAL GENERAL', 'Altas, bajas y sin provisión'],
      output: 'Saldo vac MM-AAAA.xlsx, con un renglón por legajo y una hoja de notas.',
    },
    exportAs: 'Saldo de vacaciones (.xlsx)',
    screens: ['download', 'download', 'files', 'export'],
    config: null,
    example: {
      title: 'Una baja y un legajo sin provisión',
      columns: ['NOMBRE', 'Saldo_vacaciones', 'Prov_vac', 'VAC_A_DIC', 'Observaciones'],
      rows: [
        { cells: ['PALACIO RODRIGO', '14,00', '700.000', '21,00', 'ninguna'], state: 'ok' },
        { cells: ['FALCIONI JULIO CESAR', '5,00', '250.000', 'sin dato', 'Baja: criterio a definir'], state: 'warn' },
        { cells: ['RODRIGUEZ JAMES', 'sin dato', 'sin dato', '14,00', 'Sin provisión en Liquidaciones'], state: 'warn' },
      ],
      reading: 'Falcioni es una baja que figura sólo en Liquidaciones, por eso le faltan los días del año. Rodríguez no tiene provisión: sus celdas van vacías y no en cero, porque Axton no trajo el dato.',
    },
    onDiff: [
      'Revisá las bajas de a una contra lo que liquidaste: el criterio para ellas todavía no está definido y el archivo sale con lo que haya informado Axton.',
      'En las altas, mirá si la provisión de Axton es la que corresponde. Ese criterio también está pendiente.',
      'Si un legajo activo sale sin provisión, fijate en Axton si entró en la liquidación de provisiones. Si faltaba, bajá de nuevo el reporte de Liquidaciones.',
      'Si te dice que no cierra con el TOTAL GENERAL, no busques el error en la app: el archivo llegó cortado o editado. Bajalo otra vez de Axton.',
    ],
    limits: [
      'El saldo es la cantidad del concepto de provisión y la provisión es su importe, tal como los informa Axton. El saldo no descuenta los días gozados.',
      'La columna 3553_Vacaciones lleva importe sólo para quien gozó días en el mes: es el 898850, la provisión de los días que le quedan, y no lo que se le pagó. En las bajas va en cero.',
      'Sin la columna 800172 en Liquidaciones no arma el archivo. La 503310 puede faltar en un mes sin bajas: toma los días en cero y lo avisa. Si hubo bajas, frena. También frena si alguien gozó días en el mes y no vino la 2250.',
      'El mes sale del texto de la liquidación y no del período que elegiste. Si el reporte mezcla dos meses, no arma el archivo.',
    ],
  },

  planilla_perfumistas: {
    crosses: {
      sentence: 'Arma la planilla del Sindicato de Perfumistas con las filas del convenio 157/91 que trae el Tabulado General de Axton.',
      a: { name: 'Tabulado General', detail: 'Axton, sólo las filas del convenio 157/91 Perfumistas' },
      b: null,
      key: 'Legajo, sumando sus liquidaciones',
      compares: ['Sueldo bruto y básico', 'Cuota sindical y solidaria', 'Contribución de la empresa', 'Cuota sobre el aguinaldo', 'Vacaciones y S.A.C.', 'Totales contra el Tabulado', 'Datos de ficha que faltan'],
      output: 'Sindicato Perfumistas MM-AAAA.xls, en el formato que acepta el portal del sindicato.',
    },
    exportAs: 'Planilla para el portal (.xls)',
    screens: ['download', 'files', 'result', 'export'],
    config: null,
    example: {
      title: 'Un afiliado sin la cuota del aguinaldo',
      columns: ['Empleado', 'SUELDO BRUTO', 'Cuota Sindical $', 'S.A.C.', 'Sind. Optativo s/SAC'],
      rows: [
        { cells: ['LUCCHETTI CRISTIAN', '1.500.000', '20.000', '500.000', '10.000'], state: 'ok' },
        { cells: ['SILVA SANTIAGO', '1.350.000', '18.000', '450.000', '0'], state: 'warn' },
        { cells: ['CARRANZA JULIAN', '1.200.000', '0', '400.000', '0'], state: 'ok' },
      ],
      reading: 'Silva paga cuota sindical y cobró aguinaldo, pero la cuota sobre el aguinaldo sale en cero: eso hay que confirmarlo. Carranza también la tiene en cero y está bien, porque no paga cuota sindical.',
    },
    onDiff: [
      'Si hay afiliados con aguinaldo y sin la cuota 600004, confirmá en Axton cómo se les liquidó antes de subir la planilla.',
      'Si aparece un concepto de aguinaldo que quedó fuera de la columna S.A.C., fijate si corresponde sumarlo: la columna toma sólo el 2804, el 2805, el 2808 y el 2809.',
      'Si a alguien le falta la categoría, la fecha de ingreso o el CUIL, la celda sale vacía. Completala en el Tabulado y volvé a ejecutar, o a mano en la planilla.',
      'Si un total no da igual que el Tabulado, no subas la planilla: el titular lo dice. Si avisa una cuota devuelta, sale en negativo y con el empleado nombrado: confirmá con el sindicato que la acepta así.',
    ],
    limits: [
      'Entran sólo las filas que dicen 157/91 Perfumistas. Un empleado con el convenio mal cargado queda afuera: mirá en el Resumen cuántas filas de otros convenios traen cuota 600000.',
      'Un concepto que no vino en el Tabulado va en cero y sale en los avisos. La app no sabe si no se liquidó o si faltó en el archivo.',
      'La columna ANTIGÜEDAD lleva la fecha de ingreso, no los meses que dice la hoja Ayuda del sindicato.',
      'Si el Tabulado no dice de qué mes es, el nombre del archivo sale con el período que elegiste en la corrida y no te avisa: fijate que sea el correcto. Ningún aviso frena la descarga.',
    ],
  },

  reporte_oxbow: {
    crosses: {
      sentence: 'Suma el CSV de Oxbow por grupo y lo compara contra los tres totales de la preliquidación. También revisa el formato del archivo.',
      a: { name: 'Reporte Oxbow', detail: 'El CSV, un renglón por legajo, concepto y período' },
      b: { name: 'Preliquidación', detail: 'Meta4, los tres totales del pie de la preli del mes' },
      key: 'Grupo, según la columna Party',
      compares: ['Haberes', 'Retenciones / descuentos', 'Contribuciones', 'ART fijo', 'Fechas y períodos', 'Debit igual a Credit', 'Conceptos sin nombre en inglés', 'Columnas y codificación'],
      output: null,
    },
    screens: ['download', 'files', 'config', 'run'],
    stepFiles: { 0: ['Reporte Oxbow (CSV)', 'Preliquidación del mes (PDF)'] },
    config: {
      panel: 'Totales de la preliquidación completa · obligatorios',
      fields: ['PDF de la preli', 'Total haberes', 'Total retenciones / descuentos', 'Total contribuciones'],
    },
    example: {
      title: 'Un grupo en rojo y otro explicado',
      columns: ['Grupo', 'Reporte', 'Preliquidación', 'Diferencia', 'Estado'],
      rows: [
        { cells: ['Haberes', '5.000.000', '5.000.000', '0', 'Cierra'], state: 'ok' },
        { cells: ['Retenciones / descuentos', '1.200.000', '1.150.000', '+50.000', 'No cierra'], state: 'diff' },
        { cells: ['Contribuciones', '1.830.000', '1.800.000', '+30.000', 'Explicada: ART fijo'], state: 'warn' },
      ],
      reading: 'Retenciones suma 50.000 más que la preli y hay que resolverlo antes de enviar. Los 30.000 de Contribuciones son el ART fijo, que la preli no suma en su total: se confirma y no se corrige.',
    },
    onDiff: [
      'Si avisa que la preli es de otro mes o de una quincena, resolvé eso primero: cambiá el PDF o el período de la corrida y volvé a ejecutar.',
      'Si un grupo no cierra, leé el hallazgo «La apertura por grupo no cierra». Cuando el total general cierra igual, casi siempre hay un concepto del lado equivocado, y si lo encuentra te lo nombra.',
      'Si Contribuciones sale en amarillo, mirá la tabla del ART fijo y confirmá que los períodos que la explican sean los de la nómina mensual.',
      'Los errores de formato están en la solapa Planilla, con las filas de ejemplo. Corregilos en el CSV, volvé a cargarlo y ejecutá de nuevo.',
    ],
    limits: [
      'Compara el total de cada grupo, no empleado por empleado: dos errores que se compensan dentro del mismo grupo no se ven.',
      'Cada grupo cierra con hasta un peso de diferencia. Ese margen es fijo y no cambia con la tolerancia del cliente.',
      'Fiscal Credit y OSDE Plan Difference se apartan porque la preli no los suma. Se muestran con su importe, pero no se comparan contra nada.',
      'Si tipeás los totales en vez de subir el PDF, la app no puede avisarte que la preli es de otro mes.',
      'Las columnas en otro orden o una fila sin legajo son error. El punto y coma como separador o la coma decimal, advertencia: el control los lee igual, pero el portal puede no aceptarlos.',
    ],
  },

  control_netos: {
    crosses: {
      sentence: 'Rearma el recibo de cada empleado con su sueldo y los datos del mes, y compara ese neto teórico contra el que se liquidó.',
      a: { name: 'Neto teórico', detail: 'Sueldo, adicionales, acuerdo no remunerativo y retenciones' },
      b: { name: 'Neto liquidado', detail: 'Tabulado de Meta4, hasta tres empresas por corrida' },
      key: 'Legajo, dentro de cada empresa',
      compares: ['Neto teórico contra liquidado', 'Conceptos del mes', 'Básico contra la escala', 'Tope de aportes', 'Perfil de jubilado', 'Neto teórico contra mes anterior'],
      output: null,
    },
    screens: ['download', 'files', 'files', 'config', 'run'],
    stepFiles: {
      0: ['Tabulado', 'Tabulado — segunda empresa', 'Tabulado — tercera empresa'],
      1: ['Tabulado', 'Tabulado — segunda empresa', 'Tabulado — tercera empresa'],
    },
    config: {
      panel: 'Datos del mes y alícuotas de retención',
      fields: ['Acuerdo no remunerativo del mes', 'Tope de la base de aportes', 'Jubilados que siguen trabajando', 'Conceptos que el control no contempla'],
    },
    example: {
      title: 'Un neto que los conceptos del mes no explican',
      columns: ['Empleado', 'Neto teórico', 'Explicado por el mes', 'Neto ajustado', 'Sin explicar'],
      rows: [
        { cells: ['ALBELLA GUSTAVO', '900.000', '50.000', '950.000', '0'], state: 'ok' },
        { cells: ['ERVITI WALTER', '800.000', '0', '820.000', '20.000'], state: 'diff' },
        { cells: ['URZI AGUSTIN', '700.000', '0', 'sin dato', 'sin comparar'], state: 'warn' },
      ],
      reading: 'A Erviti le pagaron 20.000 más que su recibo teórico y ningún concepto del mes lo explica. Urzi no tiene neto liquidado en el Tabulado, así que no hay contra qué comparar.',
    },
    onDiff: [
      'Abrí la ficha del empleado: muestra el recibo teórico, lo que se liquidó y cuánto movió el neto cada concepto del mes. Al pie te dice qué mirar.',
      'Fijate en las marcas: básico fuera de escala, tope de aportes, perfil de jubilado o anticipo pagado y descontado por importes distintos. El tope y el jubilado se cargan en el panel del Paso 2 y se vuelve a ejecutar.',
      'Si no hay marca que lo explique, mirá «Conceptos con importe que el control no contempla»: un código nuevo queda afuera de la cuenta hasta que digas en el Paso 2 cómo se trata. Si no hay ninguno, revisá las alícuotas de ese empleado.',
      'En positivo se pagó de más y hay que recuperarlo. En negativo se pagó de menos y el empleado lo puede reclamar.',
    ],
    limits: [
      'No sabe qué neto pidió el cliente: parte del sueldo y del a cuenta de futuros aumentos que se liquidaron. Con el a cuenta mal calculado, el control puede cerrar igual.',
      'El acuerdo no remunerativo y el tope quedan guardados de la corrida anterior. Si cambiaron, actualizalos antes de ejecutar. Cargá el tope del mes: para el SAC usa la mitad, por los días del semestre.',
      'El básico vale si coincide con cualquier columna de la escala, aunque sea de otro mes. Uno suelto fuera de escala se lista sin cambiar el color; si es media categoría o más, no sale en verde.',
      'Un legajo sin neto, o una empresa donde no se encontró el neto o los legajos, queda sin controlar: el control no sale en verde y el titular lo dice.',
      'La comparación con el mes anterior sólo informa. Mira el neto teórico, no el pagado, y usa el acuerdo y el tope de este mes en los dos. Con varias empresas, sólo se compara la del primer Tabulado.',
    ],
  },
};
