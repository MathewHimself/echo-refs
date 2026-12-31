import { App } from '@/components/App';
import { currentUser, library } from '@/lib/store';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const user = await currentUser();
  return <App initial={user ? await library(user) : null} />;
}
