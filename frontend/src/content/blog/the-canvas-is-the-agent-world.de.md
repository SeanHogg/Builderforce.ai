# Das Canvas ist die Agentenwelt: was heute läuft und wohin es geht

Gestern haben wir gezeigt, wie Sie [ein Agententeam aus einem Starter-Kit starten](/blog/start-an-agent-team-from-a-starter-kit). Dieser Beitrag richtet sich an Teams, die prüfen, ob BuilderForce zu ihrer Arbeit mit Agenten passt: was Sie heute tun können, auf welches Modell wir hinarbeiten und was als Nächstes kommt. Der letzte Teil ist eine Roadmap, keine ausgelieferte Funktion, und wir sagen das überall, wo er vorkommt.

## Was Sie heute tun können

Diese Schritte funktionieren jetzt, auf builderforce.ai (Studio und Creation Canvas) und in VS Code.

1. **Das Team anlegen.** Führen Sie `/starter-kit growth-workforce` aus. Es schreibt ein Wachstumsteam aus fünf Agenten: executive, research, content, sales und knowledge. Das Team hat ein Tagesbudget, beaufsichtigte Autonomie und Testquellen, sodass Sie den ganzen Ablauf verfolgen können, ohne etwas anzubinden. Im Web schlägt die Antwort `/launch` als nächsten Schritt vor.
2. **Starten.** Führen Sie `/launch` aus. Im Web startet oder neu startet es den Lauf der App in Ihrem Browser-Tab. In VS Code öffnet es den Launcher. Deklariert das Manifest Agenten, wird das Team neben der App geladen.
3. **Die Agentenwelt öffnen.** Eine App, die nur aus Agenten besteht, hat keine Seite für die Vorschau, deshalb öffnet die Vorschau jetzt ihre Agentenwelt. Hat eine App auch eine Seite, steht daneben ein Umschalter **Agenten**.
4. **Akzeptieren, dann starten.** Die Agentenwelt listet auf, was das Team anfordert: die Tools und das Budget jedes Agenten, die Autonomiestufe, die externen Aktionen, die es ausführen darf, und die Quellen, die es liest. Nichts läuft und nichts wird ausgegeben, bis Sie auf **Akzeptieren und aktivieren** drücken. Danach starten Sie das Team. Während es arbeitet, werden die Ausgaben angezeigt.
5. **Aus dem Room arbeiten.** Im 3D-Room des Canvas hat jeder Agent einen Schreibtisch. Von dort aus können Sie das Team starten, prüfen, was dieser Agent anfordert, seine Freigaben beantworten und ihn lenken oder abbrechen.

Jede externe Aktion der Agenten des Kits, etwa ein Beitrag oder ein CRM-Lead, ist simuliert und wird mit ihren Quellen festgehalten. Bei beaufsichtigter Autonomie wartet jede zuerst auf einen Menschen.

Unterwegs haben wir auch einiges behoben. Der Code-Editor lädt wieder (er blieb bei „Wird geladen…“ hängen), der aktive Editor-Tab ist im hellen Design lesbar, und die Diagnose zeichnet jetzt die `/`-Befehle auf, die Sie ausgeführt haben, mit ihrem Ergebnis oder dem Grund, warum sie abgelehnt wurden.

## Das Betriebsmodell, in einfachen Worten

Die heutigen Teile funktionieren, aber einige stehen nebeneinander statt verbunden: Vorschau, Room und Chat zeigen das Team jeweils auf ihre eigene Art. Auf dieses Modell arbeiten wir hin:

- **Ein Manifest definiert die App und ihre Agenten.** `/starter-kit` schreibt es. Das Manifest legt fest, welche Agenten es gibt, was jeder nutzen darf, was sie ausgeben dürfen und wann sie laufen.
- **Ein Manifest läuft überall.** Dieselbe Datei mit demselben Verhalten, in einem Browser-Tab, in VS Code oder in einem Cloud-Container. Der Host liefert eine Seite, eine Modellverbindung und Speicher. Den Rest erledigt die Laufzeit.
- **Das Canvas ist die Agentenwelt.** Board, Chat, App und 3D-Room sind Ansichten einer Welt. Ein Agent ist ein einziger Datensatz, dargestellt als Karte auf dem Board, als Figur im Room, als Teilnehmer im Chat und als Zeile in der Agentenwelt.
- **Ein Agent ist eine „Computer-Person“.** Er hat eine Persönlichkeit, Regeln, Aktionen und ein Gedächtnis, und er führt Aufträge aus. Persönlichkeit und Gedächtnis sind dieselben, die Ihre registrierten Cloud-Agenten bereits nutzen, kein zweites System.
- **Der Chat leitet das Team.** Agenten schreiben in den Chat des Canvas. Der Chat selbst (das Brain) ist ein koordinierender Agent: Erwähnen Sie einen Agenten mit `@`, um ihm etwas zuzuweisen oder ihn zu lenken, und das Brain ändert Board und Room für Sie.
- **Play führt das Canvas aus.** Ein Knopf startet die Dienste der App, das Team und seine Zeitpläne, mit der Prüfung der Berechtigungen direkt dabei. `/launch` und die anderen Knöpfe werden zu Namen für dieselbe Aktion.

## Was als Nächstes kommt

Die Arbeit erfolgt in Phasen, und wir versprechen keine Termine. Die frühen Phasen kommen zuerst, weil sie Doppelungen beseitigen, die die späteren sonst vervielfachen würden.

```bf-figure
{
  "kind": "flow",
  "title": "Roadmap: von den heutigen Teilen zu einer Agentenwelt",
  "steps": [
    { "label": "Ein Agent, jeder Host", "note": "Manifest-Agenten erhalten die Persönlichkeit und das Gedächtnis, die registrierte Agenten schon haben. Das Team zieht in die Laufzeit, sodass jeder Host denselben Code ausführt.", "hue": "make" },
    { "label": "Eine Welt, ein Play", "note": "Agenten werden zu Canvas-Knoten, treten dem Chat bei, und Play startet App, Team und Zeitpläne zusammen.", "hue": "run" },
    { "label": "Agenten bauen das Canvas", "note": "Einem Agenten können Canvas-Aktionen gewährt werden, damit er die Komponenten hinzufügt, die seine Aufgabe braucht.", "hue": "run" },
    { "label": "Geplante Läufe in der Cloud", "note": "Bezahlte Pläne planen ein Canvas für einen Cloud-Container ein und nutzen dabei die Rechenleistung ihres Plans.", "hue": "measure" }
  ],
  "caption": "Geplant, nicht ausgeliefert. Jede Phase baut auf der vorherigen auf."
}
```

- **Eine Agentenspezifikation und ein Gedächtnis.** Ein Manifest-Agent, eine Board-Karte und ein registrierter Cloud-Agent werden zur selben Person, mit einer Persönlichkeit und einem Gedächtnis, das aus seiner Arbeit lernt.
- **Das Team in der Laufzeit.** Heute bauen Browser und VS Code das Team jeweils auf ihre eigene Art zusammen. Als Nächstes ziehen das Team, sein Scheduler und seine Tools in die Laufzeit selbst, sodass jeder Host dasselbe Verhalten bekommt. Dazu gehören Zeitpläne in VS Code, die dort heute nicht laufen.
- **Agenten auf dem Canvas und im Chat.** Das Team wird Teil des Canvas, und Room, Board und Chat lesen es alle. Nachrichten der Agenten erscheinen im Chat, und `@agent` weist zu oder lenkt.
- **Agenten, die hinzufügen, was sie brauchen.** Ein Kit oder Ihr eigenes Manifest kann einem Agenten erlauben, die Board-Komponenten hinzuzufügen, die seine Aufgabe verlangt.
- **Geplante Canvases in der Cloud.** Bezahlte Pläne werden ein Canvas per Timer in der Cloud laufen lassen können und dabei die Rechenleistung ihres Plans nutzen. Kostenlose Pläne laufen, solange das Canvas geöffnet ist, oder über „Jetzt ausführen“.

## Was es noch nicht kann

- **Das Team läuft in Ihrem Browser-Tab oder im VS-Code-Launcher.** Schließen Sie ihn, stoppt das Team. Sein Verlauf wird gesichert, sodass es weitermacht, wenn Sie das Projekt wieder öffnen und erneut akzeptieren.
- **Noch führt nichts Manifest-Agenten in der Cloud aus,** und dort läuft auch nichts nach Zeitplan.
- **Agenten schreiben noch nicht in den Chat,** und sie können keine Canvas-Komponenten hinzufügen.

Um auszuprobieren, was heute funktioniert, führen Sie `/starter-kit growth-workforce` und dann `/launch` aus, lesen Sie, was das Team anfordert, und drücken Sie auf Akzeptieren, wenn Sie bereit sind.
