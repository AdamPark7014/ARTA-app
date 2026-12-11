import { Module } from '@nestjs/common';
import { CierreController } from './cierre.controller';

/** Cierre del evento y concentrado anual (minuta 09-12-2026, borrador). */
@Module({ controllers: [CierreController] })
export class CierreModule {}
