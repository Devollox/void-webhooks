export type DiscordEmbed = {
  title?: string;
  description?: string;
  color: number;
  url?: string;
  timestamp?: string;
  footer?: { text: string };
  image?: { url: string };
};
