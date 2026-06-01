# Urueta Escuela de Natación

Demo administrativo para escuela de natación con React, Flask y SQLite.

## Estructura

- `backend/`: API Flask, base SQLite y regla de negocio de pagos.
- `frontend/`: interfaz React para dashboard, clientes, pagos, eventos e importacion.

## Backend

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\activate
pip install -r requirements.txt
flask --app app run --debug --port 5000
```

La base SQLite se crea automaticamente en `backend/instance/urueta.sqlite`.

## Frontend

```powershell
cd frontend
npm.cmd install
npm.cmd run dev
```

Abrir `http://localhost:5173`.

## Deploy en Vercel

El proyecto ya incluye `vercel.json`, `api/index.py`, `requirements.txt` y un `package.json` en la raiz para desplegar en Vercel.

Pasos:

```powershell
npm install -g vercel
vercel
vercel --prod
```

En Vercel configura estas variables si quieres cambiar el acceso:

- `URUETA_ADMIN_USER`
- `URUETA_ADMIN_PASSWORD`

Nota importante: en Vercel el demo usa SQLite temporal en `/tmp`, por lo que los datos pueden reiniciarse entre despliegues o funciones. Para produccion hay que cambiar la base a PostgreSQL, Supabase, Neon o similar.

## Acceso demo

- Usuario: `admin`
- Contraseña: `urueta2026`

Se pueden cambiar con las variables `URUETA_ADMIN_USER` y `URUETA_ADMIN_PASSWORD`.

## Regla de pagos

- Dia 1: inicia el corte mensual.
- Dia 15: fecha limite de pago.
- Despues del dia 15: clientes sin pago del mes aparecen como `vencido`.

## WhatsApp

El demo usa enlaces oficiales `wa.me`:

- En el dashboard, cada cliente pendiente o vencido tiene un boton de WhatsApp con el mensaje de cobranza ya preparado.
- En eventos, cada evento tiene un boton para compartir el aviso por WhatsApp.

Para produccion se puede conectar WhatsApp Business Cloud API o un proveedor como Twilio. Ese paso requiere numero empresarial, token, plantillas aprobadas y consentimiento de los clientes.
