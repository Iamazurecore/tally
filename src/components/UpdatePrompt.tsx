import { useRegisterSW } from 'virtual:pwa-register/react';
import { Button, TextButton } from './ui';

/** Never reloads by itself. The person chooses when, so nothing half-typed is lost. */
export function UpdatePrompt() {
  const { needRefresh: [needRefresh, setNeedRefresh], updateServiceWorker } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      if (!reg) return;
      const check = () => { if (document.visibilityState === 'visible' && navigator.onLine) void reg.update().catch(() => {}); };
      document.addEventListener('visibilitychange', check);
      setInterval(check, 3_600_000);
    },
    onRegisterError: (e) => console.warn('Offline support is unavailable', e),
  });
  if (!needRefresh) return null;
  return (
    <div role="status" className="fixed inset-x-4 top-[calc(env(safe-area-inset-top)+12px)] z-40 mx-auto flex max-w-[420px] items-center gap-3 rounded-card bg-raised py-3 pr-3 pl-4 shadow-lg">
      <p className="min-w-0 flex-1">A new version is ready</p>
      <TextButton className="my-0 text-ink-2" onClick={() => setNeedRefresh(false)}>Later</TextButton>
      <Button className="min-h-11 px-4 text-xs" onClick={() => void updateServiceWorker(true)}>Update</Button>
    </div>
  );
}
