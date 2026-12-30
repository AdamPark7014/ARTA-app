import { Module } from '@nestjs/common';
import { AdministracionController } from './administracion.controller';
import { FinanzasController } from './finanzas.controller';

@Module({ controllers: [FinanzasController, AdministracionController] })
export class FinanzasModule {}
