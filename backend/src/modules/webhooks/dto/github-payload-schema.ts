import z from 'zod';

const commitSchema = z.object({
  added: z.array(z.string()).default([]),
  modified: z.array(z.string()).default([]),
  removed: z.array(z.string()).default([]),
});

export const githubPayloadSchema = z.object({
  action: z.string().optional(),
  commits: z.array(commitSchema).optional(),
  repository: z.object({
    name: z.string(),
    owner: z.object({
      login: z.string(),
    }),
  }),
});
