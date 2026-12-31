import { pluginRoute, preflight } from '@/lib/http';
import { image } from '@/lib/image';

export const OPTIONS = preflight;
export const GET = pluginRoute<{ id: string }>((req, user, { id }) => image(req, user, id));
