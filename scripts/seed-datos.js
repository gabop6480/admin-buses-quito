// Carga los datos de la presentación (ver scripts/datos-quito.js).
// Es idempotente: se puede ejecutar varias veces sin duplicar, y no borra ni modifica tus datos existentes.
// Uso: node --env-file=.env.local scripts/seed-datos.js
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { Rol, Usuario, TipoRuta, Parada, Ruta, Unidad, Chofer, Turno } from '../models/index.js';
import { TIPOS, RUTAS, CHOFERES, SUPERVISORES, paradasDeRuta } from './datos-quito.js';

const crear = (Modelo, filtro, datos) => Modelo.findOneAndUpdate(filtro, { $setOnInsert: datos }, { upsert: true, new: true });

await mongoose.connect(process.env.MONGODB_URI);
const ahora = new Date();

const rol = {};
for (const [codigo, nombre] of [['admin', 'Administrador'], ['supervisor', 'Supervisor'], ['chofer', 'Chofer']]) rol[codigo] = await crear(Rol, { codigo }, { nombre });

const tipos = {};
for (const t of TIPOS) tipos[t.nombre] = await crear(TipoRuta, { nombre: t.nombre }, t);

const hashChofer = await bcrypt.hash('Chofer12345', 10);
const hashSup = await bcrypt.hash('Supervisor12345', 10);
for (const s of SUPERVISORES) await crear(Usuario, { email: s.email }, { nombre: s.nombre, apellido: s.apellido, password: hashSup, rol: rol.supervisor._id });

let n = 0, paradasTotal = 0;
for (const r of RUTAS) {
  const paradas = [];
  for (const p of paradasDeRuta(r)) paradas.push(await crear(Parada, { codigo: p.codigo }, { nombre: p.nombre, ubicacion: { type: 'Point', coordinates: [p.lng, p.lat] } }));
  paradasTotal += paradas.length;
  const ruta = await crear(Ruta, { codigo: r.codigo }, { nombre: r.nombre, tipoRuta: tipos[r.tipo]._id, paradas: paradas.map((p, i) => ({ parada: p._id, orden: i + 1 })) });

  for (const [i, placa] of r.placas.entries()) {
    const c = CHOFERES[n++];
    const usuario = await crear(Usuario, { email: c.email }, { nombre: c.nombre, apellido: c.apellido, password: hashChofer, rol: rol.chofer._id });
    const vigencia = new Date(ahora.getFullYear(), ahora.getMonth() + c.mesesLicencia, ahora.getDate());
    const chofer = await crear(Chofer, { cedula: c.cedula }, { nombre: c.nombre, apellido: c.apellido, tipoLicencia: 'D', vigenciaLicencia: vigencia, estado: 'activo', usuario: usuario._id });
    const unidad = await crear(Unidad, { placa }, { capacidad: r.capacidad, estado: 'activa', claveDispositivo: `GPS-${r.codigo}-${String(i + 1).padStart(2, '0')}`, ruta: ruta._id });
    // un turno de ayer (historial) y uno vigente durante los próximos 3 días
    if (!(await Turno.exists({ unidad: unidad._id, chofer: chofer._id }))) {
      await Turno.create({ unidad: unidad._id, chofer: chofer._id, inicio: new Date(ahora - 30 * 3600e3), fin: new Date(ahora - 18 * 3600e3) });
      await Turno.create({ unidad: unidad._id, chofer: chofer._id, inicio: new Date(ahora - 3600e3), fin: new Date(+ahora + 72 * 3600e3) });
    }
  }
}

console.log('Datos de la presentación listos:');
console.log(`  ${TIPOS.length} tipos de ruta, ${RUTAS.length} rutas, ${paradasTotal} paradas (puntos compartidos entre rutas incluidos)`);
console.log(`  ${n} unidades con clave de dispositivo (GPS-C-01-01, ...), ${n} choferes ficticios y ${SUPERVISORES.length} supervisores`);
console.log('  Contraseñas: choferes Chofer12345 · supervisores Supervisor12345');
await mongoose.disconnect();
