In Ihrem Team gibt es bereits einen Coding-Agenten. Wahrscheinlich sogar mehrere. Jemand schwört auf Claude Code, jemand anderes lebt in Codex, eine dritte Person ist letzten Monat zu Kimi gewechselt, und die Gemini CLI ist „sicherheitshalber“ installiert.

Jeder davon sitzt in seinem eigenen Terminal, mit eigenem Verlauf, eigener Vorstellung vom Projekt und ohne Erinnerung an den Plan, auf den sich der Rest des Teams geeinigt hat. Fragen Sie „Was haben wir zum Login-Ablauf entschieden?“, hängt die Antwort davon ab, in welches Fenster Sie gerade schauen.

Die Agenten sind gut. Das Problem ist, dass keiner von ihnen *im selben Raum* ist wie alles andere.

## Eine neue Gruppe in der Auswahl

In der Desktop-App hat die Chat-Eingabe eine Auswahl **Handeln als**. Bisher listete sie die Agenten, die BuilderForce Ihrer Arbeit zugewiesen hat. Jetzt gibt es darunter eine zweite Gruppe: **Lokale Agenten**.

```bf-figure
{
  "kind": "screen",
  "frame": "Die Auswahl „Handeln als“",
  "ratio": 1.62,
  "regions": [
    { "label": "BuilderForce-Agenten", "note": "Die diesem Projekt zugewiesenen Agenten, wie bisher", "x": 4, "y": 8, "w": 44, "h": 34, "hue": "idea" },
    { "label": "Lokale Agenten", "note": "Claude Code, Codex, Kimi, Gemini CLI: auf Ihrem Rechner gefunden, ohne Einrichtung", "x": 4, "y": 46, "w": 44, "h": 28, "hue": "make" },
    { "label": "Eigenen hinzufügen", "note": "Jeder Agent mit Agent Client Protocol: ein Befehl und seine Argumente", "x": 4, "y": 78, "w": 44, "h": 14, "hue": "accent" },
    { "label": "Der Chat", "note": "Antworten, Tool-Aufrufe und Freigaben des gerade handelnden Agenten", "x": 52, "y": 8, "w": 44, "h": 84, "hue": "run" }
  ],
  "caption": "Installierte Agenten werden automatisch erkannt. Fehlt Ihrer in der Liste, registrieren Sie ihn einmal mit einem Befehl, und er erscheint neben den anderen."
}
```

Für die gängigen Agenten müssen Sie nichts installieren und nichts verbinden: Ist Claude Code, Codex, Kimi oder die Gemini CLI auf Ihrem Rechner, wird sie aufgelistet. Nutzen Sie etwas anderes, lässt sich jeder Agent mit Agent Client Protocol über einen Befehl samt Argumenten in den Einstellungen hinzufügen.

Wählen Sie einen aus, und die Züge des Chats gehen an diesen Agenten.

## Wie ein Zug aussieht

```bf-figure
{
  "kind": "flow",
  "title": "Ein Zug mit einem lokalen Agenten",
  "steps": [
    { "label": "Chat", "note": "Sie schreiben Ihre Anfrage dort, wo Plan und Board bereits sind.", "hue": "idea" },
    { "label": "Lokaler Agent", "note": "Ihr gewählter Agent antwortet auf Ihrem Rechner. Seine Antwort läuft in den Chat, seine Tool-Aufrufe erscheinen im Verlauf.", "hue": "make", "tag": "auf Ihrem Rechner" },
    { "label": "Freigabekarte", "note": "Will er etwas ausführen oder eine Datei ändern, erhalten Sie die gewohnte Karte zum Freigeben oder Überspringen. Im Auto-Modus läuft er einfach weiter.", "hue": "run" },
    { "label": "Ergebnis", "note": "Das Ergebnis landet in derselben Unterhaltung, und der Chat merkt sich die Sitzung des Agenten für den nächsten Zug.", "hue": "measure" }
  ],
  "caption": "Stopp bricht den Agenten mitten im Zug ab. Der Wechsel zurück zu einem BuilderForce-Agenten ist ein Klick, und der Verlauf bleibt an einem Ort."
}
```

Drei Details sorgen dafür, dass es sich wie ein Werkzeug anfühlt und nicht wie ein angeflanschtes Terminal:

**Es ist derselbe Chat.** Antworten laufen in die Unterhaltung, in der Sie ohnehin sind. Tool-Aufrufe erscheinen im Verlauf wie bei jedem anderen Agenten. Es gibt kein zweites Fenster, das synchron gehalten werden muss.

**Sie behalten die Kontrolle.** Berechtigungsanfragen kommen als die Karte zum Freigeben oder Überspringen, die Sie schon kennen. Lieber laufen lassen? Der Auto-Modus gibt für Sie frei. In jedem Fall bricht Stopp den Agenten ab.

**Er erinnert sich.** Jeder Chat behält seine eigene Agentensitzung über mehrere Züge hinweg. „Mach jetzt dasselbe für die Registrierungsseite“ funktioniert also, weil der Agent noch weiß, was „dasselbe“ war.

Der Agent läuft auf Ihrem Rechner mit Ihrer eigenen Anmeldung, und die Unterhaltung bleibt in Ihrem BuilderForce-Chatverlauf.

```bf-figure
{
  "kind": "compare",
  "title": "Getrennte Terminals oder ein Chat",
  "columns": [
    { "title": "Jeder Agent im eigenen Terminal", "hue": "muted", "items": ["Ein Verlauf pro Werkzeug", "Den Plan von Hand hineinkopieren", "Freigaben in Terminal-Abfragen vergraben", "Agentenwechsel heißt Fensterwechsel", "Nichts verbindet sich mit dem Board"] },
    { "title": "Ein Chat, jeder Agent", "hue": "make", "items": ["Eine Unterhaltung, egal wer handelt", "Plan und Board sind schon da", "Freigeben oder Überspringen per Karte", "Agentenwechsel in der Auswahl", "Die Arbeit bleibt mit dem Projekt verbunden"] }
  ],
  "caption": "Die Agenten bleiben unverändert. Neu ist, dass sie jetzt dort arbeiten, wo Plan, Board und Nachweis ohnehin liegen."
}
```

## Wo es in der Methode sitzt

Die Methode von BuilderForce ist ein Kreislauf: [Lesen, Beweisen, Bauen](/blog/read-prove-build-the-inner-loop), um von einer Idee zum Machen zu gelangen, dann Ausführen und Messen. Lesen und Beweisen sind absichtlich günstig, damit die Entscheidung zu bauen eine echte Entscheidung ist.

Das schaltet die Phase **Machen** frei, genauer den Schritt **Bauen**. Beim Bauen passiert die teure Arbeit, und genau dort sind die Vorlieben am stärksten: der Agent, dem man vertraut, auf die eigenen Gewohnheiten abgestimmt, mit dem eigenen Konto angemeldet. Sie müssen sich nicht mehr zwischen diesem Agenten und einem gemeinsamen Arbeitsbereich entscheiden.

Nutzen Sie für den Bau den Agenten Ihres Vertrauens. BuilderForce behält alles drumherum: den Plan, der sagt, was zu bauen ist, das Board, das es verfolgt, und den Nachweis, der zeigt, ob es funktioniert hat.

## Was Sie heute damit tun können

- **Mit dem Agenten bauen, dem Sie vertrauen**, und Plan, Board und Nachweis am selben Ort behalten.
- **Mitten im Projekt den Agenten wechseln**, ohne die Unterhaltung zu verlieren: dieselbe Aufgabe mit einem zweiten Agenten probieren und vergleichen.
- **Änderungen per Karte freigeben**, statt Terminal-Abfragen zu beantworten, oder den Auto-Modus einschalten, wenn Sie das lieber nicht möchten.
- **Einen Agenten mitbringen, den wir nie gesehen haben**: Spricht er das Agent Client Protocol, genügen ein Befehl und Argumente.
- **Ihre Anmeldung bleibt Ihre**: Der Agent läuft auf Ihrem Rechner mit Ihrer eigenen Anmeldung, und die Unterhaltung bleibt in Ihrem BuilderForce-Chatverlauf.

---

**Weiterlesen:** [Lesen, Beweisen, Bauen: die innere Schleife](/blog/read-prove-build-the-inner-loop) · [Führen Sie die App aus, die Ihr Board gerade gebaut hat](/blog/run-your-app-on-the-canvas)

Öffnen Sie die Desktop-App, wählen Sie **Lokale Agenten** in der Auswahl „Handeln als“ und geben Sie ihm Ihre nächste Aufgabe.
