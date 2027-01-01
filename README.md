# SectAI de lectura

App web para clubes de lectura que se reúnen en persona. Divide el libro en sesiones a partir de su índice, le dice a cada quien qué leer hoy, guarda los comentarios sin spoilers y los deja listos para la reunión.

## Estado

Es el punto de partida, todavía no es una app que se pueda usar.

- **Hecho y probado:** la base de datos con sus permisos, y la lógica de plan, horario, tiempo de lectura y estadísticas.
- **Hecho:** la base de la app web, con navegación, estilos y componentes. Las pantallas todavía dicen qué va a haber en cada lugar.
- **Falta:** el contenido de las pantallas, inicio de sesión, avisos, IA y publicación. Todo está en los issues, por etapas.

## Correrlo

Necesitas Node 22 o más nuevo y PostgreSQL 16 o 17 instalado.

```bash
npm install
npm run dev     # abre la app en http://localhost:3000
npm test        # levanta una base local en .pgdata y corre todas las pruebas
npm run check   # revisa los tipos
```

Si PostgreSQL no está en `/usr/lib/postgresql/16/bin`, pasa su carpeta en `PG_BIN`.

## Dónde está cada cosa

| Carpeta | Qué tiene |
| --- | --- |
| `migrations/` | Tablas, permisos y funciones de la base de datos |
| `src/core/` | Lógica pura: plan, horario, tiempo de lectura, estadísticas |
| `app/` | Páginas de la app. `/componentes` muestra los componentes y solo existe en desarrollo |
| `app/globals.css` | Colores, letras y espacios. Ningún componente define los suyos |
| `src/ui/` | Componentes: botón, campo, tarjeta, aviso, diálogo y navegación |
| `tests/` | Pruebas de la lógica y de los permisos |
| `db/` | Base local para desarrollo. No se publica |
| `docs/decisiones.md` | Lo que ya se decidió y vale para todos los issues |

Si vas a programar aquí, seas persona o agente, empieza por [AGENTS.md](AGENTS.md).
