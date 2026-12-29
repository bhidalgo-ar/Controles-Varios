// controlNetosControl.test.js — Test del Control de Netos (Sportline)
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/controlNetosControl.test.js
//
// El control rearma el recibo teórico de cada legajo y verifica que el neto
// liquidado coincida una vez descontados los conceptos del mes. Lo que se
// afirma acá es lo que salió de verificar el armado manual contra la
// liquidación real de 05/2026, donde 5 de 22 legajos no cerraban:
//
//   · el 2% extra del afiliado al sindicato entra en el recibo teórico;
//   · el tope de la base de aportes también, y sin él esos legajos dan diferencia;
//   · consolidar por legajo las liquidaciones múltiples (el bug de D-042);
//   · el acuerdo no remunerativo del mes no se asume cero: bloquea con un error.
//
// Datos 100% inventados (legajos '1'/'2', importes redondos elegidos para que la
// cuenta se pueda seguir a mano).

globalThis.document = { addEventListener: () => {} };

const { runControlNetos, summarizeControlNetos, DEFAULT_NETOS_CONFIG, detectarPerfilJubilado,
        conceptosSinContemplar, BANDAS, RUBROS, renderControlNetosResults, reciboDelLegajo, exportRowsTexto, exportHeaders, tablaRubroHtml, topeDelTabulado } = await import('./js/controls/controlNetos.js');
const { semaforoTierOf } = await import('./js/controls/semaforo.js');
const { CONTROL_REGISTRY } = await import('./js/controls/registry.js');
const { categoriaKey } = await import('./js/parsers/escalaComercioParser.js');
const { htmlDelResumen } = await import('./tests/helpers/solapaResumen.js');

const { motivosNoCoinciden } = await import('./tests/helpers/motivosCoinciden.js');
let ok = 0, fail = 0;
function assert(desc, val) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc); fail++; }
}

// ── Punto de integración ─────────────────────────────────────────────────────

const entry = CONTROL_REGISTRY.control_netos;
assert('el control está en el registry', !!entry);
assert('pide el Tabulado como archivo pivote', entry.tabRequired === true);
assert('el primer archivo adicional es la escala del convenio',
  entry.additionalFiles[0].key === 'escala'
  && entry.additionalFiles[0].fileType === 'escala_comercio_file');
assert('los Tabulados 2 y 3 son opcionales',
  entry.additionalFiles[1].optional === true && entry.additionalFiles[2].optional === true);
assert('al cargarlos se redibuja el panel: lista los jubilados y las empresas de los tres',
  ['tab2', 'tab3'].every(k => entry.additionalFiles.find(f => f.key === k).rerenderOnLoad === true));
assert('se ofrece sólo a Sportline',
  entry.scope === 'cliente' && entry.scopeMeta.clients.includes('SPORTLINE'));
assert('la config declara mappingKey (si no, el control nunca la ve)',
  entry.config[0].mappingKey === 'netosConfig');

// El monto de diferencia del panel "Umbrales" vale para los 19 controles
// (D-069). Éste es uno de los dos que miden con el suyo, editable en su propio
// panel: lo declara en el registry para que la pantalla muestre ESE número y no
// dos cifras sin decir cuál mandó.
assert('declara ownTolerance: mide con su propia tolerancia, no con la del cliente',
  entry.ownTolerance && typeof entry.ownTolerance.note === 'string' && entry.ownTolerance.note.length > 0);
assert('esa nota dice dónde se edita la tolerancia',
  entry.ownTolerance.note.includes('alícuotas'));
assert('ownTolerance.from saca el número de la config del control',
  entry.ownTolerance.from({ netosConfig: { tolerancia: 250 } }) === 250);
assert('sin config cargada devuelve undefined y manda el monto del cliente',
  entry.ownTolerance.from({}) === undefined);

// ── Armado de un caso ────────────────────────────────────────────────────────
//
// Un legajo con 10 años de antigüedad, básico 1.000.000 y AFA 200.000:
//   base         = 1.200.000
//   antigüedad   = 1.200.000 × 1% × 10        = 120.000
//   presentismo  = 1.320.000 × 8,33%          = 109.956
//   remunerativo = 1.429.956
//   NR acuerdo   = 100.000 + 10.000 + 9.163   = 119.163
//   retenciones  = 1.429.956 × 17% + 1.549.119 × 2,5% = 243.092,52 + 38.727,98 = 281.820,49
//   neto teórico = 1.429.956 + 119.163 − 281.820,49 = 1.267.298,51

const CFG = { noRemuAcuerdo: 120000, topeBaseImponible: null, tolerancia: 1 };

const escalaRows = [
  { codCategoria: 1, categoria: 'Vendedor B', categoriaKey: categoriaKey('Vendedor B'),
    basicos: { 'Basico mayo': 1000000, 'Basico abril': 980000 } },
];

const mapping = {
  tab: { empleadoColumn: 'ID_EMPLEADO', apellidoNombreColumn: 'APELLIDO Y NOMBRE' },
  netosConfig: CFG,
};

/** Una fila de Tabulado con los importes que se le pasen. */
function fila(legajo, extra = {}) {
  return {
    ID_EMPLEADO: legajo,
    'APELLIDO Y NOMBRE': 'Sanguinetti Javier',
    CATEGORIA: 'Vendedor B',
    OBRA_SOCIAL: '3009',
    '1003-SUELDO': 1000000,
    '1017-A_CTA_FUT_AUMEN': 200000,
    '1050-ANIOS_ANTI': 10,
    '3513-COMP_ANTIGUEDAD': 120000,
    '1011-PRESENTISMO': 109956,
    '678-AFILIADO_PORC': 0,
    '4567-INCRE_ADO_ABR26_NO': 100000,
    '4569-RECOM_ADO_ABR26_NO': 20000,
    '4615-ANT_ADO_NOS_ADIC': 12000,
    '4613-PRES_ADO_NOS_ADIC': 10995.60,
    '6005-TOT_JUB': 157295.16,
    '8536-FAECYS': 7745.60,
    '8520-RET_VOL': 0,
    NETO: 0,
    ...extra,
  };
}

// El neto que le corresponde a esa estructura, calculado con las mismas tasas.
const BASE_CFG = DEFAULT_NETOS_CONFIG();
const T = BASE_CFG.tasas;
const p = (v) => v / 100;
const PRES = p(BASE_CFG.presentismo);
const REMU_TEO   = 1200000 + 120000 + (1320000 * PRES);
const NR_TEO     = 120000 + 12000 + (132000 * PRES);
const TASA_AP    = p(T.jubilacion) + p(T.ley19032) + p(T.obraSocial) + p(T.anssal);
const TASA_GREM  = p(T.sindicato) + p(T.faecys);
const NETO_TEO   = REMU_TEO + NR_TEO
  - (REMU_TEO * TASA_AP + (REMU_TEO + NR_TEO) * TASA_GREM);

// ── Coincidencia total → sin diferencias ─────────────────────────────────────

const rOk = runControlNetos(escalaRows, [fila('1', { NETO: NETO_TEO })], mapping);
assert('coincidencia total: un legajo controlado', rOk.rows.length === 1);
assert('coincidencia total: residuo en cero', Math.abs(rOk.rows[0].residuo) < 0.01);
assert('coincidencia total: summarize da success', summarizeControlNetos(rOk).status === 'success');
// La tarjeta colapsada pinta cada insight como `{ type, label, value }`: un
// string suelto sale en pantalla como "undefined undefined".
const insightsOk = summarizeControlNetos(rOk).insights;
assert('los insights tienen la forma que pinta la tarjeta (type/label/value)',
  insightsOk.length > 0 && insightsOk.every(i =>
    typeof i === 'object' && typeof i.type === 'string'
    && typeof i.label === 'string' && i.value !== undefined));

assert('coincidencia total: el semáforo cuenta en legajos',
  summarizeControlNetos(rOk).unit === 'legajo' && summarizeControlNetos(rOk).unitsTotal === 1);
assert('coincidencia total: el básico coincide con la escala del convenio',
  rOk.rows[0].escalaOk === true && rOk.rows[0].escalaMatch === 'Basico mayo');

// ── Una diferencia conocida → sale marcada ───────────────────────────────────

const rDif = runControlNetos(escalaRows, [fila('1', { NETO: NETO_TEO - 5000 })], mapping);
assert('diferencia de 5.000: queda sin explicar', Math.abs(rDif.rows[0].residuo + 5000) < 0.01);
assert('diferencia de 5.000: unitsWithDiff > 0', summarizeControlNetos(rDif).unitsWithDiff === 1);
assert('control_netos: los motivos cuentan los mismos casos que el control', motivosNoCoinciden('control_netos', rDif, summarizeControlNetos(rDif)) === null);

// ── El 2% extra del afiliado al sindicato ────────────────────────────────────
//
// Al afiliado se le retiene dos veces el 2% sobre la misma base: una como cuota
// sindical (que el modelo ya contemplaba) y otra como retención voluntaria (que
// no). Sin reconocerla, el neto liquidado da más bajo que el teórico por
// exactamente ese importe — que es lo que le pasaba a 4 de los 22 legajos reales.

// La alícuota es la de la columna del empleado (678-AFILIADO_PORC = 2), no un
// porcentaje del Paso 2: esa columna es el único lugar que dice quién está
// afiliado, así que también es la que pone el número.
const AFILIADO_PORC = 2;
const extra2Pct  = (REMU_TEO + NR_TEO) * p(AFILIADO_PORC);
const netoAfil   = NETO_TEO - extra2Pct;
const rAfiliado  = runControlNetos(escalaRows, [fila('1', {
  '678-AFILIADO_PORC': 2,
  '8520-RET_VOL': extra2Pct,
  NETO: netoAfil,
})], mapping);
assert('afiliado: el 2% extra entra en el recibo teórico y el legajo cierra',
  Math.abs(rAfiliado.rows[0].residuo) < 0.01);
assert('afiliado: el neto teórico baja en ese 2%',
  Math.abs(rAfiliado.rows[0].netoTeorico - netoAfil) < 0.01);

// ── Las alícuotas salen del Tabulado, empleado por empleado ──────────────────
//
// El Tabulado declara el porcentaje de cada aporte para cada empleado, y ahí
// están los casos que las alícuotas del Paso 2 no pueden representar: el que
// paga el 1% de AMECYS, el del CEC, y el que no tiene obra social y aporta sólo
// jubilación. Manda el archivo; el Paso 2 es el respaldo. Y si la columna está y
// dice 0, manda el 0 — "no aporta" es un dato, no un dato faltante.

// Con las alícuotas de siempre declaradas en el archivo, el resultado no cambia.
const conTasas = (extra = {}) => ({
  '610-PORC_JUBILACION': 11, '612-PORC_LEY_19032': 3, '616-PORC_OBR_SOCIAL': 2.55,
  '632-ANSSAL_PORC': 0.45, '676-SINDICAT_PORC': 2, '623-PORC_FAECYS': 0.5,
  ...extra,
});

const rTasasArchivo = runControlNetos(escalaRows,
  [fila('1', { ...conTasas(), NETO: NETO_TEO })], mapping);
assert('alícuotas del archivo iguales a las del Paso 2: el legajo cierra igual',
  Math.abs(rTasasArchivo.rows[0].residuo) < 0.01);
assert('se informa que las alícuotas salieron del Tabulado',
  rTasasArchivo.rows[0].tasas.delArchivo === true);
assert('sin las columnas de porcentaje, se usan las del Paso 2 y se informa',
  rOk.rows[0].tasas.delArchivo === false);

// El 1% de AMECYS: se liquida en 8559 sobre la misma base que sindicato y FAECYS.
const amecys = (REMU_TEO + NR_TEO) * p(1);
const rAmecys = runControlNetos(escalaRows, [fila('1', {
  ...conTasas({ '677-APO_CUOT_AMECYS': 1 }),
  '8559-CTA_SOC_AMECYS': amecys,
  NETO: NETO_TEO - amecys,
})], mapping);
assert('el 1% de AMECYS entra en el recibo teórico y el legajo cierra',
  Math.abs(rAmecys.rows[0].residuo) < 0.01);

// El 1% del CEC: misma base, y en este Tabulado se liquida bajo el código 8538.
const cec = (REMU_TEO + NR_TEO) * p(1);
const rCec = runControlNetos(escalaRows, [fila('1', {
  ...conTasas({ '669-APORTE_CEC_PORC': 1 }),
  '8538-FAECYS_VAC': cec,
  NETO: NETO_TEO - cec,
})], mapping);
assert('el 1% del CEC entra en el recibo teórico y el legajo cierra',
  Math.abs(rCec.rows[0].residuo) < 0.01);

// Sin obra social: la columna dice 0 y el 0 manda. No se le cobra ese aporte.
const netoSinOs = REMU_TEO + NR_TEO
  - (REMU_TEO * (p(11) + p(3) + p(0.45)) + (REMU_TEO + NR_TEO) * TASA_GREM);
const rSinOs = runControlNetos(escalaRows, [fila('1', {
  ...conTasas({ '616-PORC_OBR_SOCIAL': 0 }),
  NETO: netoSinOs,
})], mapping);
assert('una alícuota en 0 en el archivo se respeta: no se cae al valor del Paso 2',
  Math.abs(rSinOs.rows[0].residuo) < 0.01);

// La alícuota NO se suma entre liquidaciones: el legajo con la mensual y la baja
// declara su 11% en las dos filas, y sumarlas daría 22%.
const rTasasDoble = runControlNetos(escalaRows, [
  { ...fila('1', conTasas()), '1003-SUELDO': 600000, '1017-A_CTA_FUT_AUMEN': 120000,
    '3513-COMP_ANTIGUEDAD': 72000, '1011-PRESENTISMO': 109956 * 0.6, NETO: NETO_TEO * 0.6 },
  { ...fila('1', conTasas()), '1003-SUELDO': 400000, '1017-A_CTA_FUT_AUMEN': 80000,
    '3513-COMP_ANTIGUEDAD': 48000, '1011-PRESENTISMO': 109956 * 0.4,
    '4567-INCRE_ADO_ABR26_NO': 0, '4569-RECOM_ADO_ABR26_NO': 0,
    '4615-ANT_ADO_NOS_ADIC': 0, '4613-PRES_ADO_NOS_ADIC': 0,
    NETO: NETO_TEO * 0.4 },
], mapping);
assert('dos liquidaciones: la alícuota no se duplica',
  rTasasDoble.rows[0].tasas.jubilacion === 11);
assert('dos liquidaciones: los años de antigüedad tampoco se duplican',
  rTasasDoble.rows[0].aniosAntiguedad === 10);
assert('dos liquidaciones con alícuotas del archivo: el legajo cierra',
  Math.abs(rTasasDoble.rows[0].residuo) < 0.01);

// ── No remunerativos que no aportan nada ─────────────────────────────────────
//
// El anticipo de incentivo suma al neto entero: la liquidación no le cobra ni
// gremial ni obra social. Contándolo como un no remunerativo común, el control
// le cobraba el 2,5% y ese 2,5% quedaba como diferencia sin explicar — 109
// legajos de 05/2026 (Willy confirmó el criterio, 2026-08-20).

const anticipo = 44704.94;
const rSinAporte = runControlNetos(escalaRows, [fila('1', {
  '1684-ANTIC_INCENTIVO': anticipo,
  NETO: NETO_TEO + anticipo,
})], mapping);
assert('un no remunerativo sin aportes suma entero al neto y el legajo cierra',
  Math.abs(rSinAporte.rows[0].residuo) < 0.01);
assert('ese concepto aparece en el detalle con su código',
  rSinAporte.rows[0].detalle.some(d => d.code === '1684'));

// ── Fuera del convenio del acuerdo ───────────────────────────────────────────
//
// El acuerdo, sus adicionales y el descuento sindical son del convenio que
// firmó la paritaria. Al de fuera de convenio se lo sigue controlando, pero su
// recibo es sueldo + AFA menos sus propios aportes: sin no remunerativo, sin
// antigüedad ni presentismo y sin sindicato (Willy, 2026-08-20).

const netoFuera = 1200000 - 1200000 * TASA_AP;
const rFuera = runControlNetos(escalaRows, [fila('1', {
  CONVENIO: 'FUERA DE CONVENIO',
  ...conTasas({ '676-SINDICAT_PORC': 0, '623-PORC_FAECYS': 0 }),
  '3513-COMP_ANTIGUEDAD': 0,
  '1011-PRESENTISMO': 0,
  '4567-INCRE_ADO_ABR26_NO': 0, '4569-RECOM_ADO_ABR26_NO': 0,
  '4615-ANT_ADO_NOS_ADIC': 0, '4613-PRES_ADO_NOS_ADIC': 0,
  NETO: netoFuera,
})], mapping);
assert('fuera de convenio: se lo controla igual', rFuera.rows.length === 1);
assert('fuera de convenio: no se le calcula el acuerdo no remunerativo',
  rFuera.rows[0].noRemuTeo === 0);
assert('fuera de convenio: no se le calculan antigüedad ni presentismo',
  rFuera.rows[0].antiguedadTeo === 0 && rFuera.rows[0].presentismoTeo === 0);
assert('fuera de convenio: el recibo teórico es el sueldo menos sus aportes',
  Math.abs(rFuera.rows[0].netoTeorico - netoFuera) < 0.01);
assert('fuera de convenio: el legajo cierra', Math.abs(rFuera.rows[0].residuo) < 0.01);
assert('fuera de convenio: queda marcado como tal',
  rFuera.rows[0].aplicaAcuerdo === false && rFuera.rows[0].convenio === 'FUERA DE CONVENIO');

// Sin la columna del archivo, el descuento sindical del Paso 2 no se le aplica
// a nadie de fuera de convenio: el respaldo es 0, no el 2%.
const rFueraSinCols = runControlNetos(escalaRows, [fila('1', {
  CONVENIO: 'FUERA DE CONVENIO',
  '3513-COMP_ANTIGUEDAD': 0, '1011-PRESENTISMO': 0,
  '4567-INCRE_ADO_ABR26_NO': 0, '4569-RECOM_ADO_ABR26_NO': 0,
  '4615-ANT_ADO_NOS_ADIC': 0, '4613-PRES_ADO_NOS_ADIC': 0,
  NETO: netoFuera,
})], mapping);
assert('fuera de convenio sin columnas de porcentaje: tampoco paga sindicato',
  Math.abs(rFueraSinCols.rows[0].residuo) < 0.01);

// ── Puestos sin aportes (los directores) ─────────────────────────────────────
//
// El director no está en relación de dependencia: la liquidación no le retiene
// seguridad social, pero el Tabulado igual le declara las alícuotas 11 / 3 /
// 2,55 / 0,45 en las columnas de porcentaje. Sin la lista de puestos, el control
// le descontaba un 17% que nadie le descontó. El criterio es el PUESTO y no la
// obra social en cero: en 05/2026 hay empleados con la obra social en cero que
// aportan normal y cierran (Willy, 2026-08-20).

const netoDirector = 1200000;   // sueldo + AFA, sin una sola retención
const filaDirector = {
  CONVENIO: 'FUERA DE CONVENIO',
  PUESTO: 'Director',
  OBRA_SOCIAL: '0',
  // El archivo le declara el 11 / 3 / 2,55 / 0,45 igual que a todos, y es
  // justamente eso lo que la lista de puestos tiene que ignorar. Lo gremial va
  // en 0, como en el Tabulado real: el director no está en ningún sindicato.
  ...conTasas({ '676-SINDICAT_PORC': 0, '623-PORC_FAECYS': 0 }),
  '3513-COMP_ANTIGUEDAD': 0, '1011-PRESENTISMO': 0,
  '4567-INCRE_ADO_ABR26_NO': 0, '4569-RECOM_ADO_ABR26_NO': 0,
  '4615-ANT_ADO_NOS_ADIC': 0, '4613-PRES_ADO_NOS_ADIC': 0,
  '6005-TOT_JUB': 0,
  NETO: netoDirector,
};
const rDirector = runControlNetos(escalaRows, [fila('1', filaDirector)], mapping);
assert('director: no se le calcula seguridad social y el legajo cierra',
  Math.abs(rDirector.rows[0].residuo) < 0.01);
assert('director: queda marcado como sin aportes',
  rDirector.rows[0].sinAportes === true && rDirector.rows[0].puesto === 'Director');
assert('director: las cuatro alícuotas de seguridad social quedan en cero',
  rDirector.rows[0].tasas.jubilacion === 0 && rDirector.rows[0].tasas.ley19032 === 0
  && rDirector.rows[0].tasas.obraSocial === 0 && rDirector.rows[0].tasas.anssal === 0);

// El mismo empleado con el puesto fuera de la lista vuelve a aportar.
const rNoDirector = runControlNetos(escalaRows,
  [fila('1', { ...filaDirector, PUESTO: 'Encargado' })], mapping);
assert('un puesto que no está en la lista sí aporta',
  rNoDirector.rows[0].sinAportes === false
  && Math.abs(rNoDirector.rows[0].residuo) > 1);

// La obra social en cero NO alcanza para eximir de aportes: el empleado del
// convenio con la obra social en cero que aporta normal tiene que seguir
// cerrando. Es el legajo que la regla "obra social en cero = sin aportes"
// habría roto.
const rOs0Aporta = runControlNetos(escalaRows, [fila('1', {
  ...conTasas(), OBRA_SOCIAL: '0', NETO: NETO_TEO,
})], mapping);
assert('obra social en cero pero aporta normal: sigue cerrando',
  rOs0Aporta.rows[0].sinAportes === false
  && Math.abs(rOs0Aporta.rows[0].residuo) < 0.01);

// Sin puestos declarados, a nadie se le exime.
const rSinLista = runControlNetos(escalaRows, [fila('1', filaDirector)],
  { ...mapping, netosConfig: { ...CFG, puestosSinAportes: [] } });
assert('con la lista de puestos vacía, el director vuelve a aportar',
  rSinLista.rows[0].sinAportes === false);

// ── Jubilados que siguen trabajando (sospecha + tilde) ──────────────────────
//
// El Tabulado no trae ninguna columna que diga que un empleado está jubilado, y
// estimarlo por la edad que se deduce del CUIL sería numerología. Lo que el
// archivo SÍ deja ver es el perfil: le retuvieron jubilación y nada más, con las
// cuatro alícuotas declaradas. El control lo sospecha y lo informa; el efecto lo
// habilita el tilde del analista en el Paso 2. Sin tilde no se toca el cálculo:
// un control que se corrige solo con lo que la liquidación hizo deja de ser un
// control (Willy, 2026-08-20).

// Sólo jubilación retenida, las cuatro alícuotas declaradas.
const filaJubilado = {
  ...conTasas(),
  '6005-TOT_JUB': REMU_TEO * p(11),
  '6018-TOT_LEY19032': 0,
  '6030-OBRA_SOCIAL': 0,
  '6039-AP_ANSSAL': 0,
  NETO: REMU_TEO + NR_TEO
    - (REMU_TEO * p(11) + (REMU_TEO + NR_TEO) * TASA_GREM),
};

const rJubSinTilde = runControlNetos(escalaRows, [fila('1', filaJubilado)], mapping);
assert('perfil de jubilado: el control lo detecta',
  rJubSinTilde.rows[0].perfilJubilado === true);
assert('perfil de jubilado sin tildar: NO se le cambia el cálculo y sale con diferencia',
  rJubSinTilde.rows[0].jubilado === false
  && rJubSinTilde.rows[0].tasas.obraSocial === 2.55
  && Math.abs(rJubSinTilde.rows[0].residuo) > 1);

const rJubTildado = runControlNetos(escalaRows, [fila('1', filaJubilado)],
  { ...mapping, netosConfig: { ...CFG, jubilados: { tab: ['1'] } } });
assert('jubilado confirmado: aporta jubilación y nada más',
  rJubTildado.rows[0].tasas.jubilacion === 11
  && rJubTildado.rows[0].tasas.ley19032 === 0
  && rJubTildado.rows[0].tasas.obraSocial === 0
  && rJubTildado.rows[0].tasas.anssal === 0);
assert('jubilado confirmado: el legajo cierra',
  Math.abs(rJubTildado.rows[0].residuo) < 0.01);
assert('jubilado confirmado: queda marcado como confirmado, no sólo como sospecha',
  rJubTildado.rows[0].jubilado === true && rJubTildado.rows[0].perfilJubilado === true);

// El tilde de un casillero no vale para otro: las tres empresas numeran sus
// legajos por su cuenta, así que el mismo número puede ser otro empleado.
const rTildeOtroSlot = runControlNetos(escalaRows, [fila('1', filaJubilado)],
  { ...mapping, netosConfig: { ...CFG, jubilados: { tab2: ['1'] } } });
assert('el tilde de otra empresa no afecta a este legajo',
  rTildeOtroSlot.rows[0].jubilado === false);

// El tilde se compara con la clave de legajo del cliente: guardado como '007' y
// liquidado como '7' tiene que seguir siendo el mismo empleado (D-038).
const rTildeConCeros = runControlNetos(escalaRows, [fila('7', filaJubilado)],
  { ...mapping, netosConfig: { ...CFG, jubilados: { tab: ['007'] } } });
assert('el tilde matchea con la clave de legajo del cliente, no con el texto crudo',
  rTildeConCeros.rows[0].jubilado === true);

// Un legajo al que le retuvieron todo no tiene el perfil: no se le ofrece tilde.
assert('un legajo que aporta normal no tiene perfil de jubilado',
  rOk.rows[0].perfilJubilado === false);

// La lista que el Paso 2 ofrece para tildar sale de la MISMA función que usa el
// control: con la detección duplicada, el analista tilda una lista y el control
// mira otra.
const detectados = detectarPerfilJubilado(
  [fila('1', filaJubilado), fila('2', { NETO: NETO_TEO })],
  { legajoColumn: 'ID_EMPLEADO' });
assert('el Paso 2 recibe sólo los legajos con el perfil',
  detectados.length === 1 && detectados[0].legajo === '1');
assert('cada sospecha viaja con el nombre, para que el analista lo reconozca',
  detectados[0].nombre === 'Sanguinetti Javier');
assert('sin columna de legajo no se inventa una lista',
  detectarPerfilJubilado([fila('1', filaJubilado)], {}).length === 0);

// El del convenio sigue con su acuerdo, y el nombre del convenio se compara sin
// distinguir mayúsculas.
const rConvenioMayus = runControlNetos(escalaRows,
  [fila('1', { CONVENIO: 'COMERCIO', NETO: NETO_TEO })], mapping);
assert('el nombre del convenio se compara sin distinguir mayúsculas',
  rConvenioMayus.rows[0].aplicaAcuerdo === true
  && Math.abs(rConvenioMayus.rows[0].residuo) < 0.01);

// Sin la columna CONVENIO no se adivina: se avisa y se los trata a todos como
// del convenio, que es lo que el control hacía antes de conocer el dato.
assert('sin la columna CONVENIO se avisa',
  rOk.avisos.some(a => a.includes('CONVENIO')));
assert('sin la columna CONVENIO se aplica el acuerdo, como antes',
  rOk.rows[0].aplicaAcuerdo === true);

// Sin la obra social no se sabe a quién se le descuenta sobre lo no remunerativo: tampoco se adivina.
{
  const { OBRA_SOCIAL, ...sinObraSocial } = fila('1', { NETO: NETO_TEO });
  assert('sin la columna OBRA_SOCIAL se avisa', runControlNetos(escalaRows, [sinObraSocial], mapping).avisos.some(a => a.includes('OBRA_SOCIAL')));
  assert('con la columna vacía en todos, también', runControlNetos(escalaRows, [fila('1', { NETO: NETO_TEO, OBRA_SOCIAL: '' })], mapping).avisos.some(a => a.includes('OBRA_SOCIAL')));
  const sinNoRemu = Object.fromEntries(Object.entries(sinObraSocial).filter(([k]) => !/^4[56]/.test(k)));
  assert('sin nada no remunerativo no se avisa', !runControlNetos(escalaRows, [sinNoRemu], { ...mapping, netosConfig: { ...CFG, noRemuAcuerdo: 0 } }).avisos.some(a => a.includes('OBRA_SOCIAL')));
  assert('con la columna no se avisa', !rOk.avisos.some(a => a.includes('OBRA_SOCIAL')));
}

// Un Tabulado que sumó dos liquidaciones en una fila trae el 22 % de jubilación: se calcula con eso, y se dice.
{
  const cod = BASE_CFG.codigos;
  const alDoble = fila('1', { NETO: NETO_TEO, [`${cod.porcJubilacion[0]}-PORC_JUB`]: 2 * T.jubilacion, [`${cod.porcLey19032[0]}-PORC_LEY`]: 2 * T.ley19032 });
  const simple  = fila('2', { NETO: NETO_TEO, [`${cod.porcJubilacion[0]}-PORC_JUB`]: T.jubilacion, [`${cod.porcLey19032[0]}-PORC_LEY`]: T.ley19032 });
  const avisos = runControlNetos(escalaRows, [alDoble, simple], mapping).avisos.filter(a => /al doble/.test(a));
  assert('las alícuotas al doble se avisan con su legajo, y sólo ése', avisos.length === 1 && avisos[0].includes('el legajo 1.'));
}

// ── El tope de la base de aportes ────────────────────────────────────────────
//
// Con la base remunerativa por encima del tope, los cuatro aportes se calculan
// sobre el tope y no sobre el total; sindicato y FAECYS no topean. El excedente
// no aportó, así que el neto liquidado queda MÁS ALTO que el teórico sin tope.

const TOPE = 1300000;
const excedente = REMU_TEO - TOPE;
const netoConTope = NETO_TEO + excedente * TASA_AP;

const filaTopeada = fila('1', { NETO: netoConTope, '6005-TOT_JUB': TOPE * p(T.jubilacion) });
const rSinTope = runControlNetos(escalaRows, [filaTopeada], mapping);
assert('sin declarar el tope: el legajo da diferencia',
  Math.abs(rSinTope.rows[0].residuo) > 1);
assert('sin declarar el tope: se detecta del archivo y se avisa',
  rSinTope.avisos.some(a => a.includes('tope')));

const rConTope = runControlNetos(escalaRows, [filaTopeada],
  { ...mapping, netosConfig: { ...CFG, topeBaseImponible: TOPE } });
assert('con el tope declarado: el legajo cierra',
  Math.abs(rConTope.rows[0].residuo) < 0.01);
assert('con el tope declarado: se informa cuál se usó', rConTope.topeUsado === TOPE);

// ── Un legajo con DOS liquidaciones (mensual + baja) ─────────────────────────
//
// El Tabulado trae una fila por liquidación, no por empleado. Sin consolidar,
// la última liquidación pisa a la anterior y sale una diferencia falsa. Es el
// bug que ya se arregló cuatro veces por separado (D-042).

const rDoble = runControlNetos(escalaRows, [
  { ...fila('1'), '1003-SUELDO': 600000, '1017-A_CTA_FUT_AUMEN': 120000,
    '3513-COMP_ANTIGUEDAD': 72000, '1011-PRESENTISMO': 109956 * 0.6, NETO: NETO_TEO * 0.6 },
  { ...fila('1'), '1003-SUELDO': 400000, '1017-A_CTA_FUT_AUMEN': 80000,
    '3513-COMP_ANTIGUEDAD': 48000, '1011-PRESENTISMO': 109956 * 0.4,
    '4567-INCRE_ADO_ABR26_NO': 0, '4569-RECOM_ADO_ABR26_NO': 0,
    '4615-ANT_ADO_NOS_ADIC': 0, '4613-PRES_ADO_NOS_ADIC': 0,
    NETO: NETO_TEO * 0.4 },
], mapping);
assert('dos liquidaciones: se cuentan como UN legajo', rDoble.rows.length === 1);
assert('dos liquidaciones: la base se suma, no se pisa',
  Math.abs(rDoble.rows[0].base - 1200000) < 0.01);
assert('dos liquidaciones: el neto liquidado se suma',
  Math.abs(rDoble.rows[0].netoLiquidado - NETO_TEO) < 0.01);
assert('dos liquidaciones: el legajo cierra igual que con una sola',
  Math.abs(rDoble.rows[0].residuo) < 0.01);

// ── Descuentos que se devuelven al neto ──────────────────────────────────────
//
// Anticipo, ganancias, retención alimentaria, retención judicial, préstamo e
// impuesto adicional de obra social no hacen al neto acordado: se suman de
// vuelta. Los sindicales no (confirmado por Willy, 2026-08-19).

const rDevuelve = runControlNetos(escalaRows, [fila('1', {
  '8500-ANTICIPO': 300000,
  '5010-IMPUESTO': 50000,
  '8540-RET_JUDIC': 20000,
  NETO: NETO_TEO - 370000,
})], mapping);
assert('anticipo, ganancias y retención judicial vuelven al neto',
  Math.abs(rDevuelve.rows[0].residuo) < 0.01);
assert('el importe devuelto se informa', Math.abs(rDevuelve.rows[0].devuelto - 370000) < 0.01);

// El anticipo se paga en una liquidación aparte y se descuenta en la mensual. Con el
// Tabulado que trae las dos filas, el NETO sumado ya lo incluye: devolver el 8500 sin
// restar el 3024 lo contaba dos veces y todo el que pidió un anticipo salía con diferencia.
const mensualConAnticipo = fila('1', { '8500-ANTICIPO': 300000, '3024-ACRED_ANTIC': null, NETO: NETO_TEO - 300000 });
const pagoDelAnticipo = { ID_EMPLEADO: '1', 'APELLIDO Y NOMBRE': 'Sanguinetti Javier', CATEGORIA: 'Vendedor B',
  OBRA_SOCIAL: '3009', '3024-ACRED_ANTIC': 300000, NETO: 300000 };
const cierraCon = (filas) => Math.abs(runControlNetos(escalaRows, filas, mapping).rows[0].residuo) < 0.01;
assert('el anticipo cierra igual con la fila del pago y sin ella',
  cierraCon([mensualConAnticipo]) && cierraCon([mensualConAnticipo, pagoDelAnticipo]));
const rPago = runControlNetos(escalaRows, [mensualConAnticipo, pagoDelAnticipo], mapping).rows[0];
assert('el ajuste muestra el pago y el descuento del anticipo, y suman el total',
  rPago.devueltoDetalle.map(d => `${d.code}:${d.importe}`).join(' ') === '8500:300000 3024:-300000'
  && Math.abs(rPago.devuelto) < 0.01);
// Lo pagado y lo descontado tienen que coincidir: es una diferencia (Willy, 2026-12-24).
const conAnticipo = (pagado, descontado, extra = 0) => {
  const r = runControlNetos(escalaRows, [
    fila('1', { '8500-ANTICIPO': descontado, '3024-ACRED_ANTIC': null, NETO: NETO_TEO - descontado + extra }),
    { ...pagoDelAnticipo, '3024-ACRED_ANTIC': pagado, NETO: pagado },
  ], mapping);
  return { r, fila: r.rows[0], detalle: r.rows[0].devueltoDetalle.map(d => `${d.code}:${d.importe}`).join(' ') };
};
const faltaDescontar = conAnticipo(350000, 300000), descontoDeMas = conAnticipo(300000, 350000), sinDescontar = conAnticipo(300000, 0);
assert('anticipo pagado por 350.000 y descontado por 300.000: 50.000 de diferencia',
  Math.abs(faltaDescontar.fila.residuo - 50000) < 0.01 && faltaDescontar.detalle === '8500:300000 3024:-300000');
assert('el ajuste dice que del pago se tomó una parte',
  faltaDescontar.fila.devueltoDetalle.map(d => d.label).join(' | ') === 'ANTICIPO | Anticipo pagado en el mes (de un total de 350.000,00)');
assert('descontado de más: la diferencia sale en negativo',
  Math.abs(descontoDeMas.fila.residuo + 50000) < 0.01 && descontoDeMas.detalle === '8500:300000 3024:-300000');
assert('pagado y nunca descontado: la diferencia es el anticipo entero',
  Math.abs(sinDescontar.fila.residuo - 300000) < 0.01 && sinDescontar.detalle === '');
assert('el legajo lleva la marca del anticipo, y el que coincide no',
  [faltaDescontar, descontoDeMas, sinDescontar].every(x => x.fila.marcas.some(m => /^Anticipo pagado y descontado/.test(m.label)))
  && !rPago.marcas.some(m => /^Anticipo/.test(m.label)) && rPago.anticipoDistinto === undefined);
const compensado = conAnticipo(100000, 80000, -20000), conOtraCausa = conAnticipo(100000, 80000, 50000);
assert('si otra diferencia lo compensa, el neto cierra pero se avisa con el legajo',
  Math.abs(compensado.fila.residuo) < 0.01 && compensado.r.avisos.some(a => /anticipo pagado no coincide/.test(a) && a.includes('el legajo 1 ')));
assert('cuando no hay nada tapado, no hay aviso',
  !faltaDescontar.r.avisos.some(a => /anticipo/.test(a)));
assert('si además hay otra diferencia, no se le atribuye al anticipo y se dice cuánto queda',
  Math.abs(conOtraCausa.fila.residuo - 70000) < 0.01 && Math.abs(conOtraCausa.fila.anticipoDistinto.resto - 50000) < 0.01
  && faltaDescontar.fila.anticipoDistinto.resto === 0
  && motivosNoCoinciden('control_netos', conOtraCausa.r, summarizeControlNetos(conOtraCausa.r)) === null);
const anulado = conAnticipo(-100000, 0).fila;
assert('con un pago negativo el detalle sigue sumando lo devuelto',
  Math.abs(anulado.residuo + 100000) < 0.01
  && Math.abs(anulado.devueltoDetalle.reduce((s, d) => s + d.importe, 0) - anulado.devuelto) < 0.01);
assert('cuenta como diferencia en el resumen y sus motivos coinciden',
  summarizeControlNetos(faltaDescontar.r).unitsWithDiff === 1
  && motivosNoCoinciden('control_netos', faltaDescontar.r, summarizeControlNetos(faltaDescontar.r)) === null);
assert('un importe pagado de más sigue saliendo aunque haya anticipo',
  Math.abs(runControlNetos(escalaRows, [{ ...mensualConAnticipo, NETO: NETO_TEO - 250000 }, pagoDelAnticipo], mapping)
    .rows[0].residuo - 50000) < 0.01);

// ── Conceptos del mes que explican la diferencia ─────────────────────────────
//
// Un plus feriado remunerativo sube el neto en lo que queda después de aportes.
// El control tiene que reconocerlo sin que nadie lo declare en una lista de
// "conceptos perdonados": alcanza con que esté liquidado.

const feriado = 20000;
const presentismoDelFeriado = feriado * PRES;
const rFeriado = runControlNetos(escalaRows, [fila('1', {
  '4096-DTO_FERIADO': feriado,
  '1011-PRESENTISMO': 109956 + presentismoDelFeriado,
  NETO: NETO_TEO + (feriado + presentismoDelFeriado) * (1 - TASA_AP - TASA_GREM),
})], mapping);
assert('un feriado del mes queda explicado, no marcado',
  Math.abs(rFeriado.rows[0].residuo) < 0.01);
assert('el feriado aparece en el detalle con su código',
  rFeriado.rows[0].detalle.some(d => d.code === '4096' && Math.abs(d.importe - feriado) < 0.01));

// ── Básico fuera de la escala del convenio ───────────────────────────────────

const rEscala = runControlNetos(escalaRows, [fila('1', {
  '1003-SUELDO': 999999, NETO: NETO_TEO,
})], mapping);
assert('un básico que no está en ninguna columna de la escala se marca',
  rEscala.rows[0].escalaOk === false);
assert('el básico fuera de escala baja el status a warning',
  summarizeControlNetos(rEscala).status === 'warning');


// ── La cascada del residuo (lo que muestran las dos vistas del Detalle) ──────
//
// El control no sólo dice CUÁNTO explican los conceptos del mes: dice de dónde
// sale cada peso. La invariante que hace legible la pantalla es que la suma de
// los efectos sea, al centavo, `explicado` — si el desglose no suma lo mismo
// que el número que usa el cruce, el analista descarta la pantalla entera.

const feriado2 = 30000;
const presDelFeriado2 = feriado2 * PRES;
const anticipoIncentivo = 44704.94;
const rCascada = runControlNetos(escalaRows, [fila('1', {
  '4096-DTO_FERIADO': feriado2,
  '1011-PRESENTISMO': 109956 + presDelFeriado2,
  '1684-ANTIC_INCENTIVO': anticipoIncentivo,
  '3553-VACACIONES': 500000,
  '4743-DESC_VACACIONES': -420000,
  NETO: NETO_TEO,
})], mapping);
const casc = rCascada.rows[0];

assert('la suma de los efectos de la cascada es, al centavo, "explicado"',
  Math.abs(casc.cascada.reduce((a, x) => a + x.efecto, 0) - casc.explicado) < 0.01);
assert('el neto esperado es el teórico más lo que explicó el mes',
  Math.abs(casc.netoEsperado - (casc.netoTeorico + casc.explicado)) < 0.01);
assert('cada renglón de la cascada trae importe, alícuota y efecto',
  casc.cascada.length > 0 && casc.cascada.every(x =>
    typeof x.label === 'string' && Number.isFinite(x.importe)
    && Number.isFinite(x.tasa) && Number.isFinite(x.efecto)));
assert('un concepto remunerativo del mes entra neto de aportes',
  casc.cascada.some(x => x.code === '4096'
    && Math.abs(x.efecto - feriado2 * (1 - TASA_AP - TASA_GREM)) < 0.01));
assert('el no remunerativo sin aportes entra entero, con alícuota cero',
  casc.cascada.some(x => x.code === '1684' && x.tasa === 0
    && Math.abs(x.efecto - anticipoIncentivo) < 0.01));
assert('el presentismo que el mes movió sale como su propio renglón',
  casc.cascada.some(x => /Presentismo/i.test(x.label)));

// Las marcas: lo que hay que saber del legajo antes de mirar los números.
assert('las marcas dicen cuántos conceptos del mes tiene',
  casc.marcas.some(m => /conceptos del mes/.test(m.label)));
assert('un legajo sin conceptos del mes lo dice, en vez de no decir nada',
  rOk.rows[0].marcas.some(m => m.label === 'Sin conceptos del mes'));
assert('cada marca trae su tono, que es el que la pinta',
  casc.marcas.every(m => typeof m.label === 'string' && typeof m.tone === 'string'));
assert('el legajo sin mes anterior cargado lo dice como marca',
  rOk.rows[0].marcas.some(m => m.label === 'Sin mes anterior cargado'));

// Los descuentos que se devuelven al neto, uno por uno: el analista tiene que
// poder ver que el anticipo que le falta al neto es el que él cargó.
assert('los descuentos devueltos al neto se informan con su código',
  rDevuelve.rows[0].devueltoDetalle.some(d => d.code === '8500'
    && Math.abs(d.importe - 300000) < 0.01));

// ── Columnas de unidades que no son importes ─────────────────────────────────
//
// El Tabulado trae, para varios conceptos, una columna con la CANTIDAD
// (`1064-UN_ADIC_MES`) y otra con el importe (`1062-ADIC_ART30`). La cantidad
// estaba en la lista de importes y se sumaba como pesos: "2,00" de haberes en
// 263 legajos de 05/2026. Es la clase de número mal pero coherente que no
// detecta nadie, así que además de no sumarse, se avisa.

const rUnidades = runControlNetos(escalaRows, [fila('1', {
  '1064-UN_ADIC_MES': 3,
  NETO: NETO_TEO,
})], mapping);
assert('una columna de unidades no se suma como si fueran pesos',
  Math.abs(rUnidades.rows[0].residuo) < 0.01);
assert('y no aparece como concepto del mes en la cascada',
  !rUnidades.rows[0].cascada.some(x => x.code === '1064'));

const rUnidadesDeclarada = runControlNetos(escalaRows, [fila('1', {
  '1064-UN_ADIC_MES': 3, NETO: NETO_TEO,
})], { ...mapping, netosConfig: { ...CFG, codigos: { ...DEFAULT_NETOS_CONFIG().codigos,
  remuOtros: ['1064'] } } });
assert('si alguien declara un código de unidades como importe, el control avisa',
  rUnidadesDeclarada.avisos.some(a => a.includes('unidades')));

// ── El contrato de la planilla "Totales por rubro" ───────────────────────────
//
// Las bandas del encabezado se declaran con `colspan`, así que si alguien
// agrega una columna y se olvida de la banda, el encabezado sale corrido sobre
// los datos y no hay forma de notarlo mirando el código.

assert('las bandas cubren exactamente las columnas de la planilla',
  BANDAS.reduce((a, b) => a + b.cols, 0) === RUBROS.length);
assert('toda columna de la planilla existe de verdad en la fila del control',
  RUBROS.every(c => Object.prototype.hasOwnProperty.call(rOk.rows[0], c.key)));
assert('las dos primeras columnas son las que se congelan: legajo y empleado',
  RUBROS[0].key === 'legajo' && RUBROS[1].key === 'nombre'
  && !RUBROS[0].num && !RUBROS[1].num);
assert('todo rubro de importe dice su base de cálculo abajo del título',
  RUBROS.filter(c => c.num && !c.dif).every(c => typeof c.sub === 'string' && c.sub.length > 0));

// ── Ramas de error ───────────────────────────────────────────────────────────

const rSinNr = runControlNetos(escalaRows, [fila('1')], { tab: { empleadoColumn: 'ID_EMPLEADO' } });
assert('sin el acuerdo no remunerativo del mes: corta con un error, no asume cero',
  !!rSinNr.error && rSinNr.error.includes('no remunerativo'));
assert('ese error llega a la tarjeta como status error',
  summarizeControlNetos(rSinNr).status === 'error');

assert('sale "Sin controlar", no en rojo: no hay ninguna diferencia, falta un dato',
  semaforoTierOf(summarizeControlNetos(rSinNr)) === 'unchecked');
{
  const host = { innerHTML: '' };
  renderControlNetosResults(rSinNr, host);
  assert('y la pantalla lo dice en amarillo', host.innerHTML.includes('alert--warning') && host.innerHTML.includes('no remunerativo'));
}

const rSinTab = runControlNetos(escalaRows, [], mapping);
assert('sin Tabulado: corta con un error', !!rSinTab.error);

const rSinLegajo = runControlNetos(escalaRows, [fila('1')], { netosConfig: CFG, tab: {} });
assert('sin columna de legajo: corta con un error', !!rSinLegajo.error);

// ── Avisos que no pueden faltar ──────────────────────────────────────────────

assert('avisa cuántas empresas del grupo se controlaron',
  rOk.avisos.some(a => a.includes('Se controló 1 empresa de las 3')));
assert('avisa si no llegó la escala',
  runControlNetos([], [fila('1', { NETO: NETO_TEO })], mapping)
    .avisos.some(a => a.includes('escala salarial')));

// ── El Tabulado del mes anterior (opcional, por ahora informativo) ───────────
//
// Cuando se sube, se calcula el MISMO recibo teórico sobre el mes pasado y se
// informa cuánto se movió el neto de acuerdo. Todavía no marca diferencia ni
// pinta el semáforo: falta definir cuánto movimiento es normal (cumplir un año
// de antigüedad lo mueve de forma legítima).

const rSinPrev = runControlNetos(escalaRows, [fila('1', { NETO: NETO_TEO })], mapping);
assert('sin el mes anterior: la variación es null, no cero',
  rSinPrev.rows[0].variacionMes === null && rSinPrev.rows[0].netoTeoricoPrev === null);
assert('sin el mes anterior: se avisa que no se comparó',
  rSinPrev.avisos.some(a => a.includes('mes anterior')));

// El mes pasado el mismo legajo tenía un año menos de antigüedad.
const prevRows = [fila('1', { '1050-ANIOS_ANTI': 9, NETO: NETO_TEO })];
const rConPrev = runControlNetos(escalaRows, [fila('1', { NETO: NETO_TEO })],
  { ...mapping, tab_prevRows: prevRows });
assert('con el mes anterior: se informa que lo tiene', rConPrev.tienePrev === true);
assert('con el mes anterior: la variación se calcula y no es cero',
  rConPrev.rows[0].variacionMes !== null && rConPrev.rows[0].variacionMes > 0);
assert('con el mes anterior: el neto teórico del mes pasado queda a la vista',
  rConPrev.rows[0].netoTeoricoPrev !== null
  && rConPrev.rows[0].netoTeoricoPrev < rConPrev.rows[0].netoTeorico);
{
  const deJunio = runControlNetos(escalaRows, [fila('1', { NETO: NETO_TEO })], { ...mapping, tab_prevRows: prevRows, tab_prevMeta: { period: '2026-06' } });
  assert('con el mes anterior: los títulos dicen qué mes es (D-226)', exportHeaders(deJunio).slice(-2).join('|') === 'Neto teórico, Junio 2026|Movió contra Junio 2026'
    && htmlDelResumen(renderControlNetosResults, deJunio).includes('Neto movido contra Junio 2026'));
  assert('…y si el Tabulado no lo dice, no se inventa', exportHeaders(rConPrev).slice(-1)[0] === 'Movió contra el mes anterior');
}
assert('con el mes anterior: la variación NO cuenta como diferencia todavía',
  summarizeControlNetos(rConPrev).unitsWithDiff === 0
  && summarizeControlNetos(rConPrev).status === 'success');

// Un alta del mes no estaba el mes pasado: no hay con qué comparar, y eso es
// `null`, nunca cero.
const rAlta = runControlNetos(escalaRows, [fila('2', { NETO: NETO_TEO })],
  { ...mapping, tab_prevRows: prevRows });
assert('un legajo que no estaba el mes pasado: variación null, no cero',
  rAlta.rows[0].variacionMes === null);

// ── Legajo presente de un solo lado ──────────────────────────────────────────
//
// Un legajo del Tabulado cuya categoría no está en la escala se controla igual:
// el neto no depende de la escala, sólo la verificación del básico.

const rSinCat = runControlNetos(escalaRows, [fila('2', {
  CATEGORIA: 'Maestranza A', NETO: NETO_TEO,
})], mapping);
assert('categoría ausente de la escala: el neto se controla igual',
  Math.abs(rSinCat.rows[0].residuo) < 0.01);
assert('categoría ausente de la escala: no se marca como fuera de escala',
  rSinCat.rows[0].escalaOk === null);

// ── El nombre del empleado se lee del propio Tabulado ────────────────────────
//
// Willy: en el detalle del run no aparecía el nombre. La columna la trae el
// Tabulado (APELLIDO Y NOMBRE, o su typo APPELIDO en Finadiet/POF) y ya la
// mapea el Paso 1 — el control sólo tenía que usarla.

assert('el nombre sale de la columna que el analista mapeó',
  rOk.rows[0].nombre === 'Sanguinetti Javier');

const rSinMapeoNombre = runControlNetos(escalaRows, [fila('1', { NETO: NETO_TEO })],
  { tab: { empleadoColumn: 'ID_EMPLEADO' }, netosConfig: CFG });
assert('sin columna de nombre mapeada: vacío, no undefined ni un error',
  rSinMapeoNombre.rows[0].nombre === '');

// ── El nombre de la empresa lo pone el analista ──────────────────────────────
//
// Willy: "la empresa está tomando cualquier valor" — porque el Tabulado no
// trae una columna que diga de qué razón social es. Sin nombre cargado, cae a
// "Empresa 1" y no a un rótulo que no identifica a nadie ("Tabulado 1").

const rSinNombreEmpresa = runControlNetos(escalaRows, [fila('1', { NETO: NETO_TEO })], mapping);
assert('sin nombre de empresa cargado: cae a "Empresa 1", no a "Tabulado 1"',
  rSinNombreEmpresa.rows[0].empresa === 'Empresa 1');

const rConNombreEmpresa = runControlNetos(escalaRows, [fila('1', { NETO: NETO_TEO })],
  { ...mapping, netosConfig: { ...CFG, empresaLabels: { tab: 'IFSA' } } });
assert('con el nombre cargado: se usa tal cual',
  rConNombreEmpresa.rows[0].empresa === 'IFSA');

// ── La tolerancia del analista, no un margen fijo de $0,01 ───────────────────
//
// Willy pidió tres categorías: exacto al centavo, dentro del margen, y
// diferencia mayor. La pantalla las arma con `categoriaDe()`, que no se
// exporta — se prueba acá mirando cómo cae un residuo de prueba en las tres
// franjas, con la misma regla que usa `tableHtml()`.

function categoriaDe(residuo, tol) {
  if (residuo === null) return null;
  const abs = Math.abs(residuo);
  if (abs <= 0.01) return 'exacto';
  if (abs <= tol) return 'margen';
  return 'diferencia';
}
assert('residuo 0,00 con tolerancia 100: exacto', categoriaDe(0, 100) === 'exacto');
assert('residuo 0,79 con tolerancia 100: dentro del margen', categoriaDe(0.79, 100) === 'margen');
assert('residuo 150 con tolerancia 100: diferencia mayor', categoriaDe(150, 100) === 'diferencia');
assert('sin neto para comparar: ninguna de las tres', categoriaDe(null, 100) === null);

// ── Verde sólo si se miró todo ───────────────────────────────────────────────
//
// El titular, los contadores y el color salen del mismo balance: lo que no se
// pudo controlar nunca se lee como "los netos cierran".

const conColumna = (row, de, a) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k === de ? a : k, v]));
const okFila = (legajo, extra = {}) => fila(legajo, { NETO: NETO_TEO, ...extra });
const color = (r) => semaforoTierOf(summarizeControlNetos(r));
const titular = (r) => summarizeControlNetos(r).headline;

assert('todo comparado y todo cierra: verde',
  color(rOk) === 'ok' && titular(rOk) === 'El neto cierra contra el recibo teórico.');

// La columna del neto con otro nombre: no hay contra qué comparar.
const rSinColNeto = runControlNetos(escalaRows, [conColumna(okFila('1'), 'NETO', 'NETO A COBRAR')], mapping);
assert('sin la columna del neto sale "Sin controlar" y el titular dice por qué',
  color(rSinColNeto) === 'unchecked' && /no encontré la columna del neto/.test(titular(rSinColNeto)));
{
  // La pantalla cortaba en "Sin datos." y el motivo se perdía.
  const nodo = () => ({ innerHTML: '', hijos: [], appendChild(h) { this.hijos.push(h); return h; } });
  const antes = globalThis.document;
  globalThis.document = { ...antes, createElement: nodo };
  const cont = nodo();
  renderControlNetosResults(rSinColNeto, cont);
  globalThis.document = antes;
  const html = cont.hijos.map(h => h.innerHTML).join(' ');
  assert('…y la pantalla muestra el motivo, no "Sin datos."',
    /No se pudo controlar ningún neto/.test(html) && /no encontré la columna del neto/.test(html));
}

// Cada empresa con SU columna de legajo, la que el analista confirmó en ese archivo.
const conEmpresa2 = (rows2, legajoCol2, extra = {}) => runControlNetos(escalaRows, [okFila('1')],
  { ...mapping, tab2Rows: rows2, tab2: { empleadoColumn: legajoCol2 }, ...extra });
const rEmp2 = conEmpresa2([conColumna(okFila('2', { NETO: NETO_TEO - 500000 }), 'ID_EMPLEADO', 'LEGAJO')], 'LEGAJO');
assert('la segunda empresa se controla aunque llame distinto a la columna de legajo',
  rEmp2.rows.length === 2 && summarizeControlNetos(rEmp2).unitsWithDiff === 1);

const rEmp2SinNeto = conEmpresa2([conColumna(okFila('2'), 'NETO', 'NETO A COBRAR')], 'ID_EMPLEADO');
assert('una empresa que no se pudo controlar: amarillo, y el titular la nombra',
  color(rEmp2SinNeto) === 'warn' && /no se controló Empresa 2/.test(titular(rEmp2SinNeto)));
assert('…y no figura como controlada',
  rEmp2SinNeto.empresas.join() === 'Empresa 1'
  && rEmp2SinNeto.avisos.some(a => a.includes('Se controló 1 empresa de las 3')));
const rEmp2SinLegajo = conEmpresa2([conColumna(okFila('2'), 'ID_EMPLEADO', 'NRO')], 'LEGAJO');
assert('una empresa sin ningún legajo leído también avisa, en vez de pasar en silencio',
  color(rEmp2SinLegajo) === 'warn' && rEmp2SinLegajo.avisos.some(a => /Empresa 2: no encontré ningún legajo/.test(a)));

// Un legajo sin neto no es uno que cerró.
const rUnoSinNeto = runControlNetos(escalaRows, [okFila('1'), okFila('2', { NETO: null })], mapping);
const sUnoSinNeto = summarizeControlNetos(rUnoSinNeto);
assert('un legajo de dos sin neto: amarillo y 1 comparado, no "los 2 netos cierran"',
  color(rUnoSinNeto) === 'warn' && sUnoSinNeto.unitsTotal === 1 && sUnoSinNeto.unitsUncompared === 1
  && /1 legajo sin neto para comparar/.test(sUnoSinNeto.headline));
assert('ninguno con neto: "Sin controlar"',
  color(runControlNetos(escalaRows, [okFila('1', { NETO: null })], mapping)) === 'unchecked');

// ── El básico fuera de escala llega al color ─────────────────────────────────
//
// Una paritaria sin aplicar se compensa con el a cuenta de futuros aumentos: el
// neto cierra igual, así que el básico es lo único que la delata.

const rParitaria = runControlNetos(escalaRows,
  [okFila('1', { '1003-SUELDO': 900000, '1017-A_CTA_FUT_AUMEN': 300000 })], mapping);
assert('neto que cierra con el básico fuera de escala: amarillo, y el titular lo dice',
  Math.abs(rParitaria.rows[0].residuo) < 0.01 && color(rParitaria) === 'warn'
  && /1 legajo con el básico fuera de la escala/.test(titular(rParitaria)));

// La categoría que no está en la escala no se verificó: no es "todos coinciden".
assert('categoría que no está en la escala: amarillo, y el titular dice cuántos quedaron sin verificar',
  color(rSinCat) === 'warn' && /1 legajo con el básico sin verificar \(su categoría no está en la escala\)/.test(titular(rSinCat)));
assert('…y la ficha lleva la marca', rSinCat.rows[0].marcas.some(m => m.label === 'Básico sin verificar'));
const rSinEscala = runControlNetos([], [okFila('1')], mapping);
assert('sin la escala: amarillo, y el motivo es que no llegó',
  color(rSinEscala) === 'warn' && /no llegó la escala/.test(titular(rSinEscala)));
const rFueraSinCat = runControlNetos(escalaRows, [fila('1', {
  CONVENIO: 'FUERA DE CONVENIO', CATEGORIA: 'Gerencia',
  '3513-COMP_ANTIGUEDAD': 0, '1011-PRESENTISMO': 0,
  '4567-INCRE_ADO_ABR26_NO': 0, '4569-RECOM_ADO_ABR26_NO': 0,
  '4615-ANT_ADO_NOS_ADIC': 0, '4613-PRES_ADO_NOS_ADIC': 0, NETO: netoFuera,
})], mapping);
assert('al de fuera de convenio no se le pide estar en la escala: verde', color(rFueraSinCat) === 'ok');

// Un básico proporcional (licencia, alta o baja a mitad de mes) pasa todos los meses: se informa y no cambia el
// color. Sólo media categoría o más afuera es señal de que la paritaria no se aplicó.
const fueraDe = (legajo, extra = {}) => okFila(legajo, { '1003-SUELDO': 900000, '1017-A_CTA_FUT_AUMEN': 300000, ...extra });
const nomina = (n) => Array.from({ length: n }, (_, i) => okFila(String(i + 1)));
const pantalla = (results) => htmlDelResumen(renderControlNetosResults, results);
{
  const r = runControlNetos(escalaRows, [...nomina(20), fueraDe('99')], mapping);
  const s = summarizeControlNetos(r);
  assert('un solo básico proporcional entre 21: verde', semaforoTierOf(s) === 'ok' && s.status === 'success' && !s.semaforoFloor);
  assert('…el titular lo menciona y dice qué suele ser',
    /Los 21 netos cierran.*1 legajo con el básico fuera de la escala: suele ser un sueldo proporcional por licencia, alta o baja/.test(s.headline));
  assert('…y el legajo lleva la marca', r.rows[20].marcas.some(m => m.label === 'Básico fuera de escala'));
  const html = pantalla(r);
  assert('…la pantalla no pide mirar la categoría ni dice que no hay nada que revisar',
    /Casos sueltos con el básico distinto al de la escala/.test(html) && /Legajo 99/.test(html)
    && !/No hay nada que revisar/.test(html) && !/fijate si se aplicó la paritaria/.test(html));
}
{
  // Otra categoría entera sin la paritaria, tapada por una nómina grande que está bien.
  const cajero = { codCategoria: 2, categoria: 'Cajero A', categoriaKey: categoriaKey('Cajero A'), basicos: { 'Basico mayo': 1000000 } };
  const correrCajeros = (fuera, bien) => runControlNetos([...escalaRows, cajero], [...nomina(20),
    ...Array.from({ length: fuera }, (_, i) => fueraDe(String(100 + i), { CATEGORIA: 'Cajero A' })),
    ...Array.from({ length: bien }, (_, i) => okFila(String(200 + i), { CATEGORIA: 'CAJERO A' }))], mapping);
  const mitad = correrCajeros(2, 2);
  const s = summarizeControlNetos(mitad);
  assert('la mitad de una categoría fuera de escala: amarillo, y el titular nombra la categoría y nada más',
    semaforoTierOf(s) === 'warn' && /en Cajero A \(2 de 4\)/.test(s.headline) && !/Vendedor B/.test(s.headline));
  assert('…y la pantalla dice lo mismo', /en la mitad o más de la categoría/.test(pantalla(mitad)));
  assert('menos de la mitad: verde', color(correrCajeros(2, 3)) === 'ok');
}
{
  const cero = Object.fromEntries(Object.keys(fila('1')).filter(k => /^\d+-/.test(k)).map(k => [k, 0]));
  const r = runControlNetos(escalaRows, [okFila('1'), fila('2', { ...cero, NETO: 0 })], mapping);
  assert('el que no liquidó nada (sueldo 0 y neto 0) no cuenta como básico fuera de escala',
    color(r) === 'ok' && !/fuera de la escala/.test(titular(r)));
  // Fuera de convenio con una categoría que sí está en la escala: esa escala no es la suya.
  const conv = runControlNetos(escalaRows, [okFila('1', { CONVENIO: 'Comercio' }), fila('2', {
    CONVENIO: 'FUERA DE CONVENIO', '1003-SUELDO': 900000, '1017-A_CTA_FUT_AUMEN': 300000,
    '3513-COMP_ANTIGUEDAD': 0, '1011-PRESENTISMO': 0,
    '4567-INCRE_ADO_ABR26_NO': 0, '4569-RECOM_ADO_ABR26_NO': 0,
    '4615-ANT_ADO_NOS_ADIC': 0, '4613-PRES_ADO_NOS_ADIC': 0, NETO: netoFuera,
  })], mapping);
  assert('al de fuera de convenio no se le pide el básico de la escala: verde, sin aviso ni marca',
    conv.rows[1].escalaOk === false && color(conv) === 'ok' && !/fuera de la escala/.test(titular(conv))
    && !conv.rows[1].marcas.some(m => m.label === 'Básico fuera de escala'));
}

// Una corrida guardada antes de que se anotara si llegó la escala trae las filas y no ese dato.
const comoVieja = (r) => { const { escalaCargada, empresasSinControlar, ...vieja } = r; return vieja; };
assert('una corrida vieja con todo verificado no recibe un aviso inventado',
  color(comoVieja(rOk)) === 'ok' && titular(comoVieja(rOk)) === titular(rOk));
assert('una corrida vieja sin la escala: el motivo es que no llegó, no que falte la categoría',
  /sin verificar \(no llegó la escala\)/.test(titular(comoVieja(rSinEscala))));
const rUnaSinCat = runControlNetos(escalaRows, [okFila('1'), okFila('2', { CATEGORIA: 'Aprendiz' })], mapping);
assert('una corrida vieja con la escala y una categoría que falta: el motivo es la categoría',
  /sin verificar \(su categoría no está en la escala\)/.test(titular(comoVieja(rUnaSinCat))));

// ── El mes anterior es de la primera empresa ─────────────────────────────────

const rPrevDos = conEmpresa2([okFila('1')], 'ID_EMPLEADO', { tab_prevRows: prevRows });
assert('el mismo número de legajo en otra empresa es otra persona: no se compara contra ese mes anterior',
  rPrevDos.rows[0].variacionMes !== null && rPrevDos.rows[1].variacionMes === null);
assert('…y se avisa', rPrevDos.avisos.some(a => /mes anterior se comparó sólo contra Empresa 1/.test(a)));

// ── La ficha como recibo (D-161) ─────────────────────────────────────────────
{
  const suma = (r, lado) => reciboDelLegajo(r, BASE_CFG).lineas.filter(l => !l.sub).reduce((s, l) => s + (l[lado] ?? 0), 0);
  const todas = [rOk, rDif, rAfiliado, rAmecys, rCec, rSinOs, rSinAporte, rFuera, rDirector, rJubSinTilde, rJubTildado].flatMap(x => x.rows).filter(r => r.netoAjustado !== null);
  assert('recibo: los renglones suman el neto teórico de un lado y el liquidado del otro',
    todas.length >= 11 && todas.every(r => Math.abs(suma(r, 'teo') - r.netoTeorico) < 0.01 && Math.abs(suma(r, 'liq') - r.netoAjustado) < 0.01));

  const noPagado = runControlNetos(escalaRows, [fila('1', { '1684-ANTIC_INCENTIVO': anticipo, NETO: Math.round(NETO_TEO * 100) / 100 })], mapping).rows[0];
  assert('recibo: marca el renglón que es, al centavo, lo que quedó sin explicar', reciboDelLegajo(noPagado, BASE_CFG).explica?.nota === '1684', noPagado.residuo);
  const con = (extra, neto) => reciboDelLegajo(runControlNetos(escalaRows, [fila('1', { '1684-ANTIC_INCENTIVO': 50000, ...extra, NETO: Math.round(neto * 100) / 100 })], mapping).rows[0], BASE_CFG);
  const extra = { '4096-PREMIO': 50000 }, delPremio = 50000 * (1 - TASA_AP - TASA_GREM);
  const base = NETO_TEO + 50000 + delPremio, causaDe = (x) => `${x.explica?.nota}: ${x.causa}`;
  if (runControlNetos(escalaRows, [fila('1', extra)], mapping).rows[0].detalle.some(d => d.code === '4096')) {
    assert('recibo: con aportes mide el efecto en el neto, y dice por qué camino da',
      causaDe(con(extra, base + delPremio)) === '4096: entró al neto dos veces' && causaDe(con(extra, base - delPremio)) === '4096: no entró al neto'
      && causaDe(con(extra, base + 50000 - delPremio)) === '4096: no se le hicieron los aportes', [causaDe(con(extra, base + delPremio)), causaDe(con(extra, base - delPremio))]);
    assert('recibo: el importe bruto de un concepto con aportes no explica nada', con({ ...extra, '1684-ANTIC_INCENTIVO': 0 }, NETO_TEO + delPremio - 50000).explica === null);
  } else assert('el 4096 es un concepto del mes en la configuración de fábrica', false);
  assert('recibo: si ninguno lo es, no marca nada', reciboDelLegajo(rDif.rows[0], BASE_CFG).explica === null);
  assert('recibo: si cierra, no marca nada', reciboDelLegajo(rOk.rows[0], BASE_CFG).explica === null);
  const vieja = { ...rOk.rows[0] };
  for (const k of ['detalle', 'antiguedadLiq', 'presentismoLiq', 'noRemuLiquidado']) delete vieja[k];
  assert('recibo: una corrida sin esos datos los deja en blanco, no en cero', reciboDelLegajo(vieja, BASE_CFG).lineas.filter(l => l.liq === null).length === 4, reciboDelLegajo(vieja, BASE_CFG).lineas);
}

// ── La escala del convenio: la hoja correcta y ninguna categoría perdida callada ──
{
  const XLSXmod = await import('xlsx');
  globalThis.XLSX = XLSXmod;
  const { parseEscalaComercio } = await import('./js/parsers/escalaComercioParser.js');
  const libro = (hojas) => {
    const wb = XLSXmod.utils.book_new();
    for (const [n, aoa] of hojas) XLSXmod.utils.book_append_sheet(wb, XLSXmod.utils.aoa_to_sheet(aoa), n);
    return XLSXmod.write(wb, { type: 'array', bookType: 'xlsx' });
  };
  const e = parseEscalaComercio(libro([
    ['TABULADO', [['Legajo', 'Descripcion', 'Neto'], ['1', 'Mensual', 500]]],
    ['ESCALA COM', [['Cod Cat', 'Categoria', 'Basico mayo'], [1, 'VENDEDOR A', 900000], [2, 'VENDEDOR B', '850.000,50'], [3, 'CAJERO A', 'a definir'], [4, 'CAJERO B', null]]],
  ]));
  assert('escala: entre varias hojas toma la escala, no el tabulado que está antes', e.parseMetadata.sheetName === 'ESCALA COM', e.parseMetadata);
  assert('escala: el básico escrito como texto se lee', e.parsedRows.find(r => r.categoria === 'VENDEDOR B')?.basicos['Basico mayo'] === 850000.5, e.parsedRows);
  const avisos = (e.parseMetadata.warnings || []).join(' ');
  assert('escala: las categorías sin básico se avisan al subir el archivo',
    e.parsedRows.length === 2 && avisos.includes('CAJERO A') && avisos.includes('CAJERO B') && avisos.includes('a definir'), avisos);
}

// ── El .csv y lo que se copia (CRU-11d) ──────────────────────────────────────
{
  const r = runControlNetos(escalaRows, [fila('1', { NETO: NETO_TEO + 0.1 + 0.2 })], mapping);
  const [texto] = exportRowsTexto(r);
  assert('ningún importe sale con punto decimal ni con la cola de la cuenta',
    texto.every(v => typeof v !== 'number' || Number.isInteger(v)) && !texto.some(v => /^-?\d+\.\d{1,2}$|\d{5,}$/.test(String(v))), texto);
  assert('el sin explicar sale con coma y dos decimales', texto[18] === '0,30', texto[18]);
  assert('los años de antigüedad son una cantidad, no un importe', texto[7] === 10, texto[7]);
  assert('sin mes anterior, la celda queda sin dato (no 0,00)', texto[22] === null);
}

// ── Justo el monto no es diferencia (CRU-11e) ────────────────────────────────
{
  const r = runControlNetos(escalaRows, [fila('1', { NETO: NETO_TEO + 1 }), fila('2', { NETO: NETO_TEO + 1.01 })], mapping);
  assert('$ 1,00 con la tolerancia en $ 1 queda dentro del margen; $ 1,01 es diferencia',
    summarizeControlNetos(r).resumen.unitKeys?.map(u => u.key).join() === '2',
    r.rows.map(x => x.residuo));
}

// ── La categoría en singular y en plural ─────────────────────────────────────
{
  const cat = (categoria, basico) => ({ categoria, categoriaKey: categoriaKey(categoria), basicos: { 'Basico mayo': basico } });
  assert('singular y plural son la misma categoría; otra letra u otra palabra, no',
    categoriaKey('CAJERO B') === categoriaKey('Cajeros B') && categoriaKey('VENDEDOR C') === categoriaKey('Vendedores  C')
    && categoriaKey('Clase A') === categoriaKey('CLASES A') && categoriaKey('Cajero A') !== categoriaKey('Cajero B')
    && categoriaKey('Cajero B') !== categoriaKey('Vendedor B'));
  const correr = (escala) => runControlNetos(escala, [okFila('1', { CATEGORIA: 'CAJERO B' })], mapping);
  assert('«CAJERO B» se verifica contra «Cajeros B»: verde y sin nada sin verificar',
    correr([cat('Cajeros B', 1000000)]).rows[0].escalaOk === true && color(correr([cat('Cajeros B', 1000000)])) === 'ok');
  assert('dos filas de la escala que son la misma categoría, con el mismo básico, sirven igual',
    correr([cat('Cajeros B', 1000000), cat('Cajero B', 1000000)]).rows[0].escalaOk === true);
  const dudosa = correr([cat('Cajeros B', 1000000), cat('Cajero B', 900000)]);
  assert('…con básicos distintos no se elige ninguna: queda sin verificar, y se dice por qué',
    dudosa.rows[0].escalaOk === null && color(dudosa) === 'warn' && /está dos veces con básicos distintos/.test(titular(dudosa))
    && dudosa.avisos.some(a => /«Cajeros B» y «Cajero B»/.test(a)));
}

// ── El jubilado no paga la obra social sobre lo no remunerativo ──────────────
{
  const retenido = REMU_TEO * p(T.jubilacion) + (REMU_TEO + NR_TEO) * TASA_GREM;
  const extra = 50000;
  const conObraSocial = fila('1', { OBRA_SOCIAL: '126205', '4558-VAC_NOREM_NOS': extra,
    NETO: REMU_TEO + NR_TEO - retenido + extra * (1 - TASA_GREM) });
  const correr = (tab) => runControlNetos(escalaRows, [conObraSocial], { ...mapping, netosConfig: { ...CFG, jubilados: { tab } } }).rows[0];
  assert('jubilado confirmado con la obra social 126205: no se le descuenta el 3% y el neto cierra al centavo',
    Math.abs(correr(['1']).residuo) < 0.01);
  assert('…y sin confirmar se le sigue calculando', correr([]).residuo > (NR_TEO + extra) * 0.03);
}

// ── Sólo cobró un anticipo ───────────────────────────────────────────────────
{
  const cero = Object.fromEntries(Object.keys(fila('1')).filter(k => /^\d+-/.test(k)).map(k => [k, 0]));
  const anticipo = (extra) => runControlNetos(escalaRows,
    [okFila('1', { '3024-ACRED_ANTIC': 0, '8500-ANTICIPO': 0 }), fila('2', { ...cero, '3024-ACRED_ANTIC': 300000, '8500-ANTICIPO': 0, NETO: 300000, ...extra })], mapping).rows[1];
  const marcas = (r) => r.marcas.map(m => m.label);
  assert('al que sólo cobró un anticipo no se le marca el básico, y sí el anticipo',
    !marcas(anticipo()).includes('Básico fuera de escala') && marcas(anticipo()).some(m => /Anticipo pagado y descontado/.test(m)));
  assert('…si cobró algo más sin sueldo, se le marca', marcas(anticipo({ NETO: 350000 })).includes('Básico fuera de escala'));
}

// ── Los conceptos que el control no contempla ────────────────────────────────
{
  // Como lo trae Meta4: cantidades, haberes desde el sueldo, descuentos, NETO y las contribuciones del empleador.
  const NUEVO = 25000;
  const enOrden = (legajo, extra = {}) => {
    const { NETO, '6005-TOT_JUB': jub, '8536-FAECYS': faecys, '8520-RET_VOL': vol, '1050-ANIOS_ANTI': anios, '678-AFILIADO_PORC': afi,
      ...haberes } = okFila(legajo);
    const { ID_EMPLEADO, 'APELLIDO Y NOMBRE': nombre, CATEGORIA, OBRA_SOCIAL, ...conceptos } = haberes;
    return { ID_EMPLEADO, 'APELLIDO Y NOMBRE': nombre, CATEGORIA, OBRA_SOCIAL,
      '472-R_PTO_ENF_ST': 27, '475-OTRO_DATO': 0, '678-AFILIADO_PORC': afi, '1050-ANIOS_ANTI': anios, '4459-CANT_GUARDIA': 2,
      ...conceptos, '4460-UN_ADIC': 14, '4999-SUMA_NUEVA': NUEVO, '6005-TOT_JUB': jub, '8520-RET_VOL': vol, '8536-FAECYS': faecys,
      '8990-DESC_NUEVO': 0, NETO: NETO + NUEVO, '6093-PAT_ART': 90000, '6100-JUBILACION_PAT': 150000, ...extra };
  };
  const correr = (rows, conceptosAsignados) => runControlNetos(escalaRows, rows, { ...mapping, netosConfig: { ...CFG, conceptosAsignados } });
  const dos = [enOrden('1'), enOrden('2')];

  const r = correr(dos);
  assert('avisa el concepto nuevo con cuántos legajos y cuánto suma, y ni cantidades ni contribuciones del empleador',
    r.sinContemplar.length === 1 && r.sinContemplar[0].titulo === '4999-SUMA_NUEVA' && r.sinContemplar[0].legajos === 2
    && r.sinContemplar[0].total === 2 * NUEVO && r.sinContemplar[0].para === 'haber' && !r.sinContemplar[0].dudoso,
    r.sinContemplar);
  assert('…lo dice el titular y la pantalla, con el importe',
    /1 concepto con importe que el control no contempla: 4999-SUMA_NUEVA/.test(titular(r))
    && /4999-SUMA_NUEVA/.test(pantalla(r)) && /50\.000,00 en total/.test(pantalla(r)));
  const compensado = correr([enOrden('1', { NETO: NETO_TEO })]);
  assert('…y no cambia el color por sí solo', color(compensado) === 'ok' && compensado.sinContemplar.length === 1);
  assert('las liquidaciones de un mismo legajo cuentan una vez y suman',
    correr([enOrden('1'), enOrden('1')]).sinContemplar.every(x => x.legajos === 1 && x.total === 2 * NUEVO));

  const residuo = (tratamiento) => correr(dos, { 4999: tratamiento }).rows[0].residuo;
  assert('asignado como no remunerativo sin aportes, el neto cierra y deja de avisar',
    Math.abs(residuo('noRemuSinAporte')) < 0.01 && correr(dos, { 4999: 'noRemuSinAporte' }).sinContemplar.length === 0
    && color(correr(dos, { 4999: 'noRemuSinAporte' })) === 'ok');
  assert('…cada tratamiento descuenta lo suyo',
    Math.abs(residuo('noRemuOtros') - NUEVO * TASA_GREM) < 0.01 && Math.abs(residuo('noRemuAcuerdo') - NUEVO * TASA_GREM) < 0.01
    && Math.abs(residuo('remuOtros') - NUEVO * (TASA_AP + TASA_GREM)) < 0.01);
  assert('«no tenerlo en cuenta» calla el aviso y deja la diferencia',
    Math.abs(residuo('noCuenta') - NUEVO) < 0.01 && correr(dos, { 4999: 'noCuenta' }).sinContemplar.length === 0);
  const conDescuento = [enOrden('1', { '4999-SUMA_NUEVA': 0, '8990-DESC_NUEVO': 5000, NETO: NETO_TEO - 5000 })];
  assert('un descuento nuevo se reconoce como descuento y, asignado, se suma de vuelta',
    correr(conDescuento).sinContemplar[0].para === 'descuento'
    && Math.abs(correr(conDescuento, { 8990: 'devolverAlNeto' }).rows[0].residuo) < 0.01);
  assert('lo que asignó el analista le gana a la lista del control',
    correr([enOrden('1', { '4999-SUMA_NUEVA': 0, '1684-ANTIC_INCENTIVO': 1000 })], { 1684: 'remuOtros' }).config.codigos.noRemuSinAporte.includes('1684') === false);

  assert('un importe metido entre las cantidades sale aparte, como dudoso, y no va al titular',
    (x => x.sinContemplar.some(c => c.code === '475' && c.dudoso) && !/475-/.test(titular(x)) && /no se sabe si son un importe/.test(pantalla(x)))(
      correr([enOrden('1', { '475-OTRO_DATO': 45000 })])));
  const { NETO, ...resto } = enOrden('1');
  assert('si el Tabulado no tiene el orden de Meta4, todo lo que no se conoce sale como dudoso',
    conceptosSinContemplar([{ label: 'A', rows: [{ NETO, ...resto }], legajoCol: 'ID_EMPLEADO' }]).every(x => x.dudoso));
}

// ── Un importe que no se puede leer, y el TOTAL de «Sin comparar» (F-1, C-9, D-184) ──────────
{
  const vacia = { ID_EMPLEADO: '1', 'APELLIDO Y NOMBRE': 'SANGUINETTI JAVIER', CATEGORIA: 'Vendedor B', OBRA_SOCIAL: '3009' };
  const correr = (...rows) => runControlNetos(escalaRows, rows, mapping);
  const casos = {
    'el NETO de la segunda liquidación': [okFila('1'), { ...vacia, NETO: 'S/D' }],
    'el NETO de la única liquidación': [okFila('1', { NETO: 'S/D' })],
    'un concepto de la segunda liquidación': [okFila('1'), { ...vacia, '4567-INCRE_ADO_ABR26_NO': '#N/A', NETO: null }],
    'el sueldo': [okFila('1', { '1003-SUELDO': 'S/D' })],
    'el sueldo y el neto': [okFila('1', { '1003-SUELDO': 'S/D', '1017-A_CTA_FUT_AUMEN': null, NETO: 'S/D' })],
    'una alícuota': [okFila('1', { '678-AFILIADO_PORC': 'S/D' })],
  };
  for (const [caso, filas] of Object.entries(casos)) {
    const r = correr(...filas, okFila('2'));
    const s = summarizeControlNetos(r);
    const uno = r.rows.find(x => x.legajo === '1');
    assert(`si no se lee ${caso}, el legajo queda sin comparar y el control en amarillo`,
      uno?.residuo === null && uno.netoAjustado === null && color(r) === 'warn' && s.unitsTotal === 1 && s.unitsUncompared === 1);
    assert('…y se dice cuál es la celda, sin echarle la culpa a un neto que falta',
      /1 legajo sin comparar por un importe que no se puede leer/.test(s.headline) && !/sin neto para comparar/.test(s.headline)
      && r.avisos.some(a => /legajo 1: no se puede leer «(S\/D|#N\/A)» en /.test(a)));
  }
  assert('el básico que no se lee no se informa como fuera de escala ni sin verificar',
    !/básico/.test(titular(correr(okFila('1', { '1003-SUELDO': 'S/D' }), okFila('2')))));
  assert('…ni se afirma que no tuvo conceptos del mes',
    !correr(okFila('1', { '1003-SUELDO': 'S/D' })).rows[0].marcas.some(m => /conceptos del mes/.test(m.label)));
  assert('la celda vacía no molesta: el resto de las liquidaciones se suma como siempre',
    color(correr(okFila('1'), { ...vacia, '4567-INCRE_ADO_ABR26_NO': null, NETO: null }, okFila('2'))) === 'ok');
  assert('la alícuota que otra liquidación sí trae alcanza', color(correr(okFila('1'), { ...vacia, '678-AFILIADO_PORC': 'S/D', NETO: 0 })) === 'ok');
  assert('sin ningún otro legajo, el porqué es el importe ilegible',
    /No se pudo controlar ningún neto: 1 legajo sin comparar por un importe/.test(titular(correr(okFila('1', { NETO: 'S/D' })))));

  const total = (rows) => tablaRubroHtml(rows, 0, 1).split('<tfoot>')[1];
  const sinNeto = correr(okFila('1', { NETO: null })).rows;
  const celdas = (html) => [...html.matchAll(/<td class="num[^"]*">([^<]*)<\/td>/g)].map(m => m[1]);
  assert('el TOTAL de los que no tienen neto dice «—» donde las filas dicen «—», y el resto suma',
    [7, 9, 11].every(i => celdas(total(sinNeto))[i] === '—') && celdas(total(sinNeto))[0] === '1.200.000,00');
  assert('…en singular con uno, en plural con dos',
    /TOTAL — 1 legajo</.test(total(sinNeto)) && /TOTAL — 2 legajos</.test(total(correr(okFila('1'), okFila('2')).rows)));
}

// ── El SAC tiene su propio tope: la mitad del tope del mes (D-185) ───────────
//
// Tope del mes 1.300.000. El mensual (1.429.956) y el SAC (900.000) lo pasan los dos: aportan 1.300.000 + 650.000. La suma
// de los dos, 1.950.000, es lo que se ve en la jubilación retenida y no es el tope de nadie.
{
  const T_MES = 1300000;
  const conSac = (legajo, sac, { col = '3613-PAGA_EXTRA_1', dias = 180, ...extra } = {}) => {
    const base = Math.min(REMU_TEO, T_MES) + Math.min(sac, T_MES / 2 * dias / 180);
    const { NETO, '6005-TOT_JUB': _, ...resto } = fila(legajo, { 'FECHA ALTA': 40000 });
    return { ...resto, [col]: sac, '6005-TOT_JUB': base * p(T.jubilacion),
      NETO: REMU_TEO + sac + NR_TEO - base * TASA_AP - (REMU_TEO + sac + NR_TEO) * TASA_GREM, ...extra };
  };
  const correr = (rows, cfg = {}, period = '2026-06') => runControlNetos(escalaRows, rows,
    { ...mapping, period, netosConfig: { ...CFG, topeBaseImponible: T_MES, ...cfg } });
  const cierra = (r) => r.rows.every(x => Math.abs(x.residuo) < 0.01);

  const r = correr([conSac('1', 900000), conSac('2', 400000)]);
  assert('SAC: con el tope del mes, cierra el que pasa los dos topes y el que pasa sólo el del mes', cierra(r) && color(r) === 'ok');
  assert('…sin pedir nada: el 3613 ya se sabe que es SAC', r.sinContemplar.length === 0);
  assert('…queda guardado el tope que se usó para el SAC', r.rows[0].sac.tope === 650000 && r.rows[0].sac.dias === 180);
  assert('…la cascada suma lo explicado y separa los dos excedentes', r.rows.every(x =>
    Math.abs(x.cascada.reduce((a, y) => a + y.efecto, 0) - x.explicado) < 0.01)
    && Math.abs(r.rows[0].cascada.find(x => x.label === 'Excedente del tope del SAC').importe - 250000) < 0.01
    && Math.abs(r.rows[0].cascada.find(x => x.label === 'Excedente del tope de aportes')?.importe ?? 0) < 0.01);
  assert('…el SAC aparece en el recibo como remunerativo', reciboDelLegajo(r.rows[0], r.config).lineas.some(l => l.label === 'SAC primer semestre' && l.liq === 900000));
  assert('al que se le aplicó un solo tope sumado le sale la diferencia',
    Math.abs(correr([conSac('1', 400000, { NETO: conSac('1', 400000).NETO + (REMU_TEO - T_MES) * TASA_AP })]).rows[0].residuo) > 1);

  // Lo que se sugiere cargar nunca es la suma.
  const sinTope = correr([conSac('1', 900000), conSac('2', 900000)], { topeBaseImponible: null });
  assert('SAC sin tope cargado: el que se sugiere es el del mes, no la suma', sinTope.topeDetectado === T_MES
    && sinTope.avisos.some(a => /1\.300\.000,00/.test(a) && /para el SAC, el control usa la mitad/.test(a)));
  for (const [caso, filas] of Object.entries({
    'los dos topes': [conSac('1', 900000)], 'sólo el del mes': [conSac('1', 400000)],
    'sólo el del SAC': [conSac('1', 900000, { '1003-SUELDO': 700000, '1017-A_CTA_FUT_AUMEN': 0, '3513-COMP_ANTIGUEDAD': 0, '1011-PRESENTISMO': 0,
      '6005-TOT_JUB': 1350000 * p(T.jubilacion) })],
    'sólo el SAC, en su liquidación': [{ ID_EMPLEADO: '1', '1003-SUELDO': 0, '3613-PAGA_EXTRA_1': 900000, '6005-TOT_JUB': 650000 * p(T.jubilacion), NETO: 1 }],
  })) {
    assert(`…también cuando el archivo delata ${caso}`, correr(filas, { topeBaseImponible: null }).topeDetectado === T_MES);
    assert('…y en el Paso 2 se propone el mismo', topeDelTabulado(filas, BASE_CFG).tope === T_MES && topeDelTabulado(filas, BASE_CFG).conSac);
  }
  assert('con la suma ya guardada de antes, se avisa cuál es el del mes',
    correr([conSac('1', 900000)], { topeBaseImponible: 1950000 }).avisos.some(a => /1\.950\.000,00.*1\.300\.000,00.*sin sumarle el del SAC/.test(a)));

  // Los días del semestre: 2 de marzo son 119 de 180, con meses de 30.
  const marzo = { '2/3/2026 como número': 46083, '02/03/2026 como texto': '02/03/2026' };
  for (const [caso, alta] of Object.entries(marzo)) {
    const x = correr([conSac('1', 900000, { dias: 119, 'FECHA ALTA': alta })]);
    assert(`SAC: al que ingresó en el semestre se le achica el tope (${caso})`, cierra(x) && x.rows[0].sac.dias === 119);
  }
  assert('…en diciembre cuenta el segundo semestre', correr([conSac('1', 900000, { 'FECHA ALTA': 46083 })], {}, '2026-12').rows[0].sac.dias === 180
    && correr([conSac('1', 900000, { 'FECHA ALTA': '01/10/2026' })], {}, '2026-12').rows[0].sac.dias === 90);
  assert('…si el Tabulado trae los días del SAC, mandan',
    (x => cierra(x) && x.rows[0].sac.dias === 100)(correr([conSac('1', 900000, { dias: 100, '3614-DIAS_SAC': 100 })])));
  assert('…y con dos liquidaciones que repiten los días, valen una vez',
    correr([conSac('1', 900000, { dias: 100, '3614-DIAS_SAC': 100 }), { ID_EMPLEADO: '1', '3614-DIAS_SAC': 100, NETO: 0 }]).rows[0].sac.dias === 100);
  const { 'FECHA ALTA': _alta, ...sinAlta } = conSac('1', 900000);
  assert('…sin días ni fecha de ingreso va el semestre entero, y se dice',
    correr([sinAlta]).avisos.some(a => /no trae los días del SAC ni la fecha de ingreso/.test(a)));
  assert('…si la fecha no se lee, también, con el número del que es',
    correr([conSac('1', 900000, { 'FECHA ALTA': 'S/D' })]).avisos.some(a => /no se puede leer la fecha de ingreso de 1 legajo con SAC \(1\)/.test(a)));

  // Qué concepto es SAC.
  assert('una configuración vieja con el SAC como remunerativo común sigue sirviendo',
    cierra(correr([conSac('1', 900000)], { conceptosAsignados: { 3613: 'remuOtros' }, codigos: { ...BASE_CFG.codigos, remuSac: undefined } })));
  for (const col of ['4777-SAC_PROPORCIONAL', '4777-AGUINALDO'])
    assert(`remunerativo y con «${col}» en el título: es SAC`, cierra(correr([conSac('1', 900000, { col })], { conceptosAsignados: { 4777: 'remuOtros' } })));
  assert('si el título no lo dice, se elige en el Paso 2', cierra(correr([conSac('1', 900000, { col: '4777-PAGO_JUNIO' })], { conceptosAsignados: { 4777: 'remuSac' } })));
  assert('«VACACIONES» no es SAC', !correr([fila('1', { NETO: NETO_TEO, '3553-VACACIONES': 5000 })]).rows[0].sac);
  // El desplegable del Paso 2 muestra lo que el control hace, no lo que quedó guardado.
  const enPaso2 = conceptosSinContemplar([{ label: 'A', rows: [conSac('1', 900000)], legajoCol: 'ID_EMPLEADO' }], { config: { conceptosAsignados: { 3613: 'remuOtros' } } });
  assert('en el Paso 2 el 3613 guardado como remunerativo figura como SAC', enPaso2.find(x => x.code === '3613')?.tratamiento === 'remuSac');

  // No se puede saber cuál es: se dice, y no se sugiere un tope que sería la suma.
  const oculto = [conSac('1', 900000, { col: '4777-PAGO_JUNIO', '8537-FAECYS_SAC': 4500 })].map(({ NETO, ...x }) => ({ ...x, NETO }));
  const rOculto = correr(oculto, { topeBaseImponible: null, conceptosAsignados: { 4777: 'remuOtros' } });
  assert('hay descuentos del SAC y no se sabe qué concepto lo paga: se avisa y no se sugiere ningún tope', rOculto.topeDetectado === null
    && rOculto.avisos.some(a => /8537-FAECYS_SAC y no encontré el concepto que paga el SAC/.test(a))
    && !/ningún legajo llegó al tope/i.test(pantalla(rOculto)));
  assert('…y en el Paso 2 tampoco', (x => x.tope === null && x.sinIdentificar[0] === '8537-FAECYS_SAC')(
    topeDelTabulado(oculto, { ...BASE_CFG, conceptosAsignados: { 4777: 'remuOtros' } })));

  // Un concepto con SAC en el nombre que el analista ya clasificó no pide nada en un mes sin SAC.
  const { NETO: _neto, ...topeada } = filaTopeada;
  const sindical = [{ ...topeada, '8523-C_SINDICAL_SAC': 1000, NETO: netoConTope }];
  const rSindical = correr(sindical, { topeBaseImponible: null, conceptosAsignados: { 8523: 'noCuenta' } }, '2026-07');
  assert('mes sin SAC, con un descuento del SAC marcado «No tenerlo en cuenta»: sugiere el tope y no pide el concepto', rSindical.topeDetectado === T_MES
    && !rSindical.avisos.some(a => /no encontré el concepto que paga el SAC/.test(a))
    && topeDelTabulado(sindical, { ...BASE_CFG, conceptosAsignados: { 8523: 'noCuenta' } }).tope === T_MES);

  // El SAC de una final sin sus días: se avisa, y de ahí no sale un tope.
  const final45 = [conSac('1', 400000, { col: '3823-EGRESO_EXTRA_2', dias: 45 })];
  const rFinal = correr(final45, {}, '2026-08');
  assert('SAC de una final sin los días: se avisa con el legajo y no se dice que la liquidación usó otro tope', rFinal.topeDetectado === null
    && rFinal.avisos.some(a => /SAC pagado en una final.*1 legajo \(1\)/.test(a)) && !rFinal.avisos.some(a => /la liquidación usó/.test(a)));
  assert('…ni se dice que nadie llegó al tope', /De ahí no sale el tope del mes/.test(pantalla(correr(final45, { topeBaseImponible: null }, '2026-08')))
    && !/ningún legajo llegó al tope/i.test(pantalla(rFinal)));
  assert('…ni se propone uno en el Paso 2', (x => x.tope === null && x.enFinal)(topeDelTabulado(final45, BASE_CFG)));

  // Tres de igual sueldo con un concepto que no aportó no le ganan a los dos que sí toparon.
  const sinAporte = (legajo) => conSac(legajo, 480000, { '1003-SUELDO': 800000, '1017-A_CTA_FUT_AUMEN': 0, '3513-COMP_ANTIGUEDAD': 80000,
    '1011-PRESENTISMO': 73304, '4777-PLUS': 90000, '6005-TOT_JUB': (953304 + 480000) * p(T.jubilacion) });
  const mayoria = [sinAporte('3'), sinAporte('4'), sinAporte('5'), { ...conSac('1', 900000), '4777-PLUS': 0 }, { ...conSac('2', 800000), '4777-PLUS': 0 }];
  assert('la sugerencia no es un tope que otros legajos pasaron, aunque lo repitan más',
    correr(mayoria, { conceptosAsignados: { 4777: 'remuOtros' } }).topeDetectado === T_MES);

  // El 28 de febrero es el último día del mes: cuenta como 30, igual que en el Paquete.
  assert('SAC: al que ingresó el 28 de febrero se le cuentan 121 días',
    (x => cierra(x) && x.rows[0].sac.dias === 121)(correr([conSac('1', 900000, { dias: 121, 'FECHA ALTA': '28/02/2026' })])));

  // Lo que ve el analista, y el mes sin SAC como siempre.
  const columna = (x, h) => exportRowsTexto(x)[0][exportHeaders(x).indexOf(h)];
  const r119 = correr([conSac('1', 900000, { dias: 119, 'FECHA ALTA': 46083 })]);
  assert('el Excel trae el tope de cada parte', columna(r119, 'Tope usado para lo del mes') === '1.300.000,00'
    && columna(r119, 'Tope usado para el SAC') === '429.722,22' && columna(r119, 'Días del semestre para el SAC') === 119);
  assert('…y ninguna fila queda corrida respecto de los títulos', exportRowsTexto(r119)[0].length === exportHeaders(r119).length);
  assert('la pantalla dice los dos topes', /1\.300\.000,00 para lo del mes y la mitad, 650\.000,00, para el SAC/.test(pantalla(r)));
  const sinSac = correr([fila('1', { NETO: netoConTope, '6005-TOT_JUB': TOPE * p(T.jubilacion), '3613-PAGA_EXTRA_1': 0 })]);
  assert('un mes sin SAC no cambia: ni columnas, ni textos, ni cuenta', cierra(sinSac) && !('sac' in sinSac.rows[0])
    && exportHeaders(sinSac).length === 23 && exportRowsTexto(sinSac)[0].length === 23 && !/SAC/.test(pantalla(sinSac)));
}

// ── Una celda ilegible que no se usa para ese legajo no lo deja sin comparar (D-185) ─────────
{
  const correr = (row, cfg = {}, prev) => runControlNetos(escalaRows, [row],
    { ...mapping, netosConfig: { ...CFG, ...cfg }, ...(prev ? { tab_prevRows: prev } : {}) });
  const FUERA = { CONVENIO: 'Fuera de convenio', '3513-COMP_ANTIGUEDAD': 0, '1011-PRESENTISMO': 0, '4567-INCRE_ADO_ABR26_NO': 0,
    '4569-RECOM_ADO_ABR26_NO': 0, '4615-ANT_ADO_NOS_ADIC': 0, '4613-PRES_ADO_NOS_ADIC': 0, NETO: 1200000 * (1 - TASA_AP) };
  const fuera = correr(fila('1', { ...FUERA, '1050-ANIOS_ANTI': 'S/D' }));
  assert('fuera de convenio con los años de antigüedad ilegibles: se compara igual',
    Math.abs(fuera.rows[0].residuo) < 0.01 && !fuera.rows[0].ilegibles && fuera.rows[0].aniosAntiguedad === null);
  const PORCS = { '610-PORC_JUBILACION': 11, '612-PORC_LEY_19032': 3, '616-PORC_OBR_SOCIAL': 2.55, '632-ANSSAL_PORC': 0.45 };
  const director = { ...FUERA, PUESTO: 'Director', ...PORCS, NETO: 1200000 };
  for (const col of Object.keys(PORCS)) {
    const d = correr(fila('1', { ...director, [col]: 'S/D' }));
    assert(`Director con ${col} ilegible: se compara igual`, color(d) === 'ok' && Math.abs(d.rows[0].residuo) < 0.01 && d.rows[0].tasas.delArchivo);
  }
  assert('…al que sí aporta se lo sigue dejando sin comparar', correr(fila('1', { ...PORCS, '612-PORC_LEY_19032': 'S/D', NETO: NETO_TEO })).rows[0].residuo === null);
  assert('…y al del convenio con los años ilegibles también', correr(fila('1', { '1050-ANIOS_ANTI': 'S/D', NETO: NETO_TEO })).rows[0].residuo === null);
  const jub = { jubilados: { tab: ['1'], tab2: [], tab3: [] } };
  assert('al jubilado confirmado no se le mira la ley 19.032, que no aporta; la jubilación sí',
    correr(fila('1', { ...PORCS, '612-PORC_LEY_19032': 'S/D', NETO: 1 }), jub).rows[0].residuo !== null
    && correr(fila('1', { ...PORCS, '610-PORC_JUBILACION': 'S/D', NETO: 1 }), jub).rows[0].residuo === null);

  // El mes anterior: sólo importa lo que entra en el neto teórico.
  const conPrev = (extra) => correr(okFila('1'), {}, [okFila('1', extra)]).rows[0];
  for (const col of ['8500-ANTICIPO', 'NETO', '3553-VACACIONES', '3513-COMP_ANTIGUEDAD'])
    assert(`mes anterior con ${col} ilegible: se compara igual`, conPrev({ [col]: 'S/D' }).variacionMes === 0);
  const r = correr(okFila('1'), {}, [okFila('1', { '1003-SUELDO': 'S/D' })]);
  const marcas = r.rows[0].marcas.map(m => m.label);
  assert('mes anterior con el sueldo ilegible: no dice que no está cargado, dice que no se puede leer',
    r.rows[0].variacionMes === null && !marcas.includes('Sin mes anterior cargado') && marcas.includes('El mes anterior no se puede leer'));
  assert('…y nombra la celda, sin cambiar el color', color(r) === 'ok'
    && r.avisos.some(a => /legajo 1: en el Tabulado del mes anterior no se puede leer «S\/D» en 1003-SUELDO/.test(a)));
}

console.log(`\n${ok} ok, ${fail} fail`);
if (fail > 0) process.exit(1);
