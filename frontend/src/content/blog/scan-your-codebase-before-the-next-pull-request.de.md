Sie prüfen eine Änderung am Bezahlvorgang. Warenkorb und Beleg berechnen Rabatte mit fast identischem Code. Der Test für einen abgelaufenen Gutschein ist als `todo` markiert. ESLint meldet außerdem eine Deklaration, für die `const` ausreicht. Alle drei Punkte verdienen Aufmerksamkeit. Für die Deklaration kennt das Werkzeug bereits die passende Änderung.

## Mit dem Ordner beginnen

Öffnen Sie in der kommenden BuilderForce-Erweiterung für VS Code einen vertrauenswürdigen Arbeitsbereich und geben Sie `/scan` im Composer ein. Bei mehreren Ordnern wählen Sie den gewünschten aus. Der Befehl nutzt dieselbe Analyse wie der Visualizer, ohne Modellaufruf oder Änderungen am Quellcode. Neben Meldungen der konfigurierten ESLint-Regeln sehen Sie unter anderem Codeduplikate, zyklische Abhängigkeiten sowie Hinweise auf Wartungs- und Sicherheitsprobleme.

## Testbefunde einordnen

Der unfertige Gutscheintest führt zu einer konkreten Frage. Welchen Preis soll der Kunde nach Ablauf zahlen? Der Scan kennzeichnet auch übersprungene Tests und Fälle ohne erkennbare Assertion. Manchmal steckt die Prüfung in einer Hilfsfunktion. Vorhandene Berichte ergänzen das Bild. LCOV- oder Istanbul-Daten liefern die Zeilenabdeckung, eine Datei namens `coverage-summary.json` die Anzahl der abgedeckten Zweige. Fehlende Messwerte werden getrennt von einer gemessenen Abdeckung von null ausgewiesen.

## Korrigieren und nachprüfen

Speichern Sie offene Änderungen und führen Sie `/scan-fix` aus, um die von ESLint angebotenen Korrekturen anzuwenden. Der Befehl führt ESLint erneut aus, meldet die Zahl der behobenen Befunde und aktualisiert den Visualizer. Im Beispiel können Sie die Änderung auf `const` im Diff prüfen. Im Review bleibt Zeit für die Fragen, ob die Rabattlogik zusammengehört und was der Test zum Ablaufdatum prüfen soll. Sobald das Update im Editor verfügbar ist, finden Sie beide Befehle unter `/help`.
