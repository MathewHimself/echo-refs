import { route } from '@/lib/http';
import { newPluginKey } from '@/lib/store';

export const POST = route(async (_, user) => ({ key: await newPluginKey(user) }));
