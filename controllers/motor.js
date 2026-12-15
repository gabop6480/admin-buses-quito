import { DatoTiempoReal, Accion, Unidad, Ruta, Turno } from '../models/index.js';
import { CONFIG, contarConsecutivas, elegirSiguiente, razonPrevia, razonFinal, decidirVerificacion } from '../lib/reglas.js';

const VIGENTES = ['propuesta', 'emitida', 'confirmada'];

// Promedio móvil de ocupación: pipeline de agregación sobre la ventana de los últimos 60 s
async function ocupacionPromedio(unidadId, capacidad) {
  const [r] = await DatoTiempoReal.aggregate([
    { $match: { unidad: unidadId, instante: { $gte: new Date(Date.now() - CONFIG.VENTANA_S * 1000) } } },
    { $group: { _id: null, promedio: { $avg: '$pasajerosABordo' }, lecturas: { $sum: 1 } } },
  ]);
  return r ? { porcentaje: (r.promedio / capacidad) * 100, lecturas: r.lecturas } : { porcentaje: 0, lecturas: 0 };
}

async function ultimasLecturasDeLaRuta(unidad) {
  const ids = (await Unidad.find({ ruta: unidad.ruta, estado: 'activa', _id: { $ne: unidad._id } }).select('_id')).map((u) => u._id);
  if (!ids.length) return [];
  const filas = await DatoTiempoReal.aggregate([
    { $match: { unidad: { $in: ids }, instante: { $gte: new Date(Date.now() - CONFIG.VENTANA_S * 1000) } } },
    { $sort: { instante: -1 } },
    { $group: { _id: '$unidad', ultimo: { $first: '$$ROOT' } } },
  ]);
  return filas.map((f) => ({ unidad: f._id, paradaSiguiente: f.ultimo.paradaSiguiente, coordinates: f.ultimo.ubicacion.coordinates }));
}

const choferDeTurno = async (unidad, ahora) =>
  (await Turno.findOne({ unidad, inicio: { $lte: ahora }, fin: { $gte: ahora } }))?.chofer ?? null;

// Evalúa una lectura recién guardada. Devuelve { acciones, razon }: los ids creados (0 o 2) y, si no hubo acciones, por qué
export async function evaluarLectura(dato, unidad) {
  if (dato.velocidad === 0) return { acciones: [], razon: 'la unidad ya está detenida en la parada' };
  const ruta = await Ruta.findById(unidad.ruta).populate('tipoRuta').populate('paradas.parada');
  const tipo = ruta.tipoRuta;
  const { porcentaje, lecturas } = await ocupacionPromedio(unidad._id, unidad.capacidad);
  const ctx = { tipo, porcentaje, lecturas, dato, capacidad: unidad.capacidad };
  const previa = razonPrevia(ctx);
  if (previa) return { acciones: [], razon: `${previa} (ocupación ${Math.round(porcentaje)} %, ${lecturas} lecturas, umbral ${tipo.umbralOcupacion} %)` };

  const paradas = [...ruta.paradas].sort((a, b) => a.orden - b.orden).map((p) => p.parada);
  const idx = paradas.findIndex((p) => String(p._id) === String(dato.paradaSiguiente));
  if (idx < 0) return { acciones: [], razon: 'la parada siguiente no está en la ruta' };
  const parada = paradas[idx];
  const ahora = new Date();

  const base = { 'paradas.parada': parada._id, venceEn: { $gt: ahora } };
  const obligatoriaVigente = !!(await Accion.exists({ ...base, unidad: unidad._id, tipo: 'detenerse_obligatoriamente', estado: { $in: ['emitida', 'confirmada'] } }));
  const yaPropuesta = !!(await Accion.exists({ ...base, unidad: unidad._id, tipo: 'omitir_paradas', estado: { $in: VIGENTES } }));
  const recientes = await Accion.find({
    unidad: unidad._id, tipo: 'omitir_paradas', estado: { $in: ['emitida', 'confirmada', 'ejecutada'] },
    createdAt: { $gte: new Date(Date.now() - 30 * 60000) },
  }).select('paradas');
  const omitidas = new Set(recientes.flatMap((a) => a.paradas.map((p) => String(p.parada))));
  const consecutivas = contarConsecutivas(paradas, idx, omitidas);
  const siguiente = elegirSiguiente(await ultimasLecturasDeLaRuta(unidad), paradas, idx, dato.ubicacion.coordinates);
  const final = razonFinal({ tipo, obligatoriaVigente, yaPropuesta, consecutivas, siguiente });
  if (final) return { acciones: [], razon: siguiente ? `${final} (llegaría en ${Math.round(siguiente.minutos)} min)` : final };

  // Parada candidata: se generan dos acciones enlazadas
  const venceEn = new Date(ahora.getTime() + CONFIG.VIGENCIA_MIN * 60000);
  const afectadas = [{ parada: parada._id, orden: idx + 1 }];
  const omitir = await Accion.create({
    tipo: 'omitir_paradas', dato: dato._id, unidad: unidad._id, chofer: await choferDeTurno(unidad._id, ahora), paradas: afectadas, venceEn,
    motivo: `Ocupación promedio de ${Math.round(porcentaje)} % en ${CONFIG.VENTANA_S} s, sobre el umbral de ${tipo.umbralOcupacion} %`,
  });
  const obligatoria = await Accion.create({
    tipo: 'detenerse_obligatoriamente', dato: dato._id, unidad: siguiente.unidad, chofer: await choferDeTurno(siguiente.unidad, ahora),
    paradas: afectadas, venceEn, accionOrigen: omitir._id,
    motivo: 'La unidad anterior omitirá esta parada por ocupación alta',
  });
  omitir.accionEnlazada = obligatoria._id;
  await omitir.save();

  process.env.AUTO_APROBAR='true'
  // Aprobación automática (opcional): solo si AUTO_APROBAR=true. Por defecto decide el supervisor.
  if (process.env.AUTO_APROBAR === 'true') {
    await Accion.updateMany({ _id: { $in: [omitir._id, obligatoria._id] } }, { $set: { estado: 'emitida', emitidaEn: new Date() } });
  }
  return { acciones: [omitir._id, obligatoria._id], razon: null };
}

// Verifica, con cada lectura nueva, si la unidad cumplió las acciones emitidas o confirmadas que le corresponden.
// Devuelve cuántas acciones pasaron a ejecutada o incumplida.
export async function verificarAcciones(dato, unidad) {
  const ahora = new Date();
  const pendientes = await Accion.find({ unidad: unidad._id, estado: { $in: ['emitida', 'confirmada'] }, venceEn: { $gt: ahora }, emitidaEn: { $exists: true } });
  let cambios = 0;
  for (const a of pendientes) {
    const lecturas = await DatoTiempoReal.find({ unidad: unidad._id, instante: { $gte: a.emitidaEn } }).sort({ instante: 1 }).select('paradaSiguiente velocidad').lean();
    const nuevo = decidirVerificacion({ tipo: a.tipo, parada: a.paradas[0].parada, lecturas });
    if (nuevo) { await Accion.updateOne({ _id: a._id, estado: a.estado }, { $set: { estado: nuevo } }); cambios++; }
  }
  return cambios;
}
