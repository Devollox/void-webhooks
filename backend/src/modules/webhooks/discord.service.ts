import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DiscordEmbed } from './types/discord-embed';

@Injectable()
export class DiscordService {
  private readonly logger = new Logger(DiscordService.name);
  private readonly username: string;

  constructor(private configService: ConfigService) {
    this.username = this.configService.get('DISCORD_USERNAME', 'Void Webhooks');
  }

  async sendEmbed(
    webhookUrl: string,
    embed: DiscordEmbed | DiscordEmbed[],
  ): Promise<boolean> {
    try {
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: this.username,
          embeds: Array.isArray(embed) ? embed : [embed],
        }),
      });

      if (res.status === 429) {
        const data = (await res.json()) as { retry_after?: number };
        const retryAfter = (data.retry_after ?? 1) * 1000;
        this.logger.warn(`Discord rate limit, retrying after ${retryAfter}ms`);
        await new Promise((resolve) => setTimeout(resolve, retryAfter));
        return this.sendEmbed(webhookUrl, embed);
      }

      return res.ok;
    } catch (err) {
      this.logger.error('Failed to send Discord embed', err);
      return false;
    }
  }

  private async fetchText(url: string): Promise<string | null> {
    try {
      const headers: Record<string, string> = {};
      const token = this.configService.get<string>('GITHUB_TOKEN');
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(url, { headers });
      return res.ok ? await res.text() : null;
    } catch {
      return null;
    }
  }

  private async urlExists(url: string): Promise<boolean> {
    try {
      const res = await fetch(url, { method: 'HEAD' });
      return res.ok;
    } catch {
      return false;
    }
  }

  private parseMdx(raw: string): {
    meta: Record<string, string>;
    body: string;
    imagePath?: string;
  } {
    const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\s*/);
    const meta: Record<string, string> = {};
    if (m) {
      for (const line of m[1].split(/\r?\n/)) {
        const i = line.indexOf(':');
        if (i > 0) {
          meta[line.slice(0, i).trim()] = line
            .slice(i + 1)
            .trim()
            .replace(/^['"]|['"]$/g, '');
        }
      }
    }

    let body = raw
      .slice(m ? m[0].length : 0)
      .replace(/^import .*$/gm, '')
      .trim();

    const img = body.match(/!\[[^\]]*\]\(([^)\s]+)\)/);
    const imagePath = img?.[1];
    if (img) body = body.replace(img[0], '').trim();

    return { meta, body, imagePath };
  }

  private async resolveImage(
    owner: string,
    repo: string,
    ref: string,
    imagePath: string,
  ): Promise<string | undefined> {
    if (/^https?:\/\//.test(imagePath)) return imagePath;

    const path = imagePath.startsWith('/') ? imagePath : `/${imagePath}`;
    const candidates = [
      `https://voidpresence.com${path}`,
      `https://raw.githubusercontent.com/${owner}/${repo}/${ref}/public${path}`,
    ];

    for (const url of candidates) {
      if (await this.urlExists(url)) return url;
    }
    return undefined;
  }

  async buildEmbed(
    event: string,
    owner: string,
    repo: string,
    payload: unknown,
  ): Promise<DiscordEmbed> {
    const repoUrl = `https://github.com/${owner}/${repo}`;
    const colors: Record<string, number> = {
      push: 0x5865f2,
      release: 0x57f287,
      pull_request: 0xfee75c,
      issues: 0xed4245,
      changelog: 0x9d4edd,
    };

    const descriptions: Record<string, string> = {
      push: `New push to **${owner}/${repo}**`,
      release: `New release in **${owner}/${repo}**`,
      pull_request: `Pull request activity in **${owner}/${repo}**`,
      issues: `Issue activity in **${owner}/${repo}**`,
    };

    const p = payload as Record<string, unknown>;

    let title: string | undefined = `[${owner}/${repo}] ${event}`;
    let description =
      event === 'changelog'
        ? ''
        : (descriptions[event] ?? `Event \`${event}\` in **${owner}/${repo}**`);

    if (event === 'push') {
      const commits = p.commits as
        Array<{ message: string; url: string }> | undefined;
      if (commits?.length) {
        const list = commits
          .slice(0, 5)
          .map((c) => `• [${c.message.split('\n')[0]}](${c.url})`)
          .join('\n');
        description += `\n\n${list}`;
        if (commits.length > 5)
          description += `\n_...and ${commits.length - 5} more_`;
      }
    }

    if (event === 'release') {
      const release = p.release as Record<string, unknown> | undefined;
      if (release?.name && typeof release.name === 'string')
        description += `\n\n**${release.name}**`;
      if (release?.body && typeof release.body === 'string')
        description += `\n${release.body.slice(0, 300)}`;
    }

    let changelogImageUrl: string | undefined;

    if (event === 'changelog') {
      title = undefined;
      const commits = p.commits as
        Array<{ added: string[]; modified: string[] }> | undefined;
      const ref = (p.after as string) || 'main';

      const files = [
        ...new Set(
          commits
            ?.flatMap((c) => [...c.added, ...c.modified])
            .filter(
              (f) =>
                f.startsWith('src/content/changelog/') && f.endsWith('.mdx'),
            ) ?? [],
        ),
      ];

      for (const [i, file] of files.entries()) {
        const slug = file
          .replace('src/content/changelog/', '')
          .replace('.mdx', '');

        const raw = await this.fetchText(
          `https://raw.githubusercontent.com/${owner}/${repo}/${ref}/${file}`,
        );
        const { meta, body, imagePath } = this.parseMdx(raw ?? '');

        const entryTitle = meta.title || slug;
        const info = [meta.version && `v${meta.version}`, meta.date]
          .filter(Boolean)
          .join(' • ');

        if (i > 0) description += '\n\n';
        description += `**[${entryTitle}](https://voidpresence.com/changelog)**`;
        if (info) description += `\n${info}`;
        if (meta.description) description += `\n_${meta.description}_`;
        if (body) description += `\n\n${body.slice(0, 1500)}`;

        if (i === 0 && imagePath) {
          changelogImageUrl = await this.resolveImage(
            owner,
            repo,
            ref,
            imagePath,
          );
        }
      }

      description = description.trim().slice(0, 4000);
    }

    return {
      ...(title && { title }),
      description,
      color: colors[event] ?? 0x99aab5,
      ...(title && {
        url:
          event === 'changelog'
            ? 'https://voidpresence.com/changelog'
            : repoUrl,
      }),
      timestamp: new Date().toISOString(),
      footer: { text: 'Void Webhooks' },
      ...(changelogImageUrl && { image: { url: changelogImageUrl } }),
    };
  }
}
