# Arquitectura

La aplicación usa React, TypeScript y Vite. Canvas 2D muestra las capas pixel art y los sprites de la arena con interpolación desactivada. React gestiona herramientas, menús y HUD.

- `src/model.ts` define el documento del personaje. Cada animación contiene fotogramas con capas visuales y cajas independientes. Los personajes incluyen asignaciones de movimiento, habilidades y sonidos.
- `src/persistence/` valida archivos `.fighter` versionados y guarda cada personaje en IndexedDB. Los recursos del personaje se incluyen como datos de imagen o audio. El motor lee acciones de un conjunto cerrado.
- `src/editor/` modifica los documentos del personaje. La vista temporal y la vista de conexiones comparten la misma secuencia de bloques.
- `src/combat/` lleva el reloj fijo, las ventanas de impacto, el movimiento y la simulación compartida. Entrenamiento usa un maniquí configurable. Versus local dirige una partida entre dos jugadores sobre la misma simulación. La presentación toma una instantánea de la simulación y no afecta sus colisiones.
- `src/menu/` presenta la biblioteca, la selección de luchadores y la asignación de dispositivos para el versus. `src/gamepads.ts` traduce estados de la API Gamepad en comandos para cada jugador.
- `src/audio.ts` reproduce muestras importadas a través de Web Audio.
- `public/art/` contiene arte original generado con ImageGen para la arena, el maniquí y los destellos de combate, exportado a formatos de imagen. El maniquí existe solamente como objetivo de entrenamiento.

Las cajas se expresan en píxeles del fotograma, con el origen en el borde superior izquierdo. El motor transforma ese espacio según la orientación, el tamaño del personaje y la posición de sus pies. Los temporizadores de combate y las duraciones de fotogramas se expresan en ticks de 1/60 s. Las imágenes dibujadas por el jugador se componen de capas PNG transparentes.

Para desarrollo, ejecuta `npm ci`, `npm run dev`, `npm test` y `npm run build`. El contenido de `dist/` se puede servir desde un alojamiento estático.
