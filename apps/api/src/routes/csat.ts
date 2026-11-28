import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../db';
import { NotFoundError } from '../domain/errors';
import { enqueueWebhookEvent } from '../jobs/outbox';
import { toConversationDTO } from '../utils/dto';
import { conversationInclude } from '../utils/includes';

const schema = z.object({
  conversationId: z.string().min(1),
  rating: z.number().int().min(1).max(5),
  comment: z.string().max(2000).optional(),
});

export async function csatRoutes(app: FastifyInstance): Promise<void> {
  app.post('/csat', async (request, reply) => {
    const body = schema.parse(request.body);
    const conversation = await prisma.conversation.findUnique({
      where: { id: body.conversationId },
      include: conversationInclude,
    });
    if (!conversation) throw new NotFoundError('Conversación', body.conversationId);
    const survey = await prisma.csatSurvey.create({
      data: {
        conversationId: conversation.id,
        contactId: conversation.contactId,
        rating: body.rating,
        comment: body.comment,
      },
    });
    await enqueueWebhookEvent(
      conversation.channel,
      'csat.submitted',
      { surveyId: survey.id, rating: survey.rating, conversation: toConversationDTO(conversation) },
      conversation.id,
    );
    reply.code(201);
    return {
      id: survey.id,
      conversationId: survey.conversationId,
      rating: survey.rating,
      comment: survey.comment,
      createdAt: survey.createdAt.toISOString(),
    };
  });
}
