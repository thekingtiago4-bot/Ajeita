import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { type ApiErrorBody } from '@ajeita/shared';
import { type Response } from 'express';

const defaultCodes: Record<number, string> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  413: 'UPLOAD_TOO_LARGE',
  415: 'UPLOAD_INVALID_TYPE',
  422: 'UNPROCESSABLE',
  429: 'RATE_LIMITED',
};

const defaultMessages: Record<number, string> = {
  401: 'Faça login para continuar.',
  403: 'Você não tem permissão para esta ação.',
  404: 'Não encontramos o que você procurou.',
  413: 'Arquivo muito grande (máximo 8 MB).',
  429: 'Muitas tentativas. Aguarde um pouco e tente de novo.',
};

/** Normalizes every error to `{ error: { code, message, details? } }`. */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('HttpExceptionFilter');

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let body: ApiErrorBody = {
      error: { code: 'INTERNAL', message: 'Algo deu errado do nosso lado. Tente novamente.' },
    };

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const raw = exception.getResponse();
      const obj = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
      const code = typeof obj.code === 'string' ? obj.code : (defaultCodes[status] ?? 'ERROR');
      const message =
        typeof obj.code === 'string' && typeof obj.message === 'string'
          ? obj.message
          : (defaultMessages[status] ?? exception.message);
      body = {
        error: { code, message, ...(obj.details !== undefined ? { details: obj.details } : {}) },
      };
    } else {
      // Never log raw messages/stacks of unknown errors: Prisma errors embed query arguments (PII).
      const e = exception as { name?: unknown; code?: unknown; meta?: { target?: unknown } } | null;
      this.logger.error(
        `Unhandled ${typeof e?.name === 'string' ? e.name : 'error'}` +
          (typeof e?.code === 'string' ? ` code=${e.code}` : '') +
          (e?.meta?.target !== undefined ? ` target=${JSON.stringify(e.meta.target)}` : ''),
      );
    }

    res.status(status).json(body);
  }
}
