import { route } from '@/lib/http';
import { addDemo } from '@/lib/store';

export const POST = route(async (_, user) => ({ added: await addDemo(user) }));
