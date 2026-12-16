import type { FastifyInstance, FastifyPluginAsync } from 'fastify';
import { healthRoutes } from './health';
import { authRoutes } from './auth';
import { conversationRoutes } from './conversations';
import { contactRoutes } from './contacts';
import { integrationRoutes } from './integrations';
import { catalogRoutes } from './catalogs';
import { reportRoutes } from './reports';
import { csatRoutes } from './csat';
import { webhookRoutes } from './webhooks';
import { publicRoutes } from './public';
import { aiRoutes } from './ai';
import { helpRoutes } from './help';
import { n8nRoutes } from './n8n';
import { propertyRoutes } from './properties';
import { assistantConfigRoutes } from './assistant-config';
import { apiKeyRoutes } from './api-keys';
import { agentRoutes } from './agent';
import { agentApiRoutes } from './agent-api';

/**
 * Todas las rutas bajo /api/v1, según CONTRATO.md.
 * Cada módulo se registra en su propio contexto encapsulado para que sus
 * hooks de autenticación/RBAC no afecten a los endpoints públicos.
 */
export async function registerRoutes(app: FastifyInstance): Promise<void> {
  const modules: FastifyPluginAsync[] = [
    healthRoutes,
    authRoutes,
    conversationRoutes,
    contactRoutes,
    integrationRoutes,
    catalogRoutes,
    reportRoutes,
    csatRoutes,
    webhookRoutes,
    publicRoutes,
    aiRoutes,
    helpRoutes,
    n8nRoutes,
    propertyRoutes,
    assistantConfigRoutes,
    apiKeyRoutes,
    agentRoutes,
  ];
  await app.register(
    async (api) => {
      for (const module of modules) {
        await api.register(module);
      }
    },
    { prefix: '/api/v1' },
  );

  // API para agente externo: rutas bajo /api/agent/* (fuera de /api/v1), con su
  // propio contexto encapsulado y autenticación por AGENT_API_KEY (no JWT).
  await app.register(agentApiRoutes, { prefix: '/api/agent' });
}
