import { NextResponse } from 'next/server';
import { conectar } from '@/lib/db';
import { sesion } from '@/lib/panel';
import { Accion, Chofer } from '@/models/index.js';

const resp = (error, status) => NextResponse.json({ error }, { status });

// Ciclo de vida: propuesta -> emitida (supervisor aprueba) -> confirmada (chofer). O propuesta -> rechazada.
export async function POST(req, { params }) {
  const s = await sesion();
  if (!s) return resp('No autorizado.', 401);
  const { orden } = await req.json();
  await conectar();
  const a = await Accion.findById(params.id);
  if (!a) return resp('Acción no encontrada.', 404);
  const ahora = new Date();

  if (orden === 'aprobar' || orden === 'rechazar') {
    if (!['admin', 'supervisor'].includes(s.rol)) return resp('Solo un supervisor puede aprobar o rechazar.', 403);
    if (a.tipo !== 'omitir_paradas') return resp('Se decide sobre la acción de omitir; la obligación va enlazada.', 400);
    if (a.estado !== 'propuesta') return resp('La acción ya no está en estado propuesta.', 409);
    if (a.venceEn < ahora) return resp('La acción venció y ya no puede decidirse.', 409);
    const ids = [a._id, a.accionEnlazada].filter(Boolean);   // al aprobar, se emite también la obligación de la siguiente unidad
    const cambio = orden === 'aprobar' ? { estado: 'emitida', emitidaEn: ahora, aprobadaPor: s.id } : { estado: 'rechazada', aprobadaPor: s.id };
    await Accion.updateMany({ _id: { $in: ids } }, { $set: cambio });
    return NextResponse.json({ ok: true });
  }

  if (orden === 'confirmar') {
    if (s.rol !== 'chofer') return resp('Solo el chofer puede confirmar.', 403);
    const chofer = await Chofer.findOne({ usuario: s.id });
    if (!chofer || String(a.chofer) !== String(chofer._id)) return resp('Esta acción no está dirigida a ti.', 403);
    if (a.estado !== 'emitida') return resp('La acción no está pendiente de confirmación.', 409);
    if (a.venceEn < ahora) return resp('La acción venció.', 409);
    a.estado = 'confirmada';
    await a.save();
    return NextResponse.json({ ok: true });
  }
  return resp('Orden no válida.', 400);
}
