import { Module } from '@nestjs/common';
import { OrdersModule } from '../orders/orders.module.js';
import { DispatchController } from './dispatch.controller.js';
import { DispatchService } from './dispatch.service.js';
import { UrgentJobService } from './urgent-job.service.js';

@Module({
  imports: [OrdersModule],
  controllers: [DispatchController],
  providers: [DispatchService, UrgentJobService],
})
export class DispatchModule {}
