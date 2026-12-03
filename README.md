# Guthabenkasse einfach

Karten mit Guthaben, ein Gerät zum **Aufladen**, ein Gerät zum **Abbuchen**. Mehr nicht.
Kein Passwort, kein Internet, keine Anmeldung. Das Guthaben liegt auf einem Rechner im WLAN.
Dieses Projekt ist **unabhängig** von der großen „Guthabenkasse“.

## So geht es

**Einmal vorbereiten (mit Internet)**

1. **Rechner für die Ablage:** Node.js (LTS) von <https://nodejs.org> installieren. Das ist die einzige Installation.
2. Dieses Projekt als ZIP laden und entpacken. **`start.bat`** (Windows) oder **`start.sh`** (Mac/Linux) starten. Im Fenster steht die Adresse der Ablage, zum Beispiel `https://192.168.0.20:8443`.
3. **Auf jedem Gerät** (Handy/Tablet/Chromebook) die App-Adresse öffnen: `https://joergroeloffs-coder.github.io/Guthabenkasse-einfach/`. Im Browsermenü „Zum Startbildschirm hinzufügen“ bzw. „App installieren“ wählen. Danach startet sie auch **ohne Internet**.
4. Beim ersten Öffnen fragt die App nach der **Adresse der Ablage**: `192.168.0.20` eintragen, „Prüfen“. Kommt eine Sicherheitswarnung, den Link öffnen und dort **Erweitert → Trotzdem fortfahren** wählen (nötig, damit die Kamera und die Verbindung gehen, einmal je Gerät). Chrome fragt eventuell zusätzlich nach dem Zugriff auf Geräte im lokalen Netzwerk: erlauben.
5. **Karten drucken:** Die Karten sind **nur durchnummeriert** (`GK-0001` …) und überall gleich. Eine Karte funktioniert deshalb in jeder Ablage dieser Kasse, auch bei anderen. Fertig zum Drucken liegt `karten/karten-0001-0150.pdf` im Repo (150 Karten, 10 je A4-Blatt, je 80 × 50 mm). Das PDF lässt sich überall drucken, auch im Copyshop. Andere Nummern oder mehr Karten: in der App „Karten drucken“ (auch auf GitHub Pages), von/bis eintragen.
   **Laminieren:** Karten ausschneiden, einzeln in Laminiertaschen **60 × 90 mm** („Visitenkarte“) stecken, laminieren, rundherum 2 mm Folie lassen. Matte Folie blendet beim Scannen weniger.

**Am Abend (ohne Internet)**

Rechner mit der Ablage und die Geräte im selben WLAN (ein Router ohne Internet genügt). Ablage starten, App öffnen. Gerät 1: **Aufladen**, Gerät 2: **Abbuchen**. Karte vor die Kamera halten (oder Nummer eintippen), Betrag wählen, bestätigen.

Es geht auch ganz ohne GitHub: Wer die Adresse der Ablage selbst im Browser öffnet, bekommt die Seiten direkt von dort.

**Für den Betreiber des Repos:** GitHub Pages einschalten unter *Settings → Pages → Branch `main`, Ordner `/docs`*. Bei Änderungen an den Seiten in `docs/sw.js` die `VERSION` erhöhen.

## Was du wissen musst

- Das Guthaben steht **nur im Rechner**, nicht auf der Karte. Der Rechner muss also die ganze Zeit laufen und im WLAN sein.
- Alle Buchungen stehen in `daten/buchungen.jsonl` (eine Zeile je Buchung, wird nur angehängt). **Sicherung: diese Datei kopieren.** Über die Startseite gibt es sie auch als Tabelle (CSV).
- Nichts wird doppelt gebucht, auch wenn man bei schlechtem WLAN zweimal tippt. Das Guthaben kann nie unter 0 € fallen.
- Es gibt **keinen Schutz durch Passwörter**. Wer im WLAN ist, kann buchen (auch jede Webseite, die in einem Browser im WLAN offen ist). Darum das WLAN des Routers mit Passwort sichern und nur die Geräte der Bedienung hineinlassen.
- Keine Stornofunktion. Eine Fehlbuchung gleicht man mit der Gegenbuchung aus (zu viel abgebucht → Aufladen, zu viel aufgeladen → Abbuchen).
- Grenzen: höchstens 500 € je Buchung, 1.000 € je Karte.
- Neue Version: Die App aktualisiert sich selbst, sobald das Gerät Internet hat. Die Ablage: Ordner ersetzen, den Ordner `daten` behalten.

## Dateien

| Datei | Zweck |
|---|---|
| `server.mjs` | Ablage und Webserver in einer Datei (keine Abhängigkeiten) |
| `docs/` | die App (Seiten für GitHub Pages): Start, Aufladen, Abbuchen, Karten drucken, Ablage verbinden |
| `daten/` | Buchungen und Zertifikat (entsteht beim ersten Start) |
| `karten/` | fertiges PDF mit 150 Karten (zum Drucken und Laminieren) |
| `tests/test.mjs` | automatische Prüfung (braucht Playwright, nur für Entwicklung) |

Einstellungen über Umgebungsvariablen: `GK_PORT_HTTP` (8080), `GK_PORT_HTTPS` (8443), `GK_HTTPS=0` (ohne HTTPS), `GK_DATEN` (Datenordner).
