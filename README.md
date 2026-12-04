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
