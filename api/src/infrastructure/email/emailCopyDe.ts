/** German email catalog. Shape: {@link EmailCopy}. */
import type { EmailCopy } from './emailCopyTypes';

export const de: EmailCopy = {
  common: {
    greeting: 'Hallo {{RecipientName}},',
    greetingAnonymous: 'Hallo,',
    footerRights: '&copy; {{Year}} Builderforce. Alle Rechte vorbehalten.',
    supportLine: 'Brauchen Sie Hilfe beim Einstieg? Antworten Sie einfach auf diese E-Mail — ein '
      + 'Mensch liest mit.',
    unsubscribeLine: 'Sie erhalten diese Nachricht, weil Sie ein Builderforce-Konto haben.',
    unsubscribeLabel: 'Abmelden',
  },
  magicLink: {
    subject: 'Ihr Builderforce-Anmeldelink',
    intro: 'Klicken Sie auf die Schaltfläche unten, um sich bei Ihrem Builderforce-Konto anzumelden. '
      + 'Dieser Link läuft in <strong>15 Minuten</strong> ab und kann nur einmal verwendet werden.',
    cta: 'Bei Builderforce anmelden',
    ignoreNote: 'Wenn Sie das nicht angefordert haben, können Sie diese E-Mail bedenkenlos '
      + 'ignorieren — der Link läuft von selbst ab.',
  },
  verificationCode: {
    subject: 'Ihr Builderforce-Bestätigungscode: {{Code}}',
    intro: 'Willkommen bei Builderforce! Geben Sie diesen Code ein, um Ihre E-Mail-Adresse zu '
      + 'bestätigen und Ihr Konto zu aktivieren:',
    expiry: 'Dieser Code läuft in <strong>15 Minuten</strong> ab.',
    ignoreNote: 'Wenn Sie kein Builderforce-Konto erstellt haben, können Sie diese E-Mail '
      + 'bedenkenlos ignorieren — ohne diesen Code wird kein Konto aktiviert.',
  },
  welcome: {
    subject: 'Willkommen bei Builderforce',
    intro: 'Willkommen bei Builderforce — Ihr Konto ist aktiv.',
    roleUnknownBody: 'Builderforce gibt Ihnen eine KI-Belegschaft, die gemeinsam mit Ihrem Team '
      + 'plant, programmiert, prüft und ausliefert — oder vermittelt Sie an Teams, die genau dafür '
      + 'Personal suchen.',
    roleUnknownPrompt: 'Wählen Sie bei der Anmeldung, wie Sie es nutzen möchten, und wir zeigen '
      + 'Ihnen die passenden ersten Schritte.',
    roleUnknownCta: 'Loslegen',
  },
  accountTypeSelected: {
    subjectStandard: 'Ihr Builderforce-Arbeitsbereich ist bereit',
    subjectFreelancer: 'Sie sind bereit, auf Builderforce Aufträge zu finden',
    introStandard: 'Ihr Konto ist zum <strong>Bauen</strong> eingerichtet — Projekte, Boards und '
      + 'eine KI-Belegschaft.',
    introFreelancer: 'Ihr Konto ist als <strong>Engagiert</strong>-Profil eingerichtet — für die '
      + 'Auftragssuche.',
  },
  nextSteps: {
    standard: {
      headline: 'Builderforce gibt Ihnen eine KI-Belegschaft, die gemeinsam mit Ihrem Team plant, '
        + 'programmiert, prüft und ausliefert. Drei Dinge lohnen sich zuerst:',
      steps: [
        { label: 'Projekt anlegen', detail: 'und das Repository verbinden, an dem gearbeitet werden soll.' },
        { label: 'Agenten einstellen', detail: 'aus der Belegschaft und ihm ein Ticket auf Ihrem Board zuweisen.' },
        { label: 'Team einladen', detail: 'damit alle dasselbe Board, dieselben Agenten und denselben Kontext teilen.' },
      ],
      ctaLabel: 'Dashboard öffnen',
    },
    freelancer: {
      headline: 'Ihr Konto ist auf die Auftragssuche ausgerichtet. Teams durchsuchen diesen '
        + 'Talentpool nach Fähigkeiten und Verfügbarkeit — drei Dinge bringen Sie vor deren Augen:',
      steps: [
        { label: 'Profil vervollständigen', detail: 'Fähigkeiten, Honorar und Verfügbarkeit — genau danach suchen Teams.' },
        { label: 'Profil veröffentlichen', detail: 'ein unveröffentlichtes Profil ist privat und erscheint nicht in der Suche.' },
        { label: 'Offene Aufträge ansehen', detail: 'und sich auf die passenden bewerben.' },
      ],
      ctaLabel: 'Profil vervollständigen',
    },
  },
  adminReset: {
    subject: 'Der Zugang zu Ihrem Builderforce-Konto wurde zurückgesetzt',
    body: 'Ein Administrator hat den Zugang zu Ihrem Builderforce-Konto '
      + '(<strong>{{Email}}</strong>) zurückgesetzt.',
    instructions: 'Klicken Sie auf die Schaltfläche unten, um sich anzumelden. Danach können Sie Ihr '
      + 'Passwort unter <strong>Einstellungen → Konto</strong> ändern. Dieser Link läuft in '
      + '<strong>24 Stunden</strong> ab.',
    cta: 'Bei Builderforce anmelden',
    note: 'Wenn Sie das nicht erwartet haben, wenden Sie sich an Ihren Administrator oder an den Support.',
  },
  workspaceInvite: {
    subject: '{{InviterName}} hat Sie zu {{WorkspaceName}} auf Builderforce eingeladen',
    body: '<strong>{{InviterName}}</strong> hat Sie eingeladen, dem Arbeitsbereich '
      + '<strong>{{WorkspaceName}}</strong> auf Builderforce als <strong>{{Role}}</strong> beizutreten.',
    pitch: 'Builderforce.ai ist Ihre KI-Agenten-Belegschaft — bauen, trainieren und steuern Sie '
      + 'KI-Agenten, die Code ausliefern, Workflows ausführen und Ihre Systeme verbinden.',
    cta: 'Einladung annehmen',
    note: 'Registrieren Sie sich mit dieser E-Mail-Adresse ({{Email}}) und Sie treten '
      + '{{WorkspaceName}} automatisch bei. Wenn Sie das nicht erwartet haben, ignorieren Sie diese E-Mail.',
  },
  chatInvite: {
    subject: '{{InviterName}} hat Sie zu einem Chat auf Builderforce eingeladen',
    body: '<strong>{{InviterName}}</strong> hat Sie eingeladen, im Chat '
      + '<strong>{{ChatTitle}}</strong> in Builderforce mitzuarbeiten.',
    pitch: 'Öffnen Sie Builderforce, um der Unterhaltung beizutreten, Ideen zu teilen und mit dem '
      + 'Team und seinen KI-Agenten zusammenzuarbeiten.',
    cta: 'Chat öffnen',
    note: 'Melden Sie sich mit dieser E-Mail-Adresse ({{Email}}) an, um teilzunehmen. Wenn Sie das '
      + 'nicht erwartet haben, können Sie diese E-Mail ignorieren.',
  },
  creationSessionInvite: {
    subject: '{{InviterName}} hat Sie zu einem Canvas auf Builderforce eingeladen',
    body: '<strong>{{InviterName}}</strong> hat Sie eingeladen, am Canvas '
      + '<strong>{{SessionTitle}}</strong> als <strong>{{Role}}</strong> mitzuarbeiten.',
    pitch: 'Öffnen Sie das gemeinsame Canvas, um mit dem Team und seinen KI-Agenten live zu erstellen.',
    cta: 'Canvas öffnen',
    note: 'Verwenden Sie diese E-Mail-Adresse ({{Email}}), um beizutreten. Die Einladung läuft am {{ExpiresAt}} ab. '
      + 'Wenn Sie das nicht erwartet haben, können Sie diese E-Mail ignorieren.',
  },
  llmHealth: {
    intro: 'Die tägliche LLM-Anbieter-Statusprüfung hat Statusänderungen bei {{Count}} Anbietern '
      + 'festgestellt.',
    runAt: 'Ausgeführt um {{Timestamp}}',
    columnVendor: 'Anbieter',
    columnStatus: 'Status',
    columnModels: 'Modelle',
    okOfProbed: '{{Ok}} / {{Probed}} OK',
    failedModels: 'fehlgeschlagene Modelle:',
    reviewLine: 'Die Aufschlüsselung je Modell finden Sie unter',
  },
  byoCredential: {
    subject: 'Handlungsbedarf: Ihre {{Providers}}-Verbindung funktioniert nicht mehr',
    intro: 'Unsere tägliche Prüfung hat <strong>{{Count}}</strong> verbundene Modellanbieter in Ihrem Workspace gefunden, die nicht mehr funktionieren.',
    impact: 'Bis das behoben ist, weichen Aufgaben, die über Ihr eigenes Konto laufen sollten, auf andere Modelle aus – oder laufen gar nicht.',
    checkedAt: 'Geprüft um {{Timestamp}}',
    columnProvider: 'Anbieter',
    columnObserved: 'Was wir festgestellt haben',
    columnAction: 'Was zu tun ist',
    remedyRejected: 'Die Zugangsdaten wurden abgelehnt. Verbinden Sie das Konto neu oder fügen Sie einen neuen API-Schlüssel ein.',
    remedyNotEntitled: 'Das Konto hat sich angemeldet, aber sein Tarif deckt diese Modellkategorie nicht ab. Tarif upgraden oder ein anderes Konto verbinden.',
    remedyCapacity: 'Die Zugangsdaten sind in Ordnung, aber das Konto hat kein Guthaben mehr. Guthaben aufladen oder das Ausgabenlimit erhöhen – ein Neuverbinden ist nicht nötig.',
    remedyUnresolved: 'Die gespeicherten Zugangsdaten waren überhaupt nicht nutzbar (widerrufen, abgelaufen oder in einem anderen Workspace gespeichert). Bitte hier neu verbinden.',
    cta: 'In Einstellungen → Integrationen beheben',
    quietNote: 'Wir senden nur beim ersten Ausfall eines Anbieters eine E-Mail – Sie erhalten diese erst wieder, wenn er sich erholt hat und erneut ausfällt.',
  },
  storageCap: {
    subject80: 'Ihr Builderforce-Arbeitsbereich ist zu {{Percent}} % voll',
    subject100: 'Ihr Builderforce-Arbeitsbereich hat sein Speicherlimit erreicht',
    intro80: 'Ihr Arbeitsbereich hat <strong>{{Percent}} %</strong> seines Datenspeicher-Kontingents verbraucht.',
    intro100: 'Ihr Arbeitsbereich hat sein Datenspeicher-Kontingent erreicht, daher sind neue Chats, Canvas-Änderungen, Uploads und andere Ergänzungen pausiert.',
    usage: '{{Used}} von {{Cap}} belegt.',
    impact100: 'Sie können weiterhin alles lesen, exportieren und löschen. Das Löschen alter Chats oder Canvas gibt sofort Speicher frei, oder Sie wechseln zu einem größeren Tarif.',
    cta: 'Speicher und Tarif verwalten',
    note: 'Sie erhalten diese E-Mail, weil Sie Eigentümer dieses Arbeitsbereichs sind. Wir senden sie pro Schwellenwert einmal im Monat.',
  },
  creditCap: {
    subject80: 'Ihr Builderforce-Workspace hat {{Percent}} % seiner KI-Credits verbraucht',
    subject100: 'Ihr Builderforce-Workspace hat keine KI-Credits mehr',
    intro80: 'Ihr Workspace hat <strong>{{Percent}} %</strong> der KI-Credits dieses Monats verbraucht.',
    intro100: 'Ihr Workspace hat alle KI-Credits verbraucht, daher sind kostenpflichtige Modelle pausiert. Auto funktioniert weiterhin.',
    usage: '{{Remaining}} von {{Allowance}} monatlichen Credits übrig.',
    impact100: 'Kaufen Sie ein Credit-Paket oder wechseln Sie in einen höheren Tarif, um kostenpflichtige Modelle sofort weiter zu nutzen. Ihr monatliches Kontingent wird zu Beginn des nächsten Abrechnungszeitraums aufgefüllt.',
    cta: 'Credits kaufen oder Tarif upgraden',
    note: 'Sie erhalten diese E-Mail, weil Sie Inhaber dieses Workspaces sind. Wir senden sie einmal im Monat pro Schwelle.',
  },
  planChange: {
    subject: 'Ihr Builderforce-Tarif {{Plan}} ändert sich am {{Date}}',
    intro: 'Wir aktualisieren den Tarif <strong>{{Plan}}</strong> mit einem neuen Kontingentmodell und einem niedrigeren Preis.',
    schedule: 'Ihre aktuellen Limits gelten bis zu Ihrer nächsten Verlängerung am <strong>{{Date}}</strong>. Ab diesem Datum wechselt Ihr Abonnement zum neuen Preis und die neuen Tariflimits gelten.',
    nothingToDo: 'Sie müssen nichts tun. Die Preisänderung erfolgt bei der Verlängerung automatisch, ohne anteilige Berechnung und ohne zusätzliche Kosten.',
    managedAgentHost: 'Ihr Managed-AgentHost-Add-on wechselt bei seiner nächsten Verlängerung ebenfalls zum neuen, niedrigeren Preis, ohne anteilige Berechnung.',
    cta: 'Details zum neuen Tarif ansehen',
    note: 'Sie erhalten diese E-Mail, weil Sie Eigentümer eines kostenpflichtigen Arbeitsbereichs sind. Es ist eine einmalige Mitteilung zu Ihrem Abonnement.',
  },
  apiWallet: {
    statementSubject: 'Ihr Builderforce-API-Kontoauszug für {{Month}}',
    statementIntro: 'Das ist auf Ihrem API-Guthaben im <strong>{{Month}}</strong> passiert.',
    opening: 'Anfangssaldo',
    topUps: 'Aufladungen',
    refunds: 'Erstattungen und Rückbuchungen',
    closing: 'Endsaldo',
    reasonTokens: 'Modellnutzung',
    reasonRequestFee: 'Anfragegebühren',
    reasonByoServiceFee: 'Servicegebühr bei eigenem Schlüssel',
    reasonSavingsShare: 'Anteil an den Router-Einsparungen',
    reasonOther: 'Sonstige Gebühren',
    statementCta: 'Abrechnung öffnen',
    statementNote: 'Sie erhalten diese E-Mail, weil Sie Eigentümer dieses Arbeitsbereichs sind. Wir senden sie einmal im Monat.',
    declinedSubject: 'Die automatische Aufladung Ihrer Builderforce-API wurde abgelehnt',
    declinedIntro: 'Wir wollten Ihr API-Guthaben automatisch um <strong>{{Amount}}</strong> aufladen, die Karte wurde jedoch abgelehnt. Die automatische Aufladung ist deshalb ausgeschaltet.',
    declinedImpact: 'API-Aufrufe stoppen, sobald das Guthaben null erreicht. Laden Sie das Guthaben auf oder aktualisieren Sie Ihre Karte und schalten Sie die automatische Aufladung wieder ein.',
    declinedCta: 'Abrechnung öffnen',
    declinedNote: 'Sie erhalten diese E-Mail, weil Sie Eigentümer dieses Arbeitsbereichs sind.',
  },
  report: {
    intro: 'Ihr geplanter <strong>{{ReportType}}</strong>-Bericht ist fertig.',
    noData: 'Keine Daten für diesen Zeitraum.',
    cta: 'In Builderforce öffnen',
    sectionProjects: 'Projekte',
    sectionPortfolios: 'Portfolios',
    sectionAssignees: 'Nach Zuständigem',
    sectionRecentPrs: 'Aktuelle PRs',
    sectionInsights: 'Erkenntnisse',
    sectionStalePrs: 'Liegengebliebene PRs',
    columns: {
      project: 'Projekt',
      portfolio: 'Portfolio',
      status: 'Status',
      deploys: 'Deployments',
      changeFailureRate: 'Fehlerrate %',
      leadTime: 'Durchlaufzeit (Std.)',
      rework: 'Nacharbeit %',
      stuck: 'Steckengeblieben',
      done: 'Erledigt',
      open: 'Offen',
      aiSpend: 'KI-Kosten ($)',
      okrProgress: 'OKR %',
      blocked: 'Blockiert',
      assignee: 'Zuständig',
      kind: 'Art',
      completed: 'Abgeschlossen',
      title: 'Titel',
      repo: 'Repository',
      age: 'Alter (Std.)',
    },
  },
  releaseDigest: {
    subject: 'Neu bei Builderforce diese Woche',
    intro: 'Das ist seit Ihrem letzten Update erschienen — {{Count}} Neuerungen, die Ihr Team heute nutzen kann.',
    cta: 'Neuerungen ansehen',
    outro: 'Sie erhalten Produkt-Updates, weil Sie ein Builderforce-Konto haben. '
      + 'Verwalten Sie Ihre E-Mails unter Einstellungen → E-Mail.',
    categories: {
      new: 'Neu',
      improvement: 'Verbessert',
      fix: 'Behoben',
    },
  },
  shareInvitation: {
    personalLink: 'Dieser Link ist persönlich für Sie. Leiten Sie ihn nicht weiter — wer ihn besitzt, kann in Ihrem Namen antworten.',
    openForm: 'Formular öffnen',
    reviewAndSign: 'Prüfen und unterschreiben',
    reviewAndAcknowledge: 'Prüfen und bestätigen',
    reminderSubject: 'Erinnerung: {{Title}}',
    formInvitationBody: 'Sie wurden gebeten, das Formular „{{Title}}“ auszufüllen.',
    signInvitationBody: 'Sie wurden gebeten, „{{Title}}“ zu unterschreiben.',
    acknowledgeInvitationBody: 'Sie wurden gebeten, „{{Title}}“ zu bestätigen.',
    formReminderBody: 'Sie haben „{{Title}}“ noch nicht ausgefüllt. Ihr Link steht unten — er ersetzt den zuvor gesendeten.',
    signReminderBody: 'Sie haben „{{Title}}“ noch nicht unterschrieben. Ihr Link steht unten — er ersetzt den zuvor gesendeten.',
    acknowledgeReminderBody: 'Sie haben „{{Title}}“ noch nicht bestätigt. Ihr Link steht unten — er ersetzt den zuvor gesendeten.',
    formClosesNote: 'Dieses Formular schließt am {{Date}}.',
    requestExpiresNote: 'Diese Anfrage läuft am {{Date}} ab.',
    payInvoice: 'Ansehen und bezahlen',
    viewInvoice: 'Rechnung ansehen',
    invoiceSubject: 'Rechnung {{Reference}}',
    invoiceIssuedBody: 'Rechnung {{Reference}} über {{Amount}} ist fertig. Die Zahlung ist am {{Date}} fällig.',
    invoiceChaseBody: 'Auf Rechnung {{Reference}} sind noch {{Amount}} offen.',
    invoiceOverdueChaseBody: 'Auf Rechnung {{Reference}} sind noch {{Amount}} offen; sie war am {{Date}} fällig.',
    invoiceDueNote: 'Fällig am {{Date}}.',
  },
};
