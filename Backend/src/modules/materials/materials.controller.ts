import { create as disposition } from 'content-disposition';
import {
  StreamableFile,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ApiEndpoint } from '../../openapi/api-endpoint.decorator.js';
import {
  materialPageSchema,
  renameSchema,
  uuidSchema,
  type MaterialQuery,
  type RenameBody,
  type UploadFields,
} from '../../common/http/request.schemas.js';
import { MAX_MATERIAL_SIZE_BYTES } from '../../infrastructure/files/material-file.validator.js';
import type { UploadedMaterialFile } from '../../infrastructure/files/material-file.validator.js';
import { MaterialsService } from './materials.service.js';
import { MaterialUploadFieldsPipe } from './material-upload-fields.pipe.js';

@ApiTags('Materials')
@ApiBearerAuth('bearerAuth')
@Controller()
export class MaterialsController {
  constructor(private readonly materials: MaterialsService) {}

  @Get('workspaces/:workspaceId/materials')
  @ApiEndpoint({
    id: 'listMaterials',
    summary: 'List materials in an owned workspace',
    params: ['workspaceId'],
    query: materialPageSchema,
    response: 'MaterialPage',
    errors: [404],
  })
  list(
    @CurrentUser('id') userId: string,
    @Param('workspaceId', { schema: uuidSchema }) id: string,
    @Query({ schema: materialPageSchema }) query: MaterialQuery,
  ) {
    return this.materials.list(userId, id, query);
  }

  @Post('workspaces/:workspaceId/materials')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: MAX_MATERIAL_SIZE_BYTES + 1,
        files: 1,
        fields: 1,
        fieldSize: 1024,
      },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    required: true,
    schema: {
      type: 'object',
      required: ['file'],
      additionalProperties: false,
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description:
            'PDF, DOCX, DOC, PPTX, PPT, TXT, MD or CSV, 1 byte–10 MiB. MIME, extension and signatures are checked.',
        },
        displayName: {
          type: 'string',
          minLength: 1,
          maxLength: 255,
          example: 'Lecture 1',
        },
      },
    },
  })
  @ApiEndpoint({
    id: 'uploadMaterial',
    summary:
      'Upload PDF, DOCX, DOC, PPTX, PPT, TXT, MD or CSV and enqueue extraction',
    description:
      'Stores the original file privately and queues extraction. The worker decodes UTF-8 TXT, MD and CSV directly. PDF and Office extraction requires TIKA_URL.',
    params: ['workspaceId'],
    status: 201,
    response: 'MaterialDetails',
    errors: [404, 413, 415, 503],
  })
  upload(
    @CurrentUser('id') userId: string,
    @Param('workspaceId', { schema: uuidSchema }) id: string,
    @UploadedFile() file: UploadedMaterialFile,
    @Body(MaterialUploadFieldsPipe) body: UploadFields,
  ) {
    return this.materials.upload(userId, id, { ...body, file });
  }

  @Get('materials/:materialId')
  @ApiEndpoint({
    id: 'getMaterial',
    summary: 'Read material metadata and processing jobs',
    params: ['materialId'],
    response: 'MaterialDetails',
    errors: [404],
  })
  get(
    @CurrentUser('id') userId: string,
    @Param('materialId', { schema: uuidSchema }) id: string,
  ) {
    return this.materials.get(userId, id);
  }

  @Patch('materials/:materialId')
  @ApiEndpoint({
    id: 'renameMaterial',
    summary: 'Rename a material',
    params: ['materialId'],
    body: renameSchema,
    example: { displayName: 'Lecture notes' },
    response: 'Material',
    errors: [404],
  })
  rename(
    @CurrentUser('id') userId: string,
    @Param('materialId', { schema: uuidSchema }) id: string,
    @Body({ schema: renameSchema }) body: RenameBody,
  ) {
    return this.materials.rename(userId, id, body);
  }

  @Delete('materials/:materialId')
  @HttpCode(204)
  @ApiEndpoint({
    id: 'deleteMaterial',
    summary: 'Delete a material without assessment history',
    params: ['materialId'],
    status: 204,
    errors: [404, 409],
  })
  delete(
    @CurrentUser('id') userId: string,
    @Param('materialId', { schema: uuidSchema }) id: string,
  ) {
    return this.materials.delete(userId, id);
  }

  @Get('materials/:materialId/download')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  @ApiResponse({
    status: 200,
    description: 'Original file attachment',
    content: {
      'application/octet-stream': {
        schema: { type: 'string', format: 'binary' },
      },
    },
  })
  @ApiEndpoint({
    id: 'downloadMaterial',
    summary: 'Download original material',
    description:
      'Returns the original bytes with their stored MIME type and original filename, regardless of extraction status.',
    params: ['materialId'],
    errors: [404, 503],
  })
  async download(
    @CurrentUser('id') userId: string,
    @Param('materialId', { schema: uuidSchema }) id: string,
  ) {
    const file = await this.materials.readFile(userId, id, false);
    return new StreamableFile(file.data, {
      type: file.mimeType,
      disposition: disposition(file.originalFilename),
      length: file.data.length,
    });
  }

  @Get('materials/:materialId/preview')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  @ApiResponse({
    status: 200,
    description: 'PDF or UTF-8 preview',
    content: {
      'application/pdf': { schema: { type: 'string', format: 'binary' } },
      'text/plain': { schema: { type: 'string' } },
    },
  })
  @ApiEndpoint({
    id: 'previewMaterial',
    summary: 'Preview material',
    description:
      'Returns PDF for PDF and Office documents or plain UTF-8 text for TXT, MD and CSV. If Office conversion is unavailable, use the extracted text endpoint when ready.',
    params: ['materialId'],
    errors: [404, 503],
  })
  async preview(
    @CurrentUser('id') userId: string,
    @Param('materialId', { schema: uuidSchema }) id: string,
  ) {
    const file = await this.materials.readFile(userId, id, true);
    return new StreamableFile(file.data, {
      type: file.mimeType.startsWith('text/')
        ? 'text/plain; charset=utf-8'
        : file.mimeType,
      disposition: 'inline',
      length: file.data.length,
    });
  }
  @Get('materials/:materialId/text')
  @Header('Content-Type', 'text/plain; charset=utf-8')
  @ApiResponse({
    status: 200,
    description: 'Extracted UTF-8 text.',
    content: {
      'text/plain': {
        schema: {
          type: 'string',
          example: 'A database transaction is atomic.',
        },
      },
    },
  })
  @ApiEndpoint({
    id: 'getMaterialText',
    summary: 'Read extracted text',
    params: ['materialId'],
    description:
      'Returns text only when extraction output is available in private storage.',
    errors: [404, 503],
  })
  text(
    @CurrentUser('id') userId: string,
    @Param('materialId', { schema: uuidSchema }) id: string,
  ) {
    return this.materials.readExtractedText(userId, id);
  }

  @Post('materials/:materialId/extraction/retry')
  @ApiEndpoint({
    id: 'retryExtraction',
    summary: 'Queue a new extraction attempt',
    description:
      'Only uploaded or failed materials can be retried. An existing queued/running extraction conflicts.',
    params: ['materialId'],
    status: 201,
    response: 'ProcessingJob',
    errors: [404, 409],
  })
  retry(
    @CurrentUser('id') userId: string,
    @Param('materialId', { schema: uuidSchema }) id: string,
  ) {
    return this.materials.retryExtraction(userId, id);
  }
}
