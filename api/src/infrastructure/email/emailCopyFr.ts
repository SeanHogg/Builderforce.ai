/** French email catalog. Shape: {@link EmailCopy}. */
import type { EmailCopy } from './emailCopyTypes';

export const fr: EmailCopy = {
  common: {
    greeting: 'Bonjour {{RecipientName}},',
    greetingAnonymous: 'Bonjour,',
    footerRights: '&copy; {{Year}} Builderforce. Tous droits réservés.',
    supportLine: 'Besoin d’aide pour démarrer ? Répondez simplement à cet e-mail — un humain le lit.',
    unsubscribeLine: 'Vous recevez ce message parce que vous avez un compte Builderforce.',
    unsubscribeLabel: 'Se désabonner',
  },
  magicLink: {
    subject: 'Votre lien de connexion Builderforce',
    intro: 'Cliquez sur le bouton ci-dessous pour vous connecter à votre compte Builderforce. Ce '
      + 'lien expire dans <strong>15 minutes</strong> et ne peut être utilisé qu’une seule fois.',
    cta: 'Se connecter à Builderforce',
    ignoreNote: 'Si vous n’êtes pas à l’origine de cette demande, vous pouvez ignorer cet '
      + 'e-mail sans risque — le lien expirera de lui-même.',
  },
  verificationCode: {
    subject: 'Votre code de vérification Builderforce : {{Code}}',
    intro: 'Bienvenue sur Builderforce ! Saisissez ce code pour confirmer votre adresse e-mail et '
      + 'activer votre compte :',
    expiry: 'Ce code expire dans <strong>15 minutes</strong>.',
    ignoreNote: 'Si vous n’avez pas créé de compte Builderforce, vous pouvez ignorer cet e-mail '
      + 'sans risque — aucun compte ne sera activé sans ce code.',
  },
  welcome: {
    subject: 'Bienvenue sur Builderforce',
    intro: 'Bienvenue sur Builderforce — votre compte est actif.',
    roleUnknownBody: 'Builderforce vous donne une équipe d’IA qui planifie, code, relit et livre '
      + 'aux côtés de votre équipe — ou vous met en relation avec des équipes qui recrutent pour ce travail.',
    roleUnknownPrompt: 'Choisissez comment vous souhaitez l’utiliser lors de votre connexion et '
      + 'nous vous indiquerons les premières étapes adaptées.',
    roleUnknownCta: 'Commencer',
  },
  accountTypeSelected: {
    subjectStandard: 'Votre espace de travail Builderforce est prêt',
    subjectFreelancer: 'Vous êtes prêt à trouver des missions sur Builderforce',
    introStandard: 'Votre compte est configuré pour <strong>Construire</strong> — projets, tableaux '
      + 'et une équipe d’IA.',
    introFreelancer: 'Votre compte est configuré en profil <strong>Recruté</strong> — pour trouver '
      + 'des missions.',
  },
  nextSteps: {
    standard: {
      headline: 'Builderforce vous donne une équipe d’IA qui planifie, code, relit et livre aux '
        + 'côtés de votre équipe. Trois choses à faire en priorité :',
      steps: [
        { label: 'Créez un projet', detail: 'et connectez le dépôt sur lequel vous voulez travailler.' },
        { label: 'Recrutez un agent', detail: 'dans l’équipe, puis attribuez-lui un ticket sur votre tableau.' },
        { label: 'Invitez votre équipe', detail: 'pour que tout le monde partage le même tableau, les mêmes agents et le même contexte.' },
      ],
      ctaLabel: 'Ouvrir votre tableau de bord',
    },
    freelancer: {
      headline: 'Votre compte est configuré pour trouver des missions. Les équipes parcourent ce '
        + 'vivier de talents par compétence et disponibilité : trois choses vous mettent en avant.',
      steps: [
        { label: 'Complétez votre profil', detail: 'compétences, tarif et disponibilité — c’est ce sur quoi les équipes se basent.' },
        { label: 'Publiez-le', detail: 'un profil non publié reste privé et n’apparaîtra pas dans les recherches.' },
        { label: 'Parcourez les missions ouvertes', detail: 'et proposez-vous pour celles qui vous correspondent.' },
      ],
      ctaLabel: 'Compléter votre profil',
    },
  },
  adminReset: {
    subject: 'L’accès à votre compte Builderforce a été réinitialisé',
    body: 'Un administrateur a réinitialisé l’accès à votre compte Builderforce '
      + '(<strong>{{Email}}</strong>).',
    instructions: 'Cliquez sur le bouton ci-dessous pour vous connecter. Une fois connecté, vous '
      + 'pouvez modifier votre mot de passe depuis <strong>Paramètres → Compte</strong>. Ce lien '
      + 'expire dans <strong>24 heures</strong>.',
    cta: 'Se connecter à Builderforce',
    note: 'Si vous ne vous y attendiez pas, contactez votre administrateur ou le support.',
  },
  workspaceInvite: {
    subject: '{{InviterName}} vous a invité à rejoindre {{WorkspaceName}} sur Builderforce',
    body: '<strong>{{InviterName}}</strong> vous a invité à rejoindre l’espace de travail '
      + '<strong>{{WorkspaceName}}</strong> sur Builderforce en tant que <strong>{{Role}}</strong>.',
    pitch: 'Builderforce.ai est votre équipe d’agents IA — créez, entraînez et gouvernez des '
      + 'agents qui livrent du code, exécutent des workflows et connectent vos systèmes.',
    cta: 'Accepter l’invitation',
    note: 'Inscrivez-vous avec cette adresse e-mail ({{Email}}) et vous rejoindrez '
      + '{{WorkspaceName}} automatiquement. Si vous ne vous y attendiez pas, ignorez cet e-mail.',
  },
  chatInvite: {
    subject: '{{InviterName}} vous a invité à une conversation sur Builderforce',
    body: '<strong>{{InviterName}}</strong> vous a invité à collaborer sur la conversation '
      + '<strong>{{ChatTitle}}</strong> dans Builderforce.',
    pitch: 'Ouvrez Builderforce pour rejoindre la conversation, partager vos idées et travailler '
      + 'avec l’équipe et ses agents IA.',
    cta: 'Ouvrir la conversation',
    note: 'Connectez-vous avec cette adresse e-mail ({{Email}}) pour participer. Si vous ne vous y '
      + 'attendiez pas, vous pouvez ignorer cet e-mail.',
  },
  creationSessionInvite: {
    subject: '{{InviterName}} vous a invité à un Canvas sur Builderforce',
    body: '<strong>{{InviterName}}</strong> vous a invité à collaborer sur le Canvas '
      + '<strong>{{SessionTitle}}</strong> avec le rôle <strong>{{Role}}</strong>.',
    pitch: 'Ouvrez le Canvas partagé pour créer avec l’équipe et ses agents IA dans une session en direct.',
    cta: 'Ouvrir le Canvas',
    note: 'Utilisez cette adresse e-mail ({{Email}}) pour participer. L’invitation expire le {{ExpiresAt}}. '
      + 'Si vous ne vous y attendiez pas, vous pouvez ignorer cet e-mail.',
  },
  llmHealth: {
    intro: 'La sonde quotidienne de santé des fournisseurs LLM a détecté des changements de statut '
      + 'pour {{Count}} fournisseurs.',
    runAt: 'Exécutée à {{Timestamp}}',
    columnVendor: 'Fournisseur',
    columnStatus: 'Statut',
    columnModels: 'Modèles',
    okOfProbed: '{{Ok}} / {{Probed}} OK',
    failedModels: 'modèles en échec :',
    reviewLine: 'Consultez le détail par modèle sur',
  },
  byoCredential: {
    subject: 'Action requise : votre connexion {{Providers}} ne fonctionne plus',
    intro: 'Notre vérification quotidienne a détecté <strong>{{Count}}</strong> fournisseur(s) de modèles connecté(s) dans votre espace de travail qui ne fonctionnent plus.',
    impact: 'Tant que ce n’est pas corrigé, les tâches qui devraient s’exécuter sur votre propre compte basculent vers d’autres modèles, voire ne s’exécutent pas du tout.',
    checkedAt: 'Vérifié à {{Timestamp}}',
    columnProvider: 'Fournisseur',
    columnObserved: 'Ce que nous avons constaté',
    columnAction: 'Que faire',
    remedyRejected: 'L’identifiant a été refusé. Reconnectez ce compte ou collez une nouvelle clé d’API.',
    remedyNotEntitled: 'Le compte s’est authentifié, mais son offre ne couvre pas cette famille de modèles. Passez à une offre supérieure ou connectez un autre compte.',
    remedyCapacity: 'L’identifiant est valide, mais le compte n’a plus de budget. Rechargez des crédits ou relevez la limite de dépense — inutile de reconnecter.',
    remedyUnresolved: 'L’identifiant enregistré n’a pas pu être utilisé du tout (révoqué, expiré ou enregistré dans un autre espace de travail). Reconnectez-le ici.',
    cta: 'Corriger dans Paramètres → Intégrations',
    quietNote: 'Nous n’envoyons un e-mail qu’à la première défaillance d’un fournisseur : vous ne le recevrez plus tant qu’il n’aura pas été rétabli puis de nouveau défaillant.',
  },
  storageCap: {
    subject80: 'Votre espace de travail Builderforce est plein à {{Percent}} %',
    subject100: 'Votre espace de travail Builderforce a atteint sa limite de stockage',
    intro80: 'Votre espace de travail a utilisé <strong>{{Percent}} %</strong> de son quota de stockage de données.',
    intro100: 'Votre espace de travail a atteint son quota de stockage de données : les nouvelles conversations, modifications de canevas, imports et autres ajouts sont suspendus.',
    usage: '{{Used}} utilisés sur {{Cap}}.',
    impact100: 'Vous pouvez toujours tout consulter, exporter et supprimer. Supprimer d\'anciennes conversations ou d\'anciens canevas libère de l\'espace immédiatement, ou vous pouvez passer à une offre supérieure pour plus de place.',
    cta: 'Gérer le stockage et l\'offre',
    note: 'Vous recevez cet e-mail car vous êtes propriétaire de cet espace de travail. Nous l\'envoyons une fois par mois pour chaque seuil.',
  },
  creditCap: {
    subject80: 'Votre espace de travail Builderforce a utilisé {{Percent}} % de ses crédits IA',
    subject100: 'Votre espace de travail Builderforce n’a plus de crédits IA',
    intro80: 'Votre espace de travail a utilisé <strong>{{Percent}} %</strong> des crédits IA de ce mois-ci.',
    intro100: 'Votre espace de travail a utilisé tous ses crédits IA : les modèles payants sont en pause. Auto continue de fonctionner.',
    usage: 'Il reste {{Remaining}} crédits sur {{Allowance}} ce mois-ci.',
    impact100: 'Achetez un pack de crédits ou passez à une offre supérieure pour continuer à utiliser les modèles payants dès maintenant. Votre allocation mensuelle se renouvelle au début de la prochaine période de facturation.',
    cta: 'Acheter des crédits ou changer d’offre',
    note: 'Vous recevez ce message car vous êtes propriétaire de cet espace de travail. Nous l’envoyons une fois par mois à chaque seuil.',
  },
  planChange: {
    subject: 'Votre offre {{Plan}} Builderforce change le {{Date}}',
    intro: 'Nous mettons à jour l\'offre <strong>{{Plan}}</strong> avec un nouveau modèle d\'allocation et un prix plus bas.',
    schedule: 'Vos limites actuelles restent en vigueur jusqu\'à votre prochain renouvellement le <strong>{{Date}}</strong>. À partir de cette date, votre abonnement passe au nouveau prix et les nouvelles limites de l\'offre s\'appliquent.',
    nothingToDo: 'Vous n\'avez rien à faire. Le changement de prix s\'applique automatiquement au renouvellement, sans prorata et sans frais supplémentaires.',
    managedAgentHost: 'Votre module Managed AgentHost passe lui aussi à son nouveau prix, plus bas, à son prochain renouvellement, sans prorata.',
    cta: 'Voir les détails de la nouvelle offre',
    note: 'Vous recevez cet e-mail car vous êtes propriétaire d\'un espace de travail payant. Il s\'agit d\'un avis unique concernant votre abonnement.',
  },
  apiWallet: {
    statementSubject: 'Votre relevé de l\'API Builderforce pour {{Month}}',
    statementIntro: 'Voici les mouvements de votre solde API en <strong>{{Month}}</strong>.',
    opening: 'Solde d\'ouverture',
    topUps: 'Recharges',
    refunds: 'Remboursements et rétrofacturations',
    closing: 'Solde de clôture',
    reasonTokens: 'Utilisation des modèles',
    reasonRequestFee: 'Frais par requête',
    reasonByoServiceFee: 'Frais de service avec clé personnelle',
    reasonSavingsShare: 'Part des économies du routeur',
    reasonOther: 'Autres frais',
    statementCta: 'Ouvrir la facturation',
    statementNote: 'Vous recevez cet e-mail car vous êtes propriétaire de cet espace de travail. Nous l\'envoyons une fois par mois.',
    declinedSubject: 'Le rechargement automatique de votre API Builderforce a été refusé',
    declinedIntro: 'Nous avons tenté de recharger votre solde API de <strong>{{Amount}}</strong> et la carte a été refusée ; le rechargement automatique est donc désactivé.',
    declinedImpact: 'Les appels API s\'arrêtent lorsque le solde atteint zéro. Rechargez le solde ou mettez à jour votre carte, puis réactivez le rechargement automatique.',
    declinedCta: 'Ouvrir la facturation',
    declinedNote: 'Vous recevez cet e-mail car vous êtes propriétaire de cet espace de travail.',
  },
  report: {
    intro: 'Votre rapport programmé <strong>{{ReportType}}</strong> est prêt.',
    noData: 'Aucune donnée pour cette période.',
    cta: 'Ouvrir dans Builderforce',
    sectionProjects: 'Projets',
    sectionPortfolios: 'Portefeuilles',
    sectionAssignees: 'Par responsable',
    sectionRecentPrs: 'PR récentes',
    sectionInsights: 'Enseignements',
    sectionStalePrs: 'PR en attente',
    columns: {
      project: 'Projet',
      portfolio: 'Portefeuille',
      status: 'Statut',
      deploys: 'Déploiements',
      changeFailureRate: '% d’échecs',
      leadTime: 'Délai (h)',
      rework: '% reprise',
      stuck: 'Bloqués',
      done: 'Terminés',
      open: 'Ouverts',
      aiSpend: 'Coût IA ($)',
      okrProgress: '% OKR',
      blocked: 'Bloqués',
      assignee: 'Responsable',
      kind: 'Type',
      completed: 'Terminés',
      title: 'Titre',
      repo: 'Dépôt',
      age: 'Ancienneté (h)',
    },
  },
  releaseDigest: {
    subject: 'Les nouveautés Builderforce de la semaine',
    intro: 'Voici ce qui a été livré depuis votre dernière mise à jour : {{Count}} nouveautés que votre équipe peut utiliser dès aujourd’hui.',
    cta: 'Découvrir les nouveautés',
    outro: 'Vous recevez les actualités produit car vous avez un compte Builderforce. '
      + 'Gérez vos e-mails dans Paramètres → E-mail.',
    categories: {
      new: 'Nouveau',
      improvement: 'Amélioré',
      fix: 'Corrigé',
    },
  },
  shareInvitation: {
    personalLink: 'Ce lien vous est personnel. Ne le transférez pas : quiconque le détient peut répondre à votre place.',
    openForm: 'Ouvrir le formulaire',
    reviewAndSign: 'Consulter et signer',
    reviewAndAcknowledge: 'Consulter et accuser réception',
    reminderSubject: 'Rappel : {{Title}}',
    formInvitationBody: 'Vous êtes invité à répondre au formulaire « {{Title}} ».',
    signInvitationBody: 'Vous êtes invité à signer « {{Title}} ».',
    acknowledgeInvitationBody: 'Vous êtes invité à accuser réception de « {{Title}} ».',
    formReminderBody: 'Vous n’avez pas encore répondu à « {{Title}} ». Votre lien se trouve ci-dessous : il remplace celui qui vous a été envoyé.',
    signReminderBody: 'Vous n’avez pas encore signé « {{Title}} ». Votre lien se trouve ci-dessous : il remplace celui qui vous a été envoyé.',
    acknowledgeReminderBody: 'Vous n’avez pas encore accusé réception de « {{Title}} ». Votre lien se trouve ci-dessous : il remplace celui qui vous a été envoyé.',
    formClosesNote: 'Ce formulaire ferme le {{Date}}.',
    requestExpiresNote: 'Cette demande expire le {{Date}}.',
    payInvoice: 'Consulter et payer',
    viewInvoice: 'Consulter la facture',
    invoiceSubject: 'Facture {{Reference}}',
    invoiceIssuedBody: 'La facture {{Reference}} d’un montant de {{Amount}} est prête. Le paiement est dû le {{Date}}.',
    invoiceChaseBody: 'Il reste {{Amount}} à régler sur la facture {{Reference}}.',
    invoiceOverdueChaseBody: 'Il reste {{Amount}} à régler sur la facture {{Reference}}, échue le {{Date}}.',
    invoiceDueNote: 'Échéance : {{Date}}.',
  },
};
