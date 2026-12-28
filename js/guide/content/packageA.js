// packageA.js — La Guía de los controles del Paquete Meta4 (netos, aportes, dotación y maestros). Forma de cada entrada: ../content.js.

export const GUIDE_PACKAGE_A = {
  m4p_netos: {
    crosses: {
      sentence: 'Compara el neto y los haberes habituales de cada legajo contra el mes anterior, sin contar aguinaldo, retroactivos ni pagos fuera de lo común.',
      a: { name: 'Neto del mes', detail: 'Todas las pagas del mes, sumadas por legajo' },
      b: { name: 'Neto del mes anterior', detail: 'Mismo legajo, aunque haya cobrado en otra empresa de la base' },
      key: 'Legajo',
      compares: ['Neto habitual', 'Haberes habituales', 'Neto entero, si no hay habitual', 'Anticipo descontado sin pagar', 'Sin neto el mes anterior'],
      output: null,
    },
    screens: [null, null, 'result'],
    config: { panel: 'Parámetros del cliente', fields: ['El neto se paga por otro concepto', 'Desde qué variación se marca el neto, en %'] },
    example: {
      title: 'Un neto que baja y otro que sube por el SAC',
      columns: ['Legajo', 'Neto del mes', 'Habitual mes anterior', 'Habitual del mes', 'Variación'],
      rows: [
        { cells: ['ERVITI WALTER (4)', '2.100.000', '2.000.000', '2.100.000', '+5,00 %'], state: 'ok' },
        { cells: ['SILVA SANTIAGO (9)', '3.300.000', '2.000.000', '2.200.000', '+10,00 %'], state: 'ok' },
        { cells: ['PALACIO RODRIGO (7)', '1.500.000', '2.000.000', '1.500.000', '-25,00 %'], state: 'diff' },
        { cells: ['DATOLO JESUS (5)', '1.800.000', '0', '1.800.000', 'sin base'], state: 'warn' },
      ],
      reading: 'A Palacio el neto habitual le bajó 25 por ciento y queda marcado. Silva cobró aguinaldo, pero su habitual varió 10 por ciento y no se marca. Datolo no tuvo neto el mes anterior: hay que mirarlo.',
    },
    onDiff: [
      'Empezá por los anticipos descontados sin pagar: salen como probablemente reales. La observación dice cuánto se descontó de más.',
      'En el resto, abrí el legajo: está su liquidación de los dos meses, concepto por concepto, con el que movió el neto resaltado. Abajo va lo que no se compara, como el SAC o un retroactivo.',
      'Si los haberes habituales casi no se movieron, buscá la causa en los descuentos y en Ganancias. Si es al revés, y el neto no se movió, hay un descuento o un haber que lo tapa: fijate cuál.',
      'Si el legajo no tuvo neto el mes anterior, confirmá el alta, el reingreso o la vuelta de licencia.',
    ],
    limits: [
      'Se marca si el neto o los haberes habituales varían más del 10 %, o del cargado en "Parámetros del cliente". Si sólo se mueve el neto entero, se informa y no cuenta.',
      'Los egresos con liquidación final del mes quedan fuera; quien tuvo una baja y reingresó, no. Quien cobró el mes anterior y no este tampoco aparece: eso lo mira Dotación.',
      'Un haber es no habitual, y se saca de los dos meses, si faltó en alguno de los 3 meses anteriores. El feriado y la suspensión pueden reemplazar horas: si contándolos el legajo no varía, no se marca.',
      'Lo que un SAC subió de aportes y Ganancias se le devuelve al neto habitual, con un tope. Se mide en el propio legajo y la observación dice cuánto fue. Lo que descuenta de más sigue contando.',
      'El semáforo pasa a rojo cuando queda marcado más del 2 % de los legajos comparados.',
    ],
  },

  m4p_aportes: {
    crosses: {
      sentence: 'Recalcula jubilación, ley 19032 y obra social de cada legajo, con el tope del mes, y lo compara con lo retenido.',
      a: { name: 'Aportes retenidos', detail: 'Lo que descontó la liquidación, con el aporte del SAC incluido' },
      b: { name: 'Aportes esperados', detail: 'Remuneración hasta el tope de la sociedad, por 11 % o 3 %' },
      key: 'Legajo',
      compares: ['Jubilación (11 %)', 'Ley 19032 (3 %)', 'Obra social (3 %)'],
      output: null,
    },
    screens: [null, 'config', 'result'],
    config: {
      panel: 'Parámetros del cliente',
      fields: ['Tope de aportes proporcional', 'Obra social en dos columnas', 'Conceptos del total de jubilación (mes + SAC)', 'Conceptos del total de obra social (mes + SAC)'],
    },
    example: {
      title: 'Jubilación, con un tope de 3.000.000',
      columns: ['Legajo', 'Remuneración', 'Retenido', 'Esperado', 'Diferencia'],
      rows: [
        { cells: ['LUCCHETTI CRISTIAN (1)', '2.000.000', '220.000', '220.000', '0'], state: 'ok' },
        { cells: ['ALBELLA GUSTAVO (6)', '4.000.000', '440.000', '330.000', '110.000'], state: 'diff' },
        { cells: ['CARRANZA JULIAN (3)', '500.000', '0', '0', '0'], state: 'ok' },
      ],
      reading: 'Albella pasa el tope: tenían que retenerle 330.000 y le retuvieron 440.000, sin aplicarlo. A Carranza no le retuvieron nada y está bien: es pasante.',
    },
    onDiff: [
      'Mirá el signo: la diferencia es retenido menos esperado. En positivo se retuvo de más; en negativo, de menos.',
      'Si el legajo entró o salió en el mes y el cliente proporciona el tope, prendé ese parámetro y corré de nuevo.',
      'Si falla sólo la obra social y en muchos legajos, revisá si el cliente la guarda en dos columnas, con el ANSSAL aparte.',
      'Si dice que no hay ningún aporte liquidado, revisá la modalidad y la condición del legajo antes de tocar la liquidación.',
    ],
    limits: [
      'Usa el tope cargado en Meta4. Si es menor que el de un año antes, no corre; si está mal por otro motivo, el control no se entera.',
      'Una sociedad sin tope vigente queda sin controlar: lo dice en las notas y el control no sale verde.',
      'Las bajas del mes con diferencia salen marcadas sin sugerencia: la liquidación final se revisa a mano.',
      'Axton no trae los días del semestre. El SAC se topea en medio tope, o por las fechas de ingreso y baja. Si no alcanza para saberlo, el legajo queda sin comparar.',
      'La tolerancia es de 1 peso por aporte. Pasa a rojo con más del 2 % de los legajos marcados.',
    ],
  },

  m4p_aportes_sac: {
    crosses: {
      sentence: 'Controla sobre qué base se calcularon los aportes del aguinaldo, con el tope proporcional a los días del semestre.',
      a: { name: 'Base de Meta4', detail: 'El SAC imponible que tomó la liquidación' },
      b: { name: 'Base esperada', detail: 'El SAC pagado o, si es menor, lo que queda del tope por los días del semestre' },
      key: 'Legajo',
      compares: ['Base del SAC para aportes', 'SAC sin días del semestre'],
      output: null,
    },
    screens: [null, 'result'],
    config: null,
    example: {
      title: 'Semestre completo, con un tope de 3.000.000',
      columns: ['Legajo', 'SAC pagado', 'Base esperada', 'Base de Meta4', 'Diferencia'],
      rows: [
        { cells: ['RODRIGUEZ JAMES (8)', '1.000.000', '1.000.000', '1.000.000', '0'], state: 'ok' },
        { cells: ['FALCIONI JULIO CESAR (2)', '2.000.000', '1.500.000', '2.000.000', '500.000'], state: 'diff' },
        { cells: ['URZI AGUSTIN (5)', '400.000', 'sin dato', 'sin dato', 'sin comparar'], state: 'warn' },
      ],
      reading: 'Por 180 días, el tope del aguinaldo es 1.500.000. A Falcioni le tomaron los 2.000.000 enteros: sobran 500.000 de base. A Urzi le faltan los días del semestre y no se puede calcular.',
    },
    onDiff: [
      'Mirá primero los días del semestre: si están mal, el tope sale mal. Comparalos con la fecha de ingreso y las licencias.',
      'Con los días bien, revisá si Meta4 aplicó el tope: diferencia positiva es base de más, negativa es base de menos.',
      'Si el legajo salió marcado sin días, cargalos o corregilos en Meta4 y pedí el paquete de nuevo.',
      'Con base de más, mirá "Aportes con tope": ahí se ve si se descontó de más. Con base de menos, o en una final sin días cargados, ese control toma la base de Meta4 y puede salir bien igual: calculá el aporte a mano.',
    ],
    limits: [
      'Controla la base, no si el importe del aguinaldo está bien calculado.',
      'Si la base del cliente no tiene SAC imponible, compara los tres aportes sobre el SAC. En ese caso la diferencia es de aportes y no de base.',
      'En un mes sin SAC pagado avisa que no hay nada que medir y queda en amarillo. No es un error.',
      'Si falta el tope de una sola sociedad con SAC, no corre para ninguna. Con más del 2 % de los legajos con SAC marcados, sale en rojo.',
      'Si los días vienen distintos en dos pagas o en dos columnas, o si falta el dato y el SAC entra igual en el tope, el legajo sale como aviso y el control no queda en verde: contalos a mano.',
    ],
  },

  m4p_sobregiros: {
    crosses: {
      sentence: 'Revisa que lo que la empresa adelantó por netos negativos en los últimos 12 meses se haya recuperado.',
      a: { name: 'Sobregiros', detail: 'Lo ajustado por neto negativo en 12 meses' },
      b: { name: 'Recuperos', detail: 'Lo descontado después para recuperarlo, en los mismos 12 meses' },
      key: 'Legajo',
      compares: ['Sobregiro sin recuperar', 'Sobregiro viejo con deuda', 'Recupero de más', 'Recupero en más de 12 meses'],
      output: null,
    },
    screens: [null, 'result'],
    config: null,
    example: {
      title: 'Tres saldos distintos de cero',
      columns: ['Legajo', 'Sobregiros', 'Recuperos', 'Saldo', 'Sugerencia del control'],
      rows: [
        { cells: ['PALACIO RODRIGO (7)', '500.000', '200.000', '300.000', 'sin sugerencia'], state: 'diff' },
        { cells: ['SILVA SANTIAGO (9)', '100.000', '180.000', '-80.000', 'sin sugerencia'], state: 'diff' },
        { cells: ['ERVITI WALTER (4)', '150.000', '0', '150.000', 'Probablemente explicado'], state: 'warn' },
      ],
      reading: 'Palacio todavía debe 300.000. A Silva le descontaron 80.000 de más. Lo de Erviti es el sobregiro de este mes: se recupera en el próximo pago.',
    },
    onDiff: [
      'Saldo positivo: falta recuperar. Fijate si hay un plan de cuotas acordado o si el descuento se cortó.',
      'Saldo negativo: leé la observación. Si nombra un sobregiro viejo, se recuperó en más de 12 meses: verificá el plan acordado. Si no encontró ninguno, se descontó de más, salvo que sea anterior al mes desde el que buscó.',
      'Si dice "Queda deuda", un sobregiro de hace más de 12 meses todavía no se recuperó del todo. El saldo es lo que falta, y los importes de esa fila cuentan desde el mes del sobregiro.',
      'Si es el sobregiro de este mes, no hay nada para corregir ahora: anotalo y verificá el recupero el mes que viene.',
    ],
    limits: [
      'No conoce el plan de recupero pactado, porque no sabe dónde lo guarda Meta4. Un plan de más de 12 meses sale marcado aunque esté acordado.',
      'Sólo lista a quien tiene saldo. Si recuperó de más y un sobregiro anterior lo cierra en 12 meses o menos, no aparece.',
      'Si el cliente no usa esos conceptos, o nadie tuvo movimiento, avisa que no hay nada que medir y queda en amarillo.',
      'El porcentaje se calcula sobre los legajos con movimiento, que suelen ser pocos: uno solo marcado puede alcanzar para el rojo.',
    ],
  },

  m4p_vacaciones: {
    crosses: {
      sentence: 'Compara los días de vacaciones pagos contra los días descontados del sueldo, sumando este mes y el anterior.',
      a: { name: 'Días pagos', detail: 'Vacaciones pagas en el mes y en el anterior' },
      b: { name: 'Días descontados', detail: 'Días de sueldo descontados por vacaciones en los mismos dos meses' },
      key: 'Legajo',
      compares: ['Días pagos', 'Días descontados'],
      output: null,
    },
    screens: [null, 'result'],
    config: null,
    example: {
      title: 'Catorce días pagos y siete descontados',
      columns: ['Legajo', 'Días pagos', 'Días descontados', 'Pagos − descontados', 'Observación'],
      rows: [
        { cells: ['LUCCHETTI CRISTIAN (1)', '14', '14', '0', 'sin observación'], state: 'ok' },
        { cells: ['DATOLO JESUS (5)', '14', '7', '7', 'Días distintos'], state: 'diff' },
        { cells: ['ALBELLA GUSTAVO (6)', '0', '0', '0', 'No comparable'], state: 'warn' },
      ],
      reading: 'A Datolo le pagaron 14 días y le descontaron 7: quedan 7 días sin descontar. Albella es jornalizado y cobra las vacaciones en otro tipo de pago, donde no se descuentan días.',
    },
    onDiff: [
      'Abrí la novedad de vacaciones del legajo y contá los días: así sabés si sobra el pago o falta el descuento.',
      'Si las vacaciones cruzan de mes, los días pagos ahora pueden descontarse el mes que viene. Anotalo y verificalo en el recibo: si ese mes no tiene vacaciones pagas, el legajo no aparece en este control.',
      'Positivo: se pagaron más días de los que se descontaron. Negativo: se descontaron más de los que se pagaron. Antes de corregir, fijate si son de vacaciones pagas hace dos meses o más, que no entran en la cuenta.',
    ],
    limits: [
      'Mira sólo a quien tuvo vacaciones pagas en este mes. Un descuento de días sin ningún pago en el mes no se ve.',
      'Compara cantidades de días, no importes: un valor por día mal calculado no salta acá.',
      'Lo pagado en tipos de pago donde no se descuentan días, como las quincenas de jornalizados, queda en una columna aparte y no se compara.',
      'El porcentaje es sobre quienes tuvieron vacaciones y se pudieron comparar. En un mes con pocas, un solo caso puede dejarlo en rojo.',
      'Si un legajo tiene días descontados en una paga y devueltos en otra, puede ser una anulación: lo avisa y el control no sale en verde. Confirmalo en los recibos.',
    ],
  },

  m4p_bancarios: {
    crosses: {
      sentence: 'Revisa que cada legajo liquidado tenga cargado cómo cobra, que el CBU sea válido y que no sea el de otra persona.',
      a: { name: 'Legajos liquidados en el mes', detail: 'Todos, aunque el neto les haya dado cero' },
      b: { name: 'Datos de pago vigentes', detail: 'Forma de pago, banco, número de cuenta y CBU del legajo' },
      key: 'Legajo',
      compares: ['Dato de pago vigente', 'Forma de pago', 'CBU cargado y válido', 'Banco cargado', 'CBU o CUIL repetido', 'Cambios hechos en el mes'],
      output: null,
    },
    screens: [null, 'result'],
    config: {
      panel: 'Parámetros del cliente',
      fields: ['El CBU está dentro del número de cuenta', 'El banco acredita por CUIL', 'Cuentas sueldo que se acreditan por número'],
    },
    example: {
      title: 'Una transferencia sin CBU',
      columns: ['Legajo', 'Forma de pago', 'Neto del mes', 'Observación', 'Sugerencia del control'],
      rows: [
        { cells: ['SANGUINETTI JAVIER (2)', 'Transferencia', '1.200.000', 'sin observación', 'sin sugerencia'], state: 'ok' },
        { cells: ['URZI AGUSTIN (5)', 'Transferencia', '900.000', 'Transferencia sin CBU', 'Probablemente real'], state: 'diff' },
        { cells: ['RODRIGUEZ JAMES (8)', 'sin dato', '750.000', 'Sin dato de pago vigente', 'Probablemente real'], state: 'diff' },
        { cells: ['ERVITI WALTER (6)', 'Transferencia', '1.100.000', 'El mismo CBU en el legajo 9', 'Probablemente real'], state: 'diff' },
      ],
      reading: 'Urzi cobra por transferencia y no tiene CBU. Rodríguez no tiene ningún dato de pago. Erviti tiene el mismo CBU que el legajo 9, que es otra persona: hay que confirmar la cuenta con los dos.',
    },
    onDiff: [
      'Resolvé antes de mandar la acreditación todo lo que diga "Probablemente real": sin dato de pago, sin CBU, CBU inválido o sin banco.',
      'Si dice que el mismo CBU está en otro legajo, confirmá la cuenta con los dos. Puede ser una cuenta que comparten a pedido de ellos, un error de carga o algo peor.',
      'Si dice que el dato se modificó, confirmalo con el empleado por otro canal, no respondiendo el mail que lo pidió. Sólo ve cambios con fecha del mes controlado: uno hecho después, antes de pagar, no aparece.',
      'Si la misma marca se repite en casi todos, seguramente el cliente acredita de otra forma: revisá sus parámetros y corré de nuevo.',
    ],
    limits: [
      'El CBU se exige sólo cuando el nombre de la forma de pago dice "transferencia". A quien cobra en efectivo, cheque o depósito no se le revisa.',
      'Que el CBU sea válido no prueba que sea del empleado: el control mira el largo y los dígitos verificadores.',
      'No compara el banco cargado con el del CBU, salvo que prendas "El banco del maestro es el banco donde se acredita el sueldo" en los parámetros del cliente.',
      'Un legajo con dos observaciones cuenta una vez. Si el banco acredita por CUIL (parámetro del cliente), los que no tienen CBU salen en un solo aviso y no cuentan. Con más del 2 % de los liquidados marcados, sale en rojo.',
      'Mira el dato de pago vigente al último día del mes controlado, aunque el paquete se haya bajado después y la cuenta ya haya cambiado.',
    ],
  },

  m4p_dotacion: {
    crosses: {
      sentence: 'Parte de los liquidados del mes anterior, resta las bajas, suma las altas y revisa que dé los liquidados de este mes.',
      a: { name: 'Liquidados que tendría que haber', detail: 'Mes anterior, menos sus bajas, más altas del mes, más o menos pases' },
      b: { name: 'Liquidados este mes', detail: 'Los legajos que tuvieron algún pago en el mes' },
      key: 'Legajo',
      compares: ['Dejó de liquidarse sin baja', 'Baja sin liquidación final', 'Alta sin liquidar este mes', 'Liquidado sin ser alta', 'Pases entre empresas'],
      output: null,
    },
    screens: [null, 'result'],
    config: null,
    example: {
      title: 'Falta una liquidación final',
      columns: ['Legajo', 'Caso', 'Observación', 'Sugerencia del control'],
      rows: [
        { cells: ['ERVITI WALTER (4)', 'Alta del mes', 'sin observación', 'sin sugerencia'], state: 'ok' },
        { cells: ['PALACIO RODRIGO (7)', 'No estaba el mes anterior', 'Pase desde otra empresa', 'Probablemente explicado'], state: 'warn' },
        { cells: ['CVITANICH DARIO (8)', 'Baja sin liquidación final', 'Tiene baja y no se liquidó', 'sin sugerencia'], state: 'diff' },
      ],
      reading: 'Había 50 liquidados: menos 2 bajas, más 3 altas y 1 pase, tendrían que ser 52. Se liquidaron 51. Falta la liquidación final de Cvitanich.',
    },
    onDiff: [
      'Abrí la solapa "Resumen": en "Chequeos y notas" está la cuenta completa, con las bajas, las altas y los pases.',
      'Alta sin liquidar o baja sin final: confirmá si se paga el mes que viene, si no cobra por nómina o si faltó liquidarla. El alta que está bien se puede aceptar en "Avisos que podés aceptar": deja de contar para el color de ese mes.',
      'Liquidado el mes anterior y no este: revisá si está de licencia o si se escapó de la liquidación. Si tuvo una baja y volvió a ingresar, la observación lo dice.',
      'Liquidado este mes sin estar el anterior: puede ser un reingreso, la vuelta de una licencia o una final pagada tarde. Verificá las fechas.',
    ],
    limits: [
      'El alta posterior al último pago del mes se informa y no se marca: se espera que cobre el mes que viene. Si la corrida es por empresa y un alta sin pago no tiene la suya cargada, sale sólo en las notas.',
      'Las bajas que se restan son las del mes anterior. Las de este mes todavía cobran su final, por eso siguen en la cuenta.',
      'Los pases también cuentan como legajos para revisar, aunque digan "Probablemente explicado" y la cuenta cuadre.',
      'Mira cantidades y legajos, no importes. Pasa a rojo con más del 2 % de los liquidados marcados.',
      'Toma como alta del mes a quien ingresó después de la última fecha en que cobró más de la mitad de los liquidados del mes anterior. Un anticipo o una final sueltos no mueven esa fecha.',
    ],
  },

  m4p_vencimientos: {
    crosses: {
      sentence: 'Avisa qué contratos y qué períodos de prueba vencen este mes o el próximo, y qué fechas faltan cargar.',
      a: { name: 'Legajos liquidados en el mes', detail: 'Sin los egresos del mes ni los pasantes' },
      b: { name: 'Contrato, alta y modalidad', detail: 'El último contrato cargado, la fecha de alta y la modalidad vigente' },
      key: 'Legajo',
      compares: ['Fin de contrato', 'Fin del período de prueba', 'Prueba de más de 6 meses', 'Plazo fijo sin fecha de fin', 'Prueba sin fecha de fin', 'Fecha ilegible'],
      output: null,
    },
    screens: [null, 'result'],
    config: null,
    example: {
      title: 'Avisos del control de marzo',
      columns: ['Legajo', 'Caso', 'Fecha', 'Observación'],
      rows: [
        { cells: ['SILVA SANTIAGO (9)', 'Fin de contrato', '2027-04-15', 'Vence el mes próximo'], state: 'warn' },
        { cells: ['DATOLO JESUS (5)', 'Fin del período de prueba', '2027-03-20', 'Vence este mes'], state: 'warn' },
        { cells: ['LUCCHETTI CRISTIAN (1)', 'Plazo fijo sin fecha de fin', 'sin fecha', 'Falta cargar la fecha'], state: 'warn' },
      ],
      reading: 'A Datolo se le termina la prueba este mes y a Silva el contrato el mes que viene: hay que avisarle al cliente. Lucchetti está a plazo fijo y no tiene cargada la fecha de fin.',
    },
    onDiff: [
      'Empezá por las fechas más cercanas y avisale al cliente: es quien decide si renueva, confirma o da de baja.',
      'Si el caso dice "calculado", la fecha sale del alta más 6 meses. Confirmala antes de avisar.',
      'Plazo fijo o prueba sin fecha de fin: pedí el dato y cargalo en Meta4.',
      'Prueba de más de 6 meses: la modalidad quedó vieja. Pasala a la definitiva en Meta4.',
    ],
    limits: [
      'Nunca pasa de amarillo: es un aviso y no frena la liquidación.',
      'Un contrato que venció antes de este mes y sigue cargado no se avisa.',
      'Una prueba vencida que sigue cargada sale como aviso y no cuenta para el semáforo. Si la modalidad todavía es de prueba, no sale nada hasta el mes siguiente a cumplir 6 meses del alta: revisá esas fechas aparte.',
      'La prueba sin fecha se calcula a los indeterminados, a los que están en modalidad de prueba y a quien no tiene modalidad. En las demás no se calcula.',
      'Sin contratos cargados no sale en verde. Si el cliente no los usa, tocá "Aceptar" en "Avisos que podés aceptar": vale para ese cliente de ahí en más. Si tampoco hay altas para calcular la prueba, sale "Sin controlar".',
    ],
  },

  m4p_netos_imposibles: {
    crosses: {
      sentence: 'Compara el neto de cada legajo contra sus haberes y marca los que no pueden ser: negativos, en cero o de más.',
      a: { name: 'Neto del mes', detail: 'Todas las pagas del mes, sumadas por legajo' },
      b: { name: 'Haberes del mes', detail: 'El total "Haberes" de la misma liquidación' },
      key: 'Legajo',
      compares: ['Neto negativo', 'Neto en cero teniendo haberes', 'Neto mayor que los haberes'],
      output: null,
    },
    screens: [null, 'result'],
    config: { panel: 'Parámetros del cliente', fields: ['El neto se paga por otro concepto'] },
    example: {
      title: 'Los tres casos que marca',
      columns: ['Legajo', 'Neto del mes', 'Haberes del mes', 'Observación', 'Sugerencia del control'],
      rows: [
        { cells: ['ALBELLA GUSTAVO (6)', '-50.000', '900.000', 'Neto negativo', 'Probablemente real'], state: 'diff' },
        { cells: ['CARRANZA JULIAN (3)', '0', '600.000', 'Neto en cero teniendo haberes', 'sin sugerencia'], state: 'diff' },
        { cells: ['SANGUINETTI JAVIER (2)', '2.100.000', '2.000.000', 'Neto mayor que los haberes', 'sin sugerencia'], state: 'warn' },
      ],
      reading: 'Albella quedó con 50.000 en contra: es lo primero para corregir. Carranza tiene haberes y no cobra nada. Sanguinetti cobra 100.000 más que sus haberes: puede ser una devolución de Ganancias.',
    },
    onDiff: [
      'Neto negativo: buscá qué descuento lo dejó así y si correspondía ajustarlo con un sobregiro.',
      'Neto en cero con haberes: confirmá que los descuentos se lleven todo, por ejemplo una final con anticipos.',
      'Neto mayor que los haberes: buscá la devolución de Ganancias en el recibo. Si no está, revisá qué otro concepto suma.',
      'Si salen marcados casi todos, el cliente paga el neto por otro concepto: cargalo en los parámetros y corré de nuevo.',
    ],
    limits: [
      'Suma todas las pagas del mes: una paga en negativo compensada por otra del mismo mes no se ve.',
      'Un neto razonable pero mal calculado no salta acá. Para eso está Variación de netos.',
      'La tabla muestra sólo a los marcados. La tolerancia es de 1 peso.',
      'Pasa a rojo con más del 2 % de los legajos liquidados.',
    ],
  },

  m4p_negativos: {
    crosses: {
      sentence: 'Busca totales y acumulados que quedaron en negativo en el mes, legajo por legajo.',
      a: { name: 'Totales y acumulados del mes', detail: 'Los totales de la liquidación y los conceptos llamados "acumulado"' },
      b: null,
      key: 'Legajo',
      compares: ['Totales en negativo', 'Acumulados en negativo', 'Presentismo en negativo'],
      output: null,
    },
    screens: [null, 'result'],
    config: {
      panel: 'Parámetros del cliente',
      fields: ['Columnas que pueden quedar negativas por diseño', 'Las ausencias vienen como conceptos'],
    },
    example: {
      title: 'Tres valores en negativo',
      columns: ['Legajo', 'Concepto', 'Valor del mes', 'Observación'],
      rows: [
        { cells: ['FALCIONI JULIO CESAR (2)', 'Total haberes con aporte', '-120.000', 'Negativo en el mes'], state: 'diff' },
        { cells: ['PALACIO RODRIGO (7)', 'Base acumulada', '-35.000', 'Negativo en el mes'], state: 'diff' },
        { cells: ['URZI AGUSTIN (5)', 'Total presentismo', '-40.000', 'Presentismo negativo'], state: 'warn' },
      ],
      reading: 'A Falcioni el total de haberes con aporte le dio 120.000 en contra. A Urzi le descontaron presentismo sin que figure una ausencia ni un egreso: hay que ver por qué.',
    },
    onDiff: [
      'Buscá en la liquidación del legajo qué concepto arrastró el total: suele ser un ajuste más grande que lo pagado en el mes.',
      'Presentismo negativo: fijate si falta cargar la ausencia. Si el cliente las liquida como conceptos, prendé ese parámetro.',
      'Si la misma columna sale en muchos legajos y en ese cliente es normal, cargala como negativa por diseño, con el motivo. Copiá el nombre de "Columna", no el de "Concepto": con el otro no hace efecto.',
    ],
    limits: [
      'Suma todo lo pagado en el mes: un retroactivo negativo que el resto compensa no se marca.',
      'Deja afuera los totales de licencias, los totales de retenciones que explica una devolución de Ganancias y el presentismo de quien egresó en el mes o tuvo ausencias este mes o el anterior.',
      'Mira totales y acumulados. Un concepto suelto en negativo no aparece.',
      'Un legajo con varias columnas negativas cuenta una vez. Con más del 2 % de los liquidados marcados, sale en rojo.',
    ],
  },

  m4p_parametros_vigencia: {
    crosses: {
      sentence: 'Revisa que los topes, mínimos y valores cargados en la sociedad tengan un valor, y uno solo, en cada paga que los usa.',
      a: { name: 'Parámetros de la sociedad', detail: 'Cada valor cargado, con su fecha de inicio y de fin' },
      b: { name: 'Pagas que los usan', detail: 'Las fechas de pago que necesitan ese valor' },
      key: 'Sociedad y concepto',
      compares: ['Falta de valor en una paga', 'Dos valores en el mismo período', 'Vigencias que se pisan'],
      output: null,
    },
    screens: [null, 'result'],
    config: null,
    example: {
      title: 'Un tope sin valor en la fecha de pago',
      columns: ['Sociedad', 'Nombre', 'Caso', 'Observación'],
      rows: [
        { cells: ['1', 'Tope de aportes', 'Sin valor', 'Falta en la paga del 31'], state: 'warn' },
        { cells: ['1', 'Cuota fija de ART', 'Valores distintos', 'Hay 1.000 y 1.200 a la vez'], state: 'warn' },
        { cells: ['1', 'Mínimo de Ganancias', 'Hueco sin efecto', 'Ninguna paga en ese tramo'], state: 'ok' },
      ],
      reading: 'El tope de aportes no tiene valor en la paga del 31. La cuota de ART tiene dos valores para las mismas fechas. El hueco del mínimo no afectó ninguna paga: es sólo un aviso.',
    },
    onDiff: [
      'Caso "Sin valor": cargá en Meta4 el valor que falta. Si la paga ya se liquidó, revisá qué tomó en esa fecha.',
      'Caso "Valores distintos": mirá primero las fechas, porque también marca períodos de años anteriores que no tocan este mes. Si es actual, confirmá cuál es el correcto y cerrá la vigencia del otro.',
      'Los que dicen "Hueco sin efecto" o "Sin uso" dejalos para el final: no afectan la liquidación del mes.',
    ],
    limits: [
      'Nunca pasa de amarillo: es un aviso. Cuenta parámetros, no legajos.',
      'No sabe si el valor cargado es el que corresponde por ley: sólo mira que haya uno, y que no haya dos. Si el valor está vacío, lo nombra en las notas pero no lo marca como faltante.',
      'Lo que se carga por fecha de pago se pide sólo si el mes anterior lo tenía, y lo que se carga sólo en diciembre, sólo en diciembre. Lo vencido antes de los meses del paquete no se marca: sale en las notas.',
      'Las sociedades sin legajos liquidados en el mes no se controlan: salen nombradas en las notas.',
    ],
  },
};
