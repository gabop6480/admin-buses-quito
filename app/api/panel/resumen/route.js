import { NextResponse } from 'next/server';
import { conectar } from '@/lib/db';
import { sesion } from '@/lib/panel';
import { DatoTiempoReal, Unidad, Parada, Accion, Chofer, Ruta } from '@/models/index.js';

// Total de acciones por unidad o por chofer, agrupado por estado
async function conteo(campo) {
  const filas = await Accion.aggregate([
    { $match: { [campo]: { $ne: null } } },
    { $group: { _id: { k: '$' + campo, e: '$estado' }, n: { $sum: 1 } } },
  ]);
  const m = new Map();
  for (const f of filas) {
    const o = m.get(String(f._id.k)) || { total: 0, emitidas: 0, ejecutadas: 0, incumplidas: 0, rechazadas: 0 };
    o.total += f.n;
    if (['emitida', 'confirmada'].includes(f._id.e)) o.emitidas += f.n;
    if (f._id.e === 'ejecutada') o.ejecutadas += f.n;
    if (f._id.e === 'incumplida') o.incumplidas += f.n;
    if (f._id.e === 'rechazada') o.rechazadas += f.n;
    m.set(String(f._id.k), o);
  }
  return m;
}

export async function GET() {
  const s = await sesion();
  if (!s || !['admin', 'supervisor'].includes(s.rol)) return NextResponse.json({ error: 'No autorizado.' }, { status: 401 });
  await conectar();

  // Última lectura de cada unidad en los últimos 2 minutos (pipeline de agregación sobre la serie de tiempo)
  const ultimas = await DatoTiempoReal.aggregate([
    { $match: { instante: { $gte: new Date(Date.now() - 120000) } } },
    { $sort: { instante: -1 } },
    { $group: { _id: '$unidad', ultimo: { $first: '$$ROOT' } } },
  ]);
  const unidades = await Unidad.find({ _id: { $in: ultimas.map((u) => u._id) } }).populate('ruta', 'codigo nombre');
  const paradas = await Parada.find({ _id: { $in: ultimas.map((u) => u.ultimo.paradaSiguiente) } }).select('nombre');
  const nombreParada = new Map(paradas.map((p) => [String(p._id), p.nombre]));
  const porId = new Map(unidades.map((u) => [String(u._id), u]));

  const filas = ultimas.flatMap((u) => {
    const un = porId.get(String(u._id));
    if (!un) return [];
    const l = u.ultimo;
    return [{ placa: un.placa, ruta: un.ruta?.codigo ?? '-', capacidad: un.capacidad, aBordo: l.pasajerosABordo,
      pct: Math.round((l.pasajerosABordo / un.capacidad) * 100), velocidad: Math.round(l.velocidad),
      esperando: l.pasajerosEsperando, lat: l.ubicacion.coordinates[1], lng: l.ubicacion.coordinates[0], siguiente: nombreParada.get(String(l.paradaSiguiente)) ?? '-' }];
  }).sort((a, b) => a.ruta.localeCompare(b.ruta) || a.placa.localeCompare(b.placa));

  // Recorrido de cada ruta con unidades activas, para dibujarlo en el mapa
  const rutasDb = await Ruta.find({ _id: { $in: unidades.map((u) => u.ruta?._id).filter(Boolean) } }).populate('paradas.parada', 'nombre ubicacion');
  const rutas = rutasDb.map((r) => ({
    codigo: r.codigo,
    paradas: [...r.paradas].sort((a, b) => a.orden - b.orden).filter((p) => p.parada?.ubicacion?.coordinates)
      .map((p) => ({ nombre: p.parada.nombre, lat: p.parada.ubicacion.coordinates[1], lng: p.parada.ubicacion.coordinates[0] })),
  }));

  const grupos = {};
  for (const f of filas) (grupos[f.ruta] ||= []).push(f.pct);
  const media = (v) => Math.round(v.reduce((a, b) => a + b, 0) / v.length);
  const porRuta = Object.entries(grupos).map(([ruta, v]) => ({ ruta, unidades: v.length, promedio: media(v) }));

  const [cu, cc] = await Promise.all([conteo('unidad'), conteo('chofer')]);
  const [us, chs] = await Promise.all([
    Unidad.find({ _id: { $in: [...cu.keys()] } }).select('placa'),
    Chofer.find({ _id: { $in: [...cc.keys()] } }).select('nombre apellido'),
  ]);
  const porUnidad = us.map((u) => ({ nombre: u.placa, ...cu.get(String(u._id)) })).sort((a, b) => a.nombre.localeCompare(b.nombre));
  const porChofer = chs.map((c) => ({ nombre: `${c.nombre} ${c.apellido}`, ...cc.get(String(c._id)) })).sort((a, b) => a.nombre.localeCompare(b.nombre));
  const pendientes = await Accion.countDocuments({ tipo: 'omitir_paradas', estado: 'propuesta', venceEn: { $gt: new Date() } });

  return NextResponse.json({ unidades: filas, rutas, promedio: filas.length ? media(filas.map((f) => f.pct)) : 0, porRuta, porUnidad, porChofer, pendientes });
}
