import { InjectQueue } from '@nestjs/bull';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue } from 'bull';
import { verifyGithubSignature } from '../../common/utils/verify-signature';
import { GithubEventTypeSchema } from '../subscription/dto/create-subscription.schema';
import { SubscriptionService } from '../subscription/subscription.service';
import { githubPayloadSchema } from './dto/github-payload-schema';
import { DiscordNotificationPayload } from './types/discord-notification';
import { GithubRequest } from './types/github-request.type';

export const DISCORD_QUEUE = 'discord_notifications';

@Injectable()
export class WebhooksService {
  constructor(
    private configService: ConfigService,
    private subscriptionService: SubscriptionService,
    @InjectQueue(DISCORD_QUEUE) private discordQueue: Queue,
  ) {}

  async handleGithubWebhooks(req: GithubRequest) {
    const valid = verifyGithubSignature({
      rawBody: req.rawBody ?? '',
      signature: req.headers['x-hub-signature-256'] as string | undefined,
      secret: this.configService.getOrThrow('GITHUB_WEBHOOK_SECRET'),
    });

    if (!valid) throw new UnauthorizedException('Invalid signature');

    const eventType = req.headers['x-github-event'] as string | undefined;
    if (!eventType) return;

    const parsedEventType = GithubEventTypeSchema.safeParse(eventType);
    if (!parsedEventType.success) return;

    const parsed = githubPayloadSchema.safeParse(req.body);
    if (!parsed.success) return;

    if (
      parsedEventType.data === 'release' &&
      parsed.data.action !== 'published'
    )
      return;

    const { name, owner } = parsed.data.repository;
    const deliveryId = req.headers['x-github-delivery'] as string | undefined;

    const isChangelogPush =
      parsedEventType.data === 'push' &&
      parsed.data.commits?.some((commit) =>
        [...commit.added, ...commit.modified].some(
          (file) =>
            file.startsWith('src/content/changelog/') && file.endsWith('.mdx'),
        ),
      );

    const effectiveEvent = isChangelogPush
      ? ('changelog' as const)
      : parsedEventType.data;

    const subscriptions = await this.subscriptionService.findMatching({
      owner: owner.login,
      repo: name,
      event: effectiveEvent,
    });

    for (const subscription of subscriptions) {
      const message: DiscordNotificationPayload = {
        discordWebhookUrl: subscription.discordWebhookUrl,
        owner: owner.login,
        repo: name,
        event: effectiveEvent,
        payload: req.body,
        deliveryId,
      };

      await this.discordQueue.add(message, {
        jobId: deliveryId,
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: true,
        removeOnFail: false,
      });
    }
  }
}
