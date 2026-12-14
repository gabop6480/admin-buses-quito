// Reglas de decisión del motor de acciones. Son funciones puras (sin base de datos) para poder probarlas solas.

export const CONFIG = {
  VENTANA_S: 60,          // ventana del promedio móvil de ocupación
  MIN_LECTURAS: 3,        // lecturas mínimas en la ventana, para no reaccionar a picos aislados
  VIGENCIA_MIN: 10,       // minutos de vigencia de una acción
  VELOCIDAD_KMH: 20,      // velocidad supuesta para estimar la llegada de la siguiente unidad
  ESPERA_MAX_MIN: 5,      // llegada máxima "razonable" de la siguiente unidad
};

export function distanciaKm([lng1, lat1], [lng2, lat2]) {
  const rad = (g) => (g * Math.PI) / 180;
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}

// Paradas omitidas seguidas inmediatamente antes de la parada idx
export function contarConsecutivas(paradas, idx, omitidas) {
  let n = 0;
  for (let i = 1; i < paradas.length; i++) {
    if (!omitidas.has(String(paradas[(idx - i + paradas.length) % paradas.length]._id))) break;
    n++;
  }
  return n;
}

// ultimas: última lectura reciente de las otras unidades de la ruta: { unidad, paradaSiguiente, coordinates }
// Devuelve la unidad que viene detrás, con los minutos estimados de llegada a la parada idx
export function elegirSiguiente(ultimas, paradas, idx, miCoordenadas) {
  const n = paradas.length, destino = paradas[idx].ubicacion.coordinates;
  const mia = distanciaKm(miCoordenadas, destino);
  let mejor = null;
  for (const u of ultimas) {
    const j = paradas.findIndex((p) => String(p._id) === String(u.paradaSiguiente));
    if (j < 0) continue;
    const dist = distanciaKm(u.coordinates, destino);
    let d = (idx - j + n) % n;
    if (d === 0 && dist <= mia) d = n;           // misma parada pero más cerca: va delante
    if (!mejor || d < mejor.d) mejor = { unidad: u.unidad, d, minutos: (dist / CONFIG.VELOCIDAD_KMH) * 60 };
  }
  return mejor;
}

// Condiciones baratas, antes de consultar acciones y otras unidades. Devuelve la razón de descarte o null
export function razonPrevia({ tipo, porcentaje, lecturas, dato, capacidad }) {
  if (dato.velocidad === 0) return 'la unidad ya está detenida en la parada';
  if (!tipo.permiteOmitirParada || tipo.maxParadasOmitidas < 1) return 'el tipo de ruta no permite omitir paradas';
  if (lecturas < CONFIG.MIN_LECTURAS || porcentaje <= tipo.umbralOcupacion) return 'la ocupación no supera el umbral';
  if (dato.paradaSolicitada) return 'un pasajero solicitó bajar en la parada';
  if (dato.pasajerosEsperando <= capacidad - dato.pasajerosABordo) return 'los pasajeros que esperan caben en la unidad';
  return null;
}

// Condiciones que dependen de otras acciones y de la siguiente unidad
export function razonFinal({ tipo, obligatoriaVigente, yaPropuesta, consecutivas, siguiente }) {
  if (obligatoriaVigente) return 'es una parada obligatoria vigente';
  if (yaPropuesta) return 'ya existe una acción para esta parada';
  if (consecutivas + 1 > tipo.maxParadasOmitidas) return 'se superaría el máximo de paradas omitidas consecutivas';
  if (!siguiente || siguiente.minutos > CONFIG.ESPERA_MAX_MIN) return 'la siguiente unidad no llega en un tiempo razonable';
  return null;
}

// Verificación de una acción emitida. lecturas: lecturas de la unidad posteriores a la emisión, en orden cronológico,
// con { paradaSiguiente, velocidad }. Devuelve 'ejecutada', 'incumplida' o null (aún no se puede decidir)
export function decidirVerificacion({ tipo, parada, lecturas }) {
  const objetivo = String(parada);
  const hacia = lecturas.filter((l) => String(l.paradaSiguiente) === objetivo);
  if (!hacia.length) return null;                                   // la unidad aún no llega a esa parada
  const paro = hacia.some((l) => l.velocidad === 0);
  const paso = String(lecturas[lecturas.length - 1].paradaSiguiente) !== objetivo;   // ya siguió a la parada posterior
  if (tipo === 'omitir_paradas') return paro ? 'incumplida' : paso ? 'ejecutada' : null;
  if (tipo === 'detenerse_obligatoriamente') return paro ? 'ejecutada' : paso ? 'incumplida' : null;
  return null;
}
