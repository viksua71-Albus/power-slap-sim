# Power Slap Sim

Simulador deportivo **ficticio** de Power Slap con parte médico aproximado tras cada cachetada. Todo en español (España).
App estática (HTML + CSS + JS, sin build ni backend) instalable como PWA.

## Archivos
- `index.html`, `styles.css`, `app.js` — interfaz (móvil en vertical y PC).
- `sim.js` — motor de simulación y modelo médico (sin DOM; también funciona en Node).
- `manifest.json`, `sw.js`, `icons/` — PWA (instalable y funciona sin conexión).
- `tests/` — comprobación headless (Playwright) y Monte Carlo del modelo.

## Probar en local
```
python3 -m http.server 8765    # y abre http://localhost:8765
```

## Publicar en GitHub Pages
Repositorio **público** → Settings → Pages → «Deploy from a branch» → `main` / `(root)`. Todas las rutas son relativas.

> Aviso: simulación de entretenimiento. Los valores médicos son aproximados y **no son consejo médico**.

## Novedades v2

- **Recuperación a tiempo real**: cuenta atrás real de 30 s para el receptor (si está aturdido tarda más; si no se recupera = TKO) y tiempo de preparación real del golpeador. Velocidad 1× real por defecto, 2×/4× y botón «Ir al final».
- **Médico de ring** durante la recuperación: seguimiento ocular, equilibrio en tándem y preguntas de orientación; puede detener el combate.
- **Rostros finales** (vista frontal) de ambos luchadores, antes/después: enrojecimiento, hematoma según gravedad, inflamación de mejilla, cortes, oreja inflamada, ojo morado, asimetría mandibular (ATM), expresión aturdida. Aspecto masculino/femenino y tono de piel seleccionable.
- **Modo carrera** (localStorage): récord V-D, KOs, daño residual que se cura descansando, historial médico, riesgo cerebral a largo plazo y suspensiones que bloquean programar combates.
- **Modo torneo** de 4 u 8 luchadores con cuadro eliminatorio; el daño se arrastra entre combates.
- **Sonido** sintetizado (Web Audio) y vibración en golpes fuertes, con interruptor. Sin micrófono.
- **Repetición a cámara lenta** del golpe más fuerte.
- **Compartir resultado** como PNG (Web Share API o descarga).

Archivos nuevos: `faces.js`, `audio.js`, `career.js`, `tests/headless-v2.py`.
