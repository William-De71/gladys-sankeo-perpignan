# Sankéo Perpignan

## Presentación

Esta integración trae la **red Sankéo** a Gladys: los autobuses de Perpignan Méditerranée Métropole. Da las **próximas salidas, corregidas en tiempo real, con su retraso**, en las paradas que elijas (tres en el formulario, hasta 10 más con un botón), filtradas por línea y por dirección. Cada parada se convierte en un dispositivo para mostrar en un panel y usar en escenas.

Los datos proceden de los **datos abiertos oficiales de Sankéo** (Perpignan Méditerranée Métropole) bajo la Licence Ouverte 2.0 (Etalab): sin cuenta ni clave que crear. El **horario** de las líneas urbanas y escolares (GTFS) se vuelve a pedir una vez al día, solo se descarga si cambió, y la integración lo guarda. El **tiempo real** (GTFS-RT) de toda la red se lee en **una sola petición para todas las paradas seguidas**, cada minuto por defecto (cada 10 minutos cuando ninguna parada anuncia nada en la próxima media hora, de noche).

Sankéo da la **hora estimada de sus autobuses para aproximadamente las dos próximas horas**: esas salidas tienen su hora estimada y su retraso. Las demás son el **horario teórico**, marcado «(teórico)». Los **servicios suprimidos** y las **paradas no servidas** (desvío, servicio acortado) se indican; un autobús que ya pasó deja de anunciarse, aunque fuera adelantado. Las previsiones claramente erróneas se descartan: un servicio cuyos andenes siguientes llevan todos el mismo instante (previsión congelada) o una estimación adelantada más de 10 minutos; se mantiene entonces el último retraso real del servicio.

Sankéo **no publica avisos de tráfico** en sus datos abiertos (los únicos avisos del conjunto de datos son de las líneas escolares): por eso la integración no muestra ninguno. Los mensajes de incidencias siguen en [sankeo.com](https://www.sankeo.com/). Los desvíos sí aparecen en el tiempo real: una parada que un autobús desviado no sirve aparece como «suprimida».

Es una integración **cloud**: solo contacta `eur.mecatran.com`, la plataforma que publica el horario y el tiempo real de Sankéo. Nada más sale de tu red.

## Requisitos

- Gladys Assistant 5.3.0 o posterior.
- Nada más: los datos abiertos de Sankéo no piden cuenta.

## Configuración

| Campo                   | Qué escribir                                                                                                              |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Parada 1, 2, 3          | El nombre de la parada tal como aparece en ella («Castillet», «Gare TGV») o el identificador de un andén («PEcast1»).     |
| Línea                   | Solo esta línea: «1», «A», «2EX», «NCDV». Vacío: todas las líneas de la parada.                                           |
| Dirección               | Solo los destinos que contienen estas palabras: «Le Soler», «Le Soler \| Roseraie». Vacío: ambos sentidos.                |
| Lectura del tiempo real | Cada 30 segundos, cada minuto, cada 2 minutos o cada 5 minutos.                                                           |
| Idioma de los textos    | Nombres de los dispositivos, resúmenes y salidas de las escenas. Los nombres de paradas y los destinos quedan en francés. |

Una parada reúne los andenes de un mismo nombre en un mismo lugar: «Castillet» da los autobuses de ambos sentidos. Muchos nombres existen en varios municipios de la metrópoli («Arago», «Mairie», «Poste»…): esa parada lleva su municipio, «Arago (Bompas)», «Arago (St-Estève)». El botón **Buscar una parada** da las paradas que contienen unas palabras, con los identificadores de sus andenes y sus líneas («Castillet [PEcast1, PEcast2] → 1, 2, 3, 4, 5, 7, 15, 26, A, B, C, NITB»). Unas palabras bastan cuando una sola parada las contiene («arago bompas»). **Probar la conexión** vuelve a pedir el horario y lee al momento cada parada.

Una línea se escribe como en el autobús: «1» a «26» y sus exprés («2EX», «3EX»…), «A» a «D», las lanzaderas «NCAN», «NCDV», «NCMI» y «NITB», y las líneas escolares («2P1», «103», «520»…). Las paradas **a demanda** (con reserva previa, al final de algunos servicios periurbanos) nunca se anuncian como salidas.

Más paradas que las tres del formulario (casa, trabajo, colegio…): **Añadir una parada** usa los mismos tres campos — parada, línea, dirección — y sigue hasta 10 paradas más. **Listar las paradas** muestra todas las paradas seguidas, numeradas; **Quitar una parada** usa ese número (o el nombre). Las paradas añadidas se guardan en la configuración de Gladys, y por tanto en sus copias de seguridad.

## Uso

### Dispositivos

En la pestaña **Descubrir**, crea los dispositivos que quieras: **Sankéo \<parada\>**, con la próxima salida en texto («1 → Le Soler · 3 min (+1 min de retraso)»), la espera de la próxima salida y de la siguiente (minutos), y el retraso de la próxima (minutos, publicado solo cuando se sigue en tiempo real).

De noche, sin salida en las tres próximas horas, el dispositivo da la primera salida de la mañana.

### Widget del panel

![El widget de las salidas Sankéo (ilustración generada, no una captura de pantalla)](https://raw.githubusercontent.com/William-De71/gladys-sankeo-perpignan/main/docs/assets/widgets.es.png)

**Salidas en Perpiñán**: las próximas salidas de una parada, en compacto. Una fila por línea y destino, con sus dos próximas salidas, cada una con su unidad («2 min · 17 min»; la hora a partir de una hora de espera: «23:55 · 00:05»). Una salida de otro día indica su día («mañana 05:40») y se muestra entonces sola. Los servicios suprimidos en la hora y las paradas no servidas se muestran («7 min · suprimido 18:58 · 22 min») y ponen la fila en naranja, como un retraso de 5 minutos o más. Cuando una fila es demasiado larga, primero se quita la salida siguiente a la próxima, luego las supresiones: la próxima salida siempre queda. El ajuste **Trayectos mostrados** fija el número de filas. Elige una parada seguida, o escribe cualquier parada (y una línea) en los ajustes del widget. Con **Varias paradas**, un widget muestra varios dispositivos de parada: los de una misma parada se reúnen bajo su nombre; para paradas distintas, cada parada empieza con una fila con su nombre.

### Escenas

Disparadores, una vez por cambio (la primera lectura sirve solo de referencia):

- **Sankéo: salida en breve**: una salida de una parada seguida sale dentro de 2, 3, 5, 10, 15 o 20 minutos, contados sobre su estimación en tiempo real.
- **Sankéo: salida suprimida**: un servicio de la próxima hora en una parada seguida se suprime, o no sirve la parada (desvío).

Cada uno da una frase lista, `{{triggerEvent.data.summary}}`, y sus valores (línea, destino, hora, retraso…). La acción **Sankéo: próximas salidas** devuelve el mismo tipo de valores, para ponerlos en un mensaje o probarlos en una condición.

Ejemplos:

- Cuando el 1 hacia Le Soler sale de Castillet dentro de 10 minutos → poner en verde la lámpara de la entrada.
- Cuando se suprime una salida de tu parada (por un desvío, por ejemplo) → enviar el resumen a tu teléfono antes de salir.
- Cada día laborable a las 7:30 → leer las próximas salidas de tu parada y hacer que las anuncie el altavoz de la cocina.

### Transporte

Solo cloud: los datos vienen de internet. El horario una vez al día, el tiempo real de toda la red en una petición.

## Solución de problemas

- **«Desconocido o ambiguo»**: usa **Buscar una parada** y copia el nombre exacto (con su municipio si lo tiene) o un identificador de andén; para una línea, su nombre como en el autobús («1», «A», «2EX», «NCDV»).
- **«(teórico)» tras una salida**: el servicio aún no se sigue en tiempo real (Sankéo envía aproximadamente las dos próximas horas); la hora es la del horario, que no conoce los desvíos en curso.
- **Una salida «suprimida»**: el autobús está desviado y no sirve ese andén, o el servicio se suprime; los detalles están en sankeo.com.
- **Ninguna salida en la dirección escrita**: los destinos son las últimas paradas de los servicios («Le Soler», «Roseraie», «Languedoc», «Tecnosud 2», «Gare TGV»); vacía la dirección para verlos todos.
- **Sin avisos de tráfico**: Sankéo no los publica en sus datos abiertos; consulta sankeo.com.
- **«Los datos abiertos de Sankéo no responden»**: la integración lo vuelve a intentar en cada lectura; mientras tanto, las salidas vienen del horario guardado.
- **Para avisar de un problema**: pulsa **Diagnóstico** y copia las líneas que empiezan por «Sankéo diagnostic» de la pestaña Registros en una issue de GitHub o una respuesta en el foro, con las versiones de Gladys y de la integración.
