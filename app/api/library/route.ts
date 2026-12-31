import { route } from '@/lib/http';
import { library } from '@/lib/store';

export const GET = route((_, user) => library(user));
