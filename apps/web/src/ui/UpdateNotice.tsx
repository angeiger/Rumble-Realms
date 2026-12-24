import { useState, type ReactElement } from 'react';
import { reloadForUpdate, useUpdateStore } from '../game/appUpdate.ts';
import { t } from '../i18n/index.ts';

/** A button that brings the new version (also used where the server says "app is outdated"). */
export function ReloadButton({
  testId,
  label,
  small = true,
  onReload = () => void reloadForUpdate(),
}: {
  testId: string;
  label?: string;
  small?: boolean;
  onReload?: () => void;
}): ReactElement {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className={small ? 'btn btn--small' : 'btn'}
      data-testid={testId}
      disabled={busy}
      aria-busy={busy}
      onClick={() => {
        setBusy(true);
        onReload();
      }}
    >
      {label ?? t('update.button')}
    </button>
  );
}

/** Small bar in the menu once a new version is ready; never shown during a match (menu only). */
export function UpdateNoticeView({ ready }: { ready: boolean }): ReactElement | null {
  if (!ready) return null;
  return (
    <div className="update-notice" data-testid="update-notice" role="status">
      <span className="update-notice__text">{t('update.ready')}</span>
      <ReloadButton testId="update-reload" />
    </div>
  );
}

export function UpdateNotice(): ReactElement | null {
  return <UpdateNoticeView ready={useUpdateStore((s) => s.ready)} />;
}
