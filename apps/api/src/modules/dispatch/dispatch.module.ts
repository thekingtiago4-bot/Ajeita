import { Module } from '@nestjs/common';
import { OrdersModule } from '../orders/orders.module.js';
import { DispatchController } from './dispatch.controller.js';
import { DispatchService } from './dispatch.service.js';

@Module({
  imports: [OrdersModule],
  controllers: [DispatchController],
  providers: [DispatchService],
})
export class DispatchModule {}
