# Sankéo Perpignan

## Überblick

Diese Integration bringt das **Sankéo-Netz** in Gladys: die Busse von Perpignan Méditerranée Métropole. Sie liefert die **nächsten Abfahrten, in Echtzeit korrigiert, mit ihrer Verspätung**, an den Haltestellen deiner Wahl (drei im Formular, bis zu 10 weitere per Schaltfläche), gefiltert nach Linie und Richtung. Jede Haltestelle wird zu einem Gerät, das du auf einem Dashboard anzeigen und in Szenen nutzen kannst.

Die Daten stammen aus den **offiziellen Open Data von Sankéo** (Perpignan Méditerranée Métropole) unter der Licence Ouverte 2.0 (Etalab): kein Konto und kein Schlüssel anzulegen. Der **Fahrplan** der Stadt- und Schullinien (GTFS) wird einmal am Tag erneut abgefragt, nur bei Änderungen heruntergeladen und von der Integration gespeichert. Die **Echtzeit** (GTFS-RT) des ganzen Netzes wird in **einer einzigen Anfrage für alle verfolgten Haltestellen** gelesen, standardmäßig jede Minute (alle 10 Minuten, wenn keine Haltestelle in der nächsten halben Stunde etwas ankündigt, nachts).

Sankéo liefert die **geschätzte Zeit seiner Busse für etwa die nächsten zwei Stunden**: Diese Abfahrten haben ihre geschätzte Zeit und ihre Verspätung. Die anderen sind der **Fahrplan**, markiert mit „(Fahrplan)“. **Ausfallende Fahrten** und **nicht bediente Haltestellen** (Umleitung, verkürzte Fahrt) werden angezeigt; ein bereits durchgefahrener Bus wird nicht mehr angekündigt, auch wenn er zu früh war. Offensichtlich falsche Prognosen werden verworfen: eine Fahrt, deren folgende Bahnsteige alle denselben Zeitpunkt tragen (eingefrorene Prognose), oder eine Schätzung mehr als 10 Minuten vor dem Fahrplan; dann gilt die letzte echte Verspätung der Fahrt weiter.

Sankéo veröffentlicht **keine Verkehrsmeldungen** in seinen Open Data (die einzigen Meldungen des Datensatzes betreffen die Schullinien): Die Integration zeigt daher keine an. Die Störungsmeldungen bleiben auf [sankeo.com](https://www.sankeo.com/). Umleitungen erscheinen dagegen in der Echtzeit: Eine Haltestelle, die ein umgeleiteter Bus nicht bedient, erscheint als „entfällt“.

Dies ist eine **Cloud**-Integration: Sie kontaktiert nur `eur.mecatran.com`, die Plattform, die Fahrplan und Echtzeit von Sankéo veröffentlicht. Nichts anderes verlässt dein Netzwerk.

## Voraussetzungen

- Gladys Assistant 5.3.0 oder neuer.
- Sonst nichts: Die Open Data von Sankéo brauchen kein Konto.

## Konfiguration

| Feld                | Was eintragen                                                                                                         |
| ------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Haltestelle 1, 2, 3 | Der Name der Haltestelle, wie er dort steht („Castillet“, „Gare TGV“), oder die Kennung eines Bahnsteigs („PEcast1“). |
| Linie               | Nur diese Linie: „1“, „A“, „2EX“, „NCDV“. Leer: alle Linien der Haltestelle.                                          |
| Richtung            | Nur die Ziele mit diesen Wörtern: „Le Soler“, „Le Soler \| Roseraie“. Leer: beide Richtungen.                         |
| Lesen der Echtzeit  | Alle 30 Sekunden, jede Minute, alle 2 Minuten oder alle 5 Minuten.                                                    |
| Sprache der Texte   | Namen der Geräte, Zusammenfassungen und Ausgaben der Szenen. Haltestellennamen und Ziele bleiben auf Französisch.     |

Eine Haltestelle fasst die Bahnsteige eines Namens an einem Ort zusammen: „Castillet“ liefert die Busse beider Richtungen. Viele Namen gibt es in mehreren Gemeinden der Metropole („Arago“, „Mairie“, „Poste“…): Eine solche Haltestelle trägt ihre Gemeinde, „Arago (Bompas)“, „Arago (St-Estève)“. Die Schaltfläche **Haltestelle suchen** liefert die Haltestellen mit einigen Wörtern, mit den Kennungen ihrer Bahnsteige und ihren Linien („Castillet [PEcast1, PEcast2] → 1, 2, 3, 4, 5, 7, 15, 26, A, B, C, NITB“). Einige Wörter reichen, wenn nur eine Haltestelle sie enthält („arago bompas“). **Verbindung testen** fragt den Fahrplan erneut ab und liest jede Haltestelle sofort.

Eine Linie wird wie auf dem Bus geschrieben: „1“ bis „26“ und ihre Expresslinien („2EX“, „3EX“…), „A“ bis „D“, die Shuttles „NCAN“, „NCDV“, „NCMI“ und „NITB“ und die Schullinien („2P1“, „103“, „520“…). Halte **auf Bestellung** (vorab gebucht, am Ende mancher Vorortfahrten) werden nie als Abfahrt angekündigt.

Mehr Haltestellen als die drei des Formulars (Zuhause, Arbeit, Schule…): **Haltestelle hinzufügen** nimmt dieselben drei Felder — Haltestelle, Linie, Richtung — und verfolgt bis zu 10 weitere Haltestellen. **Haltestellen auflisten** zeigt alle verfolgten Haltestellen nummeriert; **Haltestelle entfernen** nimmt diese Nummer (oder den Namen). Die hinzugefügten Haltestellen werden in der Konfiguration von Gladys gespeichert, also auch in seinen Sicherungen.

## Verwendung

### Geräte

Lege im Tab **Entdecken** die gewünschten Geräte an: **Sankéo \<Haltestelle\>**, mit der nächsten Abfahrt als Text („1 → Le Soler · 3 Min. (+1 Min. Verspätung)“), der Wartezeit der nächsten und der folgenden Abfahrt (Minuten) und der Verspätung der nächsten (Minuten, nur veröffentlicht, wenn sie in Echtzeit verfolgt wird).

Nachts, ohne Abfahrt in den nächsten drei Stunden, liefert das Gerät die erste Abfahrt des Morgens.

### Dashboard-Widget

![Das Widget der Sankéo-Abfahrten (generierte Illustration, kein Screenshot)](https://raw.githubusercontent.com/William-De71/gladys-sankeo-perpignan/main/docs/assets/widgets.de.png)

**Abfahrten in Perpignan**: die nächsten Abfahrten einer Haltestelle, kompakt. Eine Zeile pro Linie und Ziel, mit den nächsten zwei Abfahrten, jede mit ihrer Einheit („2 Min. · 17 Min.“; die Uhrzeit ab einer Stunde Wartezeit: „23:55 · 00:05“). Eine Abfahrt eines anderen Tages nennt ihren Tag („morgen 05:40“) und wird dann allein angezeigt. Innerhalb der Stunde ausfallende Fahrten und nicht bediente Haltestellen werden angezeigt („7 Min. · entfällt 18:58 · 22 Min.“) und färben die Zeile orange, wie eine Verspätung ab 5 Minuten. Ist eine Zeile zu lang, fällt zuerst die übernächste Abfahrt weg, dann die Ausfälle: Die nächste Abfahrt bleibt immer. Die Einstellung **Angezeigte Fahrten** legt die Zahl der Zeilen fest. Wähle eine verfolgte Haltestelle oder gib in den Widget-Einstellungen eine beliebige Haltestelle (und eine Linie) ein. Mit **Mehrere Haltestellen** zeigt ein Widget mehrere Haltestellen-Geräte: Die einer Haltestelle werden unter ihrem Namen zusammengefasst; bei verschiedenen Haltestellen beginnt jede mit einer Zeile mit ihrem Namen.

### Szenen

Auslöser, einmal pro Änderung (die erste Lesung dient nur als Ausgangswert):

- **Sankéo: Abfahrt bald**: Eine Abfahrt einer verfolgten Haltestelle fährt in 2, 3, 5, 10, 15 oder 20 Minuten ab, gerechnet nach ihrer Echtzeit-Schätzung.
- **Sankéo: Abfahrt entfällt**: Eine Fahrt der nächsten Stunde an einer verfolgten Haltestelle entfällt oder bedient die Haltestelle nicht (Umleitung).

Jeder liefert einen fertigen Satz, `{{triggerEvent.data.summary}}`, und seine Werte (Linie, Ziel, Uhrzeit, Verspätung…). Die Aktion **Sankéo: nächste Abfahrten** liefert dieselbe Art von Werten, für eine Nachricht oder eine Bedingung.

Beispiele:

- Wenn die 1 Richtung Le Soler in 10 Minuten am Castillet abfährt → die Flurlampe grün schalten.
- Wenn eine Abfahrt deiner Haltestelle entfällt (etwa wegen einer Umleitung) → die Zusammenfassung vor dem Losgehen aufs Handy schicken.
- Jeden Werktag um 7:30 → die nächsten Abfahrten deiner Haltestelle lesen und vom Küchenlautsprecher ansagen lassen.

### Transport

Nur Cloud: Die Daten kommen aus dem Internet. Der Fahrplan einmal am Tag, die Echtzeit des ganzen Netzes in einer Anfrage.

## Fehlerbehebung

- **„Unbekannt oder mehrdeutig“**: Nutze **Haltestelle suchen** und kopiere den genauen Namen (mit seiner Gemeinde, falls vorhanden) oder eine Bahnsteigkennung; für eine Linie ihren Namen wie auf dem Bus („1“, „A“, „2EX“, „NCDV“).
- **„(Fahrplan)“ nach einer Abfahrt**: Die Fahrt wird noch nicht in Echtzeit verfolgt (Sankéo sendet etwa die nächsten zwei Stunden); die Uhrzeit ist die des Fahrplans, der laufende Umleitungen nicht kennt.
- **Eine Abfahrt „entfällt“**: Der Bus wird umgeleitet und bedient diesen Bahnsteig nicht, oder die Fahrt fällt aus; Einzelheiten auf sankeo.com.
- **Keine Abfahrt in der eingegebenen Richtung**: Die Ziele sind die letzten Haltestellen der Fahrten („Le Soler“, „Roseraie“, „Languedoc“, „Tecnosud 2“, „Gare TGV“); leere die Richtung, um alle zu sehen.
- **Keine Verkehrsmeldungen**: Sankéo veröffentlicht keine in seinen Open Data; siehe sankeo.com.
- **„Die Open Data von Sankéo antworten nicht“**: Die Integration versucht es bei jeder Lesung erneut; bis dahin kommen die Abfahrten aus dem gespeicherten Fahrplan.
- **Ein Problem melden**: Drücke **Diagnose** und kopiere die Zeilen, die mit „Sankéo diagnostic“ beginnen, aus dem Tab Protokolle in ein GitHub-Issue oder eine Antwort im Forum, mit den Versionen von Gladys und der Integration.
