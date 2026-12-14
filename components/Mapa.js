'use client';
import { useEffect, useRef } from 'react';

const CSS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
const JS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
const COLORES = ['#2563eb', '#9333ea', '#0d9488', '#ea580c'];

// Carga Leaflet desde el CDN una sola vez
function cargarLeaflet() {
  if (window.L) return Promise.resolve(window.L);
  if (window.__leaflet) return window.__leaflet;
  if (!document.querySelector(`link[href="${CSS}"]`)) {
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = CSS; document.head.appendChild(l);
  }
  window.__leaflet = new Promise((ok, fallo) => {
    const s = document.createElement('script'); s.src = JS; s.onload = () => ok(window.L); s.onerror = fallo; document.head.appendChild(s);
  });
  return window.__leaflet;
}

const colorOcupacion = (pct) => (pct >= 90 ? '#dc2626' : pct >= 70 ? '#f59e0b' : '#16a34a');

// Mapa en vivo: recorrido de cada ruta y una unidad por punto, coloreada según su ocupación
export default function Mapa({ unidades, rutas }) {
  const div = useRef(null);
  const est = useRef({ mapa: null, capa: null, ajustado: false });

  useEffect(() => {
    let vivo = true;
    cargarLeaflet().then((L) => {
      if (!vivo || !div.current || est.current.mapa) return;
      const mapa = L.map(div.current).setView([-0.18, -78.48], 12);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(mapa);
      est.current.mapa = mapa; est.current.capa = L.layerGroup().addTo(mapa);
      est.current.dibujar?.();
    }).catch(() => {});
    return () => { vivo = false; est.current.mapa?.remove(); est.current.mapa = null; };
  }, []);

  useEffect(() => {
    const dibujar = () => {
      const { mapa, capa } = est.current;
      const L = window.L;
      if (!mapa || !capa || !L) return;
      capa.clearLayers();
      const puntos = [];
      rutas.forEach((r, i) => {
        const ll = r.paradas.map((p) => [p.lat, p.lng]);
        L.polyline(ll, { color: COLORES[i % COLORES.length], weight: 3, opacity: 0.6 }).bindTooltip(`Ruta ${r.codigo}`, { sticky: true }).addTo(capa);
        r.paradas.forEach((p) => L.circleMarker([p.lat, p.lng], { radius: 3, color: '#475569', fillOpacity: 1 }).bindTooltip(p.nombre).addTo(capa));
        puntos.push(...ll);
      });
      unidades.forEach((u) => {
        L.circleMarker([u.lat, u.lng], { radius: 9, color: '#111827', weight: 2, fillColor: colorOcupacion(u.pct), fillOpacity: 0.95 })
          .bindTooltip(`${u.placa} · ${u.pct} % · ${u.velocidad} km/h`).addTo(capa);
        puntos.push([u.lat, u.lng]);
      });
      if (!est.current.ajustado && puntos.length) { mapa.fitBounds(puntos, { padding: [30, 30] }); est.current.ajustado = true; }
    };
    est.current.dibujar = dibujar;
    dibujar();
  }, [unidades, rutas]);

  return (
    <div>
      <div ref={div} className="mapa" />
      <div className="leyenda"><i style={{ background: '#16a34a' }} /> menos de 70 % <i style={{ background: '#f59e0b' }} /> 70–89 % <i style={{ background: '#dc2626' }} /> 90 % o más</div>
    </div>
  );
}
