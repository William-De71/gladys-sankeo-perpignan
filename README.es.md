# Gladys Sankéo Perpignan

[English](README.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · **Español**

[![Licencia: Apache-2.0](https://img.shields.io/badge/licencia-Apache--2.0-blue.svg)](LICENSE)
[![Última versión](https://img.shields.io/github/v/release/William-De71/gladys-sankeo-perpignan?sort=semver)](https://github.com/William-De71/gladys-sankeo-perpignan/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/William-De71/gladys-sankeo-perpignan/release.yml?branch=main&label=CI)](https://github.com/William-De71/gladys-sankeo-perpignan/actions/workflows/release.yml)
[![Gladys](https://img.shields.io/badge/Gladys-%E2%89%A5%205.3.0-2f6fb5)](https://gladysassistant.com)

![Sankéo Perpignan para Gladys Assistant](cover.jpg)

Integración externa de [Gladys Assistant](https://gladysassistant.com) para la **red Sankéo**, los autobuses de Perpignan Méditerranée Métropole (las líneas 1 a 26 y sus exprés, las líneas A a D, las lanzaderas y las líneas escolares): las próximas salidas en tus paradas, corregidas en tiempo real, con su retraso, los servicios suprimidos y las paradas no servidas, con escenas y un widget de panel. Lee los datos abiertos oficiales de Sankéo (GTFS y GTFS-RT, [transport.data.gouv.fr](https://transport.data.gouv.fr/datasets/gtfs-sankeo)), sin cuenta que crear.

Documentación de usuario: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

> Integración comunitaria, no afiliada ni respaldada por Sankéo ni Perpignan Méditerranée Métropole.

## Funciones

- **Un dispositivo por parada seguida** (tres en el formulario, hasta 10 más con el botón **Añadir una parada**), escrita por su nombre o un identificador de andén, y filtrada por **línea** y **dirección**: próxima salida, espera de las dos próximas salidas, retraso de la próxima.
- **Tiempo real**: la hora estimada y el retraso que Sankéo da para aproximadamente las dos próximas horas, el horario teórico si no (indicado como tal), los servicios suprimidos y las paradas no servidas (desvíos); un autobús que ya ha pasado deja de anunciarse. Las previsiones claramente erróneas (servicio congelado, más de 10 min de adelanto) se descartan.
- **2 disparadores de escena**, **1 acción de escena** y **1 widget de panel** (abajo).
- **Una sola petición para todas las paradas seguidas**: el tiempo real de toda la red cada minuto por defecto (30 s a 5 min, cada 10 min de noche cuando nada se anuncia), el horario una vez al día, releído solo si cambió (guardado en `/data`).
- Botones de configuración: probar la conexión, buscar una parada (identificadores de andenes, líneas), añadir / quitar / listar paradas, diagnóstico.
- Cuatro idiomas en todas partes: inglés, francés, alemán, español.
- Las paradas cuyo nombre existe en varios municipios llevan su municipio: «Arago (Bompas)», «Arago (St-Estève)».
- Sin avisos de tráfico: Sankéo no publica avisos en sus datos abiertos (siguen en sankeo.com); los desvíos se ven igualmente como paradas no servidas. Las paradas con reserva (al final de algunos servicios periurbanos) nunca se anuncian.

## Funcionamiento

![Arquitectura: Gladys dialoga con el contenedor de la integración, que lee los datos abiertos de Sankéo en internet (ilustración)](docs/assets/architecture.svg)

```mermaid
flowchart LR
  G[Gladys Assistant] <-->|REST /api/integration/v1/* + WebSocket| I[gladys-sankeo-perpignan container]
  I -->|HTTPS| A[eur.mecatran.com<br/>GTFS zip]
  I -->|HTTPS| R[eur.mecatran.com<br/>trip updates]
  I --- D[(/data<br/>timetable zip, lines, stops, events seen)]
```

Al arrancar, la integración descarga el horario de las líneas urbanas y escolares (el zip GTFS, 7,3 MB, de la plataforma Mecatran que publica los datos abiertos de Sankéo, con la clave pública del conjunto de datos) y lo guarda en `/data`. Los días siguientes lo vuelve a pedir con `If-None-Match`: no se descarga nada mientras no cambie. Lee las líneas (`routes.txt`, en el orden de la red: las líneas 1 a 26 y sus exprés, las líneas A a D, las lanzaderas NCAN, NCDV, NCMI y NITB, luego las escolares) y reúne los andenes de un mismo nombre en un mismo lugar en una parada (`stops.txt`: «Castillet 1» y «Castillet 2» forman la parada Castillet). Un nombre presente en varios municipios toma su municipio («Arago (Bompas)»). Después resuelve lo que escribiste: «A» o «ligne A» es la línea A, «gare tgv» la parada Gare TGV, «PEcast1» la parada de ese andén. Del zip extrae las salidas de las paradas seguidas durante ocho días (`stop_times.txt`, 38 MB, se descomprime en flujo y se lee línea a línea; las paradas con reserva se descartan). Con su propio temporizador, lee las actualizaciones de servicios de toda la red (una petición sea cual sea el número de paradas) y corrige cada salida de su servicio con la estimación del andén. Sankéo envía los servicios de aproximadamente las dos próximas horas con una hora estimada y un retraso en cada andén, y las paradas no servidas (desvío, servicio acortado); una previsión congelada o una estimación adelantada más de 10 minutos se descarta y se mantiene el último retraso real. Cada lectura se compara con la anterior para lanzar los disparadores de escena.

```mermaid
sequenceDiagram
  participant U as User
  participant G as Gladys
  participant I as Integration
  participant A as Open data of Sankéo
  I->>A: GTFS zip (once a day, If-None-Match)
  I->>G: discovered devices (stops)
  U->>G: creates "Sankéo Castillet (1 → Le Soler)"
  G->>I: device-created
  loop every minute
    I->>A: trip updates (whole network)
    A-->>I: GTFS-RT feed
    I->>G: states (next departure, waits, delay)
    I->>G: scene events (leaving soon, cancelled)
  end
  G->>I: widget-get / scene action
  I-->>G: content from the last reading (read again if older than 90 s)
```

### Transporte

Solo cloud (`"transports": ["cloud"]`): el catálogo muestra la insignia cloud. La integración solo contacta `eur.mecatran.com` (horario y tiempo real). No hay acceso local, así que no hay botón «Preferir la conexión local».

## Dispositivos y funciones

| Dispositivo       | Función                      | Categoría / tipo       | Valores                                    |
| ----------------- | ---------------------------- | ---------------------- | ------------------------------------------ |
| Sankéo \<parada\> | Próximo paso                 | `text` / `text`        | «1 → Le Soler · 3 min (+1 min de retraso)» |
| Sankéo \<parada\> | Espera, espera del siguiente | `duration` / `integer` | 0 … 180 min                                |
| Sankéo \<parada\> | Retraso del próximo paso     | `duration` / `integer` | 0 … 120 min                                |

Sin salida en las tres próximas horas, la parada da la primera salida de la mañana, con su día («1 → Le Soler · mañana 05:40 (teórico)»); el retraso solo se publica para una salida seguida en tiempo real.

## Disparadores, acciones y widget

![El widget de las próximas salidas de una parada (ilustración generada, no una captura de pantalla)](docs/assets/widgets.es.png)

**Disparadores de escena** (una vez por transición; la primera lectura sirve de referencia y no dispara nada):

- **Salida en breve**: una salida de una parada seguida sale dentro de 2, 3, 5, 10, 15 o 20 minutos, sobre su estimación en tiempo real. Filtros: parada, minutos.
- **Salida suprimida**: un servicio de la próxima hora en una parada seguida se suprime o no la sirve. Filtro: parada.

**Acción de escena**: **próximas salidas** de una parada (línea, destino, espera, hora, tiempo real o no, retraso, la siguiente, una frase).

**Widget**: **Salidas en Perpiñán** (una parada seguida, varias en una lista, o cualquier parada escrita en los ajustes).

Ejemplos:

- Cuando **el 1 hacia Le Soler sale de Castillet dentro de 10 minutos** → encender en verde la lámpara de la entrada.
- Cuando **se suprime una salida de tu parada** (por un desvío, por ejemplo) → enviar `{{triggerEvent.data.summary}}` a tu teléfono.
- Cada día laborable a las 7:30 → **leer las próximas salidas** de tu parada y hacer que el altavoz de la cocina diga el `summary`.

## Requisitos

- Gladys Assistant **5.3.0** o posterior (widgets y disparadores de escena de las integraciones externas, palabras clave y países del catálogo de Gladys 5.3). Las instancias más antiguas no pueden instalar la integración.
- Nada más: los datos abiertos de Sankéo no piden cuenta.

## Instalación

- **Desde la tienda** de Gladys (Integraciones → Integraciones externas), en un clic, una vez indexada.
- **Desde la URL del repositorio**: `https://github.com/William-De71/gladys-sankeo-perpignan`.
- **Modo desarrollador**: construye la imagen en local (`docker build -t gladys-sankeo-perpignan .`) e instálala desde Gladys.

## Configuración

| Campo                   | Descripción                                                                                                                  |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Parada (1 a 3)          | Un nombre tal como aparece en la parada («Castillet», «Gare TGV», «Arago (Bompas)») o un identificador de andén («PEcast1»). |
| Línea                   | «1», «A», «2EX», «NCDV». Vacío: todas las líneas de la parada.                                                               |
| Dirección               | Palabras del destino: «Le Soler», «Le Soler \| Roseraie». Vacío: ambos.                                                      |
| Lectura del tiempo real | 30 s, 1 min (por defecto), 2 min o 5 min.                                                                                    |
| Idioma de los textos    | Nombres de los dispositivos, resúmenes y salidas de las escenas.                                                             |

Botones: **Probar la conexión**, **Buscar una parada** (identificadores de andenes y líneas de cada parada encontrada), **Añadir una parada**, **Quitar una parada**, **Listar las paradas** (las paradas además de las tres del formulario, guardadas en la configuración de Gladys) y **Diagnóstico** (escribe las paradas, el horario guardado, las últimas salidas, errores y peticiones en la pestaña Registros).

## Uso

1. Escribe de una a tres paradas — más con **Añadir una parada** — (con su línea y su dirección si quieres) y guarda.
2. En la pestaña **Descubrir**, crea los dispositivos «Sankéo …».
3. Añade el widget **Salidas en Perpiñán** a un panel y construye escenas con los disparadores de arriba.

## Desarrollo

```bash
npm install
npm test                       # node --test, nunca toca la red
npm run lint && npm run format:check
npx github:GladysAssistant/integration-store . --skip-image-check
scripts/build-cover.sh         # cover.jpg desde docs/assets/cover.svg
docs/illustrations/render.sh   # docs/assets/widgets.<lang>.png
node .github/scripts/release.mjs next
```

En local, el SDK lee `GLADYS_HOST_API_URL`, `GLADYS_INTEGRATION_TOKEN` y `GLADYS_INTEGRATION_SELECTOR`; `SANKEO_GTFS_URL` y `SANKEO_TRIP_UPDATES_URL` dirigen la integración hacia otras fuentes (un simulador); `DEBUG=gladys-integration-sdk` muestra los registros del SDK y comprueba cada contenido de widget. Las pruebas usan datos abiertos reales de Sankéo, reducidos (`test/fixtures/`, Licence Ouverte 2.0): el zip lo construye y los flujos los codifica `test/helpers/fixtures.js`. Las reglas del proyecto están en [CLAUDE.md](CLAUDE.md).

## Proceso de release

![Pipeline de release (ilustración)](docs/assets/release-pipeline.svg)

Cada fusión en `main` lanza la CI y luego calcula la versión según los [Conventional Commits](https://www.conventionalcommits.org/) desde la última etiqueta: `feat` → menor, `fix` / `perf` → parche, `!` o `BREAKING CHANGE` → mayor (una menor antes de 1.0.0); `docs`, `chore`, `ci`, `test`, `style`, `refactor`, `build` solos no publican nada. Se genera la sección del changelog, se sube la etiqueta, se construye la imagen multiarquitectura, luego `main` recibe el commit de release, se crea la GitHub Release y un último job comprueba la imagen pública, el validador de la tienda y el topic.

- El título del pull request se convierte en el commit squash y luego en la línea del changelog: escríbelo en inglés, para el usuario (`pr-title.yml` lo comprueba). No edites nunca `CHANGELOG.md` a mano.
- La 1.0.0 es una decisión: Actions → Release → Run workflow con `release-as: 1.0.0`. `dry-run` muestra la versión y las notas sin publicar nada.
- **Rama protegida**: unos rulesets exigen una pull request en `main` y bloquean las etiquetas `v*`; solo pasan el mantenedor y las deploy keys. La publicación hace push con la deploy key del entorno `release` (secreto `RELEASE_DEPLOY_KEY`, solo `main`): una ejecución lanzada desde otra rama nunca la obtiene. `build.yml` y `github-release.yml` no arrancan con una etiqueta: la publicación los llama, o lánzelos a mano (Actions → Run workflow, con `version` para la imagen) para terminar una publicación.
- Tras la primera release, haz público el paquete `ghcr.io` (Package settings → Change visibility); si no, Gladys no puede descargarlo.

## Solución de problemas

Consulta [docs/es.md](docs/es.md#solución-de-problemas). Informa de los problemas con las versiones de Gladys y de la integración, la parada afectada y las líneas del botón **Diagnóstico**.

## Contribuir

Issues y pull requests bienvenidos. Ejecuta `npm run format:check && npm run lint && npm test` antes de abrir un pull request, y mantén sin cambios todos los identificadores externos y claves guardadas (ver [CLAUDE.md](CLAUDE.md)).

## Seguridad

Consulta [SECURITY.md](SECURITY.md): informa de las vulnerabilidades en privado. La integración no necesita ningún secreto: solo lee datos abiertos públicos, y se ejecuta en solo lectura, con un usuario sin privilegios de root, en su contenedor.

## Capturas por venir

Las imágenes de arriba son ilustraciones, no capturas de pantalla. Las capturas reales irán en `docs/assets/screenshots/` (PNG, 1280 × 800): `configuration.png`, `discovery.png`, `device.png`, `scene.png`.

## Licencia

[Licencia Apache 2.0](LICENSE) — ver también [NOTICE](NOTICE). El horario y el tiempo real son datos abiertos de Sankéo (Perpignan Méditerranée Métropole) bajo la [Licence Ouverte 2.0 (Etalab)](https://www.etalab.gouv.fr/licence-ouverte-open-licence/): los widgets muestran la fuente y la hora de cada lectura, y el extracto reducido de `test/fixtures/` sigue bajo esa licencia. Gracias a la documentación y al SDK de Gladys, y a Sankéo y Perpignan Méditerranée Métropole por publicar estos datos en tiempo real.
