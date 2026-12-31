import { pluginRoute, preflight } from '@/lib/http';
import { receive } from '@/lib/upload';

export const OPTIONS = preflight;
export const POST = pluginRoute((req, user) => receive(req, user, 'figma'));
