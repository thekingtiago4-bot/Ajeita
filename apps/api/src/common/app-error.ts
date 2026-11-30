import { HttpException, HttpStatus } from '@nestjs/common';

/** Domain error with a stable machine-readable code (see CLAUDE.md §6). */
export class AppError extends HttpException {
  constructor(
    readonly code: string,
    message: string,
    status: HttpStatus = HttpStatus.BAD_REQUEST,
    readonly details?: unknown,
  ) {
    super({ code, message, details }, status);
  }
}
