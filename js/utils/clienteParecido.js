// clienteParecido.js — ¿Ya hay un cliente que se llama casi igual? Dos altas del mismo cliente parten su historial en dos.

const SOCIEDAD = /\b(S\.?\s?A\.?\s?U|S\.?\s?A\.?\s?S|S\.?\s?R\.?\s?L|S\.?\s?A|LTDA)\b\.?/g;

/** El nombre sin acentos, sin tipo de sociedad y sin nada que no sea letra o número. */
export function raizDelNombre(nombre) {
  const plano = String(nombre || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
  return plano.replace(SOCIEDAD, ' ').replace(/[^A-Z0-9]/g, '');
}

/** Con menos letras que esto, que una esté adentro de la otra no dice nada («POP» en «POPULAR»). */
const MIN_ADENTRO = 5;

/** @returns {object|null} el primer cliente parecido, o `null` */
export function clienteParecido(nombre, clientes) {
  const r = raizDelNombre(nombre);
  if (!r) return null;
  return clientes.find(c => raizDelNombre(c.name) === r)
    || clientes.find(c => {
      const o = raizDelNombre(c.name);
      return Math.min(o.length, r.length) >= MIN_ADENTRO && (o.includes(r) || r.includes(o));
    }) || null;
}
