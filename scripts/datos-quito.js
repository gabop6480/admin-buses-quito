// Datos de la presentación: rutas basadas en lugares conocidos de Quito y personal FICTICIO.
// Las coordenadas de los puntos de referencia son aproximadas; las paradas intermedias se interpolan entre ellos.
import { distanciaKm } from '../lib/reglas.js';
import { cedulaValida } from '../lib/validators.js';

export const TIPOS = [
  { nombre: 'Convencional urbano', permiteOmitirParada: true, maxParadasOmitidas: 2, umbralOcupacion: 90, velocidadMaxima: 40 },
  { nombre: 'Troncal (corredor exclusivo)', permiteOmitirParada: false, maxParadasOmitidas: 0, umbralOcupacion: 95, velocidadMaxima: 50 },
  { nombre: 'Alimentador', permiteOmitirParada: true, maxParadasOmitidas: 1, umbralOcupacion: 85, velocidadMaxima: 30 },
];

// [nombre, longitud, latitud]
const ANCLAS = {
  carapungo: ['Terminal Carapungo', -78.4478, -0.0963],
  ofelia: ['Estación La Ofelia', -78.4900, -0.1180],
  atahualpa: ['Estadio Olímpico Atahualpa', -78.4845, -0.1655],
  carolina: ['Parque La Carolina', -78.4838, -0.1824],
  ejido: ['Parque El Ejido', -78.4997, -0.2126],
  plaza: ['Plaza Grande', -78.5122, -0.2200],
  marin: ['La Marín', -78.5090, -0.2195],
  recreo: ['Estación El Recreo', -78.5217, -0.2558],
  quitumbe: ['Terminal Terrestre Quitumbe', -78.5497, -0.2963],
};

export const RUTAS = [
  { codigo: 'C-01', nombre: 'Carapungo – La Carolina', tipo: 'Convencional urbano', anclas: ['carapungo', 'ofelia', 'atahualpa', 'carolina'], capacidad: 80,
    placas: ['PBA-4101', 'PBA-4102', 'PBA-4103', 'PBA-4104'] },
  { codigo: 'T-02', nombre: 'La Marín – Quitumbe', tipo: 'Troncal (corredor exclusivo)', anclas: ['marin', 'recreo', 'quitumbe'], capacidad: 90,
    placas: ['PBC-4201', 'PBC-4202', 'PBC-4203'] },
  { codigo: 'A-03', nombre: 'Plaza Grande – La Carolina', tipo: 'Alimentador', anclas: ['plaza', 'ejido', 'carolina'], capacidad: 50,
    placas: ['PCD-4301', 'PCD-4302', 'PCD-4303'] },
];

const r5 = (x) => Math.round(x * 1e5) / 1e5;

// Paradas de una ruta: los puntos de referencia reales y paradas intermedias cada ~0,9 km
export function paradasDeRuta(ruta, maxKm = 0.9) {
  const ancla = (k) => ({ codigo: `QUI-${k.toUpperCase()}`, nombre: ANCLAS[k][0], lng: ANCLAS[k][1], lat: ANCLAS[k][2] });
  const out = [ancla(ruta.anclas[0])];
  for (let i = 0; i < ruta.anclas.length - 1; i++) {
    const [na, lngA, latA] = ANCLAS[ruta.anclas[i]], [nb, lngB, latB] = ANCLAS[ruta.anclas[i + 1]];
    const tramos = Math.ceil(distanciaKm([lngA, latA], [lngB, latB]) / maxKm);
    for (let k = 1; k < tramos; k++) {
      const f = k / tramos;
      out.push({ codigo: `${ruta.codigo}-T${i + 1}-${k}`, nombre: `Tramo ${na} – ${nb} (${k})`, lng: r5(lngA + (lngB - lngA) * f), lat: r5(latA + (latB - latA) * f) });
    }
    out.push(ancla(ruta.anclas[i + 1]));
  }
  return out;
}

// Choferes FICTICIOS. Las cédulas se generan con el algoritmo de módulo 10, pero no pertenecen a las personas de la lista.
function cedula(base) {
  const suma = [...base].reduce((acc, d, i) => { let v = +d * (i % 2 === 0 ? 2 : 1); if (v > 9) v -= 9; return acc + v; }, 0);
  const c = base + ((10 - (suma % 10)) % 10);
  if (!cedulaValida(c)) throw new Error('Cédula generada inválida: ' + c);
  return c;
}
const NOMBRES = [
  ['Carlos', 'Andrade'], ['Luis', 'Moreno'], ['Jorge', 'Castillo'], ['Marco', 'Paredes'], ['Diego', 'Salazar'],
  ['Fernando', 'Cevallos'], ['Wilson', 'Erazo'], ['Patricio', 'Vega'], ['Henry', 'Guamán'], ['Edison', 'Tipán'],
];
export const CHOFERES = NOMBRES.map(([nombre, apellido], i) => ({
  nombre, apellido, cedula: cedula(`1700010${String(i + 1).padStart(2, '0')}`),
  email: `${nombre.toLowerCase()}.${apellido.toLowerCase().replace('á', 'a')}@buses.local`,
  mesesLicencia: 12 + i * 2,
}));

export const SUPERVISORES = [
  { nombre: 'Laura', apellido: 'Mena', email: 'supervisor1@buses.local' },
  { nombre: 'Pablo', apellido: 'Ortiz', email: 'supervisor2@buses.local' },
];
