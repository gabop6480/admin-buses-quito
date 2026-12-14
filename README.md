# Administración · Monitoreo y control del transporte urbano de Quito

Módulo de administración (MVC) que alimenta el core del sistema de monitoreo en tiempo real de buses de Quito (SIU/SAE). Proyecto de Ingeniería Web, UDLA.

**Deploy:** https://admin-buses-quito.vercel.app/

## Qué administra

Usuarios y roles, tipos de ruta (umbral de ocupación, máximo de paradas omitidas), paradas, rutas (con paradas ordenadas), unidades, choferes y turnos. Estos datos son los que el core usa para generar acciones de control.

## Stack

Next.js 14 (App Router) · MongoDB + Mongoose · JWT en cookie httpOnly (jose) · bcryptjs

## Arquitectura MVC

| Capa | Carpeta | Contenido |
|---|---|---|
| Modelo | `models/` | Esquemas de Mongoose |
| Vista | `app/`, `lib/recursos.js` | Pantallas de administración y su configuración |
| Controlador | `controllers/crud.js`, `app/api/` | CRUD, validaciones y reglas de negocio |

## Requisitos de la tarea

- **Validación en back-end de un dato sensible:** la cédula del chofer se valida en `controllers/crud.js` (`choferes.preparar`) con `lib/validators.js` antes de grabar. También se validan en el servidor la contraseña (se guarda con hash), la placa, el umbral de ocupación y los choques de turnos.
- **Claves foráneas con dropdowns:** ningún formulario pide un ID a mano. En **Turnos** el dropdown de *Ruta* filtra el de *Unidad* (`/api/unidades?ruta=...`). Las rutas arman su lista de paradas con selectores ordenados.
- El servidor además verifica que cada clave foránea exista y bloquea eliminar registros con dependencias.

## Ejecutar en local

```bash
npm install
cp .env.example .env.local   # completa MONGODB_URI y JWT_SECRET
npm run seed                 # crea los roles y el usuario administrador
npm run dev                  # http://localhost:3000
```

Requiere Node 20 o superior. Ingresa con el correo y la contraseña de `ADMIN_EMAIL` y `ADMIN_PASSWORD`.

## Deploy (Vercel + MongoDB Atlas)

1. Crea un clúster gratuito en Atlas y permite el acceso de red (`0.0.0.0/0`).
2. Importa el repositorio en Vercel.
3. Configura `MONGODB_URI` y `JWT_SECRET` en *Environment Variables*.
4. Ejecuta `npm run seed` una vez, desde tu máquina, apuntando a la base de Atlas.

## Simulador de flota

Hace de GPS de cada unidad: lee de la base las unidades activas con clave de dispositivo y envía lecturas a `/api/lecturas`.

```bash
npm run simulador            # ocupación normal
npm run simulador -- --alta  # la primera unidad de cada ruta va casi llena
```

Variables opcionales en `.env.local`: `API_URL` (por defecto `http://localhost:3000`; pon el enlace de Vercel para probar el deploy) e `INTERVALO` (segundos entre lecturas). Requiere al menos una unidad activa con clave de dispositivo y una ruta de 2 o más paradas.

## Motor de acciones

Cada lectura que llega a `/api/lecturas` se evalúa (`controllers/motor.js`, reglas en `lib/reglas.js`):

1. Promedio móvil de ocupación de los últimos 60 s (pipeline de agregación sobre la serie de tiempo).
2. Si supera el umbral del tipo de ruta, se evalúa la siguiente parada: el tipo permite omitir, nadie pidió bajar, los que esperan no caben, no es obligatoria vigente, no se supera el máximo de omitidas consecutivas y la siguiente unidad llega en un tiempo razonable.
3. Si es candidata, se crean dos acciones enlazadas en estado `propuesta`: «omitir paradas» (unidad llena) y «detenerse obligatoriamente» (siguiente unidad).

Las acciones se consultan, solo lectura, en `/api/acciones` (con sesión de administrador).

## Pendiente (siguientes etapas)

Colecciones del core (datos en tiempo real y acciones), simulador de flota, trazado de la ruta (LineString) y paneles de supervisor y chofer.
