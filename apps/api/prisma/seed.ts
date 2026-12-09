import { PrismaClient, type Prisma } from '@prisma/client';
import argon2 from 'argon2';

const prisma = new PrismaClient();

const daysAgo = (days: number, hours = 0): Date =>
  new Date(Date.now() - days * 86_400_000 - hours * 3_600_000);

async function main(): Promise<void> {
  const passwordHash = await argon2.hash('nexo1234', { type: argon2.argon2id });

  const admin = await prisma.user.upsert({
    where: { email: 'admin@nexo.local' },
    create: {
      email: 'admin@nexo.local',
      passwordHash,
      name: 'Ana Administradora',
      role: 'ADMIN',
      active: true,
    },
    update: { passwordHash, name: 'Ana Administradora', role: 'ADMIN', active: true },
  });
  const supervisor = await prisma.user.upsert({
    where: { email: 'supervisor@nexo.local' },
    create: { email: 'supervisor@nexo.local', passwordHash, name: 'Sofía Supervisora', role: 'SUPERVISOR' },
    update: { passwordHash, name: 'Sofía Supervisora', role: 'SUPERVISOR' },
  });
  const agent = await prisma.user.upsert({
    where: { email: 'agente@nexo.local' },
    create: { email: 'agente@nexo.local', passwordHash, name: 'Marcos Agente', role: 'AGENT' },
    update: { passwordHash, name: 'Marcos Agente', role: 'AGENT' },
  });

  const soporte = await prisma.team.upsert({
    where: { name: 'Soporte' },
    create: { name: 'Soporte', description: 'Atención al cliente y soporte técnico' },
    update: { description: 'Atención al cliente y soporte técnico' },
  });
  const ventas = await prisma.team.upsert({
    where: { name: 'Ventas' },
    create: { name: 'Ventas', description: 'Consultas comerciales y renovaciones' },
    update: { description: 'Consultas comerciales y renovaciones' },
  });
  await prisma.user.updateMany({ where: { id: { in: [supervisor.id, agent.id] } }, data: { teamId: soporte.id } });

  const labelData = [
    { name: 'urgente', color: '#9E5060', description: 'Requiere atención inmediata' },
    { name: 'facturación', color: '#A08048', description: 'Consultas de facturas y pagos' },
    { name: 'soporte-técnico', color: '#5A789E', description: 'Incidencias técnicas' },
    { name: 'vip', color: '#AB606E', description: 'Cliente prioritario' },
  ];
  const labels: Record<string, string> = {};
  for (const item of labelData) {
    const label = await prisma.label.upsert({ where: { name: item.name }, create: item, update: item });
    labels[item.name] = label.id;
  }

  const macro = await prisma.macro.upsert({
    where: { name: 'Saludo inicial' },
    create: {
      name: 'Saludo inicial',
      shortcut: '/saludo',
      body: '¡Hola! Gracias por escribirnos a Inmobiliaria Segoviano. Soy %{agente} y te ayudaré enseguida. ¿Buscas comprar, vender o alquilar una propiedad?',
      createdById: admin.id,
    },
    update: {},
  });
  void macro;

  await prisma.automationRule.upsert({
    where: { name: 'Etiquetar urgentes' },
    create: {
      name: 'Etiquetar urgentes',
      description: 'Añade la etiqueta urgente cuando el cliente menciona "urgente".',
      trigger: 'MESSAGE_INBOUND',
      conditions: { bodyContains: 'urgente' },
      actions: [{ type: 'ADD_LABEL', value: 'urgente' }] as unknown as Prisma.InputJsonValue,
      enabled: true,
      createdById: admin.id,
    },
    update: {},
  });

  await prisma.slaPolicy.upsert({
    where: { name: 'Soporte - primera respuesta' },
    create: {
      name: 'Soporte - primera respuesta',
      teamId: soporte.id,
      firstResponseMins: 60,
      resolutionMins: 1440,
      active: true,
    },
    update: {},
  });

  const help = await prisma.helpArticle.upsert({
    where: { slug: 'como-cambiar-mi-contrasena' },
    create: {
      title: 'Cómo cambiar mi contraseña',
      slug: 'como-cambiar-mi-contrasena',
      category: 'Cuenta',
      body:
        'Para cambiar tu contraseña, entra en Ajustes > Seguridad y pulsa «Cambiar contraseña». ' +
        'Introduce tu contraseña actual y la nueva dos veces. La nueva contraseña debe tener al menos 8 caracteres, una mayúscula y un número. ' +
        'Si has olvidado la contraseña, usa el enlace «¿Has olvidado tu contraseña?» en la pantalla de acceso: recibirás un correo con un enlace válido durante 30 minutos.',
      published: true,
    },
    update: {},
  });
  void help;

  const contacts = [
    {
      externalId: 'web:lucia-garcia',
      name: 'Lucía García',
      email: 'lucia.garcia@ejemplo.es',
      phone: '+34 612 345 678',
      attributes: { city: 'Madrid', plan: 'Pro' },
    },
    {
      externalId: 'email:carlos-martinez',
      name: 'Carlos Martínez',
      email: 'carlos.martinez@ejemplo.es',
      phone: '+34 622 111 222',
      attributes: { city: 'Barcelona', plan: 'Básico' },
    },
    {
      externalId: 'whatsapp:ana-torres',
      name: 'Ana Torres',
      email: 'ana.torres@ejemplo.es',
      phone: '+34 633 222 333',
      attributes: { city: 'Valencia', plan: 'Pro' },
    },
    {
      externalId: 'telegram:javier-ruiz',
      name: 'Javier Ruiz',
      email: 'javier.ruiz@ejemplo.es',
      phone: '+34 644 333 444',
      attributes: { city: 'Sevilla', plan: 'Empresa' },
    },
    {
      externalId: 'api:empresa-delta',
      name: 'Empresa Delta',
      email: 'soporte@delta.example',
      phone: '+34 655 444 555',
      attributes: { city: 'Bilbao', plan: 'Empresa', integration: 'api' },
    },
  ];

  const createdContacts = [];
  for (const item of contacts) {
    const contact = await prisma.contact.upsert({
      where: { externalId: item.externalId },
      create: { ...item, attributes: item.attributes as Prisma.InputJsonValue },
      update: { name: item.name, email: item.email, phone: item.phone },
    });
    createdContacts.push(contact);
  }

  const scenario = [
    {
      contact: createdContacts[0],
      channel: 'WEB' as const,
      status: 'OPEN' as const,
      priority: 'HIGH' as const,
      labels: ['soporte-técnico'],
      messages: [
        { senderType: 'CONTACT' as const, body: 'Hola, no puedo iniciar sesión desde esta mañana. ¿Me podéis ayudar?', days: 0.04 },
        { senderType: 'AGENT' as const, body: '¡Hola Lucía! Claro, ¿ves algún mensaje de error al intentar entrar?', days: 0.035 },
        { senderType: 'CONTACT' as const, body: 'Sí, dice «token expirado». Ya he probado a limpiar la caché.', days: 0.03 },
      ],
    },
    {
      contact: createdContacts[1],
      channel: 'EMAIL' as const,
      status: 'PENDING' as const,
      priority: 'NORMAL' as const,
      labels: ['facturación'],
      messages: [
        { senderType: 'CONTACT' as const, body: 'Buenos días, necesito la factura de marzo. No la veo en mi área de cliente.', days: 1 },
        { senderType: 'AGENT' as const, body: 'Buenos días Carlos, estamos revisando tu cuenta. Te la enviamos en breve.', days: 0.9 },
      ],
    },
    {
      contact: createdContacts[2],
      channel: 'WHATSAPP' as const,
      status: 'OPEN' as const,
      priority: 'URGENT' as const,
      labels: ['urgente', 'vip'],
      messages: [
        { senderType: 'CONTACT' as const, body: 'Urgente: el pago de la renovación no se ha completado y necesito seguir con el servicio hoy.', days: 0.01 },
      ],
    },
    {
      contact: createdContacts[3],
      channel: 'TELEGRAM' as const,
      status: 'SNOOZED' as const,
      priority: 'LOW' as const,
      labels: [],
      snoozedUntil: daysAgo(-1),
      messages: [
        { senderType: 'CONTACT' as const, body: 'Gracias por la información. Me lo miraré mañana y os escribo.', days: 2 },
      ],
    },
    {
      contact: createdContacts[4],
      channel: 'API' as const,
      status: 'RESOLVED' as const,
      priority: 'NORMAL' as const,
      labels: ['vip'],
      messages: [
        { senderType: 'CONTACT' as const, body: 'Necesitamos ampliar el número de agentes en nuestro espacio de trabajo.', days: 4 },
        { senderType: 'AGENT' as const, body: 'Hecho: hemos activado 5 puestos adicionales. ¿Necesitáis algo más?', days: 3.9 },
        { senderType: 'CONTACT' as const, body: 'Perfecto, muchas gracias.', days: 3.8 },
      ],
    },
  ];

  for (const item of scenario) {
    const externalId = `${item.channel}:${item.contact.externalId}`;
    const existing = await prisma.conversation.findUnique({ where: { externalId } });
    if (existing) continue;
    const first = item.messages[0];
    const conversation = await prisma.conversation.create({
      data: {
        externalId,
        contactId: item.contact.id,
        channel: item.channel,
        status: item.status,
        priority: item.priority,
        assigneeId: item.status === 'RESOLVED' ? null : agent.id,
        teamId: soporte.id,
        unreadCount: item.status === 'OPEN' ? 1 : 0,
        createdAt: daysAgo(first.days),
        lastActivityAt: daysAgo(item.messages[item.messages.length - 1].days),
        firstResponseAt: item.messages.some((message) => message.senderType === 'AGENT')
          ? daysAgo(item.messages[1].days)
          : null,
        resolvedAt: item.status === 'RESOLVED' ? daysAgo(3.8) : null,
        snoozedUntil: 'snoozedUntil' in item ? item.snoozedUntil : null,
        labels: { connect: item.labels.map((name) => ({ id: labels[name] })) },
      },
    });
    for (const message of item.messages) {
      await prisma.message.create({
        data: {
          conversationId: conversation.id,
          senderType: message.senderType,
          senderId: message.senderType === 'AGENT' ? agent.id : null,
          direction: message.senderType === 'AGENT' ? 'OUTBOUND' : 'INBOUND',
          body: message.body,
          contentType: 'TEXT',
          createdAt: daysAgo(message.days),
        },
      });
    }
  }

  // Datos ficticios de prueba para notas internas y control humano.
  const humanConversation = await prisma.conversation.findUnique({
    where: { externalId: 'TELEGRAM:telegram:javier-ruiz' },
  });
  if (humanConversation && humanConversation.automationMode !== 'HUMAN') {
    await prisma.conversation.update({
      where: { id: humanConversation.id },
      data: { automationMode: 'HUMAN' },
    });
  }
  if ((await prisma.note.count()) === 0) {
    await prisma.note.create({
      data: {
        contactId: createdContacts[0].id,
        conversationId: humanConversation?.id ?? null,
        authorId: agent.id,
        body: 'Nota de ejemplo (datos ficticios): verificar el token enviado al cliente antes de continuar.',
      },
    });
  }

  // Propiedades de ejemplo (datos ficticios) para el módulo inmobiliario.
  if ((await prisma.property.count()) === 0) {
    await prisma.property.createMany({
      data: [
        {
          title: 'Casa ejemplo en venta (ficticia)',
          description: 'Ejemplo ficticio para demostrar el módulo de propiedades.',
          operation: 'SALE',
          propertyType: 'Casa',
          price: 2850000,
          currency: 'MXN',
          bedrooms: 3,
          bathrooms: 2,
          areaM2: 145,
          address: 'Calle Ejemplo 123',
          city: 'León',
          status: 'AVAILABLE',
          contactId: createdContacts[0].id,
          agentId: agent.id,
        },
        {
          title: 'Departamento ejemplo en renta (ficticio)',
          description: 'Ejemplo ficticio de renta mensual.',
          operation: 'RENT',
          propertyType: 'Departamento',
          price: 12000,
          currency: 'MXN',
          bedrooms: 2,
          bathrooms: 1,
          areaM2: 68,
          address: 'Av. Ejemplo 456',
          city: 'León',
          status: 'AVAILABLE',
          contactId: createdContacts[1].id,
          agentId: agent.id,
        },
        {
          title: 'Terreno ejemplo en venta (ficticio)',
          operation: 'SALE',
          propertyType: 'Terreno',
          price: 890000,
          currency: 'MXN',
          areaM2: 300,
          city: 'León',
          status: 'RESERVED',
          agentId: agent.id,
        },
        {
          title: 'Casa ejemplo rentada (ficticia)',
          operation: 'RENT',
          propertyType: 'Casa',
          price: 15000,
          currency: 'MXN',
          bedrooms: 4,
          bathrooms: 3,
          areaM2: 210,
          city: 'León',
          status: 'RENTED',
          contactId: createdContacts[2].id,
          agentId: agent.id,
        },
      ],
    });
  }

  await prisma.integrationConfig.upsert({
    where: { channel: 'WEB' },
    create: {
      channel: 'WEB',
      enabled: true,
      credentials: {
        title: 'Inmobiliaria Segoviano',
        subtitle: 'Estamos aquí para ayudarte',
        color: '#4f46e5',
        greeting: '¡Hola! ¿En qué podemos ayudarte?',
      } as Prisma.InputJsonValue,
      status: 'activo',
    },
    update: {},
  });

  console.log('Seed completado: admin@nexo.local / nexo1234');
  console.log(`Usuarios: ${admin.email}, ${supervisor.email}, ${agent.email}`);
  console.log(`Equipos: ${soporte.name}, ${ventas.name}; contactos: ${createdContacts.length}`);
}

main()
  .catch((error: unknown) => {
    console.error('Error en el seed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
