import assert from 'node:assert/strict';
import { distanciaKm, contarConsecutivas, elegirSiguiente, razonPrevia, razonFinal, decidirVerificacion } from '../lib/reglas.js';

const P = (i, lat, lng) => ({ _id: 'p' + i, ubicacion: { coordinates: [lng, lat] } });
const paradas = [0, 1, 2, 3, 4].map((i) => P(i, -0.18 + i * 0.003, -78.48));
const tipo = { permiteOmitirParada: true, maxParadasOmitidas: 2, umbralOcupacion: 90 };
const dato = { velocidad: 30, paradaSolicitada: false, pasajerosEsperando: 20, pasajerosABordo: 37 };
const base = { tipo, porcentaje: 95, lecturas: 10, dato, capacidad: 40 };

// distancia: 1 grado de latitud ≈ 111 km
assert.ok(Math.abs(distanciaKm([0, 0], [0, 1]) - 111.2) < 0.5);
assert.equal(distanciaKm([-78.48, -0.18], [-78.48, -0.18]), 0);

// reglas previas
assert.equal(razonPrevia(base), null);
assert.match(razonPrevia({ ...base, dato: { ...dato, velocidad: 0 } }), /detenida/);
assert.match(razonPrevia({ ...base, tipo: { ...tipo, permiteOmitirParada: false } }), /no permite/);
assert.match(razonPrevia({ ...base, tipo: { ...tipo, maxParadasOmitidas: 0 } }), /no permite/);
assert.match(razonPrevia({ ...base, porcentaje: 90 }), /umbral/);            // igual al umbral no supera
assert.match(razonPrevia({ ...base, lecturas: 2 }), /umbral/);               // pico aislado
assert.match(razonPrevia({ ...base, dato: { ...dato, paradaSolicitada: true } }), /solicitó bajar/);
assert.match(razonPrevia({ ...base, dato: { ...dato, pasajerosEsperando: 3 } }), /caben/);  // libre = 3, caben

// consecutivas
assert.equal(contarConsecutivas(paradas, 3, new Set()), 0);
assert.equal(contarConsecutivas(paradas, 3, new Set(['p2'])), 1);
assert.equal(contarConsecutivas(paradas, 3, new Set(['p2', 'p1'])), 2);
assert.equal(contarConsecutivas(paradas, 3, new Set(['p1'])), 0);            // no son seguidas
assert.equal(contarConsecutivas(paradas, 0, new Set(['p4'])), 1);            // da la vuelta a la ruta

// siguiente unidad: la que viene una parada atrás, cerca
const mia = [-78.48, -0.18 + 2.7 * 0.003];
const otras = [
  { unidad: 'B', paradaSiguiente: 'p2', coordinates: [-78.48, -0.18 + 1.8 * 0.003] },   // detrás
  { unidad: 'C', paradaSiguiente: 'p4', coordinates: [-78.48, -0.18 + 3.5 * 0.003] },   // delante
];
const sig = elegirSiguiente(otras, paradas, 3, mia);
assert.equal(sig.unidad, 'B'); assert.equal(sig.d, 1); assert.ok(sig.minutos < 5);
assert.equal(elegirSiguiente([], paradas, 3, mia), null);
// lejos: llegaría en más de 5 min
const lejos = elegirSiguiente([{ unidad: 'D', paradaSiguiente: 'p2', coordinates: [-78.48, -0.18 - 0.05] }], paradas, 3, mia);
assert.ok(lejos.minutos > 5);

// reglas finales
const fin = { tipo, obligatoriaVigente: false, yaPropuesta: false, consecutivas: 0, siguiente: sig };
assert.equal(razonFinal(fin), null);
assert.match(razonFinal({ ...fin, obligatoriaVigente: true }), /obligatoria/);
assert.match(razonFinal({ ...fin, yaPropuesta: true }), /ya existe/);
assert.match(razonFinal({ ...fin, consecutivas: 2 }), /máximo/);
assert.equal(razonFinal({ ...fin, consecutivas: 1 }), null);
assert.match(razonFinal({ ...fin, siguiente: null }), /siguiente unidad/);
assert.match(razonFinal({ ...fin, siguiente: lejos }), /razonable/);
// verificación de cumplimiento
const L = (p, v) => ({ paradaSiguiente: p, velocidad: v });
const omitir = (lecturas) => decidirVerificacion({ tipo: 'omitir_paradas', parada: 'p3', lecturas });
const parar = (lecturas) => decidirVerificacion({ tipo: 'detenerse_obligatoriamente', parada: 'p3', lecturas });
assert.equal(omitir([L('p2', 30)]), null);                                  // aún no llega
assert.equal(omitir([L('p3', 30), L('p3', 25)]), null);                     // se acerca, sin decisión
assert.equal(omitir([L('p3', 30), L('p3', 25), L('p4', 30)]), 'ejecutada'); // pasó de largo
assert.equal(omitir([L('p3', 30), L('p3', 0), L('p4', 30)]), 'incumplida'); // se detuvo
assert.equal(parar([L('p3', 30), L('p3', 0), L('p4', 30)]), 'ejecutada');   // se detuvo
assert.equal(parar([L('p3', 30), L('p3', 20), L('p4', 30)]), 'incumplida'); // pasó de largo
assert.equal(parar([L('p3', 30)]), null);
assert.equal(decidirVerificacion({ tipo: 'otro', parada: 'p3', lecturas: [L('p3', 0)] }), null);
console.log('TODAS LAS PRUEBAS DE REGLAS PASAN');
