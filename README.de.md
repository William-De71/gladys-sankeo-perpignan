# Gladys Sankéo Perpignan

[English](README.md) · [Français](README.fr.md) · **Deutsch** · [Español](README.es.md)

[![Lizenz: Apache-2.0](https://img.shields.io/badge/Lizenz-Apache--2.0-blue.svg)](LICENSE)
[![Neueste Version](https://img.shields.io/github/v/release/William-De71/gladys-sankeo-perpignan?sort=semver)](https://github.com/William-De71/gladys-sankeo-perpignan/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/William-De71/gladys-sankeo-perpignan/release.yml?branch=main&label=CI)](https://github.com/William-De71/gladys-sankeo-perpignan/actions/workflows/release.yml)
[![Gladys](https://img.shields.io/badge/Gladys-%E2%89%A5%205.3.0-2f6fb5)](https://gladysassistant.com)

![Sankéo Perpignan für Gladys Assistant](cover.jpg)

Externe [Gladys Assistant](https://gladysassistant.com)-Integration für das **Sankéo-Netz**, die Busse von Perpignan Méditerranée Métropole (die Linien 1 bis 26 und ihre Expresslinien, die Linien A bis D, die Shuttles und die Schullinien): die nächsten Abfahrten an deinen Haltestellen, in Echtzeit korrigiert, mit ihrer Verspätung, den ausfallenden Fahrten und den nicht bedienten Haltestellen, mit Szenen und einem Dashboard-Widget. Sie liest die offiziellen Open Data von Sankéo (GTFS und GTFS-RT, [transport.data.gouv.fr](https://transport.data.gouv.fr/datasets/gtfs-sankeo)), ohne dass ein Konto nötig ist.

Benutzerdokumentation: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

> Community-Integration, weder verbunden mit noch unterstützt von Sankéo oder Perpignan Méditerranée Métropole.

## Funktionen

- **Ein Gerät pro verfolgter Haltestelle** (drei im Formular, bis zu 10 weitere mit der Schaltfläche **Haltestelle hinzufügen**), eingegeben per Name oder Bahnsteigkennung und gefiltert nach **Linie** und **Richtung**: nächste Abfahrt, Wartezeit der nächsten zwei Abfahrten, Verspätung der nächsten.
- **Echtzeit**: die geschätzte Zeit und die Verspätung, die Sankéo für etwa die nächsten zwei Stunden liefert, sonst der Fahrplan (als solcher gekennzeichnet), die ausfallenden Fahrten und die nicht bedienten Haltestellen (Umleitungen); ein bereits abgefahrener Bus wird nicht mehr angekündigt. Offensichtlich falsche Prognosen (eingefrorene Fahrt, mehr als 10 Min. zu früh) werden verworfen.
- **2 Szenen-Auslöser**, **1 Szenen-Aktion** und **1 Dashboard-Widget** (siehe unten).
- **Eine einzige Anfrage für alle verfolgten Haltestellen**: die Echtzeit des ganzen Netzes standardmäßig jede Minute (30 s bis 5 min, nachts alle 10 min, wenn nichts angekündigt ist), der Fahrplan einmal am Tag, nur bei Änderungen neu gelesen (in `/data` gespeichert).
- Konfigurationsschaltflächen: Verbindung testen, Haltestelle suchen (Bahnsteigkennungen, Linien), Haltestellen hinzufügen / entfernen / auflisten, Diagnose.
- Überall vier Sprachen: Englisch, Französisch, Deutsch, Spanisch.
- Haltestellen, deren Name es in mehreren Gemeinden gibt, tragen ihre Gemeinde: „Arago (Bompas)“, „Arago (St-Estève)“.
- Keine Verkehrsmeldungen: Sankéo veröffentlicht keine Meldungen in seinen Open Data (sie bleiben auf sankeo.com); Umleitungen erscheinen trotzdem als nicht bediente Haltestellen. Halte auf Bestellung (am Ende mancher Vorortfahrten) werden nie angekündigt.

## Funktionsweise

![Architektur: Gladys spricht mit dem Container der Integration, der die Open Data von Sankéo aus dem Internet liest (Illustration)](docs/assets/architecture.svg)

```mermaid
flowchart LR
  G[Gladys Assistant] <-->|REST /api/integration/v1/* + WebSocket| I[gladys-sankeo-perpignan container]
  I -->|HTTPS| A[eur.mecatran.com<br/>GTFS zip]
  I -->|HTTPS| R[eur.mecatran.com<br/>trip updates]
  I --- D[(/data<br/>timetable zip, lines, stops, events seen)]
```

Beim Start lädt die Integration den Fahrplan der Stadt- und Schullinien herunter (das GTFS-Zip, 7,3 MB, von der Mecatran-Plattform, die die Open Data von Sankéo veröffentlicht, mit dem öffentlichen Schlüssel des Datensatzes) und speichert ihn in `/data`. An den folgenden Tagen fragt sie ihn mit `If-None-Match` erneut ab: Solange er unverändert ist, wird nichts heruntergeladen. Sie liest die Linien (`routes.txt`, in der Reihenfolge des Netzes: die Linien 1 bis 26 und ihre Expresslinien, die Linien A bis D, die Shuttles NCAN, NCDV, NCMI und NITB, dann die Schullinien) und fasst die Bahnsteige eines Namens an einem Ort zu einer Haltestelle zusammen (`stops.txt`: „Castillet 1“ und „Castillet 2“ bilden die Haltestelle Castillet). Ein Name, den es in mehreren Gemeinden gibt, erhält seine Gemeinde („Arago (Bompas)“). Dann löst sie auf, was du eingegeben hast: „A“ oder „ligne A“ ist die Linie A, „gare tgv“ die Haltestelle Gare TGV, „PEcast1“ die Haltestelle dieses Bahnsteigs. Aus dem Zip zieht sie die Abfahrten der verfolgten Haltestellen über acht Tage (`stop_times.txt`, 38 MB, wird als Stream entpackt und Zeile für Zeile gelesen; Halte auf Bestellung werden ausgelassen). Mit ihrem eigenen Timer liest sie die Fahrtaktualisierungen des ganzen Netzes (eine Anfrage, egal wie viele Haltestellen) und korrigiert jede Abfahrt ihrer Fahrt mit der Schätzung des Bahnsteigs. Sankéo sendet die Fahrten der etwa nächsten zwei Stunden mit geschätzter Zeit und Verspätung für jeden Bahnsteig sowie die nicht bedienten Haltestellen (Umleitung, verkürzte Fahrt); eine eingefrorene Prognose oder eine Schätzung mehr als 10 Minuten zu früh wird verworfen, und die letzte echte Verspätung gilt weiter. Jede Lesung wird mit der vorigen verglichen, um die Szenenauslöser auszulösen.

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

### Transport

Nur Cloud (`"transports": ["cloud"]`): Der Katalog zeigt das Cloud-Abzeichen. Die Integration kontaktiert nur `eur.mecatran.com` (Fahrplan und Echtzeit). Es gibt keinen lokalen Zugang, also keine Schaltfläche „Lokale Verbindung bevorzugen“.

## Geräte und Funktionen

| Gerät                  | Funktion                           | Kategorie / Typ        | Werte                                        |
| ---------------------- | ---------------------------------- | ---------------------- | -------------------------------------------- |
| Sankéo \<Haltestelle\> | Nächste Abfahrt                    | `text` / `text`        | „1 → Le Soler · 3 Min. (+1 Min. Verspätung)“ |
| Sankéo \<Haltestelle\> | Wartezeit, Wartezeit der folgenden | `duration` / `integer` | 0 … 180 min                                  |
| Sankéo \<Haltestelle\> | Verspätung der nächsten Abfahrt    | `duration` / `integer` | 0 … 120 min                                  |

Ohne Abfahrt in den nächsten drei Stunden liefert die Haltestelle die erste Abfahrt des Morgens mit ihrem Tag („1 → Le Soler · morgen 05:40 (Fahrplan)“); die Verspätung wird nur für eine in Echtzeit verfolgte Abfahrt veröffentlicht.

## Szenen-Auslöser, Aktionen und Widget

![Das Widget der nächsten Abfahrten einer Haltestelle (generierte Illustration, kein Screenshot)](docs/assets/widgets.de.png)

**Szenen-Auslöser** (einmal pro Übergang; die erste Lesung dient als Ausgangswert und löst nichts aus):

- **Abfahrt bald**: Eine Abfahrt einer verfolgten Haltestelle fährt in 2, 3, 5, 10, 15 oder 20 Minuten ab, nach ihrer Echtzeit-Schätzung. Filter: Haltestelle, Minuten.
- **Abfahrt entfällt**: Eine Fahrt der nächsten Stunde an einer verfolgten Haltestelle entfällt oder bedient sie nicht. Filter: Haltestelle.

**Szenen-Aktion**: **nächste Abfahrten** einer Haltestelle (Linie, Ziel, Wartezeit, Uhrzeit, Echtzeit oder nicht, Verspätung, die folgende, ein Satz).

**Widget**: **Abfahrten in Perpignan** (eine verfolgte Haltestelle, mehrere in einer Liste oder eine beliebige, in den Einstellungen eingegebene Haltestelle).

Beispiele:

- Wenn **die 1 Richtung Le Soler in 10 Minuten am Castillet abfährt** → die Flurlampe grün schalten.
- Wenn **eine Abfahrt deiner Haltestelle entfällt** (etwa wegen einer Umleitung) → `{{triggerEvent.data.summary}}` aufs Handy schicken.
- Jeden Werktag um 7:30 → **die nächsten Abfahrten** deiner Haltestelle lesen und die `summary` vom Küchenlautsprecher sagen lassen.

## Voraussetzungen

- Gladys Assistant **5.3.0** oder neuer (Widgets und Szenen-Auslöser externer Integrationen, Katalog-Schlüsselwörter und -Länder von Gladys 5.3). Ältere Instanzen können die Integration nicht installieren.
- Sonst nichts: Die Open Data von Sankéo brauchen kein Konto.

## Installation

- **Aus dem Store** von Gladys (Integrationen → Externe Integrationen), mit einem Klick, sobald indexiert.
- **Über die Repository-URL**: `https://github.com/William-De71/gladys-sankeo-perpignan`.
- **Entwicklermodus**: Baue das Image lokal (`docker build -t gladys-sankeo-perpignan .`) und installiere es aus Gladys.

## Konfiguration

| Feld                  | Beschreibung                                                                                                                   |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Haltestelle (1 bis 3) | Ein Name, wie er an der Haltestelle steht („Castillet“, „Gare TGV“, „Arago (Bompas)“), oder eine Bahnsteigkennung („PEcast1“). |
| Linie                 | „1“, „A“, „2EX“, „NCDV“. Leer: alle Linien der Haltestelle.                                                                    |
| Richtung              | Wörter des Ziels: „Le Soler“, „Le Soler \| Roseraie“. Leer: beide.                                                             |
| Lesen der Echtzeit    | 30 s, 1 min (Standard), 2 min oder 5 min.                                                                                      |
| Sprache der Texte     | Namen der Geräte, Zusammenfassungen und Ausgaben der Szenen.                                                                   |

Schaltflächen: **Verbindung testen**, **Haltestelle suchen** (Bahnsteigkennungen und Linien jeder gefundenen Haltestelle), **Haltestelle hinzufügen**, **Haltestelle entfernen**, **Haltestellen auflisten** (die Haltestellen über die drei des Formulars hinaus, in der Konfiguration von Gladys gespeichert) und **Diagnose** (schreibt die Haltestellen, den gespeicherten Fahrplan, die letzten Abfahrten, Fehler und Anfragen in den Tab Protokolle).

## Verwendung

1. Gib eine bis drei Haltestellen ein — mehr mit **Haltestelle hinzufügen** — (auf Wunsch mit Linie und Richtung) und speichere.
2. Lege im Tab **Entdecken** die Geräte „Sankéo …“ an.
3. Füge das Widget **Abfahrten in Perpignan** einem Dashboard hinzu und baue Szenen mit den Auslösern oben.

## Entwicklung

```bash
npm install
npm test                       # node --test, berührt nie das Netzwerk
npm run lint && npm run format:check
npx github:GladysAssistant/integration-store . --skip-image-check
scripts/build-cover.sh         # cover.jpg aus docs/assets/cover.svg
docs/illustrations/render.sh   # docs/assets/widgets.<lang>.png
node .github/scripts/release.mjs next
```

Lokal liest das SDK `GLADYS_HOST_API_URL`, `GLADYS_INTEGRATION_TOKEN` und `GLADYS_INTEGRATION_SELECTOR`; `SANKEO_GTFS_URL` und `SANKEO_TRIP_UPDATES_URL` leiten die Integration auf andere Quellen um (einen Simulator); `DEBUG=gladys-integration-sdk` zeigt die Protokolle des SDK und prüft jeden Widget-Inhalt. Die Tests verwenden echte, reduzierte Open Data von Sankéo (`test/fixtures/`, Licence Ouverte 2.0): Das Zip wird von `test/helpers/fixtures.js` gebaut und die Feeds werden dort kodiert. Die Regeln des Projekts stehen in [CLAUDE.md](CLAUDE.md).

## Release-Prozess

![Release-Pipeline (Illustration)](docs/assets/release-pipeline.svg)

Jeder Merge auf `main` startet die CI und berechnet dann die Version aus den [Conventional Commits](https://www.conventionalcommits.org/) seit dem letzten Tag: `feat` → Minor, `fix` / `perf` → Patch, `!` oder `BREAKING CHANGE` → Major (vor 1.0.0 ein Minor); `docs`, `chore`, `ci`, `test`, `style`, `refactor`, `build` allein veröffentlichen nichts. Der Changelog-Abschnitt wird erzeugt, der Tag gepusht, das Multi-Architektur-Image gebaut, dann erhält `main` den Release-Commit, das GitHub Release wird erstellt, und ein letzter Job prüft das öffentliche Image, den Store-Validator und das Topic.

- Der Titel des Pull Requests wird zum Squash-Commit und dann zur Changelog-Zeile: Schreibe ihn auf Englisch, für die Nutzer (`pr-title.yml` prüft ihn). Bearbeite `CHANGELOG.md` nie von Hand.
- 1.0.0 ist eine Entscheidung: Actions → Release → Run workflow mit `release-as: 1.0.0`. `dry-run` zeigt Version und Notizen, ohne etwas zu veröffentlichen.
- **Geschützter Branch**: Rulesets verlangen einen Pull Request auf `main` und sperren die `v*`-Tags; nur der Maintainer und Deploy Keys kommen durch. Das Release pusht mit dem Deploy Key der Umgebung `release` (Secret `RELEASE_DEPLOY_KEY`, nur `main`): Ein Lauf von einem anderen Branch erhält ihn nie. `build.yml` und `github-release.yml` starten nicht bei einem Tag: Das Release ruft sie auf, oder starten Sie sie von Hand (Actions → Run workflow, mit `version` für das Image), um ein Release abzuschließen.
- Mache nach dem ersten Release das Paket `ghcr.io` öffentlich (Package settings → Change visibility), sonst kann Gladys es nicht herunterladen.

## Fehlerbehebung

Siehe [docs/de.md](docs/de.md#fehlerbehebung). Melde Probleme mit den Versionen von Gladys und der Integration, der betroffenen Haltestelle und den Zeilen der Schaltfläche **Diagnose**.

## Mitwirken

Issues und Pull Requests sind willkommen. Führe vor einem Pull Request `npm run format:check && npm run lint && npm test` aus und lass alle externen IDs und gespeicherten Schlüssel unverändert (siehe [CLAUDE.md](CLAUDE.md)).

## Sicherheit

Siehe [SECURITY.md](SECURITY.md): Melde Schwachstellen vertraulich. Die Integration braucht kein Geheimnis: Sie liest nur öffentliche Open Data und läuft schreibgeschützt, als Benutzer ohne Root-Rechte, in ihrem Container.

## Kommende Screenshots

Die Bilder oben sind Illustrationen, keine Screenshots. Echte Screenshots kommen nach `docs/assets/screenshots/` (PNG, 1280 × 800): `configuration.png`, `discovery.png`, `device.png`, `scene.png`.

## Lizenz

[Apache License 2.0](LICENSE) — siehe auch [NOTICE](NOTICE). Fahrplan und Echtzeit sind Open Data von Sankéo (Perpignan Méditerranée Métropole) unter der [Licence Ouverte 2.0 (Etalab)](https://www.etalab.gouv.fr/licence-ouverte-open-licence/): Die Widgets zeigen die Quelle und die Uhrzeit jeder Lesung, und der reduzierte Auszug in `test/fixtures/` bleibt unter dieser Lizenz. Danke an die Dokumentation und das SDK von Gladys sowie an Sankéo und Perpignan Méditerranée Métropole für die Veröffentlichung dieser Daten in Echtzeit.
