import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { FileHandoffStore, HANDOFF_MAX_BYTES, handoffFileName, looksLikePdf } from './file-handoff.store';

type AuthUser = { id: string };

/**
 * Descarga de PDF hechos en el navegador, para la vista web de las apps.
 * Ver `file-handoff.store.ts` (por qué existe) y `apps/web/lib/pdf-kit.ts` (quién lo usa).
 */
@Controller('files/handoff')
@UseGuards(JwtAuthGuard)
export class FileHandoffController {
  constructor(private store: FileHandoffStore) {}

  @Post()
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: HANDOFF_MAX_BYTES, files: 1 } }))
  create(
    @Req() req: { user: AuthUser },
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() body: { fileName?: string },
  ) {
    if (!file?.buffer?.length) throw new BadRequestException('No llegó el archivo.');
    if (!looksLikePdf(file.buffer)) throw new BadRequestException('Solo se pueden bajar PDF por aquí.');
    const fileName = handoffFileName(body?.fileName || file.originalname);
    const saved = this.store.put({ userId: req.user.id, fileName, mimeType: 'application/pdf', bytes: file.buffer });
    // El nombre va al final de la ruta: Android decide que es archivo por la extensión
    // y lo usa para nombrarlo; iPhone toma el de `Content-Disposition`.
    return { url: `/api/files/handoff/${saved.token}/${encodeURIComponent(fileName)}`, fileName };
  }

  @Get(':token/:name')
  read(@Req() req: { user: AuthUser }, @Res() res: Response, @Param('token') token: string) {
    const file = this.store.get(token, req.user.id);
    if (!file) throw new NotFoundException('Este archivo ya venció. Vuelve a tocar «Descargar PDF».');
    const ascii = file.fileName.normalize('NFD').replace(/[^\x20-\x7e]/g, '').replace(/"/g, '') || 'documento.pdf';
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
    );
    res.setHeader('Content-Length', String(file.bytes.length));
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(file.bytes);
  }
}
