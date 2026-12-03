import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

/** Global authentication runs before these controller-level limits. */
@Injectable()
export class AiSettingsThrottleGuard extends ThrottlerGuard {
  protected override async getTracker(
    request: Record<string, unknown>,
  ): Promise<string> {
    const user = request.user as { id?: string } | undefined;
    if (!user?.id) throw new UnauthorizedException();
    return `ai-settings:${user.id}`;
  }
}
