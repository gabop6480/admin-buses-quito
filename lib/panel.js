import { cookies } from 'next/headers';
import { verificar } from './auth.js';

// Sesión del usuario a partir de la cookie httpOnly
export async function sesion() {
  const token = cookies().get('token')?.value;
  return token ? verificar(token) : null;
}
