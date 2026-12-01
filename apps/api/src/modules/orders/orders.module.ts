import { Module } from '@nestjs/common';
import { BookingsService } from './bookings.service.js';
import { OrdersController } from './orders.controller.js';
import { RequestsService } from './requests.service.js';

@Module({ controllers: [OrdersController], providers: [RequestsService, BookingsService] })
export class OrdersModule {}
