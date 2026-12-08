# Ein Agententeam aus einem Starter-Kit starten und im Room mit ihm arbeiten

[Agenten laufen bereits in Ihrer App](/blog/agents-that-run-inside-your-app), und [sie erscheinen im Room](/blog/your-agents-join-the-room). Bisher mussten Sie das Team selbst schreiben: die Rollen, die Tools, das Budget, wer wem berichtet. Die meisten Menschen wollen ein Team bei der Arbeit sehen, bevor sie eines entwerfen.

**Ab diesem Release ist ein Team ein Starter-Kit.** Fordern Sie eines an, starten Sie es, und fünf Agenten beginnen in Ihrem Browser-Tab mit der Arbeit, nach Regeln, die Sie lesen können, bevor irgendetwas läuft.

## Was das Kit Ihnen gibt

`growth-workforce` ist ein kleines Go-to-Market-Team:

| Agent | Rolle | Was er tut |
|---|---|---|
| executive | supervisor | Liest die Quellen, erkennt eine Chance und übergibt sie dem Team |
| research | researcher | Durchsucht das Gelesene und hält Erkenntnisse mit einer ehrlichen Konfidenz fest |
| content | writer | Entwirft einen Beitrag und veröffentlicht ihn, mit Angabe seiner Quellen |
| sales | sales | Erfasst einen Lead und den Grund dafür. Jemanden zu kontaktieren ist ein separater Schritt |
| knowledge | librarian | Hält die Wissenseinträge des Teams in Ordnung |

Es bringt zwei Wochenziele mit (qualifizierte Leads und veröffentlichte Beiträge), ein Tagesbudget von 2,00 $ für das ganze Team, Limits pro Agent für Tokens, Dollar und Schritte sowie **beaufsichtigte** Autonomie. Seine drei Informationsquellen sind Fixtures und als solche gekennzeichnet, sodass Sie den ganzen Ablauf verfolgen können, ohne etwas anzubinden. Ein Fixture-Eintrag enthält sogar eine eingeschleuste Anweisung, die die Agenten laut Vorgabe ignorieren sollen.

Es gibt außerdem ein `agents`-Kit mit einem Coding-Team: ein Koordinator, ein Entwickler und ein Tester, die aus der Umgebung Ihrer App heraus an ihr arbeiten. Beide Kits lassen sich eigenständig zusammenstellen, ohne Frontend, oder in eine App einbinden, die Sie bereits haben.

## In jedem Chat danach fragen

Sagen Sie „Bau mir ein Agententeam und starte es“, wo immer Sie mit BuilderForce sprechen:

| Wo Sie fragen | Was passiert |
|---|---|
| Creation Canvas | Das Modell erstellt das Kit oder fügt das Team der App hinzu, die Sie gerade bauen, startet den Lauf der App neu und startet das Team |
| Studio | Dasselbe, in der Vorschau des Projekts |
| Der Chat in der Web-App | Das Modell fügt das Team Ihrem Projekt hinzu und sagt Ihnen, dass Sie dessen Vorschau öffnen sollen, wo es startet |
| VS Code | Das Modell fügt das Team Ihrem Workspace hinzu und führt mit Ihrer Zustimmung `/launch` für Sie aus |

Sie können es auch von Hand tun: `/starter-kit growth-workforce` und dann `/launch` in VS Code, oder Run in der Studio-Vorschau. Eine App, die nur aus Agenten besteht, läuft jetzt in der Browser-Vorschau, und die Vorschau öffnet sich auf ihrer Agentenwelt.

Wie auch immer Sie beginnen, das Modell nennt Ihnen den einen Schritt, der Ihrer ist: zu akzeptieren, was das Team anfordert.

## Nichts läuft, bevor Sie akzeptieren

Ein Team zu starten heißt nicht, dass es loslegt. Die Agentenwelt zeigt zuerst, was das Team anfordert: jeden Agenten mit seinen Tools und seinem Budget, die Autonomiestufe, die externen Aktionen, die es ausführen darf, und die Quellen, die es liest. Nichts läuft und nichts wird ausgegeben, bis ein Mensch auf **Akzeptieren und aktivieren** drückt. Lehnen Sie ab, wurde nichts gestartet.

```bf-figure
{
  "kind": "flow",
  "title": "Vom Kit zum arbeitenden Team",
  "steps": [
    { "label": "Starten", "note": "Das Team wird neben Ihrer App geladen. Noch läuft nichts.", "hue": "make" },
    { "label": "Prüfen und akzeptieren", "note": "Agenten, Tools, Budgets, Autonomie und externe Aktionen, bevor etwas ausgegeben wird.", "hue": "make" },
    { "label": "Loslegen", "note": "Die Teamleitung erhält die Ziele und verteilt Arbeit an die anderen.", "hue": "run" },
    { "label": "Freigeben", "note": "Bei beaufsichtigter Autonomie wartet jede externe Aktion auf einen Menschen.", "hue": "measure" }
  ],
  "caption": "Dieselben Schritte im VS-Code-Launcher, in der Studio-Vorschau und im 3D-Room."
}
```

Jede externe Aktion der Agenten des Kits, ein Beitrag, ein CRM-Lead, eine Nachricht, ist **simuliert**: Sie wird mit ihren Quellen festgehalten, und nichts wird nach außen gesendet. Bei beaufsichtigter Autonomie wartet außerdem jede zuerst auf Ihre Freigabe.

## Aus dem Room mit ihnen arbeiten

Öffnen Sie den Desk eines Agenten im 3D-Room des Creation Canvas, und Sie können dort alles erledigen, ohne zur Vorschau zu wechseln:

- **Starten** Sie das Team im Browser-Lauf der App.
- **Prüfen und akzeptieren** Sie, was dieser Agent anfordert: seine Tools, die externen darunter und die Autonomie des Teams.
- **Team starten.**
- **Beantworten Sie die Freigaben dieses Agenten.** Jeder Desk listet nur die ausstehenden Aktionen seines eigenen Agenten auf, mit der Begründung, die er angegeben hat.
- **Steuern oder abbrechen** Sie den Agenten, und sprechen Sie im Chat des Canvas darüber.

Der Desk und die Agentenwelt sind zwei Ansichten eines Teams. Geben Sie eine Aktion am Desk frei, verschwindet sie aus der Agentenwelt, und umgekehrt.

## Wenn Sie den Tab schließen

Verlauf und Wissen des Teams werden in Ihrem Browser als Checkpoint gesichert. Öffnen Sie das Projekt erneut, akzeptieren Sie das Team noch einmal, und es [kehrt von seinem Checkpoint zurück](/blog/close-the-tab-your-app-is-still-there), mit denselben Einträgen. Nichts läuft doppelt, und keine Aktion wird doppelt festgehalten.

## Was es noch nicht kann

- **Es läuft in Ihrem Browser-Tab.** Schließen Sie das Projekt, und das Team hält an. Ein dauerhafter Cloud-Host für Agenten steht auf der Roadmap.
- **Auf einem Cloud-Deployment-Ziel haben die Agenten noch kein Modell.** Lassen Sie das Team vorerst lokal im Browser laufen.
- **Die Quellen sind Fixtures.** Für Hacker News gibt es einen Live-Connector, standardmäßig ausgeschaltet. Weitere Quellen kommen mit dem Source SDK.

Starten Sie das Kit, lesen Sie, was es anfordert, und drücken Sie auf Akzeptieren, wenn Sie damit zufrieden sind.
