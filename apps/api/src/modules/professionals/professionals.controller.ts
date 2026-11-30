import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import {
  availabilitySchema,
  KYC_DOCUMENT_KINDS,
  type KycDocumentKind,
  proProfileUpdateSchema,
  servicePackageSchema,
} from '@ajeita/shared';
import { z } from 'zod';
import { AppError } from '../../common/app-error.js';
import { ZodPipe } from '../../common/zod-validation.pipe.js';
import { type AuthUser, CurrentUser } from '../auth/decorators.js';
import { MAX_UPLOAD_BYTES, ProfessionalsService } from './professionals.service.js';

const kindParam = z
  .string()
  .transform((v) => v.toUpperCase().replace(/-/g, '_'))
  .refine(
    (v): v is KycDocumentKind => (KYC_DOCUMENT_KINDS as readonly string[]).includes(v),
    'Tipo de documento inválido.',
  );

/** Professional self-service. Ownership is implicit: every query is scoped to the caller's profile. */
@Controller('pro')
export class ProfessionalsController {
  constructor(private readonly pros: ProfessionalsService) {}

  @Get('profile')
  get(@CurrentUser() user: AuthUser) {
    return this.pros.getMine(user.id);
  }

  @Post('profile')
  @HttpCode(200)
  start(@CurrentUser() user: AuthUser) {
    return this.pros.start(user.id);
  }

  @Patch('profile')
  update(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(proProfileUpdateSchema)) body: z.output<typeof proProfileUpdateSchema>,
  ) {
    return this.pros.update(user.id, body);
  }

  @Post('profile/submit')
  @HttpCode(200)
  submit(@CurrentUser() user: AuthUser) {
    return this.pros.submit(user.id);
  }

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('documents/:kind')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } }))
  upload(
    @CurrentUser() user: AuthUser,
    @Param('kind', new ZodPipe(kindParam)) kind: KycDocumentKind,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    if (!file)
      throw new AppError(
        'UPLOAD_MISSING',
        'Envie o arquivo no campo "file".',
        HttpStatus.BAD_REQUEST,
      );
    return this.pros.uploadDocument(user.id, kind, file.buffer);
  }

  @Get('availability')
  availability(@CurrentUser() user: AuthUser) {
    return this.pros.getAvailability(user.id);
  }

  @Put('availability')
  setAvailability(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(availabilitySchema)) body: z.output<typeof availabilitySchema>,
  ) {
    return this.pros.setAvailability(user.id, body);
  }

  @Get('packages')
  packages(@CurrentUser() user: AuthUser) {
    return this.pros.listPackages(user.id);
  }

  @Post('packages')
  createPackage(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(servicePackageSchema)) body: z.output<typeof servicePackageSchema>,
  ) {
    return this.pros.createPackage(user.id, body);
  }

  @Patch('packages/:id')
  updatePackage(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(servicePackageSchema.partial()))
    body: Partial<z.output<typeof servicePackageSchema>>,
  ) {
    return this.pros.updatePackage(user.id, id, body);
  }

  @Delete('packages/:id')
  @HttpCode(204)
  async deletePackage(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<void> {
    await this.pros.deletePackage(user.id, id);
  }
}
