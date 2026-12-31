import { route } from '@/lib/http';
import { receive } from '@/lib/upload';

export const POST = route((req, user) => receive(req, user, 'site'));
