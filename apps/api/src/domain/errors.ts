/** Error de dominio con código HTTP asociado. */
export class DomainError extends Error {
  constructor(
    message: string,
    public readonly statusCode = 400,
    public readonly code = 'DOMAIN_ERROR',
  ) {
    super(message);
    this.name = 'DomainError';
  }
}

export class NotFoundError extends DomainError {
  constructor(entity: string, id?: string) {
    super(id ? `${entity} no encontrado: ${id}` : `${entity} no encontrado`, 404, 'NOT_FOUND');
  }
}

export class UnauthorizedError extends DomainError {
  constructor(message = 'No autenticado') {
    super(message, 401, 'UNAUTHORIZED');
  }
}

export class ForbiddenError extends DomainError {
  constructor(message = 'No tienes permisos para esta operación') {
    super(message, 403, 'FORBIDDEN');
  }
}

export class ValidationError extends DomainError {
  constructor(message: string) {
    super(message, 400, 'VALIDATION_ERROR');
  }
}

export class ConfigurationError extends DomainError {
  constructor(channel: string) {
    super(`Canal ${channel} sin configurar: revisa las credenciales en /config/integraciones o en .env`, 503, 'CHANNEL_NOT_CONFIGURED');
  }
}
