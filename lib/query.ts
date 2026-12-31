import { z } from 'zod';

export const QuerySchema = z.object({
  sources: z.array(z.uuid()).min(1).max(2000),
  scales: z.array(z.number().min(-2).max(2)).length(6),
  words: z.array(z.string().max(40)).max(10),
  dropped: z.array(z.uuid()).max(200),
  bannedTypes: z.array(z.string().max(40)).max(20),
});
