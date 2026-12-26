// abrirZip.test.js — Un ZIP entra como si sus archivos se hubieran soltado sueltos (D-215)
// Corre con: node --input-type=module < tests/abrirZip.test.js
// Los ZIP se arman acá a mano. Datos 100% inventados.

import { deflateRawSync } from 'node:zlib';
const { abrirZips, hayZip } = await import('./js/utils/abrirZip.js');

let fallas = 0;
function assert(que, ok, detalle) {
  if (ok) { console.log(`✓ ${que}`); return; }
  fallas++;
  console.error(`✗ ${que}`, detalle ?? '');
}

const n16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const n32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; };
const n64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };

/** Un ZIP con esos archivos. `zip64`: como los arma OneDrive, con los tamaños en el campo aparte. */
function armarZip(name, archivos, { zip64 = false, clave = false } = {}) {
  const partes = [], indice = [];
  let desde = 0;
  for (const [ruta, contenido, comprimir = true] of archivos) {
    const nombre = Buffer.isBuffer(ruta) ? ruta : Buffer.from(ruta), crudo = Buffer.from(contenido);
    const datos = comprimir ? deflateRawSync(crudo) : crudo;
    const comun = Buffer.concat([n16(20), n16(clave ? 1 : 0), n16(comprimir ? 8 : 0), n16(0), n16(0), n32(0)]);
    const local = Buffer.concat([n32(0x04034b50), comun, n32(datos.length), n32(crudo.length), n16(nombre.length), n16(0), nombre, datos]);
    const extra = zip64 ? Buffer.concat([n16(1), n16(24), n64(crudo.length), n64(datos.length), n64(desde)]) : Buffer.alloc(0);
    const t = (n) => n32(zip64 ? 0xFFFFFFFF : n);
    indice.push(Buffer.concat([n32(0x02014b50), n16(20), comun, t(datos.length), t(crudo.length), n16(nombre.length), n16(extra.length), n16(0), n16(0), n16(0), n32(0), t(desde), nombre, extra]));
    partes.push(local);
    desde += local.length;
  }
  const ind = Buffer.concat(indice), n = archivos.length;
  const fin64 = zip64 ? [Buffer.concat([n32(0x06064b50), n64(44), n16(45), n16(45), n32(0), n32(0), n64(n), n64(n), n64(ind.length), n64(desde)]),
    Buffer.concat([n32(0x07064b50), n32(0), n64(desde + ind.length), n32(0)])] : [];
  const fin = Buffer.concat([n32(0x06054b50), n16(0), n16(0), n16(zip64 ? 0xFFFF : n), n16(zip64 ? 0xFFFF : n), n32(zip64 ? 0xFFFFFFFF : ind.length), n32(zip64 ? 0xFFFFFFFF : desde), n16(0)]);
  return new File([Buffer.concat([...partes, ind, ...fin64, fin])], name);
}
const bytes = async (f) => Buffer.from(await f.arrayBuffer());
const nombres = (r) => r.files.map(f => f.name).join('|');

{
  const suelto = new File(['a'], 'a.txt');
  const r = await abrirZips([suelto, armarZip('2026-11 Mensual v2 (1).zip', [['resumen.json', '{}'], ['totales.csv', 'x;y\r\n'.repeat(500)], ['sin.csv', 'tal cual', false]])]);
  assert('los de adentro se suman a los sueltos', nombres(r) === 'a.txt|resumen.json|totales.csv|sin.csv' && r.files[0] === suelto && !r.errores.length, nombres(r));
  assert('el contenido llega igual, comprimido o no', (await r.files[2].text()).length === 2500 && await r.files[3].text() === 'tal cual');
  assert('sin carpeta adentro, el nombre del ZIP hace de carpeta, sin el «(1)» del navegador', r.files[1].webkitRelativePath === '2026-11 Mensual v2/resumen.json', r.files[1].webkitRelativePath);
  assert('hayZip mira el nombre', hayZip([suelto]) === false && hayZip([{ name: 'X.ZIP' }]) === true);
}
{
  const adentro = armarZip('paquete.zip', [['2026-11 Mensual v1/resumen.json', '{}']]);
  const r = await abrirZips([armarZip('mes.zip', [['mes/', ''], ['mes/banco.txt', '1'], ['__MACOSX/mes/._banco.txt', '1'], ['mes/~$banco.xlsx', '1'], ['mes/.DS_Store', '1'], ['mes/paquete.zip', await bytes(adentro)]])]);
  assert('un ZIP adentro de otro también se abre, y lo del sistema no entra', nombres(r) === 'banco.txt|resumen.json' && r.files[1].webkitRelativePath === 'paquete/2026-11 Mensual v1/resumen.json', nombres(r));
}
{
  const xml = '<?xml version="1.0"?><presentacion version="1"><periodo>2026</periodo></presentacion>';
  const arca = armarZip('resultadosXML.zip', [['1.xml', xml], ['2_b.xml', xml]]);
  const r = await abrirZips([arca]);
  assert('el ZIP del F.572 sigue entero', r.files.length === 1 && r.files[0] === arca, nombres(r));
  const mixto = armarZip('todo.zip', [['1.xml', xml], ['banco.txt', '1'], ['arca.zip', await bytes(arca)]]);
  const m = await abrirZips([mixto]);
  assert('si viene mezclado, entran el F.572 y los demás', nombres(m) === 'todo.zip|banco.txt|arca.zip', nombres(m));
  const otro = await abrirZips([armarZip('x.zip', [['config.xml', '<config/>']])]);
  assert('un ZIP con otra cosa nunca pasa por el del F.572', nombres(otro) === 'config.xml', nombres(otro));
}
{
  const r = await abrirZips([armarZip('onedrive.zip', [['resumen.json', '{"a":1}'], ['b.csv', 'x'.repeat(3000)]], { zip64: true })]);
  assert('el ZIP de OneDrive (ZIP64) se abre', nombres(r) === 'resumen.json|b.csv' && (await r.files[1].text()).length === 3000, [nombres(r), r.errores]);
  const p = await abrirZips([armarZip('punto.zip', [['./a.txt', '1'], ['./b/c.txt', '1']])]);
  assert('las rutas que empiezan con ./ no son archivos ocultos', nombres(p) === 'a.txt|c.txt', [nombres(p), p.errores]);
  const w = await abrirZips([armarZip('win.zip', [[Buffer.from([0x41, 0x63, 0x72, 0x65, 0x64, 0x2E, 0x20, 0xA4, 0xA2, 0x2E, 0x74, 0x78, 0x74]), '1']])]);
  assert('los acentos del ZIP de Windows se leen', nombres(w) === 'Acred. ñó.txt', nombres(w));
}
{
  const bueno = armarZip('bueno.zip', [['a.txt', 'x'.repeat(100)], ['b.txt', 'y']]);
  const cortado = new File([(await bytes(bueno)).subarray(0, 80)], 'cortado.zip');
  const r = await abrirZips([cortado, armarZip('clave.zip', [['a.txt', '1']], { clave: true }), armarZip('nada.zip', []), bueno]);
  assert('uno dañado, con clave o vacío se dice por su nombre y no frena a los demás', nombres(r) === 'a.txt|b.txt' && r.errores.length === 3
    && /^cortado\.zip: .*dañado/.test(r.errores[0]) && /^clave\.zip: .*contraseña/.test(r.errores[1]) && /^nada\.zip: está vacío/.test(r.errores[2]), r.errores);
  const roto = await bytes(bueno);
  roto.fill(0xFF, 35, 38);   // los datos del primero
  const x = await abrirZips([new File([roto], 'roto.zip')]);
  assert('si un archivo de adentro está roto, no entra ninguno', x.files.length === 0 && x.errores.length === 1, [nombres(x), x.errores]);
}

if (fallas) { console.error(`\n${fallas} falla(s)`); process.exit(1); }
console.log('\nabrirZip: todo en orden');
