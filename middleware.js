import { NextResponse } from 'next/server';
import { verificar } from './lib/auth.js';

// Acceso por rol: admin -> /admin y la API de administración; supervisor -> /supervisor; chofer -> /chofer
export async function middleware(req) {
  const { pathname } = req.nextUrl;
  const rol = (await verificar(req.cookies.get('token')?.value))?.rol;
  const permitido = pathname.startsWith('/supervisor') ? ['supervisor', 'admin'].includes(rol)
    : pathname.startsWith('/chofer') ? rol === 'chofer'
    : pathname.startsWith('/api/panel') ? ['admin', 'supervisor', 'chofer'].includes(rol)
    : rol === 'admin';
  if (permitido) return NextResponse.next();
  if (pathname.startsWith('/api')) return NextResponse.json({ error: 'No autorizado.' }, { status: 401 });
  return NextResponse.redirect(new URL('/login', req.url));
}

export const config = { matcher: ['/admin/:path*', '/supervisor/:path*', '/chofer/:path*', '/api/((?!auth|lecturas).*)'] };
