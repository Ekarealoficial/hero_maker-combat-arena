# Hero Maker · Combat Arena

Crea un luchador pixel art desde el navegador, compón sus ataques y pruébalos contra un maniquí o contra otro personaje creado por un jugador.

## Abrir el juego

[Jugar en GitHub Pages](https://ekarealoficial.github.io/hero_maker-combat-arena/). En el menú, usa las flechas y Enter o la cruceta y el botón A de un mando compatible.

Para abrirlo en local, usa Node.js 22.12 o posterior:

```sh
npm ci
npm run dev
```

GitHub Actions publica la compilación en cada actualización de `main`. Vite muestra la dirección local en la terminal. Compila la versión estática con `npm run build` y revisa la compilación con `npm run preview`.

## Modos

- **Jugar** abre un versus local para dos personas. Un mando conectado se asigna primero a J2. Con dos mandos, elige cuál usa cada jugador desde la selección.
- **J1 con teclado** usa `A`/`D` para moverse, `W` para saltar, `S` para agacharse, `F` para bloquear y sus teclas asignadas para atacar.
- **J2 con teclado** puede unirse con una flecha. Usa las flechas para moverse, `/` para bloquear y `1`–`8` del teclado numérico para activar sus habilidades en orden. En un teclado sin numérico, los números de la fila superior que J1 no tenga asignados sirven para J2. Los teclados físicos comparten estos mismos esquemas en el navegador.
- **Entrenamiento** usa un maniquí configurable y permite ver las cajas y avanzar por ticks. **Laboratorio** abre los ajustes del maniquí y el diagnóstico de daño. También se abre con **Probar** desde la forja.

## Crear el primer ataque

1. Elige **Crear personaje**, ponle un nombre y dibuja su primer fotograma en **Sprites**.
2. Añade una caja de tipo **Impacto** en el fotograma que usará el ataque. Extiéndela delante del personaje.
3. En **Habilidades**, crea una habilidad, asigna la animación y configura la tecla y los ticks activos.
4. Pulsa **Probar**. Usa **A** y **D** para acercarte al maniquí, **W** para saltar, **F** para bloquear y la tecla que asignaste para atacar. Activa **Cajas** para comprobar el alcance.

El juego guarda la biblioteca automáticamente en IndexedDB. **Exportar** crea un archivo `.fighter` con los recursos del personaje para compartirlo o importarlo en otro navegador. El fondo y los sprites del maniquí están en [public/art](public/art).

## Desarrollo

- `npm test` ejecuta las pruebas de persistencia, edición de píxeles, reloj de animación, colisiones, entradas y habilidades.
- [ARCHITECTURE.md](ARCHITECTURE.md) describe el motor, los editores y el formato del personaje.
- [ROADMAP.md](ROADMAP.md) detalla las fases y las ampliaciones previstas.
