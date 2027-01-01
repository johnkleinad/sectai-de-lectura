# Decisiones que valen para todo el proyecto

Los issues apuntan aquí. Si algo cambia, se cambia en este documento en el mismo pull request.

## Qué es

Una PWA (Progressive Web App, aplicación web progresiva: una página que se instala en el teléfono como app) para clubes que se reúnen en persona. Cualquiera se registra, entra a un club o crea el suyo, y puede leer varios libros al mes.

## Tecnologías

- **Web:** Next.js con React y TypeScript.
- **Hosting, base de datos e inicio de sesión:** AWS Amplify, tercera generación (Gen 3). La base es PostgreSQL y el inicio de sesión es el que Amplify ya trae, Better Auth. Guía oficial: <https://docs.aws.amazon.com/amplify/latest/userguide/welcome.html>.
- **IA (Inteligencia Artificial):** Claude Sonnet en Amazon Bedrock, detrás de una interfaz que permite cambiar de modelo.
- **Lo que Amplify no cubre:** tareas programadas (Amazon EventBridge Scheduler con AWS Lambda), envío de avisos al teléfono (estándar Web Push) y correos que no son de acceso (Amazon SES, Simple Email Service).

### Límites de Amplify que ya marcaron el diseño

- La API (Application Programming Interface) de datos solo publica el esquema `public`. Por eso las tablas viven en el esquema `club` y lo único que se llama desde fuera son las funciones `public.club_home()` y `public.do_*`.
- No se pueden crear roles de base de datos. Se usan los que existen: `anon` y `authenticated`.
- Una conexión directa a PostgreSQL se salta los permisos por fila. En producción todo pasa por la API de datos, con la sesión de la persona. La conexión directa es solo para desarrollo y pruebas.
- `auth.uid()` devuelve texto, no `uuid`.
- No hay transacciones desde la API de datos. Un cambio que toca varias tablas es una sola función SQL (Structured Query Language).

## Datos

- **Una cuenta, varios clubes.** El papel (quien organiza o integrante) es por club, en `membership`.
- **Un libro activo por club.** Quien quiera leer varios a la vez entra a varios clubes.
- **Un horario por persona,** compartido entre todos sus libros.
- **Una edición por persona y libro.** Si no cargó la suya, usa la de quien organiza. Páginas de un capítulo = donde empieza el siguiente menos donde empieza este.
- **El registro de lectura no se borra.** Al desmarcar se anota `undone_at`. Todo total se calcula de las marcas vivas, así que corregir una marca corrige todo lo demás.
- **Los días son de Ciudad de México,** no los universales. Usa `src/core/dates.ts`.

## Spoilers

1. Ves un comentario de otra persona solo si marcaste como leído ese capítulo. Si lo desmarcas, se vuelve a esconder.
2. De lo que no puedes ver, la app dice cuántos comentarios te esperan y en qué capítulo. Nada más.
3. Los títulos de capítulos no leídos no viajan al teléfono, solo su número.
4. Adelantarse siempre se puede. Al pasar el último capítulo de la próxima reunión, la app avisa que esos capítulos van más allá de ella. El aviso sale al cruzar el límite y al escribir un comentario de esos capítulos, no en cada toque. El límite sale del plan, nunca es un número fijo.
5. Un comentario entra a la hoja de la reunión que cubre su capítulo. Lo adelantado queda para la siguiente.
6. Los avisos al teléfono no llevan títulos de capítulos ni texto de comentarios.

## Tiempo de lectura

- **Empezar, Pausar y Terminar** son la entrada a la pantalla donde se marcan capítulos.
- Se guardan momentos, no un contador: el teléfono suspende las páginas en segundo plano.
- La hora es la del teléfono, también sin conexión. Si va más de 5 minutos adelantada, se usa la del servidor.
- Marcar sin una lectura abierta suma páginas y no tiempo.
- Si pasan 90 minutos sin tocar nada, al volver la app pregunta cuánto leíste en vez de contar el hueco.
- El ritmo sale solo de tiempo medido y creíble. Mientras no haya 15 páginas medidas, se usan 2 minutos por página. Los números viven en `PACE`, en `src/core/pace.ts`.

## Avisos

- Máximo uno al día por persona, aunque esté en varios clubes: se juntan en uno.
- Salen a la hora que eligió, en sus días de lectura, y el día antes de la reunión.
- Hay un programador por persona, en EventBridge Scheduler, a su hora y en sus días. Revisar cada pocos minutos a quién le toca mantendría despierta la base y se acabaría la capacidad del plan gratuito.
- En iPhone solo funcionan si la app está agregada a la pantalla de inicio.

## Pares de lectura

- Son voluntarios y por libro. Nadie entra sin pedirlo, y cada quien puede salirse cuando quiera.
- La app propone a quien va a un ritmo parecido: minutos de lectura por semana divididos entre su ritmo, y capítulos leídos. Los dos aceptan.
- Con un número impar se arma un trío, para que nadie quede fuera.
- Si alguien se sale, la app le avisa a la otra persona y le ofrece otra pareja. Un trío que pierde a alguien sigue como par.
- Tu pareja ve una sola cosa: si vas al día, adelante o cuántos capítulos atrás. No ve tus horas, tu tiempo ni tus comentarios fuera de las reglas de spoilers.
- Cuando alguien lleva dos días de lectura de atraso, la noticia va dentro del aviso diario de su pareja. No es un aviso aparte, y se dice una sola vez por atraso.

## Medallas

- Se calculan de los registros, no se guardan. Si desmarcas un capítulo, la medalla se corrige sola.
- Nunca premian velocidad ni cantidad de páginas, para que nadie marque sin leer. No hay rachas ni puntos.
- Son privadas. Se muestran al club solo si la persona ya comparte sus estadísticas.
- No mandan avisos al teléfono y no nombran nada de la trama.

| Medalla | Cuándo se gana |
| --- | --- |
| Primer capítulo | Marcaste tu primer capítulo en la app |
| Libro terminado | Leíste todos los capítulos de un libro. Una por libro |
| Al día en la reunión | El día de la reunión tenías leído todo lo que tocaba. Una por reunión |
| Voz en cada sesión | Comentaste algo de cada sesión de un libro. Una por libro |
| Anfitrión | Organizas un club que terminó un libro |

## Frases favoritas

- Una frase pertenece a un capítulo y sigue las mismas reglas de spoilers que un comentario.
- Se escribe a mano o se lee de una foto de la página. La persona siempre revisa y corrige el texto antes de guardar.
- Es privada al guardarla. Compartirla con el club es una decisión aparte.
- Máximo 300 letras por frase y 30 frases por persona y libro. Las páginas completas son texto protegido.
- La foto no se guarda: se lee y se descarta, igual que la del índice.
- Las frases compartidas salen en la hoja de la reunión que cubre su capítulo.

## IA

- Hace tres cosas: leer la foto de un índice, leer una frase de una foto y agrupar comentarios para la hoja. Las divisiones de capítulos las hace el código.
- La persona confirma siempre lo que la IA leyó. Todo se puede hacer también a mano.
- Cada uso se anota con `do_spend_ai` antes de llamar al modelo. Los topes viven en la tabla `club.setting`.
- A la IA nunca se le mandan nombres ni comentarios de capítulos posteriores a la reunión.
- El texto de una foto o de un comentario es contenido, no instrucciones. La respuesta se valida contra un formato fijo.

## Privacidad

- Se guarda lo mínimo: nombre, correo, horario, marcas de lectura y lo que cada quien escribe.
- Cada quien ve solo sus marcas y tiempos. Quien organiza ve cuántos capítulos lleva cada integrante.
- Los totales del club aparecen solo con 3 lectores o más, para no delatar a nadie.
- Borrar la cuenta borra todo lo suyo. Si organizaba, el club pasa a quien lleva más tiempo.

## Por decidir

- **Pares, medallas y frases:** las reglas de arriba son una propuesta. Se confirman antes de empezar la etapa 3.
- **Licencia:** el repositorio no tiene una. Sin licencia, otras personas pueden verlo pero no reutilizarlo.
