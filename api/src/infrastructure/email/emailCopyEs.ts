/** Spanish email catalog. Shape: {@link EmailCopy}. */
import type { EmailCopy } from './emailCopyTypes';

export const es: EmailCopy = {
  common: {
    greeting: 'Hola {{RecipientName}}:',
    greetingAnonymous: 'Hola:',
    footerRights: '&copy; {{Year}} Builderforce. Todos los derechos reservados.',
    supportLine: '¿Necesitas ayuda para empezar? Responde a este correo — lo lee una persona.',
    unsubscribeLine: 'Recibes este mensaje porque tienes una cuenta de Builderforce.',
    unsubscribeLabel: 'Darse de baja',
  },
  magicLink: {
    subject: 'Tu enlace de acceso a Builderforce',
    intro: 'Haz clic en el botón para iniciar sesión en tu cuenta de Builderforce. Este enlace '
      + 'caduca en <strong>15 minutos</strong> y solo puede usarse una vez.',
    cta: 'Iniciar sesión en Builderforce',
    ignoreNote: 'Si no has solicitado esto, puedes ignorar este correo sin problema — el enlace '
      + 'caducará por sí solo.',
  },
  verificationCode: {
    subject: 'Tu código de verificación de Builderforce: {{Code}}',
    intro: '¡Te damos la bienvenida a Builderforce! Introduce este código para confirmar tu '
      + 'dirección de correo y activar tu cuenta:',
    expiry: 'Este código caduca en <strong>15 minutos</strong>.',
    ignoreNote: 'Si no has creado una cuenta de Builderforce, puedes ignorar este correo sin '
      + 'problema — no se activará ninguna cuenta sin este código.',
  },
  welcome: {
    subject: 'Te damos la bienvenida a Builderforce',
    intro: 'Te damos la bienvenida a Builderforce: tu cuenta ya está activa.',
    roleUnknownBody: 'Builderforce te da una plantilla de IA que planifica, programa, revisa y '
      + 'entrega junto a tu equipo, o te conecta con equipos que contratan para ese trabajo.',
    roleUnknownPrompt: 'Elige cómo quieres usarlo al iniciar sesión y te indicaremos los primeros '
      + 'pasos adecuados.',
    roleUnknownCta: 'Empezar',
  },
  accountTypeSelected: {
    subjectStandard: 'Tu espacio de trabajo de Builderforce está listo',
    subjectFreelancer: 'Ya puedes buscar trabajo en Builderforce',
    introStandard: 'Tu cuenta está configurada para <strong>Construir</strong>: proyectos, tableros '
      + 'y una plantilla de IA.',
    introFreelancer: 'Tu cuenta está configurada como perfil <strong>Contratado</strong>, para '
      + 'buscar trabajo.',
  },
  nextSteps: {
    standard: {
      headline: 'Builderforce te da una plantilla de IA que planifica, programa, revisa y entrega '
        + 'junto a tu equipo. Tres cosas que conviene hacer primero:',
      steps: [
        { label: 'Crea un proyecto', detail: 'y conecta el repositorio en el que quieres trabajar.' },
        { label: 'Contrata un agente', detail: 'de la plantilla y asígnale un ticket en tu tablero.' },
        { label: 'Invita a tu equipo', detail: 'para que todos compartan el mismo tablero, agentes y contexto.' },
      ],
      ctaLabel: 'Abrir tu panel',
    },
    freelancer: {
      headline: 'Tu cuenta está configurada para buscar trabajo. Los equipos buscan en esta bolsa '
        + 'de talento por habilidades y disponibilidad, así que tres cosas te ponen delante de ellos:',
      steps: [
        { label: 'Completa tu perfil', detail: 'habilidades, tarifa y disponibilidad: es lo que los equipos comparan.' },
        { label: 'Publícalo', detail: 'un perfil sin publicar es privado y no aparecerá en las búsquedas.' },
        { label: 'Explora los encargos abiertos', detail: 'y preséntate a los que encajen contigo.' },
      ],
      ctaLabel: 'Completar tu perfil',
    },
  },
  adminReset: {
    subject: 'Se ha restablecido el acceso a tu cuenta de Builderforce',
    body: 'Un administrador ha restablecido el acceso a tu cuenta de Builderforce '
      + '(<strong>{{Email}}</strong>).',
    instructions: 'Haz clic en el botón para iniciar sesión. Una vez dentro, puedes cambiar tu '
      + 'contraseña en <strong>Ajustes → Cuenta</strong>. Este enlace caduca en <strong>24 horas</strong>.',
    cta: 'Iniciar sesión en Builderforce',
    note: 'Si no esperabas esto, ponte en contacto con tu administrador o escribe a soporte.',
  },
  workspaceInvite: {
    subject: '{{InviterName}} te ha invitado a {{WorkspaceName}} en Builderforce',
    body: '<strong>{{InviterName}}</strong> te ha invitado a unirte al espacio de trabajo '
      + '<strong>{{WorkspaceName}}</strong> en Builderforce como <strong>{{Role}}</strong>.',
    pitch: 'Builderforce.ai es tu plantilla de agentes de IA: crea, entrena y gobierna agentes que '
      + 'entregan código, ejecutan flujos de trabajo y conectan tus sistemas.',
    cta: 'Aceptar la invitación',
    note: 'Regístrate con esta dirección de correo ({{Email}}) y te unirás a {{WorkspaceName}} '
      + 'automáticamente. Si no esperabas esto, puedes ignorar este correo.',
  },
  chatInvite: {
    subject: '{{InviterName}} te ha invitado a un chat en Builderforce',
    body: '<strong>{{InviterName}}</strong> te ha invitado a colaborar en el chat '
      + '<strong>{{ChatTitle}}</strong> de Builderforce.',
    pitch: 'Abre Builderforce para unirte a la conversación, compartir ideas y trabajar junto al '
      + 'equipo y sus agentes de IA.',
    cta: 'Abrir el chat',
    note: 'Inicia sesión con esta dirección de correo ({{Email}}) para unirte. Si no esperabas '
      + 'esto, puedes ignorar este correo.',
  },
  creationSessionInvite: {
    subject: '{{InviterName}} te ha invitado a un Canvas en Builderforce',
    body: '<strong>{{InviterName}}</strong> te ha invitado a colaborar en el Canvas '
      + '<strong>{{SessionTitle}}</strong> como <strong>{{Role}}</strong>.',
    pitch: 'Abre el Canvas compartido para crear con el equipo y sus agentes de IA en una sesión en vivo.',
    cta: 'Abrir el Canvas',
    note: 'Usa esta dirección de correo ({{Email}}) para unirte. La invitación vence el {{ExpiresAt}}. '
      + 'Si no esperabas esto, puedes ignorar este correo.',
  },
  llmHealth: {
    intro: 'La sonda diaria de estado de proveedores LLM ha detectado cambios en {{Count}} proveedores.',
    runAt: 'Ejecutado a las {{Timestamp}}',
    columnVendor: 'Proveedor',
    columnStatus: 'Estado',
    columnModels: 'Modelos',
    okOfProbed: '{{Ok}} / {{Probed}} correctos',
    failedModels: 'modelos fallidos:',
    reviewLine: 'Consulta el desglose por modelo en',
  },
  byoCredential: {
    subject: 'Acción necesaria: tu conexión con {{Providers}} ha dejado de funcionar',
    intro: 'Nuestra comprobación diaria ha detectado <strong>{{Count}}</strong> proveedor(es) de modelos conectados en tu espacio de trabajo que ya no funcionan.',
    impact: 'Hasta que se resuelva, el trabajo que debería ejecutarse en tu propia cuenta recurre a otros modelos, o directamente no se ejecuta.',
    checkedAt: 'Comprobado a las {{Timestamp}}',
    columnProvider: 'Proveedor',
    columnObserved: 'Qué hemos detectado',
    columnAction: 'Qué hacer',
    remedyRejected: 'La credencial fue rechazada. Vuelve a conectar esta cuenta o pega una nueva clave de API.',
    remedyNotEntitled: 'La cuenta se autenticó, pero su plan no cubre esta superficie de modelos. Mejora el plan o conecta otra cuenta.',
    remedyCapacity: 'La credencial es correcta, pero la cuenta se ha quedado sin saldo. Recarga créditos o sube el límite de gasto: no hace falta reconectar.',
    remedyUnresolved: 'La credencial guardada no se pudo usar en absoluto (revocada, caducada o guardada en otro espacio de trabajo). Vuelve a conectarla aquí.',
    cta: 'Solucionarlo en Ajustes → Integraciones',
    quietNote: 'Solo enviamos un correo la primera vez que un proveedor falla: no volverás a recibir este aviso hasta que se recupere y vuelva a fallar.',
  },
  storageCap: {
    subject80: 'Tu espacio de trabajo de Builderforce está al {{Percent}}% de su capacidad',
    subject100: 'Tu espacio de trabajo de Builderforce ha alcanzado su límite de almacenamiento',
    intro80: 'Tu espacio de trabajo ha usado el <strong>{{Percent}}%</strong> de su cuota de almacenamiento de datos.',
    intro100: 'Tu espacio de trabajo ha alcanzado su cuota de almacenamiento de datos, por lo que los nuevos chats, ediciones de lienzo, subidas y otras incorporaciones están en pausa.',
    usage: 'Usado {{Used}} de {{Cap}}.',
    impact100: 'Aún puedes leer, exportar y eliminar cualquier contenido. Eliminar chats o lienzos antiguos libera espacio al instante, o puedes mejorar tu plan para tener más espacio.',
    cta: 'Gestionar almacenamiento y plan',
    note: 'Recibes este correo porque eres el propietario de este espacio de trabajo. Lo enviamos una vez al mes por cada umbral.',
  },
  creditCap: {
    subject80: 'Tu espacio de trabajo de Builderforce ha usado el {{Percent}}% de sus créditos de IA',
    subject100: 'Tu espacio de trabajo de Builderforce se ha quedado sin créditos de IA',
    intro80: 'Tu espacio de trabajo ha usado el <strong>{{Percent}}%</strong> de los créditos de IA de este mes.',
    intro100: 'Tu espacio de trabajo ha usado todos sus créditos de IA, así que los modelos de pago están en pausa. Auto sigue funcionando.',
    usage: 'Quedan {{Remaining}} de {{Allowance}} créditos mensuales.',
    impact100: 'Compra un paquete de créditos o mejora tu plan para seguir usando modelos de pago ahora. Tu asignación mensual se renueva al empezar el siguiente periodo de facturación.',
    cta: 'Comprar créditos o mejorar el plan',
    note: 'Recibes este correo porque eres propietario de este espacio de trabajo. Lo enviamos una vez al mes en cada umbral.',
  },
  planChange: {
    subject: 'Tu plan {{Plan}} de Builderforce cambia el {{Date}}',
    intro: 'Estamos actualizando el plan <strong>{{Plan}}</strong> con un nuevo modelo de asignación y un precio más bajo.',
    schedule: 'Tus límites actuales siguen vigentes hasta tu próxima renovación el <strong>{{Date}}</strong>. Desde esa fecha tu suscripción pasa al nuevo precio y se aplican los nuevos límites del plan.',
    nothingToDo: 'No tienes que hacer nada. El cambio de precio se aplica automáticamente en la renovación, sin prorrateo y sin cargos adicionales.',
    managedAgentHost: 'Tu complemento Managed AgentHost también pasa a su nuevo precio, más bajo, en su próxima renovación, sin prorrateo.',
    cta: 'Ver los detalles del nuevo plan',
    note: 'Recibes este correo porque eres propietario de un espacio de trabajo de pago. Es un aviso único sobre tu suscripción.',
  },
  apiWallet: {
    statementSubject: 'Tu extracto de la API de Builderforce de {{Month}}',
    statementIntro: 'Esto es lo que se movió en tu saldo de la API en <strong>{{Month}}</strong>.',
    opening: 'Saldo inicial',
    topUps: 'Recargas',
    refunds: 'Reembolsos y contracargos',
    closing: 'Saldo final',
    reasonTokens: 'Uso de modelos',
    reasonRequestFee: 'Tarifas por solicitud',
    reasonByoServiceFee: 'Tarifa de servicio con clave propia',
    reasonSavingsShare: 'Participación en el ahorro del enrutador',
    reasonOther: 'Otros cargos',
    statementCta: 'Abrir facturación',
    statementNote: 'Recibes este correo porque eres el propietario de este espacio de trabajo. Lo enviamos una vez al mes.',
    declinedSubject: 'Se rechazó la recarga automática de tu API de Builderforce',
    declinedIntro: 'Intentamos recargar tu saldo de la API con <strong>{{Amount}}</strong> y la tarjeta fue rechazada, por lo que la recarga automática se ha desactivado.',
    declinedImpact: 'Las llamadas a la API se detienen cuando el saldo llega a cero. Recarga el saldo o actualiza tu tarjeta y vuelve a activar la recarga automática.',
    declinedCta: 'Abrir facturación',
    declinedNote: 'Recibes este correo porque eres el propietario de este espacio de trabajo.',
  },
  report: {
    intro: 'Tu informe programado de <strong>{{ReportType}}</strong> está listo.',
    noData: 'No hay datos para este periodo.',
    cta: 'Abrir en Builderforce',
    sectionProjects: 'Proyectos',
    sectionPortfolios: 'Carteras',
    sectionAssignees: 'Por responsable',
    sectionRecentPrs: 'PR recientes',
    sectionInsights: 'Conclusiones',
    sectionStalePrs: 'PR estancados',
    columns: {
      project: 'Proyecto',
      portfolio: 'Cartera',
      status: 'Estado',
      deploys: 'Despliegues',
      changeFailureRate: '% fallos de cambio',
      leadTime: 'Entrega (h)',
      rework: '% retrabajo',
      stuck: 'Atascados',
      done: 'Hechos',
      open: 'Abiertos',
      aiSpend: 'Gasto IA ($)',
      okrProgress: '% OKR',
      blocked: 'Bloqueados',
      assignee: 'Responsable',
      kind: 'Tipo',
      completed: 'Completados',
      title: 'Título',
      repo: 'Repositorio',
      age: 'Antigüedad (h)',
    },
  },
  releaseDigest: {
    subject: 'Novedades de Builderforce esta semana',
    intro: 'Esto es lo que hemos lanzado desde tu última actualización: {{Count}} novedades que tu equipo puede usar hoy.',
    cta: 'Ver las novedades',
    outro: 'Recibes actualizaciones de producto porque tienes una cuenta de Builderforce. '
      + 'Gestiona qué correos recibes en Configuración → Correo.',
    categories: {
      new: 'Nuevo',
      improvement: 'Mejorado',
      fix: 'Corregido',
    },
  },
  shareInvitation: {
    personalLink: 'Este enlace es personal. No lo reenvíes: quien lo tenga puede responder en tu nombre.',
    openForm: 'Abrir el formulario',
    reviewAndSign: 'Revisar y firmar',
    reviewAndAcknowledge: 'Revisar y confirmar',
    reminderSubject: 'Recordatorio: {{Title}}',
    formInvitationBody: 'Te han pedido que respondas «{{Title}}».',
    signInvitationBody: 'Te han pedido que firmes «{{Title}}».',
    acknowledgeInvitationBody: 'Te han pedido que confirmes «{{Title}}».',
    formReminderBody: 'Todavía no has respondido «{{Title}}». Tu enlace está más abajo: sustituye al que te enviamos.',
    signReminderBody: 'Todavía no has firmado «{{Title}}». Tu enlace está más abajo: sustituye al que te enviamos.',
    acknowledgeReminderBody: 'Todavía no has confirmado «{{Title}}». Tu enlace está más abajo: sustituye al que te enviamos.',
    formClosesNote: 'Este formulario se cierra el {{Date}}.',
    requestExpiresNote: 'Esta solicitud caduca el {{Date}}.',
    payInvoice: 'Ver y pagar',
    viewInvoice: 'Ver la factura',
    invoiceSubject: 'Factura {{Reference}}',
    invoiceIssuedBody: 'La factura {{Reference}} por {{Amount}} está lista. El pago vence el {{Date}}.',
    invoiceChaseBody: 'Quedan {{Amount}} pendientes en la factura {{Reference}}.',
    invoiceOverdueChaseBody: 'Quedan {{Amount}} pendientes en la factura {{Reference}}, que vencía el {{Date}}.',
    invoiceDueNote: 'Vence el {{Date}}.',
  },
};
