import assert from 'node:assert/strict';
import { crearEstado, avanzar } from '../scripts/flota.js';

const paradas = [0, 1, 2, 3].map((i) => ({ orden: i, parada: { _id: 'p' + i, ubicacion: { coordinates: [-78.48, -0.18 + i * 0.003] } } }));
const unidad = { _id: 'u1', placa: 'TEST-1', claveDispositivo: 'K', capacidad: 40, ruta: { paradas } };

// Recorre hasta la llegada a la parada objetivo y devuelve la lectura de esa llegada
function llegada(ctl, incumple) {
  const e = crearEstado(unidad, 0, false);
  const objetivo = 'p' + e.siguiente;
  for (let i = 0; i < 50; i++) {
    const l = avanzar(e, ctl(objetivo), incumple);
    const llegoAlPunto = l.paradaSiguiente === objetivo && (l.velocidad === 0 || e.progreso === 0);
    if (llegoAlPunto) return l;
  }
  throw new Error('no llegó');
}

// sin acciones: se detiene
assert.equal(llegada(() => ({}), 0).velocidad, 0);
// omitir y cumple: pasa de largo (velocidad > 0)
assert.ok(llegada((o) => ({ omitir: new Set([o]) }), 0).velocidad > 0);
// omitir y no cumple (incumple = 1): se detiene
assert.equal(llegada((o) => ({ omitir: new Set([o]) }), 1).velocidad, 0);
// detenerse y cumple: se detiene; no cumple: pasa de largo
assert.equal(llegada((o) => ({ parar: new Set([o]) }), 0).velocidad, 0);
assert.ok(llegada((o) => ({ parar: new Set([o]) }), 1).velocidad > 0);
console.log('PRUEBAS DE LA FLOTA PASAN');
