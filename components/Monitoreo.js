'use client';
import { useEffect, useState } from 'react';
import Mapa from './Mapa';

function Conteos({ titulo, filas }) {
  if (!filas.length) return null;
  return (
    <>
      <h3>{titulo}</h3>
      <table>
        <thead><tr><th></th><th>Total</th><th>Emitidas</th><th>Ejecutadas</th><th>Incumplidas</th><th>Rechazadas</th></tr></thead>
        <tbody>{filas.map((f) => <tr key={f.nombre}><td>{f.nombre}</td><td>{f.total}</td><td>{f.emitidas}</td><td>{f.ejecutadas}</td><td>{f.incumplidas}</td><td>{f.rechazadas}</td></tr>)}</tbody>
      </table>
    </>
  );
}

export default function Monitoreo() {
  const [d, setD] = useState(null);
  // actualización periódica cada 3 s
  useEffect(() => {
    const cargar = async () => { try { const r = await fetch('/api/panel/resumen'); if (r.ok) setD(await r.json()); } catch {} };
    cargar();
    const t = setInterval(cargar, 3000);
    return () => clearInterval(t);
  }, []);
  if (!d) return null;

  return (
    <section className="monitoreo">
      <h3>Monitoreo en tiempo real</h3>
      <div className="kpis">
        <div className="kpi"><b>{d.unidades.length}</b><span>Unidades activas</span></div>
        <div className="kpi"><b>{d.promedio} %</b><span>Ocupación promedio</span></div>
        <div className="kpi"><b>{d.pendientes}</b><span>Acciones pendientes</span></div>
      </div>
      <Mapa unidades={d.unidades} rutas={d.rutas ?? []} />
      {d.unidades.length === 0 ? <div className="vacio">No hay lecturas en los últimos 2 minutos. Inicia el simulador de flota.</div> : (
        <table>
          <thead><tr><th>Unidad</th><th>Ruta</th><th>Ocupación</th><th>Velocidad</th><th>Esperando</th><th>Siguiente parada</th></tr></thead>
          <tbody>
            {d.unidades.map((u) => (
              <tr key={u.placa}>
                <td>{u.placa}</td><td>{u.ruta}</td>
                <td><div className="barra"><i className={u.pct >= 90 ? 'alta' : ''} style={{ width: `${Math.min(u.pct, 100)}%` }} /></div>{u.aBordo}/{u.capacidad} ({u.pct} %)</td>
                <td>{u.velocidad} km/h</td><td>{u.esperando}</td><td>{u.siguiente}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <h3>Ocupación promedio por ruta</h3>
      <table>
        <thead><tr><th>Ruta</th><th>Unidades</th><th>Ocupación promedio</th></tr></thead>
        <tbody>{d.porRuta.map((r) => <tr key={r.ruta}><td>{r.ruta}</td><td>{r.unidades}</td><td>{r.promedio} %</td></tr>)}</tbody>
      </table>
      <Conteos titulo="Acciones por unidad" filas={d.porUnidad} />
      <Conteos titulo="Acciones por chofer" filas={d.porChofer} />
    </section>
  );
}
