import {
  Controller,
  Get,
  Inject,
  ServiceUnavailableException,
  type OnModuleDestroy,
} from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Pool } from 'pg';
export const HEALTH_POOL = Symbol('HEALTH_POOL');

@Controller('health')
@ApiTags('System')
export class HealthController implements OnModuleDestroy {
  constructor(@Inject(HEALTH_POOL) private readonly pool: Pool) {}
  async onModuleDestroy() {
    await this.pool.end();
  }
  @Public()
  @Get()
  @ApiOperation({
    operationId: 'getHealth',
    summary: 'Database readiness',
    description:
      'Public readiness probe with a bounded database query. No private diagnostic details.',
    security: [],
  })
  @ApiResponse({ status: 200, description: 'Ready' })
  @ApiResponse({ status: 503, description: 'Unavailable' })
  async check() {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        this.pool.query('SELECT 1'),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error()), 3000);
        }),
      ]);
      return { status: 'ok' };
    } catch {
      throw new ServiceUnavailableException({ status: 'unavailable' });
    } finally {
      clearTimeout(timer);
    }
  }
}
