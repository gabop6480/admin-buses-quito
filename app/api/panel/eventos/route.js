import { conectar } from '@/lib/db';
import { sesion } from '@/lib/panel';
import { Accion } from '@/models/index.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Server-Sent Events: avisa al panel cuando cambia cualquier acción (Change Streams de MongoDB).
// El flujo se cierra a los ~50 s y EventSource se reconecta solo (límite de duración de las funciones de Vercel).
export async function GET(req) {
  const s = await sesion();
  if (!s) return new Response('No autorizado', { status: 401 });
  await conectar();

  const enc = new TextEncoder();
  let cierre = () => {};
  const stream = new ReadableStream({
    start(ctrl) {
      let cerrado = false;
      const enviar = (t) => { if (!cerrado) { try { ctrl.enqueue(enc.encode(t)); } catch { cerrado = true; } } };
      let cs = null;
      const ping = setInterval(() => enviar(': ping\n\n'), 15000);
      const fin = setTimeout(() => cierre(), 50000);
      cierre = () => {
        if (cerrado) return;
        cerrado = true; clearInterval(ping); clearTimeout(fin);
        try { cs?.close(); } catch {}
        try { ctrl.close(); } catch {}
      };
      req.signal.addEventListener('abort', cierre);
      try {
        cs = Accion.watch([], { fullDocument: 'updateLookup' });
        cs.on('change', (c) => enviar(`event: cambio\ndata: ${JSON.stringify({ op: c.operationType, id: String(c.documentKey?._id) })}\n\n`));
        cs.on('error', () => { enviar('event: error\ndata: {}\n\n'); cierre(); });
        enviar('retry: 3000\nevent: listo\ndata: {}\n\n');
      } catch {
        enviar('event: error\ndata: {}\n\n'); cierre();
      }
    },
    cancel() { cierre(); },
  });
  return new Response(stream, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive' } });
}
