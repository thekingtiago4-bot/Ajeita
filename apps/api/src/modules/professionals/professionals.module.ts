import { Module } from '@nestjs/common';
import { AdminProfessionalsController } from './admin-professionals.controller.js';
import { ProfessionalsController } from './professionals.controller.js';
import { ProfessionalsService } from './professionals.service.js';

@Module({
  controllers: [ProfessionalsController, AdminProfessionalsController],
  providers: [ProfessionalsService],
})
export class ProfessionalsModule {}
