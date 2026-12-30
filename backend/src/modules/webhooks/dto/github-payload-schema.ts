import z from 'zod';

export const githubPayloadSchema = z.object({
  action: z.string().optional(),
  repository: z.object({
    name: z.string(),
    owner: z.object({
      login: z.string(),
    }),
  }),
});
