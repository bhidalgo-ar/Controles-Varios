// js/guide/faq.js
//
// Las dudas de la Guía: lo que traba a un analista al usar la app, con lo que
// hay que hacer primero y el porqué después. Es sólo contenido; el buscador y
// el dibujo viven en la pantalla de la Guía.
//
// Forma de cada duda:
//   id        kebab-case, único. Es el ancla: no se renombra si ya se compartió.
//   topic     una clave de FAQ_TOPICS.
//   question  como la haría el analista, entre ¿ y ?.
//   answer    de 1 a 4 párrafos de hasta 260 caracteres. Texto plano, sin HTML.
//   keywords  las palabras que alguien escribiría en el buscador y no están en
//             la pregunta.
//
// Los textos entre «» son los que se ven en la pantalla: si cambia un botón o
// un cartel, se cambia acá. Qué cruza cada control no va en este archivo: eso
// está en el paso a paso del control.

/** Temas, en el orden en que aparecen al usar la app. */
export const FAQ_TOPICS = {
  start:   'Elegir cliente y controles',
  files:   'Cargar archivos',
  package: 'Paquete de Meta4',
  results: 'Leer los resultados',
  finish:  'Exportar y cerrar el mes',
  data:    'Dónde quedan los datos',
};

export const FAQ = [
  // ── Elegir cliente y controles ────────────────────────────────────────────
  {
    id: 'no-aparece-un-control',
    topic: 'start',
    question: '¿Por qué no me aparece un control en un cliente?',
    answer: [
      'Borrá lo que haya en el buscador de «Controles»: la lista muestra sólo los que coinciden. Los controles están agrupados por lo que miran, así que puede estar más abajo.',
      'Si el que buscás es del paquete de Meta4, no está ahí. Volvé al inicio y, en la fila del cliente, entrá por «⋯» y después «Paquete Meta4».',
      'Si sigue sin aparecer, ese control no está asignado al cliente. Cada cliente ve los suyos y los de su sistema de liquidación, Meta4 o Axton. Avisale a quien administra la app para que lo active o corrija el sistema de origen.',
    ],
    keywords: ['falta un control', 'no lo encuentro', 'lista vacía', 'no hay controles asignados', 'activar', 'habilitar', 'sistema de origen', 'axton', 'meta4'],
  },
  {
    id: 'desaparecio-un-cliente',
    topic: 'start',
    question: '¿Dónde está un cliente que ya no veo en la lista?',
    answer: [
      'Primero fijate que arriba esté marcado «Todos» y que «Buscar cliente» esté vacío: los otros filtros muestran sólo los que están para empezar, en revisión o cerrados.',
      'Bajá hasta el final de la lista: si dice que hay clientes ocultos, tocá «Verlos» y después «Reactivar». Vuelve con todas sus corridas, porque ocultar no borra nada.',
      'Cuidado con «Borrar definitivamente», que está al lado: elimina el cliente y su historial, y no se puede deshacer.',
      'Si no está entre los ocultos, puede ser que estés en otra PC o en otro navegador: cada uno tiene su propia lista. Traé los clientes del equipo con el botón «Cargar cartera», que aparece arriba de la lista la primera vez que abrís la app en ese navegador.',
    ],
    keywords: ['oculto', 'ocultar cliente', 'reactivar', 'perdí un cliente', 'borrado', 'lista de clientes'],
  },
  {
    id: 'no-deja-tocar-siguiente',
    topic: 'start',
    question: '¿Por qué no me deja tocar «Siguiente»?',
    answer: [
      'Leé el cartel que está al lado del botón. En el primer paso pide «Seleccioná al menos un control para continuar». En el segundo dice cuánto falta, por ejemplo «Falta: 1 archivo · 1 columna».',
      'Para saber cuál, mirá el panel «Para ejecutar te falta»: nombra cada archivo, columna o dato pendiente. Cuando está completo dice «Todo listo para ejecutar».',
      'Si dice que una columna guardada ya no está en este Tabulado, el archivo del mes no trae la que elegiste antes. Elegí la de este mes o, si el cliente ya no la liquida, tocá «⊘».',
      'Los archivos marcados «opcional» no traban. Si lo que falta es de un control que no vas a correr, volvé con «← Anterior» y destildalo.',
    ],
    keywords: ['botón gris', 'columna guardada', 'ya no está en este tabulado', 'bloqueado', 'deshabilitado', 'no avanza', 'trabado', 'falta 1 archivo', 'falta 1 columna', 'siguiente'],
  },
  {
    id: 'ejecucion-rapida',
    topic: 'start',
    question: '¿Qué es «Ejecución rápida» y cuándo la uso?',
    answer: [
      'Usala para probar: corre los controles y muestra el resultado, pero no guarda nada en el historial. Si cerrás la página o volvés para cambiar algo, el resultado se pierde y hay que correr de nuevo.',
      'Para el control del mes dejala sin tildar. Una corrida rápida no aparece en la lista de clientes ni en «Estado mensual», y no se puede marcar como revisada.',
    ],
    keywords: ['prueba', 'no guardar', 'no quedó guardado', 'perdí la corrida', 'historial'],
  },

  // ── Cargar archivos ───────────────────────────────────────────────────────
  {
    id: 'todos-los-archivos-juntos',
    topic: 'files',
    question: '¿Puedo soltar todos los archivos juntos?',
    answer: [
      'Sí, en la zona de arriba y en cualquier orden. Cada uno va a su renglón por el nombre del archivo.',
      'Si el nombre no dice cuál es, te pregunta y contestás con un botón. El mes que viene, un archivo con ese nombre va solo. Mientras quede una pregunta no se puede seguir.',
      'El Tabulado de este mes y el del anterior se ordenan solos si los nombres dicen la fecha. Los archivos que no pide ningún control elegido quedan nombrados en un renglón: si alguno va, tocá «Alguno sí va».',
      'De las columnas sólo te pregunta la que falta, la que se parece pero no es exacta y la que se usaba otro mes y ya no viene. Para ver las que reconoció sola, abrí las columnas en el renglón del archivo.',
      'También podés cargar cada archivo en su renglón, como siempre.',
    ],
    keywords: ['soltar', 'arrastrar', 'varios archivos', 'todos juntos', 'zona', 'cuál es', 'reconoce'],
  },
  {
    id: 'no-encuentra-encabezado',
    topic: 'files',
    question: '¿Qué hago si el archivo no se reconoce o dice que falta el encabezado?',
    answer: [
      'Volvé a bajar el reporte del sistema y subilo tal cual, sin tocarlo en Excel. La app busca la fila de títulos: si se borró, se le cambió el nombre a una columna o el archivo quedó cortado, no la encuentra.',
      'Fijate que sea el reporte que pide el renglón y no otro. Si el cartel nombra las columnas que faltan, comparalas con las que ves en tu archivo.',
      'En casi todos los renglones van .xlsx o .xls. El Reporte Oxbow va en .csv, y en «Archivos pendientes» del paquete cada renglón dice qué recibe.',
      'Si es el reporte correcto, recién bajado, y sigue fallando, puede haber cambiado el formato. Copiá el cartel entero y avisale a quien administra la app.',
    ],
    keywords: ['error al cargar', 'encabezados', 'títulos', 'columna legajo', 'faltan columnas obligatorias', 'archivo vacío', 'no es un excel', 'no lee', 'formato'],
  },
  {
    id: 'nombre-sin-sigla',
    topic: 'files',
    question: '¿Qué hago si me avisa que el nombre del archivo no trae la sigla?',
    answer: [
      'Abrí el archivo y confirmá que es el reporte que pide ese renglón. Si lo es, tocá «Usarlo igual». Si te equivocaste, tocá «Elegir otro».',
      'La app mira el nombre para evitar que un reporte caiga en el renglón de otro. Es sólo un aviso: no traba la corrida, pero queda anotado en los resultados.',
      'Para que no vuelva a salir, dejá en el nombre la palabra del reporte, separada de lo demás: «TABULADO 2026-11» o «TABULADO_2026-11» sirven, «TABULADO2026» no. No importan las mayúsculas ni los acentos.',
      'Donde se cargan varios archivos juntos no hay botones: el archivo se suma y el aviso queda abajo. Si no era ese, sacalo de la lista.',
    ],
    keywords: ['sigla no coincide', 'renombrar', 'nombre del archivo', 'no parece un tabulado', 'aviso'],
  },
  {
    id: 'xls-de-axton',
    topic: 'files',
    question: '¿Tengo que convertir el .xls que baja de Axton?',
    answer: [
      'En casi todos los controles, no: subilo tal como lo bajaste, sin abrirlo ni guardarlo de nuevo. Axton baja una página web con extensión .xls, y la app la reconoce y la lee.',
      'La excepción es Variación entre quincenas, que todavía no lo lee. Para ese, abrilo en Excel y guardalo como .xlsx antes de subirlo.',
      'Si el cartel dice que es «el índice de un Excel guardado como página web», subiste una copia guardada desde Excel, sin los datos. Buscá el .xls original que descargaste de Axton.',
      'Si te pide «Abrilo en Excel y guardalo como .xlsx.», hacé eso y subí el nuevo.',
    ],
    keywords: ['xls', 'xlsx', 'convertir', 'guardar como', 'página web', 'html', 'extensión', 'no trae los datos', 'axton'],
  },
  {
    id: 'columna-que-no-se-liquida',
    topic: 'files',
    question: '¿Qué hago si me pide una columna que el cliente no liquida?',
    answer: [
      'Tocá el botón «⊘» al lado de esa columna. Queda como «no viene» y podés seguir. En los resultados sale sin dato, que no es lo mismo que cero. La excepción es Variaciones: ahí significa «No se liquidó en este período» y cuenta como 0,00.',
      'Antes, buscala por el código del concepto y no por el nombre: puede venir escrita distinto. Si la encontrás, elegila de la lista.',
      'Sólo las obligatorias, marcadas con asterisco, ofrecen ese botón. Las opcionales las podés dejar vacías. La del legajo no se puede saltear.',
      'La marca queda para los próximos meses. Si un día la columna aparece con importe, la app lo avisa en el Paso 2 y arriba del resultado: tocá «Deshacer» en la que se empezó a liquidar. En los otros archivos avisa, y se saca tocando «⊘» de nuevo.',
    ],
    keywords: ['no viene', 'sin asignar', 'columna ausente', 'concepto que no existe', 'no se liquida', 'mapeo', 'asignar columna', 'cero'],
  },
  {
    id: 'columna-no-parece-importe',
    topic: 'files',
    question: '¿Qué hago si dice que los valores de una columna no parecen importes?',
    answer: [
      'Fijate qué columna quedó elegida y cambiala por la del importe. Si es del Tabulado, abrí «Ver las … columnas» en el panel «Columnas del Tabulado» del Paso 2; se guarda sola. Si es de otro archivo, abrí «Ver / ajustar mapeo de columnas» y tocá «Aplicar cambios».',
      'Suele pasar cuando hay dos conceptos de nombre parecido o cuando quedó elegida la cantidad en vez del importe. Guiate por el código del concepto.',
      'La app corre igual, así que no lo dejes pasar: con la columna equivocada los números del resultado no sirven.',
    ],
    keywords: ['mapeo', 'columna equivocada', 'revisá el mapeo', 'cantidad', 'concepto equivocado', 'todos con diferencia'],
  },
  {
    id: 'archivo-opcional',
    topic: 'files',
    question: '¿Puedo correr sin cargar un archivo opcional?',
    answer: [
      'Sí. Lo que dice «opcional» no traba nunca. El renglón cuenta qué parte del control se pierde si no lo cargás.',
      'Si cambia a «hace falta», leé el motivo: la app encontró algo en tus archivos que necesita ese reporte. Podés correr igual, pero esa parte queda sin controlar.',
    ],
    keywords: ['obligatorio', 'hace falta', 'sin ese archivo', 'saltear archivo'],
  },

  // ── Paquete de Meta4 ──────────────────────────────────────────────────────
  {
    id: 'pedir-paquete-en-monday',
    topic: 'package',
    question: '¿Cómo pido el paquete de Meta4 en monday?',
    answer: [
      'En el tablero «Extracciones Meta4» creá un elemento con el cliente, el período, el tipo de liquidación y la versión. La primera vez es la versión 1. Después poné el estado en «Pedir».',
      'Un proceso automático lo toma y lo pasa a «En proceso». Cuando queda en «Lista», la columna «Paquete» trae el enlace a la carpeta. Entrá y tocá «Descargar» sin elegir ningún archivo: si los elegís, puede bajar sólo una parte.',
      'En la app, entrá al cliente por «⋯» y «Paquete Meta4», y soltá la carpeta entera donde dice «Soltá acá todo lo del mes». Si te bajó como ZIP, soltalo así: la app lo abre.',
      'Si la liquidación se reprocesó, no reuses el pedido anterior: creá uno nuevo con la versión siguiente. Si no ves el tablero, pedile acceso a quien administra la app.',
    ],
    keywords: ['extracción', 'extracciones meta4', 'bajar datos', 'carpeta', 'versión', 'reproceso', 'pedido', 'tablero', 'lote'],
  },
  {
    id: 'paquete-de-axton',
    topic: 'package',
    question: '¿Cómo corro los controles del paquete con un cliente de Axton?',
    answer: [
      'Bajá los reportes de Axton a una carpeta. De cada mes, el Tabulado y el Totales de Concepto (Listado Tabular). Del mes que controlás, también el Reporte de Legajos y el Listado de Acreditación.',
      'Tres controles usan un reporte más, del mes que controlás. Novedades cargadas contra liquidadas: la Consulta de novedades. Valores forzados y permanentes: el Reporte de Conceptos. Contabilidad desglosada: el Asiento de Sueldos, con el legajo y el detalle por concepto.',
      'Si el Tabulado no trae la columna CBU, Datos bancarios usa las cuentas del Listado de Acreditación. Para que vea quién cambió de cuenta, sumá también el listado del mes anterior.',
      'En la app, entrá al cliente por «⋯» y «Paquete de Axton», y soltá los archivos, sueltos o en un ZIP. La app reconoce cada uno por lo que trae, no por el nombre. En «Ver qué se leyó» está el neto de cada mes: comparalo con el de Axton antes de correr.',
      'Escribí el tope de aportes del mes, que ningún reporte trae. Queda guardado en tu computadora para todos los clientes.',
      'Abajo dice qué controles corren y qué le falta a cada uno de los otros. Variación de netos necesita también el Tabulado y el Totales de Concepto de los tres meses anteriores.',
      'Si el cliente está pasando de Meta4 a Axton, al paquete de Axton se entra con el enlace que está arriba en «Paquete Meta4».',
    ],
    keywords: ['axton', 'tabulado', 'totales de concepto', 'reporte de legajos', 'listado de acreditación', 'consulta de novedades', 'reporte de conceptos', 'asiento de sueldos', 'tope', 'paquete axton', 'migración'],
  },
  {
    id: 'pedido-en-error',
    topic: 'package',
    question: '¿Qué hago si el pedido de monday quedó en «Error»?',
    answer: [
      'Leé la columna «Detalle» de ese pedido: ahí está el motivo.',
      'Si faltaba completar algo, completalo y volvé a poner el estado en «Pedir». Si dice que esa versión ya se extrajo, creá un pedido nuevo con la versión siguiente.',
      'Si el mes todavía no está liquidado, pedilo cuando lo esté. Si dice que no se pudo bajar una tabla, avisale a quien administra la app con el texto del «Detalle».',
    ],
    keywords: ['falló', 'detalle', 'no baja', 'rechazado', 'extracciones', 'monday', 'ya se extrajo'],
  },
  {
    id: 'paquete-de-otro-cliente',
    topic: 'package',
    question: '¿Por qué dice que el paquete es de otro cliente?',
    answer: [
      'Compará el cliente que muestra el paquete con el que abriste. Si no son el mismo, volvé al inicio, entrá al cliente correcto y soltá la carpeta ahí. Mientras tanto no deja correr, para no mezclar datos.',
      'Si es el mismo cliente con otro nombre, pedile a quien administra la app que cargue en el cliente el nombre que trae el paquete. Después volvé a soltar la carpeta.',
      'Si dice que no se puede confirmar de qué cliente y período es, la app no lo frena: mirá vos la carpeta antes de correr.',
    ],
    keywords: ['no se puede correr', 'cliente equivocado', 'nombre distinto', 'no coincide', 'carpeta equivocada'],
  },
  {
    id: 'listo-con-menos',
    topic: 'package',
    question: '¿Qué significa «Con datos parciales»?',
    answer: [
      'Que el control se puede ejecutar, pero le falta un dato secundario y hay una parte que no va a mirar. El «?» al lado del nombre dice cuál.',
      'Si esa parte no te hace falta este mes, ejecutalo así. Si la necesitás, pedí el paquete de nuevo en monday con una versión nueva.',
      'Un resultado sin diferencias vale sólo para lo que el control pudo mirar.',
    ],
    keywords: ['datos parciales', 'salvedad', 'incompleto', 'falta una tabla', 'parcial', 'con menos', 'listos con menos'],
  },
  {
    id: 'controles-que-no-pueden',
    topic: 'package',
    question: '¿Por qué hay controles en «No disponibles con este paquete»?',
    answer: [
      'Porque el paquete no trae una tabla, una columna o los meses que el control necesita sí o sí. El motivo está en el «?» de cada uno.',
      'Leé el motivo. Si dice que pidas el paquete de nuevo, hacelo en monday con una versión nueva. Si habla del neto, cargá el «Concepto del neto». Si dice que no hay pagos de un mes, mirá que «Período» sea el correcto. El resto lo podés ejecutar igual.',
      'Los que figuran como «Todavía no están en la app», en el «?» de «Controles», no dependen del paquete.',
      'En «Paquete de Axton» son dos grupos. «Faltan reportes» se resuelve con otro archivo, y el «?» de cada uno dice cuál. «No disponibles en Axton» no depende de lo que cargues.',
      'Si arriba dice «El paquete no llegó entero», alguna tabla está cortada, vino vacía o no se bajó. En SharePoint, entrá a la carpeta y tocá «Descargar» sin elegir ningún archivo: si los elegís, puede bajar sólo una parte. Soltá de nuevo lo que bajó. Si sigue igual, pedí el paquete otra vez.',
    ],
    keywords: ['no se puede correr', 'falta tabla', 'faltan meses', 'acumulado', 'todavía no están', 'faltan reportes', 'no disponibles en axton'],
  },
  {
    id: 'archivos-del-periodo',
    topic: 'package',
    question: '¿Qué cargo en «Archivos pendientes»?',
    answer: [
      'Lo que no sale de Meta4: las planillas de novedades del cliente, el archivo de acreditación del banco y el ZIP del F.572 (SIRADIG) bajado de ARCA. Cada uno que falta tiene su botón «Elegir archivo», y al cargarlo pasa a la derecha, a «Archivos cargados». También los podés soltar en la zona punteada, todos juntos: si la app no sabe qué es uno, te pregunta.',
      'Subilos como te llegaron. El ZIP va sin descomprimir y todos los del año, sin mezclar empresas: con el del mes anterior, SIRADIG te muestra qué cambió cada empleado. Si hay varios archivos del banco, cargalos todos. Si el cliente corrigió una planilla, fijate antes en «Parámetros del cliente» si las dos se suman o vale la última.',
      'Al cargarlos, el control sale de «Pendientes de datos». Si ejecutás sin el archivo, no traba a los demás, pero ese control queda en la corrida como «sin controlar». Si este mes no va, destildalo.',
      'Estos archivos no se guardan. Si soltás otro paquete, los tenés que cargar de nuevo.',
    ],
    keywords: ['novedades', 'planilla', 'banco', 'txt', 'acreditación', 'siradig', 'f572', 'arca', 'afip', 'zip', 'necesitan un dato'],
  },
  {
    id: 'concepto-del-neto',
    topic: 'package',
    question: '¿Por qué me pide el «Concepto del neto»?',
    answer: [
      'Porque el paquete no trae el 9000, que es el concepto con el que la app busca el neto. Escribí el número por el que lo paga este cliente, contá por qué es distinto y tocá «Guardar concepto».',
      'Se carga una sola vez: queda guardado y lo usan todos los controles que miran el neto, este mes y los que siguen.',
      'Si dice que no se guardó, ese concepto no está en el paquete: revisá el número en Meta4. No pongas uno parecido para seguir, porque el control compararía contra otra cosa.',
      'Para corregirlo después, bajá a «Parámetros del cliente», en la misma pantalla. Si la base tiene varias empresas, ahí también podés cargarlo para una sola.',
    ],
    keywords: ['9000', 'neto', 'a cobrar', 'necesita un dato', 'parámetros', 'concepto distinto'],
  },

  // ── Leer los resultados ───────────────────────────────────────────────────
  {
    id: 'resolver-los-casos',
    topic: 'results',
    question: '¿Por dónde empiezo cuando termina de correr?',
    answer: [
      'Arriba dice si la liquidación se puede liberar y cuántos casos faltan resolver. Abajo hay una línea por control: primero los que tienen casos y, plegados, los que dieron bien, que también se abren para ver qué se comparó. «Por legajo» muestra la misma lista por persona, con los controles en los que salió. Van en el orden del mes: pre nómina, nómina y post nómina.',
      'La franja de arriba tiene un cuadro por control, en el orden de la lista. El número es lo que falta resolver ahí: tocalo y se abre ese control.',
      'Entrá a un control, tocá un legajo para ver su cuenta y respondé «Está bien» o «Lo corrijo». Para responder varios juntos, filtrá por concepto o del legajo tal al tal, tocá «Elegir los de la lista» y respondé una sola vez. «Deshacer» devuelve todo como estaba.',
      'Lo que respondés se guarda solo. Al final de la lista, «Lo que vas a corregir» junta los casos de todos los controles y se copia para tenerlo a mano mientras corregís. Eso queda en amarillo, «Para corregir»: corregilo en el sistema y volvé a ejecutar.',
      'Para ir directo a un control, escribí su nombre en «Buscar un control». Y con un legajo abierto, «En otros controles», al pie, muestra qué dio en el resto: tocá uno y ves su cuenta ahí mismo. Lo que declaró en el F.572 aparece si subiste el ZIP de ARCA.',
      'Los que dieron bien están en su pestaña: tocá un legajo para ver qué se le miró. Si la corrida es de antes, volvé a ejecutarla para que aparezcan. Los controles que no son del paquete muestran la lista, sin la cuenta de cada uno. La ejecución rápida no se guarda, así que no tiene esta lista.',
    ],
    keywords: ['empezar', 'resolver', 'casos', 'buscar un control', 'otros controles', 'cruces', 'varios juntos', 'seleccionar', 'elegir todos', 'horas extras', 'del legajo al legajo', 'dieron bien', 'está bien', 'lo corrijo', 'controles'],
  },
  {
    id: 'que-significa-cada-color',
    topic: 'results',
    question: '¿Qué significa cada color y por qué un solo legajo puede dar rojo?',
    answer: [
      'Verde: sin diferencias. Amarillo: hasta el 2 % de lo evaluado tiene diferencia, o algo quedó sin comparar. Rojo: más del 2 %, o un error que hay que corregir. Gris: falta un archivo o no se comparó nada («Sin controlar»), o es un reporte que no compara.',
      'El color mira la proporción, no la cantidad. Un legajo con diferencia sobre 40 es el 2,5 % y da rojo; uno sobre 400 es el 0,25 % y da amarillo.',
      'No todos cuentan legajos: algunos cuentan centros de costo, cuentas o grupos. En Brutos, GS Pers y NR el porcentaje es sobre los que tienen el concepto. Y hay hallazgos graves que dan rojo por sí solos, aunque sea uno.',
      'Si un reporte se cruza contra el Tabulado y algo quedó sin comparar, no sale verde, salvo lo que marcaste en el Paso 2 para no controlar. Un amarillo también se explica. Vencimientos y Parámetros con vigencia nunca pasan de amarillo por la cantidad.',
    ],
    keywords: ['semáforo', 'verde', 'amarillo', 'rojo', 'gris', 'porcentaje', '2 %', 'no liberar la liquidación', 'liberar con reparos'],
  },
  {
    id: 'elegir-la-vista',
    topic: 'results',
    question: '¿Cómo cambio la forma de ver las diferencias?',
    answer: [
      'En los controles del paquete de Meta4 y de Axton, entrá al control, tocá «Planilla completa» y elegí arriba: «Por categoría» junta los legajos con el mismo problema, «Por legajo» pone una línea por persona con todo lo suyo adentro, «Cuadro resumen» muestra cuántos hay de cada uno y «Todo junto» es la lista completa, con búsqueda, filtros y orden.',
      'Lo que elijas queda para ese cliente en tu navegador y no le cambia nada a nadie más. «Volver a la del cliente» te deja la de todos.',
      '«Por categoría» se responde la categoría entera; «Por legajo» y «Todo junto», cada legajo. Si respondiste uno aparte, la respuesta de la categoría no lo pisa.',
      'El color dice a cuántos les pasa: rojo si es más que el porcentaje del cliente, amarillo si es menos. No es el color del control.',
      'Tocá un legajo y abajo se abre su cuenta. En Variación de netos vas a ver la liquidación de los dos meses, en Fijos o habituales, Variables y Retroactivos.',
    ],
    keywords: ['vista', 'categoría', 'cuadro resumen', 'todo junto', 'filtrar', 'ordenar', 'responder', 'legajo por legajo', 'colores'],
  },
  {
    id: 'que-es-un-motivo',
    topic: 'results',
    question: '¿Qué son los motivos y los casos sueltos?',
    answer: [
      'Un motivo junta los legajos que tienen la misma diferencia: el mismo porcentaje, el mismo importe, un lado en cero o el mismo problema. Con uno que revises suele alcanzar para entender a todos los de ese grupo.',
      'Tocá un motivo y vas a ver sus legajos con el total. Tocá un legajo y se abre la Planilla del control con ese legajo buscado.',
      'La frase chica, cuando aparece, es una pista y no la causa: la app ve que todos tienen 12 % de más, no por qué. Los casos sueltos no se parecen a ninguno y se miran de a uno.',
      'Está en la «Planilla completa» de cada control. Un mismo legajo puede estar en dos motivos y se cuenta una sola vez.',
    ],
    keywords: ['motivo', 'motivos', 'suelto', 'agrupado', 'mismo porcentaje', 'se repite', 'por qué hay diferencias', 'ver los motivos'],
  },
  {
    id: 'mapa-y-grafico-de-diferencias',
    topic: 'results',
    question: '¿Para qué sirven los cuadraditos y el gráfico de «Dónde caen y qué forma tienen»?',
    answer: [
      'Cada cuadradito es un legajo, en orden de número. Si los de un motivo caen todos juntos, buscá qué tienen en común: la fecha de ingreso o una carga masiva, por ejemplo.',
      'En el gráfico, cada punto es una diferencia. Los que forman una línea inclinada tienen el mismo porcentaje, los que están a la misma altura tienen el mismo importe, y los desparramados son casos individuales.',
      'Los dos resaltan el motivo que tengas elegido arriba. Tocá un punto y se abre la Planilla con ese legajo buscado. El mapa no aparece en los controles que guardan sólo lo que hay que revisar.',
    ],
    keywords: ['cuadraditos', 'mapa', 'gráfico', 'puntos', 'dónde caen', 'qué forma tienen', 'juntos', 'repartidos'],
  },
  {
    id: 'corte-de-variacion-de-netos',
    topic: 'results',
    question: '¿Cómo cambio el porcentaje desde el que avisa Variación de netos?',
    answer: [
      'En el resultado del control, arriba a la derecha de la franja de puntos, está «Avisar si varía más de». Cambialo y mirá qué legajos quedan marcados: es una prueba y no modifica la corrida.',
      'Si te sirve, tocá «Usar ese porcentaje para este cliente desde la próxima corrida». Si el cliente tiene un corte distinto por empresa, se cambia en Paquete Meta4, en los parámetros del cliente.',
    ],
    keywords: ['corte', 'umbral', 'porcentaje', 'variación', 'netos', '10 %', 'franja', 'avisar'],
  },
  {
    id: 'resumen-para-pegar',
    topic: 'results',
    question: '¿Cómo le cuento a otra persona cómo dio la corrida?',
    answer: [
      'Tocá «Exportar», arriba de todo, y elegí «Texto para Teams». Queda copiado. La app no lo manda: lo pegás vos.',
      'Dice cómo dio cada control, qué cambió contra la corrida anterior y si la corrida está en revisión o revisada. No lleva legajos, nombres ni importes. Para pasar el detalle usá «Exportar corrida», que sí los lleva.',
    ],
    keywords: ['resumen', 'pegar', 'teams', 'mail', 'copiar', 'avisar', 'contar'],
  },
  {
    id: 'sin-comparar-y-sin-controlar',
    topic: 'results',
    question: '¿Qué diferencia hay entre «Sin comparar» y «Sin controlar»?',
    answer: [
      '«Sin comparar» es de un renglón: le falta el dato de uno de los dos lados, porque la columna no está asignada, la celda vino vacía o el período no lo trae. El resto sí se comparó, pero el control no sale en verde.',
      'Si el empleado falta entero en un archivo, en casi todos los controles es una diferencia y no un «Sin comparar». Las excepciones están en la duda «¿Por qué hay empleados que figuran en un solo archivo?».',
      '«Sin controlar» es del control entero: no corrió, se cortó o no comparó nada. Puede ser el archivo de otra empresa, la columna de legajo equivocada o un mes en que nadie tiene ese concepto. Leé el motivo en su tarjeta, corregí lo que falta y volvé a correrlo.',
      'Ninguno de los dos es un aprobado. Antes de liberar, filtrá por «Sin comparar» y revisá esos casos. En los del paquete de Meta4 ese filtro no se usa: esos legajos salen con su observación.',
    ],
    keywords: ['gris', 'falta controlar', 'no corrió', 'vacío', 'guion', 'sin dato', 'no se pudo comparar'],
  },
  {
    id: 'monto-de-diferencia',
    topic: 'results',
    question: '¿Cómo hago para que no me marque diferencias de centavos?',
    answer: [
      'En el paso «Archivos», buscá el panel «Tolerancia» y cambiá «Diferencia a partir de». Lo que difiera por ese monto o menos no se marca ni cuenta para el color, tampoco en el Excel.',
      'Queda guardado para el cliente y vale para las próximas corridas; las ya hechas no cambian. Si actualizás la configuración o cargás la cartera del equipo, el monto que cambiaste vos no se pisa: si el archivo trae otro, la app te avisa.',
      'Lo que quedó por debajo no se esconde: está en el filtro «Dentro del margen». Usá un monto que puedas justificar, porque tapa también las diferencias reales de ese tamaño.',
      'Algunos controles no lo usan porque miden con el suyo. El panel los nombra. Los del paquete de Meta4 tampoco lo usan.',
    ],
    keywords: ['umbral', 'tolerancia', 'redondeo', 'centavos', 'margen', 'diferencia mínima', 'al centavo'],
  },
  {
    id: 'dos-liquidaciones-del-mismo-legajo',
    topic: 'results',
    question: '¿Qué pasa si el mismo legajo tiene dos liquidaciones en el mes?',
    answer: [
      'No tenés que sumar nada a mano. La app junta todas las liquidaciones del mes de cada legajo, en los dos archivos, y compara los totales.',
      'Lo que sí tenés que cuidar es que el Tabulado traiga todas: la mensual, la baja, el SAC, lo que haya. Si falta una, ese legajo da diferencia por ese importe.',
      'La excepción es Acreditaciones, que mira cada acreditación por separado.',
      'En el paquete de Meta4, si el mismo número está en dos sociedades, avisa y no sale en verde: no sabe si es una persona o dos, y toma sus datos juntos.',
    ],
    keywords: ['doble paga', 'dos pagas', 'baja', 'sac', 'quincena', 'liquidación final', 'duplicado', 'repetido', 'se suma'],
  },
  {
    id: 'empleados-de-un-solo-lado',
    topic: 'results',
    question: '¿Por qué hay empleados que figuran en un solo archivo?',
    answer: [
      'Revisá primero que los dos archivos sean del mismo período y estén completos. Si faltan muchos, casi siempre es eso. Si faltan pocos, mirá altas, bajas y liquidaciones finales.',
      'Los ceros a la izquierda no son problema: salvo que el cliente esté configurado de otra forma, «007» y «7» son el mismo empleado. Si el número lleva letras o guion, tiene que estar escrito igual en los dos.',
      'Si en ese cliente «007» y «7» son dos personas distintas, avisale a quien administra la app: se cambia por cliente.',
      'En casi todos cuenta como diferencia, también en EE x CATEG, aunque el chip diga «Sin comparar». No cuenta en Variación entre quincenas ni, con un solo Tabulado cargado, en Rendimiento x EE. Si no coincide ninguno, sale «Sin controlar».',
    ],
    keywords: ['faltan empleados', 'legajo faltante', 'ceros', 'no está en el tabulado', 'altas', 'bajas', 'no cruza', 'no coincide el legajo'],
  },
  {
    id: 'tabla-arranca-filtrada',
    topic: 'results',
    question: '¿Por qué en el detalle no veo a todos los empleados?',
    answer: [
      'Tocá «Todos» arriba de la tabla. Cuando hay diferencias, la tabla arranca filtrada en «Con diferencia» para que veas primero lo que hay que revisar. El buscador encuentra a cualquiera, aunque el filtro lo esconda.',
      'Los otros filtros separan el resto: «Dentro del margen», «Al centavo» y «Sin comparar». Uno en gris quiere decir que no hay ningún caso o que ese filtro no va con ese control: pasá el mouse por arriba y te lo dice.',
      'Para llegar a la tabla, entrá al control y tocá «Planilla completa».',
    ],
    keywords: ['filtro', 'faltan filas', 'chips', 'ver todos', 'tabla incompleta', 'detalle', 'con diferencia'],
  },

  // ── Exportar y cerrar el mes ──────────────────────────────────────────────
  {
    id: 'bajar-el-excel',
    topic: 'finish',
    question: '¿Cómo bajo el resultado a Excel?',
    answer: [
      'Entrá al control, tocá «Planilla completa» y usá el «Exportar» de adentro. En casi todos dice «Exportar a Excel (.xlsx)»; los que arman un archivo para entregar lo nombran distinto.',
      'En los controles del paquete de Meta4 no hay Excel: elegí «Exportar CSV», que se abre en Excel, o «Copiar la tabla».',
      'El «Exportar corrida» de arriba de todo baja otra cosa: un resumen con el veredicto y una fila por control. Sirve de respaldo de la revisión, no para buscar un caso.',
      'Lleva datos de empleados: tratalo como confidencial. Si avisa que no se pudo cargar una parte de la app, revisá la conexión a internet y probá de nuevo.',
    ],
    keywords: ['descargar', 'exportar', 'planilla', 'csv', 'copiar tabla', 'bajar', 'resumen', 'xlsx'],
  },
  {
    id: 'revisar-de-a-una',
    topic: 'finish',
    question: '¿Cómo reviso las diferencias de a una y dejo asentado qué hice con cada una?',
    answer: [
      'Arriba de la lista, tocá «Revisar de a uno». Aparece una diferencia por vez y elegís: corregir en el sistema, está bien, preguntar al cliente o dejar para después. También con las teclas 1 a 4; la Z deshace.',
      'Si muchos legajos tienen lo mismo, respondés una vez por todos. Con «Responder todo el control», una sola respuesta va para todo lo que te queda de ese control: sirve para dejarlo para después o darlo por bueno entero. Lo que ya respondiste no cambia. Antes de responder podés escribir una nota.',
      'Todo queda guardado con la corrida: podés cerrar y seguir después. El Excel de «Exportar corrida» suma una hoja con las decisiones, sin nombres de empleados.',
      'Responder no cambia el resultado: una diferencia explicada se sigue viendo como diferencia. Si corregís y volvés a correr, la app te recuerda qué habías respondido, pero tenés que responder de nuevo.',
      'Con la corrida marcada como revisada las respuestas no se pueden cambiar: volvela a borrador.',
    ],
    keywords: ['empezar a revisar', 'seguir revisando', 'decisiones', 'nota', 'justificar', 'explicar', 'teclado', 'modo revisión'],
  },
  {
    id: 'borrador-o-definitivo',
    topic: 'finish',
    question: '¿Qué diferencia hay entre «Borrador» y «Revisada»?',
    answer: [
      'Cuando terminaste de revisar, tocá «Marcar como revisada». La corrida pasa de «Borrador» a «Revisada», que es la que cuenta en «Estado mensual».',
      'Toda corrida arranca en «Borrador», así podés repetirla las veces que haga falta. En el inicio, el color del mes junta el último resultado de cada control, aunque los hayas corrido en días distintos.',
      'Ojo: si la revisada tiene diferencias y la repetís con mejor resultado, el mes mejora recién cuando marcás la nueva. Si da peor, se ve enseguida, aunque sea un borrador. «Seguir revisando» y «Ver resultados» abren la corrida que explica el color del mes.',
      'Marcarla no corrige ni borra diferencias: deja asentado que alguien las miró. Si te equivocaste, tocá «Volver a borrador».',
    ],
    keywords: ['marcar como revisado', 'cerrar el mes', 'aprobar', 'finalizar', 'run', 'estado', 'volver a borrador'],
  },
  {
    id: 'corri-y-no-aparece',
    topic: 'finish',
    question: '¿Por qué corrí un control y no lo veo en la lista ni en «Estado mensual»?',
    answer: [
      'En el inicio, fijate el mes de arriba: la lista arranca en el actual. Si corriste otro período, cambialo con las flechas. Los cuadraditos de cada fila dicen cómo cerraron los últimos seis meses: apoyá el mouse y leés cuál es.',
      'En «Estado mensual» la grilla cuenta sólo las corridas revisadas. Si la tuya es un borrador, la celda tiene el borde punteado: tocala para abrirla y marcala con «Marcar como revisada», o tildá «Incluir borradores». También están listados abajo.',
      'La grilla muestra los controles que ese cliente corrió alguna vez; los que nunca se corrieron se nombran abajo. Si hay más de un año, elegilo arriba. El botón de cada fila del inicio también sigue al mes que estás mirando.',
      'Si no está en ningún lado, puede haber sido una «Ejecución rápida», que no se guarda, o haberse hecho en otra PC u otro navegador. Tampoco se guarda si cerraste la página antes de que terminara.',
    ],
    keywords: ['sin correr este mes', 'no quedó guardado', 'checklist', 'estado de controles', 'estado mensual', 'período', 'incluir borradores', 'se perdió'],
  },
  {
    id: 'volver-a-correr',
    topic: 'finish',
    question: '¿Cómo vuelvo a correr sin cargar todo de nuevo?',
    answer: [
      'Desde los resultados, tocá «Volver a la configuración»: volvés con los controles y los archivos cargados. Cambiá sólo el que corregiste y ejecutá. En el paquete de Meta4 el botón es «Volver al paquete».',
      'Funciona con la última corrida, mientras no cierres ni recargues la página. Vuelve el Tabulado con que la corriste; a las 2 horas se borra solo y lo pide de nuevo. Si entrás por «Elegir controles», puede estar puesto el último que cargaste: miralo.',
      'Las columnas que asignaste sí quedan guardadas para el cliente. Cada corrida se guarda aparte: la nueva no pisa la anterior. Al final de la lista, «Contra la corrida anterior» dice a quién corregiste, quién sigue y quién es nuevo.',
    ],
    keywords: ['repetir', 'reprocesar', 'ejecutar de nuevo', 'corregir un archivo', 'cargar otra vez', 'reconfigurar', 'recargar'],
  },

  {
    id: 'borrar-una-corrida',
    topic: 'finish',
    question: '¿Cómo borro una corrida?',
    answer: [
      'Abrila, tocá «Detalles de la corrida» y después «Borrar esta corrida». Se van sus resultados y la copia de sus archivos, y no se puede deshacer. Las demás corridas del cliente no se tocan.',
      'Sólo se borran las que están en borrador. Si está revisada, primero tocá «Volver a borrador».',
      'Para encontrar una vieja, en la fila del cliente entrá por «⋯» y «Estado mensual»: los borradores están listados abajo de la grilla.',
    ],
    keywords: ['eliminar', 'borrar corrida', 'sacar una prueba', 'corrida repetida', 'corrida cancelada', 'corrida vieja'],
  },

  // ── Dónde quedan los datos ────────────────────────────────────────────────
  {
    id: 'donde-quedan-los-datos',
    topic: 'data',
    question: '¿Dónde quedan guardados los datos? ¿Salen de mi PC?',
    answer: [
      'Quedan en tu PC, dentro del navegador que estás usando. Los archivos se leen ahí mismo y no se suben a ningún lado.',
      'Por eso nadie más ve tus corridas, y si borrás los datos del navegador se pierden. Bajá una copia cada tanto con «Datos» y después «Respaldo».',
      'Lo que descargás, sea un Excel o el respaldo, sí sale de la app y lleva datos de empleados. Cuidalo como cualquier archivo de nómina y usá la app sólo en equipos de la empresa.',
    ],
    keywords: ['privacidad', 'nube', 'servidor', 'confidencial', 'seguridad', 'historial', 'se borró todo', 'subir'],
  },
  {
    id: 'navegador-sin-espacio',
    topic: 'data',
    question: '¿Qué hago si dice que el navegador se quedó sin espacio?',
    answer: [
      'Esa corrida no se guardó, pero lo que ya tenías sigue igual. Primero bajá una copia con «Datos» y después «Respaldo».',
      'Después borrá las corridas viejas que ya no uses: abrí cada una y tocá «Borrar esta corrida» en «Detalles de la corrida». Volvé a ejecutar la que no se guardó.',
      'No borres los datos del navegador para hacer lugar: se pierden los clientes y todas las corridas.',
    ],
    keywords: ['espacio', 'lleno', 'memoria', 'no se guardó', 'disco', 'cuota', 'hacer lugar'],
  },
  {
    id: 'configuracion-nueva',
    topic: 'data',
    question: '¿Qué es el aviso «Hay una configuración nueva de los clientes»?',
    answer: [
      'Se corrigió o agregó algo en la configuración compartida, por ejemplo un parámetro de un cliente. Tocá «Actualizar» antes de correr el próximo control.',
      'Lo que ajustaste vos en este navegador no se pisa. Si lo publicado trae otro valor, la app te dice en qué control, para que veas cuál corresponde.',
      'Las corridas que ya hiciste no cambian: si el dato corregido las afectaba, hay que volver a correrlas.',
    ],
    keywords: ['actualizar', 'seed', 'versión', 'configuración nueva', 'ajuste propio', 'parámetros', 'aviso'],
  },
  {
    id: 'cambio-de-maquina',
    topic: 'data',
    question: '¿Qué hago si cambio de PC o de navegador?',
    answer: [
      'En la PC vieja, entrá a «Datos» y «Respaldo»: baja un archivo con todo. En la nueva, «Datos» y «Restaurar», y elegí ese archivo.',
      'Antes de restaurar, la app te dice cuántos clientes y corridas trae el archivo y de qué fecha es. Reemplaza todo lo que haya en la PC nueva: si ya había algo, primero baja solo un respaldo de eso, por si necesitás volver atrás.',
      'Si sólo necesitás los clientes y su configuración, tocá «Cargar cartera», que aparece en el inicio la primera vez. No trae corridas, pero tampoco toca las que ya tenés. Los legajos y mails que hayas cargado en la configuración de un control no vienen ahí: cargalos de nuevo.',
      'El respaldo lleva datos de empleados. Pasalo por una carpeta de la empresa y borralo cuando termines.',
    ],
    keywords: ['respaldo', 'backup', 'copia', 'restaurar', 'importar cartera', 'computadora nueva', 'máquina', 'chrome', 'edge', 'vacío'],
  },
];
