/**
 * Datos de ejemplo en español para revisar la interfaz sin backend.
 * Nunca se usan si la API responde correctamente (salvo que falle la petición).
 */
import type {
  AutomationDTO,
  ContactDTO,
  ConversationDTO,
  HelpArticle,
  LabelDTO,
  MacroDTO,
  MessageDTO,
  NoteDTO,
  PropertyDTO,
  ReportOverviewDTO,
  TeamDTO,
  UserDTO,
} from './types';

const NOW = Date.now();
const ago = (minutes: number): string => new Date(NOW - minutes * 60_000).toISOString();
const ahead = (minutes: number): string => new Date(NOW + minutes * 60_000).toISOString();

export const DEMO_USERS: UserDTO[] = [
  { id: 'u1', email: 'alex@segoviano.local', name: 'Alex Rivera', role: 'ADMIN' },
  { id: 'u2', email: 'nadia@segoviano.local', name: 'Nadia López', role: 'SUPERVISOR' },
  { id: 'u3', email: 'carlos@segoviano.local', name: 'Carlos Vidal', role: 'AGENT' },
];

export const DEMO_USER: UserDTO = DEMO_USERS[0];

export const MOCK_CONTACTS: ContactDTO[] = [
  {
    id: 'c1',
    name: 'Lucía Fernández',
    email: 'lucia.fernandez@acmestudio.es',
    phone: '+34 612 345 678',
    externalId: 'web_8842',
    attributes: { Empresa: 'Acme Studio', Plan: 'Pro', Ciudad: 'Madrid', Origen: 'Widget web' },
    createdAt: ago(60 * 24 * 92),
    lastSeenAt: ago(3),
  },
  {
    id: 'c2',
    name: 'Marcos Ruiz',
    email: 'marcos.ruiz@lumbre.io',
    phone: '+34 633 221 904',
    externalId: 'wa_558201',
    attributes: { Empresa: 'Lumbre', Plan: 'Business', Ciudad: 'Valencia', Origen: 'WhatsApp' },
    createdAt: ago(60 * 24 * 210),
    lastSeenAt: ago(12),
  },
  {
    id: 'c3',
    name: 'Ana Beltrán',
    email: 'ana.beltran@correo.es',
    phone: '+34 622 908 114',
    externalId: 'em_1042',
    attributes: { Empresa: 'Editorial Norte', Plan: 'Pro', Ciudad: 'Bilbao', Origen: 'Email' },
    createdAt: ago(60 * 24 * 400),
    lastSeenAt: ago(34),
  },
  {
    id: 'c4',
    name: 'Diego Navarro',
    email: 'diego.navarro@bitacora.dev',
    phone: '+34 611 553 220',
    externalId: 'tg_77812',
    attributes: { Empresa: 'Bitácora', Plan: 'Enterprise', Ciudad: 'Sevilla', Origen: 'Telegram' },
    createdAt: ago(60 * 24 * 33),
    lastSeenAt: ago(48),
  },
  {
    id: 'c5',
    name: 'Elena Torres',
    email: 'elena.torres@casa-verde.es',
    phone: '+34 699 442 310',
    externalId: 'ig_22019',
    attributes: { Empresa: 'Casa Verde', Plan: 'Free', Ciudad: 'Málaga', Origen: 'Instagram' },
    createdAt: ago(60 * 24 * 18),
    lastSeenAt: ago(120),
  },
  {
    id: 'c6',
    name: 'Javier Molina',
    email: 'javier.molina@estudio-sur.es',
    phone: '+34 688 120 775',
    externalId: 'web_9001',
    attributes: { Empresa: 'Estudio Sur', Plan: 'Pro', Ciudad: 'Zaragoza', Origen: 'Widget web' },
    createdAt: ago(60 * 24 * 7),
    lastSeenAt: ago(180),
  },
  {
    id: 'c7',
    name: 'Sofía Castillo',
    email: 'sofia.castillo@luna-co.es',
    phone: '+34 677 305 812',
    externalId: 'mb_33910',
    attributes: { Empresa: 'Luna & Co', Plan: 'Business', Ciudad: 'Barcelona', Origen: 'Messenger' },
    createdAt: ago(60 * 24 * 61),
    lastSeenAt: ago(300),
  },
  {
    id: 'c8',
    name: 'Pablo Herrera',
    email: 'pablo.herrera@transportes-h.es',
    phone: '+34 600 887 120',
    externalId: 'tw_12045',
    attributes: { Empresa: 'Transportes H', Plan: 'Enterprise', Ciudad: 'Murcia', Origen: 'Voz' },
    createdAt: ago(60 * 24 * 120),
    lastSeenAt: ago(360),
  },
  {
    id: 'c9',
    name: 'Marta Aguilar',
    email: 'marta.aguilar@integra-systems.es',
    phone: '+34 655 210 448',
    externalId: 'api_7781',
    attributes: { Empresa: 'Integra Systems', Plan: 'Enterprise', Ciudad: 'Madrid', Origen: 'API' },
    createdAt: ago(60 * 24 * 500),
    lastSeenAt: ago(1440),
  },
];

function messagesFor(conversationId: string, rows: Array<[string, string, number, string?]>): MessageDTO[] {
  return rows.map(([senderType, body, minutes, contentType], index) => ({
    id: `${conversationId}-m${index + 1}`,
    conversationId,
    senderType: senderType as MessageDTO['senderType'],
    direction: senderType === 'CONTACT' ? 'INBOUND' : 'OUTBOUND',
    body,
    contentType: (contentType as MessageDTO['contentType']) ?? 'TEXT',
    createdAt: ago(minutes),
    externalId: `ext_${conversationId}_${index + 1}`,
    ...(contentType === 'ATTACHMENT'
      ? { attachments: [{ url: '#', mimeType: 'application/pdf', name: 'factura-adjunta.pdf' }] }
      : {}),
  }));
}

export const MOCK_MESSAGES_BY_CONVERSATION: Record<string, MessageDTO[]> = {
  c1: [],
  conv1: messagesFor('conv1', [
    ['CONTACT', 'Hola, he intentado pagar la factura de este mes y me sale un error al confirmar.', 9],
    ['BOT', '¡Hola! Soy el asistente de Inmobiliaria Segoviano. Voy a buscar tu cuenta para ayudarte.', 8],
    ['CONTACT', 'Es la factura FAC-2026-118, aparece como pendiente pero ya hice la transferencia.', 6],
    ['CONTACT', '¿Podéis revisarlo hoy? Necesito el justificante para contabilidad.', 3],
  ]),
  conv2: messagesFor('conv2', [
    ['CONTACT', 'Buenos días, ¿el plan Business incluye WhatsApp ilimitado?', 26],
    ['AGENT', '¡Buenos días Marcos! Sí, el plan Business incluye mensajes ilimitados en todos los canales.', 22],
    ['CONTACT', 'Perfecto. ¿Y puedo añadir tres agentes más sin coste?', 16],
    ['AGENT', 'Puedes añadirlos desde Config > Equipos. Los tres primeros están incluidos.', 14],
    ['CONTACT', 'Genial, gracias. ¿Me envías el enlace para invitarlos?', 12],
  ]),
  conv3: messagesFor('conv3', [
    ['CONTACT', 'Estimados, llevo dos días sin recibir el acceso a la biblioteca de recursos.', 70],
    ['AGENT', 'Hola Ana, lo siento. Voy a revisar tu cuenta y te confirmo en breve.', 62],
    ['CONTACT', 'Gracias. Mi correo de acceso es ana.beltran@correo.es. Adjunto el capturazo del error.', 34, 'ATTACHMENT'],
  ]),
  conv4: messagesFor('conv4', [
    ['CONTACT', 'La API devuelve 500 desde hace 20 minutos en el endpoint /messages.', 55],
    ['SYSTEM', 'Se ha detectado un incidente en el servicio de mensajería. Equipo de guardia avisado.', 54],
    ['CONTACT', 'Tenemos 400 mensajes en cola. ¿Hay estimación de recuperación?', 50],
    ['CONTACT', 'Es urgente, nuestro SLA con el cliente se cumple en una hora.', 48],
  ]),
  conv5: messagesFor('conv5', [
    ['CONTACT', 'Hola, ¿la campaña de primavera sigue activa?', 180],
    ['AGENT', '¡Hola Elena! Sí, está activa hasta el 30 de este mes. 😊', 170],
    ['CONTACT', 'Perfecto, gracias por confirmar.', 120],
    ['SYSTEM', 'Conversación resuelta por Nadia López', 119],
  ]),
  conv6: messagesFor('conv6', [
    ['CONTACT', 'He invitado a dos compañeros pero no les llega el correo de bienvenida.', 195],
    ['BOT', 'Puedo ayudarte con el proceso de invitación. ¿Revisamos la carpeta de spam?', 190],
    ['CONTACT', 'Ya la hemos revisado. Tampoco aparecen en el listado de miembros.', 180],
  ]),
  conv7: messagesFor('conv7', [
    ['CONTACT', 'Quería cambiar el nombre de nuestro espacio de trabajo.', 320],
    ['AGENT', 'Claro, ve a Configuración > General y podrás editarlo.', 310],
    ['CONTACT', 'Gracias, lo haré mañana.', 300],
    ['SYSTEM', 'Conversación pospuesta hasta mañana a las 09:00', 299],
  ]),
  conv8: messagesFor('conv8', [
    ['SYSTEM', 'Llamada entrante de Pablo Herrera — duración 04:12', 370],
    ['CONTACT', 'El pedido #8821 llegó con dos paquetes menos de los indicados.', 366],
    ['AGENT', 'Lo siento Pablo. Abro incidencia con el almacén y te llamo en 30 minutos.', 360],
  ]),
  conv9: messagesFor('conv9', [
    ['CONTACT', 'Necesitamos el esquema OpenAPI para nuestro integrador.', 1500],
    ['AGENT', 'Aquí tienes la especificación: /api/v1/openapi.json. ¿Te sirve?', 1480],
    ['CONTACT', 'Sí, perfecto. Gracias.', 1440],
    ['SYSTEM', 'Conversación resuelta por Alex Rivera', 1439],
  ]),
};

const messageFor = (id: string) => MOCK_MESSAGES_BY_CONVERSATION[id]?.[MOCK_MESSAGES_BY_CONVERSATION[id].length - 1];

export const MOCK_CONVERSATIONS: ConversationDTO[] = [
  {
    id: 'conv1', contactId: 'c1', contact: MOCK_CONTACTS[0], channel: 'WEB', status: 'OPEN', priority: 'HIGH', automationMode: 'AUTOMATIC',
    intent: 'SUPPORT',
    assigneeId: null, teamId: 't1', labels: ['Facturación', 'Urgente', 'intent-soporte'], unreadCount: 2,
    lastMessage: messageFor('conv1'), lastActivityAt: ago(3), createdAt: ago(11),
    slaDueAt: ahead(22),
  },
  {
    id: 'conv2', contactId: 'c2', contact: MOCK_CONTACTS[1], channel: 'WHATSAPP', status: 'OPEN', priority: 'NORMAL', automationMode: 'AUTOMATIC',
    intent: 'SALES',
    assigneeId: 'u1', teamId: 't1', labels: ['Ventas', 'intent-ventas'], unreadCount: 0,
    lastMessage: messageFor('conv2'), lastActivityAt: ago(12), createdAt: ago(30),
    slaDueAt: ahead(48),
  },
  {
    id: 'conv3', contactId: 'c3', contact: MOCK_CONTACTS[2], channel: 'EMAIL', status: 'PENDING', priority: 'NORMAL', automationMode: 'AUTOMATIC',
    assigneeId: 'u1', teamId: 't2', labels: ['Soporte'], unreadCount: 1,
    lastMessage: messageFor('conv3'), lastActivityAt: ago(34), createdAt: ago(80),
    slaDueAt: ahead(26),
  },
  {
    id: 'conv4', contactId: 'c4', contact: MOCK_CONTACTS[3], channel: 'TELEGRAM', status: 'OPEN', priority: 'URGENT', automationMode: 'AUTOMATIC',
    assigneeId: null, teamId: 't2', labels: ['Incidente'], unreadCount: 3,
    lastMessage: messageFor('conv4'), lastActivityAt: ago(48), createdAt: ago(60),
    slaDueAt: ahead(8),
  },
  {
    id: 'conv5', contactId: 'c5', contact: MOCK_CONTACTS[4], channel: 'INSTAGRAM', status: 'RESOLVED', priority: 'LOW', automationMode: 'AUTOMATIC',
    assigneeId: 'u2', teamId: 't3', labels: ['Marketing'], unreadCount: 0,
    lastMessage: messageFor('conv5'), lastActivityAt: ago(120), createdAt: ago(190),
  },
  {
    id: 'conv6', contactId: 'c6', contact: MOCK_CONTACTS[5], channel: 'WEB', status: 'OPEN', priority: 'NORMAL', automationMode: 'AUTOMATIC',
    intent: 'HUMAN_REQUEST',
    assigneeId: null, teamId: null, labels: ['Onboarding', 'intent-humano', 'requiere-humano'], unreadCount: 1,
    lastMessage: messageFor('conv6'), lastActivityAt: ago(180), createdAt: ago(200),
    slaDueAt: ahead(60),
  },
  {
    id: 'conv7', contactId: 'c7', contact: MOCK_CONTACTS[6], channel: 'MESSENGER', status: 'SNOOZED', priority: 'NORMAL', automationMode: 'AUTOMATIC',
    assigneeId: 'u1', teamId: 't1', labels: [], unreadCount: 0,
    lastMessage: messageFor('conv7'), lastActivityAt: ago(300), createdAt: ago(330),
    snoozedUntil: ahead(180),
  },
  {
    id: 'conv8', contactId: 'c8', contact: MOCK_CONTACTS[7], channel: 'VOICE', status: 'OPEN', priority: 'HIGH', automationMode: 'AUTOMATIC',
    assigneeId: 'u3', teamId: 't2', labels: ['Logística'], unreadCount: 0,
    lastMessage: messageFor('conv8'), lastActivityAt: ago(360), createdAt: ago(380),
    slaDueAt: ahead(12),
  },
  {
    id: 'conv9', contactId: 'c9', contact: MOCK_CONTACTS[8], channel: 'API', status: 'RESOLVED', priority: 'NORMAL', automationMode: 'AUTOMATIC',
    assigneeId: 'u1', teamId: null, labels: ['Integración'], unreadCount: 0,
    lastMessage: messageFor('conv9'), lastActivityAt: ago(1440), createdAt: ago(1520),
  },
];

/** Etiquetas restringidas a la paleta azul / guinda / neutro. */
export const MOCK_LABELS: LabelDTO[] = [
  { id: 'l1', name: 'Urgente', color: '#9E5060' },
  { id: 'l2', name: 'Facturación', color: '#A08048' },
  { id: 'l3', name: 'Ventas', color: '#7490B4' },
  { id: 'l4', name: 'Soporte', color: '#5A789E' },
  { id: 'l5', name: 'Incidente', color: '#8C4454' },
  { id: 'l6', name: 'Onboarding', color: '#748394' },
  { id: 'l7', name: 'Marketing', color: '#AB606E' },
  { id: 'l8', name: 'Logística', color: '#698AB0' },
  { id: 'l9', name: 'Integración', color: '#46586B' },
];

export const MOCK_PROPERTIES: PropertyDTO[] = [
  {
    id: 'p1', title: 'Casa ejemplo en venta (ficticia)', description: 'Ejemplo ficticio para demostrar el módulo de propiedades.',
    operation: 'SALE', propertyType: 'Casa', price: 2850000, currency: 'MXN',
    bedrooms: 3, bathrooms: 2, areaM2: 145, address: 'Calle Ejemplo 123', city: 'León',
    status: 'AVAILABLE', contactId: 'c1', attributes: {}, createdAt: ago(60 * 24 * 20), updatedAt: ago(60 * 24 * 20),
  },
  {
    id: 'p2', title: 'Departamento ejemplo en renta (ficticio)', description: 'Ejemplo ficticio de renta mensual.',
    operation: 'RENT', propertyType: 'Departamento', price: 12000, currency: 'MXN',
    bedrooms: 2, bathrooms: 1, areaM2: 68, address: 'Av. Ejemplo 456', city: 'León',
    status: 'AVAILABLE', contactId: 'c2', attributes: {}, createdAt: ago(60 * 24 * 12), updatedAt: ago(60 * 24 * 12),
  },
  {
    id: 'p3', title: 'Terreno ejemplo en venta (ficticio)',
    operation: 'SALE', propertyType: 'Terreno', price: 890000, currency: 'MXN',
    areaM2: 300, city: 'León',
    status: 'RESERVED', attributes: {}, createdAt: ago(60 * 24 * 8), updatedAt: ago(60 * 24 * 8),
  },
  {
    id: 'p4', title: 'Casa ejemplo rentada (ficticia)',
    operation: 'RENT', propertyType: 'Casa', price: 15000, currency: 'MXN',
    bedrooms: 4, bathrooms: 3, areaM2: 210, city: 'León',
    status: 'RENTED', contactId: 'c3', attributes: {}, createdAt: ago(60 * 24 * 30), updatedAt: ago(60 * 24 * 30),
  },
];

export const MOCK_MACROS: MacroDTO[] = [
  { id: 'm1', name: 'Saludo inicial', shortcut: '/hola', body: '¡Hola! Gracias por escribirnos a Inmobiliaria Segoviano. Soy Alex, del equipo comercial. ¿Buscas comprar, vender o alquilar una propiedad?' },
  { id: 'm2', name: 'Confirmar recepción', shortcut: '/recibido', body: 'He recibido tu mensaje y estoy revisando el caso. Te respondo en los próximos minutos.' },
  { id: 'm3', name: 'Solicitar datos', shortcut: '/datos', body: 'Para poder ayudarte, ¿podrías indicarme tu número de pedido y el correo asociado a la cuenta?' },
  { id: 'm4', name: 'Escalar a soporte', shortcut: '/escalar', body: 'Voy a escalar tu caso a nuestro equipo de soporte. Recibirás una actualización en menos de 2 horas.' },
  { id: 'm5', name: 'Despedida', shortcut: '/adios', body: 'Me alegra haberte ayudado. Si necesitas algo más, estamos aquí. ¡Hasta pronto!' },
];

export const MOCK_NOTES: NoteDTO[] = [
  { id: 'n1', contactId: 'c1', body: 'Cliente desde 2023. Siempre paga por transferencia, revisar conciliación bancaria.', authorId: 'u1', createdAt: ago(60 * 24 * 12) },
  { id: 'n2', contactId: 'c1', body: 'Prefiere que le escribamos por email, aunque inició el chat por web.', authorId: 'u2', createdAt: ago(60 * 24 * 4) },
  { id: 'n3', contactId: 'c4', body: 'Cuenta Enterprise con SLA de 1 hora. Avisar al equipo de guardia si hay incidentes.', authorId: 'u3', createdAt: ago(60 * 24 * 20) },
  { id: 'n4', contactId: 'c2', body: 'Interesado en ampliar a 5 agentes en el próximo trimestre.', authorId: 'u1', createdAt: ago(60 * 24 * 8) },
];

export const MOCK_TEAMS: TeamDTO[] = [
  { id: 't1', name: 'Atención al cliente', description: 'Soporte general y facturación', createdAt: ago(60 * 24 * 90), memberCount: 2, conversationCount: 4 },
  { id: 't2', name: 'Soporte técnico', description: 'Incidentes y stack técnico', createdAt: ago(60 * 24 * 60), memberCount: 2, conversationCount: 3 },
  { id: 't3', name: 'Ventas', description: 'Consultas de planes y renovaciones', createdAt: ago(60 * 24 * 30), memberCount: 1, conversationCount: 2 },
];

export const MOCK_AUTOMATIONS: AutomationDTO[] = [
  { id: 'a1', name: 'Etiquetar urgentes', enabled: true, trigger: 'MESSAGE_INBOUND', conditions: { bodyContains: 'urgente' }, actions: [{ type: 'ADD_LABEL', value: 'urgente' }] },
  { id: 'a2', name: 'Asignar a soporte', enabled: true, trigger: 'CONVERSATION_CREATED', conditions: { channel: 'WEB' }, actions: [{ type: 'ASSIGN_TEAM', value: 't2' }] },
  { id: 'a3', name: 'Notificar al equipo', enabled: false, trigger: 'STATUS_CHANGED', conditions: {}, actions: [{ type: 'NOTIFY', value: 'Cambio de estado' }] },
];

export const MOCK_REPORT: ReportOverviewDTO = {
  total: 1284,
  totalConversations: 1284,
  resolvedByAi: 940,
  transferredToHuman: 82,
  pendingConversations: 29,
  intentDistribution: { SALES: 512, SUPPORT: 388, COMPLAINT: 96, HUMAN_REQUEST: 64, OTHER: 84, unclassified: 140 },
  contactCount: 512,
  open: 37,
  pending: 12,
  resolved: 1189,
  newLeads: 18,
  messagesReceived: 2310,
  avgFirstResponseMins: 3.4,
  avgResolutionMins: 42,
  activity: [],
  csat: 4.8,
  csatCount: 326,
  byChannel: [
    { channel: 'WEB', count: 412, resolved: 389 },
    { channel: 'WHATSAPP', count: 306, resolved: 287 },
    { channel: 'EMAIL', count: 214, resolved: 198 },
    { channel: 'TELEGRAM', count: 148, resolved: 140 },
    { channel: 'INSTAGRAM', count: 96, resolved: 91 },
    { channel: 'VOICE', count: 68, resolved: 60 },
    { channel: 'MESSENGER', count: 24, resolved: 20 },
    { channel: 'API', count: 16, resolved: 16 },
  ],
  byAgent: [
    { agentId: 'u1', name: 'Alex Rivera', resolved: 421, avgResponseMins: 2.8 },
    { agentId: 'u2', name: 'Nadia López', resolved: 388, avgResponseMins: 3.6 },
    { agentId: 'u3', name: 'Carlos Vidal', resolved: 302, avgResponseMins: 4.1 },
  ],
};

export const MOCK_ARTICLES: HelpArticle[] = [
  {
    id: 'h1', title: 'Primeros pasos con Inmobiliaria Segoviano', category: 'Inicio', readMins: 4,
    summary: 'Configura tu perfil, invita a tu equipo y empieza a responder desde la bandeja única.',
    body: [
      'Inmobiliaria Segoviano reúne en una sola bandeja a compradores, vendedores e inquilinos. No hay bandejas separadas por canal: el canal es simplemente un atributo de cada conversación.',
      '1. Entra en Configuración > Equipos e invita a los agentes que responderán.',
      '2. Activa el canal web desde Configuración > Integraciones y copia el widget ID.',
      '3. Abre /inbox, elige una conversación y empieza a responder. Puedes resolver, posponer, asignar y etiquetar desde la cabecera.',
    ],
  },
  {
    id: 'h2', title: 'Conectar WhatsApp Cloud API', category: 'Integraciones', readMins: 6,
    summary: 'Pasos para obtener el WABA ID, el número de teléfono y el token de acceso.',
    body: [
      'En Configuración > Integraciones abre la tarjeta de WhatsApp Cloud API y rellena los campos WHATSAPP_WABA_ID, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_ACCESS_TOKEN y WHATSAPP_VERIFY_TOKEN.',
      'El verify token debe coincidir con el configurado en el webhook de Meta. Pulsa "Probar conexión" para validar los credenciales antes de activar el canal.',
      'Los secretos se almacenan cifrados y nunca se devuelven en claro: la API responde con una máscara del tipo ••••••••abcd.',
    ],
  },
  {
    id: 'h3', title: 'Configurar correo IMAP y SMTP', category: 'Integraciones', readMins: 5,
    summary: 'Conecta una cuenta de correo para convertir los hilos en conversaciones.',
    body: [
      'Introduce el servidor IMAP (por ejemplo imap.gmail.com, puerto 993, TLS activo) y el servidor SMTP (smtp.gmail.com, puerto 587).',
      'En Gmail y Outlook necesitas una contraseña de aplicación. Nunca uses la contraseña habitual de la cuenta.',
      'EMAIL_FROM define la dirección que verán los contactos al recibir tu respuesta.',
    ],
  },
  {
    id: 'h4', title: 'Filtros y atajo de la bandeja', category: 'Bandeja', readMins: 3,
    summary: 'Sin atender, Mías y Todas: cómo encontrar rápidamente cada conversación.',
    body: [
      'La vista Sin atender muestra las conversaciones abiertas sin agente asignado. Mías muestra las que tienes asignadas y que no están resueltas.',
      'Puedes combinar los filtros con la búsqueda por nombre, correo o contenido, y con el filtro por canal.',
      'Las conversaciones resueltas siguen accesibles desde Todas y desde el perfil del contacto.',
    ],
  },
  {
    id: 'h5', title: 'Macros y respuestas rápidas', category: 'Productividad', readMins: 3,
    summary: 'Ahorra tiempo con respuestas reutilizables en el editor.',
    body: [
      'Pulsa el icono de rayo en el editor para abrir tus macros. Escribe / para filtrar por nombre o atajo.',
      'El texto se inserta en el editor y puedes editarlo antes de enviarlo.',
      'Las macros se guardan por organización y están disponibles para todo el equipo.',
    ],
  },
  {
    id: 'h6', title: 'Horarios, equipos y reglas de asignación', category: 'Equipos', readMins: 5,
    summary: 'Define horarios de atención y cómo se reparten las conversaciones.',
    body: [
      'Cada equipo tiene un horario, una zona horaria y una regla de reparto: round robin, por carga o por canal.',
      'Las reglas simples se aplican a las conversaciones nuevas. Puedes cambiar la asignación manualmente desde la cabecera del hilo.',
      'Desactiva un equipo para pausar sus reglas sin perder la configuración.',
    ],
  },
  {
    id: 'h7', title: 'Entender los informes', category: 'Informes', readMins: 4,
    summary: 'Volumen por canal, tiempos de respuesta y satisfacción del cliente.',
    body: [
      'Volumen por canal muestra cuántas conversaciones entraron y cuántas se resolvieron en el periodo seleccionado.',
      'La primera respuesta mide el tiempo hasta la primera respuesta de un agente; la resolución mide el ciclo completo.',
      'El CSAT se calcula sobre las valoraciones enviadas por los contactos después de resolver la conversación.',
    ],
  },
  {
    id: 'h8', title: 'Despliegue en Vercel', category: 'Técnico', readMins: 6,
    summary: 'El frontend es un Next.js estándar, sin servidor propio.',
    body: [
      'El frontend de Inmobiliaria Segoviano es un proyecto Next.js estándar con App Router. No necesita custom server y se despliega directamente en Vercel.',
      'Configura NEXT_PUBLIC_API_URL y NEXT_PUBLIC_SOCKET_URL apuntando a tu instancia de la API.',
      'Si la API no responde, la interfaz entra en modo demo con datos locales para poder revisar el diseño y los flujos.',
    ],
  },
];

export const MOCK_CONVERSATIONS_PAGE = { items: MOCK_CONVERSATIONS, total: MOCK_CONVERSATIONS.length };
export const MOCK_CONTACTS_PAGE = { items: MOCK_CONTACTS, total: MOCK_CONTACTS.length };
