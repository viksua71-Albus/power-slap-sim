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

## Novedades v6.2.1
- **Calibración de lesiones:** las fracturas faciales aparecen en ~0,6–1 % de las cachetadas (sobre todo nasal y dental); el síndrome de segundo impacto, en ~0,5–1 % de los combates con SCAT justo y ~0,02–0,05 % del total; la falta por dedo en el ojo, en ~0,5–1 % de las cachetadas.

## Novedades v6.2
- **🏋️ Campamento y evolución de carrera:** entre torneos y con el paso real del calendario, cada luchador realiza un campamento centrado en su punto más débil (cuello, técnica, fuerza, mandíbula o cardio) con rendimientos decrecientes, curva de edad (pico 27–32 y declive real posterior), óxido por inactividad (>120 días) y límite a la mandíbula por carga cerebral/secuela de KO. Nunca modifica altura ni peso; Alba y ALBUCHIS evolucionan manteniendo su protección.
- **🧠 Test cognitivo previo (SCAT) y síndrome de segundo impacto:** cada luchador tiene una base SCAT; antes de cada combate (individual o torneo) se evalúa frente a su base y los fallos causan retirada médica (walkover o reserva en torneo). Pelear tras pasar el SCAT justo expone al rarísimo pero gravísimo síndrome de segundo impacto, con baja prolongada y marca permanente en la ficha.
- **🦴 Fracturas faciales concretas:** sustituye la fractura genérica por fractura nasal, de suelo de órbita, de mandíbula o dental según zona (`LOCS`) y trayectoria, con baja específica y secuelas en combates posteriores (órbita reduce visión/lectura de patrón; mandíbula reduce mordida firme y resistencia).
- **✋ Superficie de contacto de la mano:** cada golpe cae con palma plena, solo dedos (menor transmisión y riesgo de falta por dedo en el ojo + lesión ocular) o mano ahuecada sobre la oreja (mayor riesgo de perforar el tímpano). Visible en informe, barra táctica y telemetría (`PP`/`DD`/`MA`/`OJ`).
- **🎯 Lado débil del receptor:** las lesiones unilaterales (tímpano, corte, ojo hinchado, fractura) vuelven vulnerable ese lado durante semanas en tiempo real; la puntería automática busca el lado débil según técnica/inteligencia, y el receptor puede adoptar postura protectora exponiendo el contrario.

## Novedades v6.1
- **Inscripción con el torneo abierto:** el botón `➕ Inscribir competidor` permite añadir un perfil apto de la biblioteca en eliminación directa, doble eliminación o liga. El competidor puede ocupar un hueco libre (en liga, añadirse al calendario contra todos) o sustituir a un inscrito que aún no haya peleado. Entra fresco y muestra la insignia `➕ inscripción tardía`. Si está fuera de la división del torneo, se pide confirmación.

## Novedades v6.0
- **Lona resbaladiza (`💧 Lona`):** sudor y sangre de cortes mojan cada zona de la lona; apoyar en zona mojada reduce potencia y eleva el riesgo de falta por *Stepping* (con revisión arbitral sin spoilers). El árbitro puede pausar para secar la lona, afectando al ritmo y la recuperación.
- **Brazo látigo vs brazo rígido:** elección automática del golpeador. Látigo: más velocidad de mano y aceleración angular con mayor carga de muñeca. Rígido: más masa efectiva y aceleración lineal con mano más lenta. Visible en protocolo, barra táctica, informe, registro y telemetría (`BL`/`BR`).
- **Mordida firme (`🦷 Mordida`):** apretar contra el protector bucal reduce la transmisión craneal y el riesgo de conmoción; fatiga, groggy, conmoción previa o protector desplazado la debilitan en rondas tardías.
- **Miedo tras un KO (`😨 Secuela de KO`):** las derrotas recientes por KO/TKO en el historial aumentan la probabilidad de *Flinching* y *Stepping* y se reducen con cada victoria posterior. Visible en ficha, previa y HUD; sobrevive a export/import JSON.
- **Cinturón interino, unificación y retador obligatorio:** si el campeón vigente tiene una baja médica larga (> 60 días), el siguiente torneo o un combate #1 vs #2 ELO disputa el `🥈 Cinturón interino`; al volver el campeón se ofrece la pelea de unificación. El #1 del ranking ELO figura como `🎯 Retador obligatorio`. La superpelea con Alba sigue siendo exhibición y no afecta a ningún cinturón.

## Novedades v5.9
- **Campeón del torneo:** el campeón es siempre quien gana el torneo entero. La superpelea contra el perfil protegido es una exhibición: cuenta para historial, récord, H2H y ELO, pero no da ni quita cinturón, título ni defensas. Los datos guardados se migran al cargar.
- **Desgaste de la noche del torneo:** mandíbula, cuello, ojos, mano, cortes y hombro pasan al siguiente cruce con recuperación parcial; revisión médica pre-combate con reserva o walkover.
- **Trayectoria automática:** ↔ horizontal, ↘ descendente y ↗ ascendente, con efectos físicos y médicos distintos.
- **Lectura del rival:** el receptor detecta patrones repetidos de amagos, ritmo y trayectoria; variar rompe la lectura.
- **Fatiga de hombro:** barra 💪 Hombro, menor velocidad en rondas tardías y riesgo de lesión del manguito rotador.
- **Conmoción retardada:** síntomas que aparecen horas después en tiempo real y prolongan la baja médica.

## Novedades v5.8
- **Knockdown con cuenta de protección de 10 s:** caída parcial a la lona, cuenta visible del árbitro con pitidos; si se levanta, ronda 10-8 y chequeo médico obligatorio; si no, KO (cuenta de 10). Sin spoilers en `#report`/`#log` hasta que termina la cuenta.
- **Desgaste real de mano y brazo del golpeador (`handWear`)** proporcional a los Newtons, con pérdida de potencia y riesgo de sobrecarga de muñeca/mano visible en HUD, informe y parte final.
- **Puntería y postura automáticas:** 🎯 Mandíbula / 🎯 Pómulo-Mejilla y 🛡 Cuello tenso / ↩ Ceder giro, mostradas en la arena, informe y registro.
- **Telemetría biomecánica en vivo** bajo la arena: Newtons, g, umbral ≈ 35 g, curvas de vitalidad y marcas KD / FL / KO.
- **Revisión arbitral en faltas al límite** con cartel «📺 REVISIÓN ARBITRAL EN CURSO» y veredicto posterior (válido, repetir, −1 punto o DQ), sin adelantarlo.

## Novedades v5.4
- **Sincronización sin spoilers del chequeo médico:** la columna derecha (`#report` y `#log`) revela cada una de las 3 pruebas del médico de ring, el veredicto y el tiempo de recuperación en el mismo instante en que se completan en `#doc` (izquierda).
- **Escena animada mejorada de la mesa de Power Slap:** estela cinética de la bofetada y onda expansiva escaladas a Newtons, latigazo cervical proporcional a las `g` y vibración de cámara en golpes `>3000 N` o KO.
- **Daño facial asimétrico real (Diestro vs Zurdo):** un golpeador Diestro (`D`) impacta la mejilla izquierda (`L`) y un Zurdo (`I`) la mejilla derecha (`R`), reflejado en `faces.js`, `visuals.js`, Ficha de perfil y Cara a Cara.
- **Asalto extra oficial (*Overtime* / Muerte súbita):** en caso de empate en tarjetas tras 3 o 5 asaltos, sorteo de moneda de desempate (`⚡ OT`) y asalto decisivo sin rondas 10-10.
- **Modo Liga (todos contra todos + Playoffs Top 4):** tabla de clasificación en directo (3 pts victoria + 1 bonus KO/TKO, zona verde Top 4), jornadas y cuadro de Playoffs Top 4 (Semifinales 1.º vs 4.º / 2.º vs 3.º, Final y 3.º puesto).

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

## Novedades v3

- Sin luchadores por defecto ni botones de aleatorio: solo perfiles introducidos a mano. Las fichas empiezan vacías (o con los últimos valores).
- **Antropometría calculada**: perímetro de cuello, longitud de brazo y largo de mano se calculan a partir de sexo + altura + peso, se muestran como solo lectura con la etiqueta «calculado» y se recalculan al escribir.
  - Brazo (hombro → punta del dedo medio): 44,8 % (H) / 44,3 % (M) de la estatura (ANSUR II).
  - Mano: 10,8 % (H) / 10,6 % (M) de la estatura.
  - Cuello: regresión inversa IMC↔cuello (Frontiers Public Health 2025) con escala por estatura y compresión suave en IMC extremos.
- **Biblioteca de perfiles en IndexedDB** (`db.js`): perfiles con carrera, daño e historial médico, historial de combates, esquinas y torneo. Migración única desde localStorage v2 (recalculando los datos derivados; se descartan los luchadores por defecto antiguos).
- **Exportar JSON / Importar JSON**: copia versionada; al importar se valida el archivo y se pregunta combinar o reemplazar.
- Torneo: solo perfiles guardados; si faltan, mensaje que indica cuántos crear.

Archivos nuevos: `db.js`, `tests/headless-v3.py`.

## Novedades v3.1

- Botón «↺ Reiniciar» en la barra superior con diálogo: «Reiniciar combate» (detiene combate, cuentas atrás, sonido y repetición; vacía las esquinas; conserva perfiles), «Borrar todo» (ofrece exportar copia JSON y pide confirmación; borra IndexedDB y localStorage sin que la migración v2 recupere datos) y «Cancelar».

## Novedades v3.2 (solo PC)

- «📥 Carga masiva» en la Biblioteca de perfiles: pegar lista (tabulador, punto y coma o coma, cabecera opcional) o subir CSV; plantilla CSV UTF-8 con BOM; validación en vivo con vista previa y errores por línea; añadir o reemplazar en una sola transacción de IndexedDB.
- Biblioteca en tabla compacta con buscador, pensada para 50+ perfiles.

Archivos nuevos: `bulk.js`, `tests/headless-v32.py`.

## Novedades v5.0
- Locutor con voz en español en directo (Web Speech API, solo salida) y ambiente de arena sintetizado.
- Ranking ELO (Libra por Libra) persistente y cabezas de serie por ELO en torneos y carga masiva.
- Modal de ficha completa al pulsar cualquier luchador (datos físicos, gráfico ELO, rivalidades H2H y estado médico).
- Faltas reales de Power Slap (Stepping / Clubbing) con aviso arbitral, −1 punto y descalificación (DQ) a la 3.ª falta.
- Combate oficial por el 3.º puesto y podio completo (🥇/🥈/🥉) en Torneo, Salón de la Fama, Crónica y Póster PNG.
- Nombre de edición del torneo personalizable en creación, carga masiva, cabecera, historial y póster.


## Novedades v5.1
- **Doble eliminación oficial en torneos (`tourney.js`):** selector de formato en creación manual y «📥 Carga masiva» (*⚡ Eliminación directa* o *🏆 Doble eliminación oficial* con Cuadro de Ganadores, Cuadro de Repesca, Gran Final y **Bracket Reset** automático si el campeón de Repesca vence al invicto; 3.º puesto automático).
- **Categorías de peso automáticas:** clasificación automática (*Pluma*, *Ligero*, *Wélter*, *Medio*, *Semipesado*, *Pesado*, *Superpesado*) con insignias en Biblioteca, Ficha, Cara a cara y Carrera, más filtro por categoría en Biblioteca y Torneo.
- **Lesiones faciales específicas y TKO médico en directo:** cinco lesiones nombradas (*Pómulo inflamado*, *Ojo cerrado*, *Labio partido*, *Hemorragia nasal*, *Contusión mandibular*) dibujadas en el rostro SVG y paradas realistas por **TKO médico**.
- **Sorteo de moneda 3D animado:** overlay 3D al inicio de cada combate en directo que revela quién golpea primero y actualiza la barra de cuotas con la ventaja del primer golpe.
- **Laboratorio «100 combates»:** simulación rápida de 100 combates del duelo desde Competidores y desde el Cara a cara, con % de victoria, % KO, ronda media, fuerza media/pico y riesgo de baja médica, sin alterar Carrera, ELO, HOF ni bajas médicas.
- **Vitrina de récords absolutos (`meta.records`):** vitrina permanente en el Salón de la Fama (golpe más potente, KO más rápido, mayor racha, más defensas del cinturón y baja médica más larga), persistente en JSON y tras «Borrar todo».

## Novedades v5.2
- **Daño en tiempo real:** el daño actual de cada competidor se recupera automáticamente según el calendario real (`lastHealTs`, curva exponencial de ~21 días hacia su daño crónico), igual que las bajas médicas. Se sincroniza al arrancar, al abrir fichas, al renderizar Carrera/Biblioteca/Salón de la Fama, cada 60 s y al volver a la pestaña. Se conserva en exportación/importación JSON.


## Novedades v5.5
- **Protocolo oficial de golpeo + falta de *Flinching*:** aviso visual en vivo (`✋ PREPARA…` → `💥 ¡SLAP!`) antes de cada golpe y detección realista de *Flinching* (encogimiento del receptor): 1.ª vez aviso y golpe repetido; 2.ª+ vez deducción de −1 punto en las tarjetas (y DQ a la 3.ª falta acumulada).
- **Comparador «Cara a Cara» con gráfico de radar (`compare.js`):** modal accesible desde Competidores y Combate con radar SVG hexagonal de 6 ejes (*Potencia*, *Mandíbula*, *Cuello*, *Envergadura*, *Precisión*, *Resistencia*), tabla 0–100 y cuotas según ganador del sorteo de moneda.
- **Tarjeta PPV descargable en PNG (`1200×675`):** botón «🖼 Descargar tarjeta PPV (PNG)» al finalizar un combate y en el Resumen médico, con focos PPV, rostros post-combate, ganador, método, fuerza/g pico y tarjetas de los 3 jueces.
- **Tarjetas oficiales de 3 jueces asalto a asalto (`10-9` / `10-8`):** 3 jueces independientes (*Potencia*, *Técnica*, *Daño visible*) generando decisiones unánimes, mayoritarias, divididas y empates, mostradas en vivo y en la tabla completa del Parte final.
- **Sonido de impacto y grada mejorado (`audio.js`):** chasquido escalado a Newtons con reverberación de estadio, silbato de árbitro en faltas, campana metálica triple en KO/TKO médico y reacción de grada («OOOH!») en golpes >2800 N o conmoción.

## Novedades v5.6
- **Degradación real de mandíbula (*Chin Integrity*, 100 % → 0 %):** indicador `🦴 Mandíbula` en vivo en el HUD que reduce el umbral real de Knockdown y KO en rondas avanzadas.
- **Penalización real por recuperación al límite (regla oficial de los 60 s):** recuperarse por encima de 42 s o sobrevivir a un Knockdown activa `😵 Groggy` en el siguiente turno (−10 % a −18 % potencia, menor precisión y más riesgo de falta).
- **Cambio forzado a mano no dominante (`🩹 MANO DÉBIL`):** lesión aguda de mano en combate que fuerza el cambio de mano (−22 % potencia, mayor riesgo de Clubbing e impacto en el lado contrario de la cara).
- **Inflamación progresiva del ojo (*Eye Swelling*, 0–100 %):** cierre visual progresivo en `faces.js`, penalización de puntería (≥ 55 %) y TKO médico por visión obstruida (≥ 85 %) respetando el protocolo sin spoilers.
- **Combates titulares a 5 rondas:** toggle `🏆 Combate titular (5 rondas)` en la pestaña Combate (y automático en Gran Final / Defensa del Cinturón) con tarjetas `R1..R5` (+ `⚡ OT`) y telemetría adaptada.

## Novedades v5.7
- **Regla oficial de amagos (*Wind-up* de 1, 2 o 3):** 1 amago seco sorprende y aumenta el riesgo de *Flinching*; 3 amagos aportan un extra real de velocidad/potencia (+5 %) telegrafiando mejor el ritmo.
- **Fatiga real de cuello (*Neck Stability*, 100 % → 0 %):** indicador `🔩 Cuello` en el HUD; al bajar la estabilidad pierde eficacia *Cuello tenso*, sube la aceleración rotacional (`rad/s²`) y crece el riesgo de esguince cervical.
- **Impacto en oído y equilibrio vestibular (*Equilibrium Hit*):** los golpes al oído/mandíbula trasera pueden provocar vértigo vestibular agudo, fallo en equilibrio tándem en `#doc` (sin spoilers), Knockdown por pérdida de equilibrio o TKO médico vestibular sin pérdida de conciencia.
- **Descarga de adrenalina al límite (`⚡ ADRENALINA`):** sobrevivir a un Knockdown o ronda 10-8 en estado crítico puede disparar +8–12 % de potencia en el siguiente golpe, a costa de mayor exposición defensiva si vuelve a encajar.
- **Parada de esquina / Tirar la toalla (`🏳️ TKO (Parada de esquina)`):** entre rondas, ante castigo severo multi-sistema y desventaja clara en tarjetas, la esquina puede detener el combate para evitar lesiones neurológicas graves.

## Novedades v5.8
- **Cortes y sangrado con cutman (`🩸 Corte`, 0–100 %):** laceraciones progresivas en ceja, mejilla o labio con intervención del cutman entre rondas, renderizado facial asimétrico en `faces.js` y `TKO (Corte)` evaluado en `#doc` sin spoilers (con puntos de sutura y días de baja).
- **Corte de peso y deshidratación (`💧 Hidratación`):** deshidratación al pesaje según proximidad al límite de división y rehidratación post-pesaje variable; la deshidratación reduce el umbral de conmoción y la resistencia.
- **Error de medición de distancia (*Range Finding*):** `📏 GOLPE CORTO` (punta de dedos, −24 % potencia) y `📏 GOLPE LARGO` (base de la mano, mayor riesgo de *Clubbing* con revisión arbitral sin spoilers).
- **Protector bucal y oclusión (`🦷 Protector bucal`):** a medida o estándar (configurable en la ficha), con absorción diferenciada, desplazamiento (`🦷 PROTECTOR DESPLAZADO`) y pausa arbitral descontada de los 60 s.
- **Historial de conmociones de carrera (`🧠 Carga de carrera`):** calculada desde IndexedDB (KO, TKO, conmociones previas), reduce permanentemente el umbral de conmoción y sobrevive a export/import JSON.

## Corrección v5.9.1

- Carga masiva tolerante: detecta cada campo por su contenido, descarta el índice inicial y acepta coma, punto y coma, tabulador, · y |, con decimales españoles y avisos para datos opcionales ausentes.
