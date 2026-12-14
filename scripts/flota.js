// Lógica de movimiento de la flota simulada (sin base de datos, para poder probarla sola).

const alea = (a, b) => Math.floor(a + Math.random() * (b - a + 1));

function nuevaParada(e) {
  e.esperando = e.alta ? alea(15, 35) : alea(0, 12);
  e.solicitada = Math.random() < (e.alta ? 0.1 : 0.3);
}

// k = posición de la unidad dentro de su ruta: cada una arranca una parada detrás de la anterior
export function crearEstado(unidad, k, alta) {
  const paradas = [...unidad.ruta.paradas].sort((a, b) => a.orden - b.orden).map((p) => p.parada);
  const n = paradas.length;
  const cap = unidad.capacidad;
  const e = {
    id: String(unidad._id), placa: unidad.placa, clave: unidad.claveDispositivo, capacidad: cap, paradas, alta,
    siguiente: (((2 - k) % n) + n) % n,
    progreso: Math.random() * 0.5,
    aBordo: alta ? Math.floor(cap * 0.93) : alea(Math.floor(cap * 0.2), Math.floor(cap * 0.6)),
  };
  nuevaParada(e);
  return e;
}

const coord = (p) => ({ lng: p.ubicacion.coordinates[0], lat: p.ubicacion.coordinates[1] });

function lectura(e, pos, velocidad, parada, esperando) {
  return {
    claveDispositivo: e.clave, lat: pos.lat, lng: pos.lng, velocidad,
    pasajerosABordo: e.aBordo, pasajerosEsperando: esperando, paradaSolicitada: e.solicitada,
    paradaSiguiente: String(parada._id),
  };
}

// Avanza un paso y devuelve la lectura que enviaría el GPS de la unidad.
// ctl = { omitir: Set, parar: Set } con las paradas indicadas por acciones vigentes de esta unidad.
// incumple = probabilidad de que el chofer haga lo contrario de lo indicado.
export function avanzar(e, ctl = {}, incumple = 0) {
  const n = e.paradas.length;
  const destino = e.paradas[e.siguiente];
  const origen = e.paradas[(e.siguiente - 1 + n) % n];
  e.progreso += 0.15 + Math.random() * 0.15;

  if (e.progreso < 1) {
    const a = coord(origen), b = coord(destino);
    const pos = { lat: a.lat + (b.lat - a.lat) * e.progreso, lng: a.lng + (b.lng - a.lng) * e.progreso };
    return lectura(e, pos, alea(15, 45), destino, e.esperando);
  }

  // Llegó a la parada. Si hay una acción vigente, el chofer la cumple (o, con probabilidad "incumple", hace lo contrario)
  const id = String(destino._id);
  const debeOmitir = ctl.omitir?.has(id), debeParar = ctl.parar?.has(id);
  if ((debeOmitir && Math.random() >= incumple) || (debeParar && Math.random() < incumple)) {
    const lec = lectura(e, coord(destino), alea(15, 35), destino, e.esperando);   // pasa de largo, sin detenerse
    e.siguiente = (e.siguiente + 1) % n;
    e.progreso = 0;
    nuevaParada(e);
    return lec;
  }

  // Se detiene: baja y sube gente. Se reporta detenida (velocidad 0)
  const frac = e.solicitada ? alea(40, 70) : alea(15, 35);
  const baja = Math.max(e.solicitada ? 1 : 0, Math.floor((e.aBordo * frac) / 100));
  e.aBordo -= Math.min(baja, e.aBordo);
  const suben = Math.min(e.esperando, e.capacidad - e.aBordo);
  e.aBordo += suben;
  if (e.alta) e.aBordo = Math.max(e.aBordo, Math.floor(e.capacidad * 0.92));
  const lec = lectura(e, coord(destino), 0, destino, e.esperando - suben);

  e.siguiente = (e.siguiente + 1) % n;
  e.progreso = 0;
  nuevaParada(e);
  return lec;
}
