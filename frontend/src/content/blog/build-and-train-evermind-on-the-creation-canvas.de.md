Modellentwicklung ist selten eine einzelne Handlung. Sie verbindet Belege, Datensatzaufbereitung, Tokenizer-Entscheidungen, Tuning, Evaluation, Paketierung, Deployment und laufende Beobachtung. Die Creation Canvas macht diesen Lebenszyklus als vernetztes System sichtbar, statt ihn hinter einer Abfolge getrennter Seiten zu verstecken.

![Ein hochauflösender Neuronenkern eines BuilderForce-Modells, verbunden mit Dataset-Kristallen, Tokenizer-Gitter, Tuning-Kammer, Evaluations-Gates, paketiertem Modellartefakt und Telemetrie in einer kontinuierlichen Lernschleife](/blog/evermind-canvas-hero.webp)

## Beginnen Sie mit dem Modell, das Sie brauchen

Öffnen Sie eine leere Session und beschreiben Sie das Ergebnis:

> Erstelle ein BuilderForce-Modell für den Kundensupport, das aus unseren freigegebenen Lösungen lernt, mit Quellenangaben antwortet und vor der Veröffentlichung Sicherheits- und Genauigkeits-Gates bestehen muss.

Fügen Sie ein BuilderForce-Modellobjekt hinzu oder nutzen Sie das Model-Lab-Paket. Anonyme Ersteller können die gesamte Pipeline lokal skizzieren und verfeinern, bevor ein Konto, ein Tenant, ein Projekt oder eine Rechenressource erforderlich ist. Speichern, Zusammenarbeit, kanonisches Training und Veröffentlichung beginnen, sobald die Session einem Konto zugeordnet wurde.

## Machen Sie die Lernpipeline explizit

Erweitern Sie die Pipeline zur Erstellung und zum Training von BuilderForce-Modellen, um verbundene Dataset-, Tokenizer-, Tuning-Run-, Evaluation- und Telemetrie-Objekte auf der Canvas zu platzieren. Typisierte Verbindungen machen die Absicht maschinenlesbar: Daten speisen Aufbereitung und Training; Evaluationen steuern die Auslieferung; Telemetrie beobachtet das bereitgestellte Modell.

Dataset-Objekte können CSV- oder TSV-Belege importieren und Charts für die Qualitätsprüfung erstellen. Notizen, Berichte, Dashboards und Projektkontext können neben der Pipeline stehen. Brain kann beurteilen, ob die vorhandenen Beispiele die vorgesehene Zielgruppe abdecken, schwache Segmente erkennen und Verbesserungen vorschlagen.

![Die gesteuerte Lernschleife der BuilderForce-Modelle: Freigegebene Datasets durchlaufen Aufbereitung und Tokenizer-Arbeit und münden in einen versionierten Tuning-Run; Evaluationen zu Genauigkeit, Sicherheit und Quellenangaben steuern Paketierung und Veröffentlichung; Telemetrie und freigegebene Lösungen speisen neue Belege zurück in das Modell](/blog/evermind-governed-learning-loop.svg)

## Halten Sie Modelländerungen unter Kontrolle

Der Canvas-Zugriff erweitert nie den Zugriff auf ein zugrunde liegendes Dataset, Projekt oder einen Agent. Brain beschränkt sein Schlussfolgern auf Objekte, die das Mitglied lesen darf. Zugangsdaten und importierte Zeileninhalte sind aus sicheren Such-Vorschauen ausgeschlossen.

Änderungen an mehreren Ressourcen erscheinen als prüfbarer Vorschlag. Der Operator wählt aus, welche Aktualisierungen er übernimmt, während kanonisches Training und Veröffentlichung weiterhin ihre bestehenden Regeln für Berechtigungen, Versionen und Freigaben verwenden. Benannte Checkpoints und Session-Branches ermöglichen Experimente, ohne das vereinbarte Design zu überschreiben.

## Zusammenarbeit über Fachgrenzen hinweg

Laden Sie einen Fachexperten als Commenter ein, einen Modellingenieur als Editor und einen Operator als Runner. Sie können denselben Modellplan einsehen, Kommentare auf Objektebene hinterlassen, einer Präsentation folgen und akzeptierte Aktivitäten in Echtzeit sehen. Ein Entwickler kann die Session in VS Code öffnen und dem selben Graphen Repository-Dateien, Auswahlen, Diagnosen, Terminal-Ausgaben oder einen lokalen Dienst hinzufügen.

## Weiterlernen nach der Auslieferung

BuilderForce Models ist darauf ausgelegt, sich weiterzuentwickeln, wenn freigegebene Arbeit neue Belege erzeugt. Die Canvas gibt dieser Lernschleife ein Lagebild: Quelldaten, aktuelle Version, Evaluationen, Lehr- oder Tuning-Aktivität, Qualitäts-Gates und Telemetrie bleiben verbunden. Teams können zur Session zurückkehren, um nicht nur zu verstehen, welches Modell läuft, sondern auch, warum es freigegeben wurde und was sich als Nächstes verbessern sollte.

[Ein BuilderForce-Modell auf der Creation Canvas entwerfen →](/create/new)
