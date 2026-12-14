'use client';
import { useEffect, useState, useCallback } from 'react';

const TIPO = { omitir_paradas: 'Omitir paradas', detenerse_obligatoriamente: 'Detenerse obligatoriamente' };
const ESTADO = { propuesta: 'Propuesta', emitida: 'Emitida', confirmada: 'Confirmada', ejecutada: 'Ejecutada', incumplida: 'Incumplida', rechazada: 'Rechazada' };
const persona = (p) => (p ? `${p.nombre} ${p.apellido}` : 'sin turno vigente');
const vencida = (a) => ['propuesta', 'emitida'].includes(a.estado) && new Date(a.venceEn) < new Date();

function Paradas({ a }) {
  return <p>{[...a.paradas].sort((x, y) => x.orden - y.orden).map((p) => <span className="chip" key={p.parada?._id}>{p.parada?.nombre}</span>)}</p>;
}

export default function PanelAcciones({ modo, extra }) {
  const [acciones, setAcciones] = useState([]);
  const [error, setError] = useState('');
  const [listo, setListo] = useState(false);

  const cargar = useCallback(async () => {
    try {
      const r = await fetch('/api/panel/acciones');
      if (r.status === 401) { window.location.href = '/login'; return; }
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      setAcciones(d); setListo(true);
    } catch (e) { setError(e.message); }
  }, []);
  // Cambios en tiempo real por SSE (Change Streams); si el flujo falla, queda el sondeo cada 10 s como respaldo
  useEffect(() => {
    cargar();
    const t = setInterval(cargar, 10000);
    let es;
    try {
      es = new EventSource('/api/panel/eventos');
      es.addEventListener('cambio', cargar);
    } catch {}
    return () => { clearInterval(t); es?.close(); };
  }, [cargar]);

  async function ordenar(id, orden) {
    setError('');
    const r = await fetch(`/api/panel/acciones/${id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ orden }) });
    if (!r.ok) setError((await r.json().catch(() => ({}))).error || 'Error inesperado.');
    cargar();
  }

  const supervisor = modo === 'supervisor';
  const lista = supervisor ? [...acciones].sort((a, b) => (b.estado === 'propuesta') - (a.estado === 'propuesta')) : acciones;

  return (
    <div className="panel">
      <div className="cab">
        <h2>{supervisor ? 'Acciones de control' : 'Mi turno · acciones para mi unidad'}</h2>
        <form action="/api/auth/logout" method="post"><button>Cerrar sesión</button></form>
      </div>
      {error && <p className="error">{error}</p>}
      {extra}
      {supervisor && <h3>Acciones de control</h3>}
      {listo && lista.length === 0 && <div className="vacio">{supervisor ? 'Todavía no hay acciones propuestas. Aparecen cuando una unidad supera el umbral de ocupación.' : 'No tienes acciones pendientes.'}</div>}
      {lista.map((a) => {
        const v = vencida(a);
        return (
          <div className={`card ${v ? 'vencida' : a.estado}`} key={a._id}>
            <span className="estado">{v ? 'Vencida' : ESTADO[a.estado]}</span>
            <h3>{TIPO[a.tipo]} · {a.unidad?.placa}</h3>
            {supervisor && <p>Chofer: {persona(a.chofer)}</p>}
            <p>{a.motivo}</p>
            <Paradas a={a} />
            <p><small>Vence a las {new Date(a.venceEn).toLocaleTimeString()}</small></p>
            {supervisor && a.accionEnlazada && (
              <div className="enlace">Acción enlazada: <b>{TIPO[a.accionEnlazada.tipo]}</b> para {a.accionEnlazada.unidad?.placa} (chofer: {persona(a.accionEnlazada.chofer)})</div>
            )}
            {supervisor && a.estado === 'propuesta' && !v && (
              <div className="btns">
                <button className="btn pri" onClick={() => ordenar(a._id, 'aprobar')}>Aprobar</button>
                <button className="btn pel" onClick={() => ordenar(a._id, 'rechazar')}>Rechazar</button>
              </div>
            )}
            {!supervisor && a.estado === 'emitida' && !v && (
              <div className="btns"><button className="btn pri" onClick={() => ordenar(a._id, 'confirmar')}>Confirmar acción</button></div>
            )}
          </div>
        );
      })}
    </div>
  );
}
