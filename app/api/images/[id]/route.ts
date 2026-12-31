import { image } from '@/lib/image';
import { route } from '@/lib/http';

export const GET = route<{ id: string }>((req, user, { id }) => image(req, user, id));
