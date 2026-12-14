# Administración · Monitoreo y control del transporte urbano de Quito

Módulo de administración (MVC) que alimenta el core del sistema de monitoreo en tiempo real de buses de Quito (SIU/SAE). Proyecto de Ingeniería Web, UDLA.

**Deploy:** https://admin-buses-quito.vercel.app/  
**Video:** (pega aquí el enlace de YouTube)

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

## Core del sistema

Flujo completo: **simulador → `/api/lecturas` → serie de tiempo → motor de acciones → supervisor → chofer → verificación → monitoreo**.

### Simulador de flota

Hace de GPS de cada unidad: lee de la base las unidades activas con clave de dispositivo y envía lecturas a `/api/lecturas`. Además lee las acciones vigentes y el chofer simulado las obedece (omite o se detiene), salvo una proporción que incumple a propósito para poder demostrar el estado *incumplida*.

```bash
npm run simulador                      # ocupación normal
npm run simulador -- --alta            # la primera unidad de cada ruta va casi llena
npm run simulador -- --alta --debug    # además muestra por qué el motor no generó acciones
```

Variables opcionales en `.env.local`: `API_URL` (por defecto `http://localhost:3000`; pon el enlace de Vercel para probar el deploy), `INTERVALO` (segundos entre lecturas) e `INCUMPLIMIENTO` (0 a 1, por defecto 0.2).

### Motor de acciones

Cada lectura que llega a `/api/lecturas` se evalúa (`controllers/motor.js`, reglas puras en `lib/reglas.js`):

1. Promedio móvil de ocupación de los últimos 60 s (pipeline de agregación sobre la serie de tiempo, mínimo 3 lecturas).
2. Si supera el umbral del tipo de ruta, se evalúa la siguiente parada: el tipo permite omitir, nadie pidió bajar, los que esperan no caben, no es obligatoria vigente, no se supera el máximo de omitidas consecutivas y la siguiente unidad llega en un tiempo razonable.
3. Si es candidata, se crean dos acciones enlazadas en estado `propuesta`: «omitir paradas» (unidad llena) y «detenerse obligatoriamente» (siguiente unidad), con vigencia de 10 min.

### Ciclo de vida de una acción

`propuesta` → `emitida` (el supervisor aprueba; se emiten las dos enlazadas) → `confirmada` (el chofer confirma) → `ejecutada` o `incumplida`. El supervisor también puede `rechazar`.

La verificación ocurre con cada lectura nueva de la unidad (`verificarAcciones`, regla `decidirVerificacion`): una unidad que debía omitir y se detuvo en la parada queda `incumplida`; si pasó de largo, `ejecutada`. Al revés para «detenerse obligatoriamente».

### Paneles

| Rol | Ruta | Qué hace |
|---|---|---|
| Administrador | `/admin` | CRUD de usuarios, rutas, paradas, unidades, choferes y turnos |
| Supervisor | `/supervisor` | Monitoreo (mapa en vivo, ocupación por unidad y ruta, conteo de acciones por unidad y chofer) y aprobación o rechazo de acciones |
| Chofer | `/chofer` | Ve y confirma las acciones dirigidas a su unidad |

El acceso por rol se controla en `middleware.js`. Los paneles reciben cambios de acciones en tiempo real por **Server-Sent Events** (`/api/panel/eventos`, que usa **Change Streams** de MongoDB; requiere Atlas o un replica set) y mantienen un sondeo de respaldo. El monitoreo de lecturas se actualiza cada 3 s. Las funciones de Vercel limitan la duración, así que el flujo se cierra a los ~50 s y el navegador se reconecta solo.

### Datos de demostración

```bash
node --env-file=.env.local scripts/seed-datos.js
```

Crea 3 rutas de Quito, 36 paradas, 10 unidades, choferes ficticios, supervisores y turnos.

### Pruebas

```bash
node pruebas/reglas.test.mjs   # reglas del motor y de verificación
node pruebas/flota.test.mjs    # el chofer simulado obedece o incumple
```

## Pendiente

Trazado de la ruta como LineString, reportes históricos y autenticación propia de los dispositivos GPS.
