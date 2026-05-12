# uptime-status

Página estilo statuspage.io que reporta el uptime real de tu servidor,
con historial de 90 días reconstruido desde `/var/log/wtmp` (boots y shutdowns).
SvelteKit + adapter-node, todo en un solo contenedor.

## Preview local en tu PC (antes de subirlo al server)

**Opción A — sin Docker, hot reload:**
```bash
cd uptime-status
npm install
npm run dev
# abre http://localhost:5173
```
En modo dev, el historial leerá el `/var/log/wtmp` de tu PC (no del server).
Sirve para ver que el look te late; los datos serán los de tu laptop.

**Opción B — con Docker (igual al deploy):**
```bash
cd uptime-status
docker compose up --build
# abre http://localhost:3000
```
Esto lee el wtmp y uptime de la máquina donde corra Docker.

## Subirlo al server

Desde tu PC:
```bash
# manda la carpeta entera (excluye node_modules si ya hiciste npm install)
rsync -av --exclude='node_modules' --exclude='.svelte-kit' --exclude='build' \
  uptime-status/ usuario@tu-server:~/uptime-status/

# alternativa si no tienes rsync:
scp -r uptime-status usuario@tu-server:~/
```

En el server:
```bash
ssh usuario@tu-server
cd ~/uptime-status
docker compose up -d --build
# verifica:
docker compose logs -f
curl http://localhost:3000/api/uptime
curl http://localhost:3000/api/history | head -c 500
```

Si quieres exponerlo a internet, métele Caddy/Nginx delante; si nomás
quieres verlo desde tu PC, usa SSH port forwarding:
```bash
ssh -L 3000:localhost:3000 usuario@tu-server
# luego abre http://localhost:3000 en tu PC
```

## Cómo funciona el historial

- El contenedor monta `/var/log/wtmp` del host como read-only.
- En cada request a `/api/history`, hace `last -F -R reboot` sobre ese archivo.
- Cada línea `reboot ... system boot` da un par (start, end). El último puede
  ser "still running" → usamos `now` como end.
- Para cada uno de los últimos 90 días calcula segundos de uptime
  sobreponiendo sesiones con la ventana del día.
- Días enteramente anteriores al boot más viejo registrado en `wtmp`
  aparecen como **No data** (gris). Si instalaste Ubuntu el 25 abr,
  los días anteriores serán grises y los posteriores verdes (o de otro
  color si hubo downtime).

## Variables de entorno

| var | default | qué hace |
| --- | --- | --- |
| `HOST_UPTIME_PATH` | `/proc/uptime` | de dónde lee el uptime actual |
| `WTMP_PATH` | `/var/log/wtmp` | qué wtmp parsear para historial |
| `TZ` | `America/Mexico_City` | TZ para fronteras de día |
| `PORT` | `3000` | puerto HTTP |

## Endpoints

- `GET /` — la dashboard
- `GET /api/uptime` — `{ uptimeSeconds, source, ts }`
- `GET /api/history` — `{ days: [{date, pct, upSeconds, status}], overallPct, rebootCount, earliestBoot }`
