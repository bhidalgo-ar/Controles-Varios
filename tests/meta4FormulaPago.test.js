// meta4FormulaPago.test.js — ¿Una fórmula de Meta4 paga el valor cargado, o lo calcula con otros conceptos? (D-174)
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/meta4FormulaPago.test.js
// Fórmulas inventadas, con la forma de las que trae un paquete.

const { calculaConOtros } = await import('./js/controls/meta4FormulaPago.js');
let ok = 0, fail = 0;
function assert(desc, val, detalle) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc, detalle !== undefined ? `\n    ${JSON.stringify(detalle)}` : ''); fail++; }
}
const PAGA_LO_CARGADO = {
  'directo': 'si ##74 <> 1 entonces acaba(0)\nacaba(redoncent(#1000))',
  'si hay valor cargado lo paga, y si no lo calcula': 'valor = #1000\nsi valor <> 0 entonces acaba(valor)\nacaba(#1519 * #1522)',
  'lo mismo leyendo la fase de alta': 'info = VAL_FASE_ALTA.VALOR(1000)\nSI info <> 0 ENTONCES ACABA(info)\nacaba(#5 * 2)',
  'arranca en cero y después toma lo cargado, proporcional a días': 'valor = 0\nsi #52 = 1 entonces valor = #1000\nacaba(valor * #400 / 30)',
  'resultado en cero en un camino solo': 'si #52 = 1 entonces RESULTADO = 0\nacaba(RESULTADO * #400 / 30)',
  'suma la fase de alta en un bucle': 'v = 0\ndesde i = 1 hasta 3\nv = v + VAL_FASE_ALTA.VALOR[i]\nsiguiente\nacaba(v * #400)',
  'dos asignaciones en un renglón': 'a = 1 valor = #1000\nacaba(valor * #400 / 30)',
  'dos asignaciones con punto y coma': 'a = 1; valor = #1000\nacaba(valor * #400 / 30)',
  'bucle en un renglón': 'valor = 0\ndesde i = 1 hasta 1 valor = valor + #1000 siguiente\nacaba(valor * #400)',
  'la cuenta sigue abajo': 'valor = #400 / 30 *\n#1000\nacaba(valor)',
  'la cuenta sigue abajo empezando por el signo': 'valor = #400\n* #1000\nacaba(valor)',
  'la palabra «si» adentro de un texto': 'm = "si falta"\nvalor = #1000\nsi m = "x" entonces acaba(0)\nacaba(valor * #400)',
  'pasa por otro concepto': '#4460 = #1000\nacaba(#4460 * #5)',
  'lo pisa sólo en un camino': 'sdo = #1000\nsi #52 = 1 entonces\nsdo = #1800\nfin si\nacaba(sdo)',
  'sin acaba al final': 'si #52 = 1 entonces acaba(#1800)',
  'referencia con cero adelante': 'acaba(#01000 * #5)',
  'vacía': '', 'sólo comentarios': "' acaba(#1800)\n",
  'un bloque sin cerrar': 'si #52 = 1 entonces\nacaba(#1800)',
  'algo que no es de este lenguaje': 'acaba(#1800 ~ 2)',
};
for (const [que, f] of Object.entries(PAGA_LO_CARGADO)) assert(`no es calculada: ${que}`, calculaConOtros(f, 1000) === false, f);
const LA_CALCULA = {
  'devuelve otro concepto': 'si ##74 <> 1 y ##74 <> 9 entonces acaba(0)\nacaba(#1516)\nacaba(RedonCent(RESULTADO))',
  'arranca con lo cargado y lo pisa en los dos caminos': 'sdo = @1000\r\nsi #52 = 1 entonces\r\n  sdo = @1800 / 1.24 \' con nocturno\r\nsino\r\n  sdo = @1800 / 1.10\r\nfin si\r\nacaba(redoncent(sdo))\r\nacaba(RESULTADO * #675)',
  'precio por unidades, con dos acaba pegados': 'precio = #3018\nunid = #4460 - #3550\n#4460 = unid\nacaba(precio * unid)acaba(RedonCent(RESULTADO))',
  'recorre la fase de alta sólo para decidir': 'noc = 0\ndesde i = 1 hasta 5\nsi VAL_FASE_ALTA.ID_CONCEPTO[i] = 1020 entonces\nsi VAL_FASE_ALTA.VALOR[i] = 160 entonces\nnoc = 1\nsino\nnoc = 0\nfin si\nfin si\nsiguiente\nsi noc = 1 entonces\nx = #5\nsino\nx = #6\nfin si\nacaba(x)',
  'si y sino en un renglón': 'si #52 = 1 entonces x = #5 sino x = #6\nacaba(x)',
  'asigna el resultado': 'RESULTADO = #1516 * 2',
  'concepto parecido al propio': 'acaba(#10001 + #100)',
};
for (const [que, f] of Object.entries(LA_CALCULA)) assert(`es calculada: ${que}`, calculaConOtros(f, 1000) === true, f);

// Fórmulas al azar: si dice «calculada», cambiar el valor cargado nunca puede cambiar lo que se paga.
{
  let semilla = 20261224;
  const azar = (n) => { semilla = (semilla * 1103515245 + 12345) % 2147483648; return Math.floor((semilla / 2147483648) * n); };
  const VARS = ['a', 'b', 'resultado'], REFS = ['#1000', '#5', '#6', '@7'];
  const hoja = () => [() => VARS[azar(3)], () => REFS[azar(4)], () => String(azar(4)), () => REFS[1 + azar(3)]][azar(4)]();
  const expr = () => (azar(2) ? hoja() : `${hoja()} ${['+', '-', '*'][azar(3)]} ${hoja()}`);
  const bloque = (n) => Array.from({ length: 1 + azar(3) }, () => sent(n)).flat();
  function sent(n) {
    const k = azar(n > 0 ? 8 : 4);
    if (k <= 2) return [{ t: 'asig', v: [...VARS, '#5'][azar(4)], e: expr() }];
    if (k === 3) return [{ t: 'acaba', e: expr() }];
    if (k <= 5) return [{ t: 'si', c: [expr(), expr()], uno: bloque(n - 1), dos: azar(2) ? bloque(n - 1) : null }];
    if (k === 6) return [{ t: 'siRenglon', c: [expr(), expr()], uno: sent(0) }];
    return [{ t: 'desde', n: azar(3), uno: bloque(n - 1) }];
  }
  const escribir = (b) => b.map(s => (s.t === 'asig' ? `${s.v} = ${s.e}` : s.t === 'acaba' ? `acaba(${s.e})`
    : s.t === 'si' ? `si ${s.c.join(' = ')} entonces\n${escribir(s.uno)}\n${s.dos ? `sino\n${escribir(s.dos)}\n` : ''}fin si`
      : s.t === 'siRenglon' ? `si ${s.c.join(' <> ')} entonces ${escribir(s.uno)}` : `desde i = 1 hasta ${s.n}\n${escribir(s.uno)}\nsiguiente`)).join('\n');
  const valor = (e, m) => { const [x, op, y] = e.split(' ').map(z => (/^\d/.test(z) ? Number(z) : z in m ? m[z] : z)); return op === undefined ? x : op === '+' ? x + y : op === '-' ? x - y : x * y; };
  const correr = (b, m) => {
    for (const s of b) {
      if (s.t === 'asig') m[s.v] = valor(s.e, m);
      else if (s.t === 'acaba') return { paga: valor(s.e, m) };
      else {
        const si = s.t === 'desde' || (valor(s.c[0], m) === valor(s.c[1], m)) === (s.t === 'si');
        for (let k = 0; k < (s.t === 'desde' ? s.n : 1); k++) { const r = correr((si ? s.uno : s.dos) || [], m); if (r) return r; }
      }
    }
    return null;
  };
  // Lo cargado sólo puede decidir por una condición, que no cuenta (D-174): acá las condiciones no lo miran.
  const sinPropio = (b) => b.map(s => ({ ...s, ...(s.c ? { c: ['#6', '#8'] } : {}), ...(s.uno ? { uno: sinPropio(s.uno) } : {}), ...(s.dos ? { dos: sinPropio(s.dos) } : {}) }));
  let calculadas = 0, mal = null;
  for (let n = 0; n < 20000; n++) {
    const b = sinPropio(bloque(2)), texto = escribir(b);
    if (!calculaConOtros(texto, 1000)) continue;
    calculadas++;
    for (let k = 0; k < 6 && !mal; k++) {
      const otros = { '#5': 1 + azar(5), '#6': azar(3), '@7': 1 + azar(5), '#8': azar(3), a: 0, b: 0 };
      const pagos = [11, 97].map(v => { const m = { ...otros, '#1000': v, resultado: v }; return correr(b, m)?.paga ?? m.resultado; });
      if (pagos[0] !== pagos[1]) mal = { texto, otros, pagos };
    }
  }
  assert(`20.000 fórmulas al azar (${calculadas} calculadas): en ninguna lo cargado cambia lo que se paga`, calculadas > 1000 && !mal, mal);
  const larga = Array.from({ length: 400 }, (_, n) => `v${n + 1} = v${n} + v${n} * #5`).join('\n');
  const t0 = Date.now();
  calculaConOtros(`v0 = #6\n${larga}\nacaba(v400)`, 1000);
  assert('una fórmula larga con variables encadenadas no se cuelga', Date.now() - t0 < 1000);
}

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail) process.exit(1);
