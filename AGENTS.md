# Cómo trabajar en este repositorio

1. Lee el issue completo y [docs/decisiones.md](docs/decisiones.md). Si el issue contradice ese documento, pregunta en el issue antes de programar.
2. Revisa que los issues de "Depende de" estén cerrados. Si no, toma otro.
3. Trabaja en una rama `issue-N-tema-corto` y abre un pull request que diga `Closes #N`.
4. Toca solo los archivos que el issue nombra. Si necesitas otro, dilo en el pull request.
5. `npm test` y `npm run check` tienen que pasar. Cada criterio de aceptación lleva su prueba.

## Reglas que no se rompen

- **Los permisos viven en la base de datos.** Una pantalla nunca es la que esconde un spoiler: lo que alguien no debe ver no sale del servidor.
- **Una migración publicada no se edita.** Se agrega otra, con el número que reserva el issue.
- **Nada secreto en el código.** Las claves van en variables de entorno, y las nuevas se documentan en `.env.example`.
- **Nada de datos reales.** Pruebas y ejemplos usan personas inventadas y correos `@ejemplo.invalid`.
- **Nada que gaste dinero ni publique.** Desplegar, activar modelos de IA y crear recursos en AWS lo hace o lo autoriza la persona dueña del repositorio. En pruebas, la IA siempre es la simulada.
- **El nombre de la app** se lee de `src/core/app.ts`.

## Estilo

- Textos de la app, comentarios, issues y commits en español. Nombres en el código en inglés, como los que ya existen.
- Textos de la app: directos, de tú, sin frases motivacionales. Cada sigla lleva su nombre completo la primera vez.
- La lógica que se pueda probar sin pantalla va en `src/core/`, sin dependencias.
- No agregues una librería si lo que hay alcanza. Si hace falta una, explica por qué en el pull request.
