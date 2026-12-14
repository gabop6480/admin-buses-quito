// Revisa que la configuración permita al motor generar acciones. Solo lee la base de datos.
// Uso: node --env-file=.env.local scripts/diagnostico.js
import mongoose from 'mongoose';
import { Unidad, Ruta, DatoTiempoReal, Accion } from '../models/index.js';
import { CONFIG, distanciaKm } from '../lib/reglas.js';

let problemas = 0;
const ok = (m) => console.log('  [OK]  ' + m);
const mal = (m) => { problemas++; console.log('  [FALTA] ' + m); };

await mongoose.connect(process.env.MONGODB_URI);
const rutas = await Ruta.find().populate('tipoRuta').populate('paradas.parada');
if (!rutas.length) mal('No hay rutas creadas.');

for (const r of rutas) {
  console.log(`\nRuta ${r.codigo} · ${r.nombre}`);
  const t = r.tipoRuta;
  if (t?.permiteOmitirParada && t.maxParadasOmitidas >= 1) ok(`Tipo de ruta "${t.nombre}": permite omitir, umbral ${t.umbralOcupacion} %, máx. omitidas ${t.maxParadasOmitidas}`);
  else mal(`El tipo de ruta "${t?.nombre}" no permite omitir paradas o tiene máximo 0. Edítalo en Tipos de ruta.`);

  const ps = [...r.paradas].sort((a, b) => a.orden - b.orden).map((p) => p.parada);
  if (ps.length >= 3) ok(`${ps.length} paradas`); else mal(`Solo ${ps.length} paradas; usa 3 o más.`);
  let maxKm = 0;
  for (let i = 1; i < ps.length; i++) maxKm = Math.max(maxKm, distanciaKm(ps[i - 1].ubicacion.coordinates, ps[i].ubicacion.coordinates));
  const eta = (maxKm / CONFIG.VELOCIDAD_KMH) * 60;
  if (eta <= CONFIG.ESPERA_MAX_MIN) ok(`Distancia máxima entre paradas: ${maxKm.toFixed(2)} km (llegada estimada ${eta.toFixed(1)} min)`);
  else mal(`Hay paradas separadas ${maxKm.toFixed(2)} km (${eta.toFixed(1)} min): la siguiente unidad "no llegaría a tiempo". Acerca las coordenadas.`);

  const unidades = await Unidad.find({ ruta: r._id, estado: 'activa', claveDispositivo: { $exists: true, $ne: '' } });
  if (unidades.length >= 2) ok(`${unidades.length} unidades activas con clave: ${unidades.map((u) => `${u.placa} (cap. ${u.capacidad})`).join(', ')}`);
  else mal(`Hay ${unidades.length} unidad(es) activa(s) con clave de dispositivo; se necesitan 2 o más.`);
  for (const u of unidades) if (u.capacidad < 30) mal(`La unidad ${u.placa} tiene capacidad ${u.capacidad}; con menos de 30 el modo --alta no supera el 90 %.`);
}

const hace60 = new Date(Date.now() - CONFIG.VENTANA_S * 1000);
console.log('\nDatos');
const recientes = await DatoTiempoReal.countDocuments({ instante: { $gte: hace60 } });
console.log(`  Lecturas en el último minuto: ${recientes}${recientes ? '' : ' (el simulador no está enviando, o envía a otra base)'}`);
console.log(`  Acciones generadas en total: ${await Accion.countDocuments()}`);

console.log(problemas ? `\nHay ${problemas} cosa(s) por corregir antes de probar.` : '\nTodo listo para probar con: npm run simulador -- --alta --debug');
await mongoose.disconnect();
