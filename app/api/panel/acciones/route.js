import { NextResponse } from 'next/server';
import { conectar } from '@/lib/db';
import { sesion } from '@/lib/panel';
import { Accion, Chofer } from '@/models/index.js';

const UNIDAD = { path: 'unidad', select: 'placa' };
const CHOFER = { path: 'chofer', select: 'nombre apellido' };

// Supervisor/admin: acciones de omitir (con su acción enlazada). Chofer: solo las emitidas dirigidas a él.
export async function GET() {
  const s = await sesion();
  if (!s || !['admin', 'supervisor', 'chofer'].includes(s.rol)) return NextResponse.json({ error: 'No autorizado.' }, { status: 401 });
  await conectar();
  let filtro = { tipo: 'omitir_paradas' };
  if (s.rol === 'chofer') {
    const chofer = await Chofer.findOne({ usuario: s.id });
    if (!chofer) return NextResponse.json([]);
    filtro = { chofer: chofer._id, estado: { $in: ['emitida', 'confirmada', 'ejecutada', 'incumplida'] } };
  }
  const acciones = await Accion.find(filtro).sort({ createdAt: -1 }).limit(40)
    .populate([UNIDAD, CHOFER, { path: 'paradas.parada', select: 'codigo nombre' }])
    .populate({ path: 'accionEnlazada', populate: [UNIDAD, CHOFER] });
  return NextResponse.json(acciones);
}
