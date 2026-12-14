// Simulador de flota: hace de GPS de cada unidad y envía lecturas a /api/lecturas.
// Uso:  npm run simulador            (ocupación normal)
//       npm run simulador -- --alta  (la primera unidad de cada ruta va casi llena)
//       INCUMPLIMIENTO=0.2 (por defecto) = proporción de acciones que el chofer simulado no cumple
//       agrega --debug para ver por qué el motor no generó acciones
import mongoose from 'mongoose';
import { pathToFileURL } from 'node:url';
import { Unidad, Accion } from '../models/index.js';
import { crearEstado, avanzar } from './flota.js';

const API_URL = (process.env.API_URL || 'http://localhost:3000').replace(/\/$/, '');
const INTERVALO = Number(process.env.INTERVALO || 3) * 1000;
const INCUMPLE = Number(process.env.INCUMPLIMIENTO ?? 0.2);   // probabilidad de que un chofer no cumpla una acción
const DEBUG = process.argv.includes('--debug');
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

async function enviar(e, l) {
  const pct = Math.round((l.pasajerosABordo / e.capacidad) * 100);
  try {
    const r = await fetch(`${API_URL}/api/lecturas`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(l),
    });
    const d = await r.json().catch(() => ({}));
    const estado = r.ok ? 'ok' : `ERROR ${r.status}: ${d.error || ''}`;
    console.log(`${e.placa} | ${l.pasajerosABordo}/${e.capacidad} (${pct}%) | ${l.velocidad} km/h | esperando ${l.pasajerosEsperando} | ${estado}`);
    if (DEBUG && !d.acciones?.length && d.descarte) console.log(`   (sin acción: ${d.descarte})`);
    if (d.verificadas) console.log(`   ✓ ${e.placa}: se verificaron ${d.verificadas} acciones (ver ejecutadas/incumplidas)`);
    if (d.acciones?.length) console.log(`   >>> ${e.placa}: el motor generó ${d.acciones.length} acciones de control`);
  } catch (err) {
    console.log(`${e.placa} | no se pudo conectar con ${API_URL} (${err.message})`);
  }
}

async function main() {
  const alta = process.argv.includes('--alta');
  await mongoose.connect(process.env.MONGODB_URI);
  const unidades = await Unidad.find({ estado: 'activa', claveDispositivo: { $exists: true, $ne: '' } })
    .populate({ path: 'ruta', populate: { path: 'paradas.parada' } }).lean();

  const validas = unidades.filter((u) => u.ruta?.paradas?.length >= 2);
  if (!validas.length) {
    console.error('No hay unidades activas con clave de dispositivo y una ruta de 2 o más paradas.');
    process.exit(1);
  }

  const porRuta = {};
  const flota = validas.map((u) => {
    const k = (porRuta[u.ruta._id] = (porRuta[u.ruta._id] ?? -1) + 1);
    return crearEstado(u, k, alta && k === 0);
  });
  console.log(`Simulando ${flota.length} unidades contra ${API_URL} (cada ${INTERVALO / 1000} s)${alta ? ' · ocupación alta' : ''}. Ctrl+C para detener.`);

  // Acciones vigentes por unidad: el chofer simulado las obedece (salvo con probabilidad INCUMPLIMIENTO)
  const controles = async () => {
    const mapa = {};
    const acs = await Accion.find({ estado: { $in: ['emitida', 'confirmada'] }, venceEn: { $gt: new Date() } }).select('tipo unidad paradas').lean();
    for (const a of acs) {
      const c = (mapa[a.unidad] ??= { omitir: new Set(), parar: new Set() });
      for (const p of a.paradas) (a.tipo === 'omitir_paradas' ? c.omitir : c.parar).add(String(p.parada));
    }
    return mapa;
  };

  for (;;) {
    let ctl = {};
    try { ctl = await controles(); } catch (err) { console.log(`No se pudieron leer las acciones (${err.message})`); }
    for (const e of flota) await enviar(e, avanzar(e, ctl[e.id], INCUMPLE));
    await pausa(INTERVALO);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
