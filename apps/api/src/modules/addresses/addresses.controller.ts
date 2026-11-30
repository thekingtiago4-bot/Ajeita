import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { type AddressDto, addressInputSchema, addressUpdateSchema } from '@ajeita/shared';
import { z } from 'zod';
import { ZodPipe } from '../../common/zod-validation.pipe.js';
import { type AuthUser, CurrentUser } from '../auth/decorators.js';
import { AddressesService } from './addresses.service.js';

@Controller('me/addresses')
export class AddressesController {
  constructor(private readonly addresses: AddressesService) {}

  @Get()
  list(@CurrentUser() user: AuthUser): Promise<AddressDto[]> {
    return this.addresses.list(user.id);
  }

  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(addressInputSchema)) body: z.output<typeof addressInputSchema>,
  ): Promise<AddressDto> {
    return this.addresses.create(user.id, body);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(addressUpdateSchema)) body: z.output<typeof addressUpdateSchema>,
  ): Promise<AddressDto> {
    return this.addresses.update(user.id, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<void> {
    await this.addresses.remove(user.id, id);
  }
}
