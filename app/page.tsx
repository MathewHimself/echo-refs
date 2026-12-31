import { App } from '@/components/App';
import { llmReady } from '@/lib/llm';
import { currentUser, library } from '@/lib/store';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const user = await currentUser();
  return <App initial={user ? await library(user) : null} ai={llmReady()} />;
}
