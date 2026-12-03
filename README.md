# Guthabenkasse einfach

Karten mit Guthaben, ein Gerät zum **Aufladen**, ein Gerät zum **Abbuchen**. Mehr nicht.
Kein Passwort, kein Internet, keine Anmeldung. Das Guthaben liegt auf einem Rechner im WLAN.
Dieses Projekt ist **unabhängig** von der großen „Guthabenkasse“.

## So geht es

1. **Rechner:** Node.js (LTS) installieren, von <https://nodejs.org>. Das ist die einzige Installation.
2. Dieses Projekt als ZIP laden, entpacken, **`start.bat`** (Windows) oder **`start.sh`** (Mac/Linux) starten.
3. Im Fenster erscheint eine Adresse wie `https://192.168.0.20:8443`. Rechner und Geräte müssen im selben WLAN sein (ein Router ohne Internet genügt).
4. Diese Adresse auf den Handys/Tablets öffnen. Beim ersten Mal kommt eine Sicherheitswarnung: **Erweitert → Trotzdem fortfahren**. Sie ist nötig, damit die Kamera geht, und kommt nur einmal je Gerät.
5. **Karten drucken:** auf der Startseite „Karten drucken“ (oder fertig: `karten/karten-0001-0150.pdf`, 150 Karten, 21 je A4-Blatt).
6. Gerät 1: **Aufladen** öffnen, Gerät 2: **Abbuchen** öffnen. Karte vor die Kamera halten (oder die Nummer eintippen), Betrag wählen, bestätigen.

## Was du wissen musst

- Das Guthaben steht **nur im Rechner**, nicht auf der Karte. Der Rechner muss also die ganze Zeit laufen und im WLAN sein.
- Alle Buchungen stehen in `daten/buchungen.jsonl` (eine Zeile je Buchung, wird nur angehängt). **Sicherung: diese Datei kopieren.** Über die Startseite gibt es sie auch als Tabelle (CSV).
- Nichts wird doppelt gebucht, auch wenn man bei schlechtem WLAN zweimal tippt. Das Guthaben kann nie unter 0 € fallen.
- Es gibt **keinen Schutz durch Passwörter**. Wer im WLAN ist, kann buchen. Darum das WLAN des Routers mit Passwort sichern und nur die Geräte der Bedienung hineinlassen.
- Keine Stornofunktion. Eine Fehlbuchung gleicht man mit der Gegenbuchung aus (zu viel abgebucht → Aufladen, zu viel aufgeladen → Abbuchen).
- Grenzen: höchstens 500 € je Buchung, 1.000 € je Karte.
- Neue Version einspielen: Ordner ersetzen, den Ordner `daten` behalten.

## Dateien

| Datei | Zweck |
|---|---|
| `server.mjs` | Ablage und Webserver in einer Datei (keine Abhängigkeiten) |
| `app/` | die Seiten: Start, Aufladen, Abbuchen, Karten drucken |
| `daten/` | Buchungen und Zertifikat (entsteht beim ersten Start) |
| `karten/` | fertiges PDF mit 150 Karten |
| `tests/test.mjs` | automatische Prüfung (braucht Playwright, nur für Entwicklung) |

Einstellungen über Umgebungsvariablen: `GK_PORT_HTTP` (8080), `GK_PORT_HTTPS` (8443), `GK_HTTPS=0` (ohne HTTPS), `GK_DATEN` (Datenordner).
