import type { ReactElement } from 'react';
import { t } from '../i18n/index.ts';
import { CloseIcon, DrumIcon, ReinforceIcon } from './icons.tsx';
import { sourcelessName, sourcelessText, type SourcelessKind } from './specialCards.ts';

/** Small explanation of a war drum or reinforcements card (they have no unit to show details for). */
export function SpecialInfo({
  kind,
  onClose,
}: {
  kind: SourcelessKind;
  onClose: () => void;
}): ReactElement {
  const name = sourcelessName(kind);
  return (
    <div className="modal" onClick={onClose} data-testid="special-info-backdrop">
      <div
        className={`dialog dialog--small special-info special-info--${kind}`}
        role="dialog"
        aria-modal="true"
        aria-label={name}
        data-testid="special-info"
        data-kind={kind}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="dialog__close"
          aria-label={t('detail.close')}
          data-testid="special-info-close"
          onClick={onClose}
        >
          <CloseIcon />
        </button>
        <div className="special-info__art">
          {kind === 'drum' ? <DrumIcon size={84} /> : <ReinforceIcon size={84} />}
        </div>
        <h2 className="dialog__title">{name}</h2>
        <p className="dialog__text">{sourcelessText(kind)}</p>
        <p className="dialog__text special-info__note">
          {t(kind === 'drum' ? 'card.drum.note' : 'card.reinforce.note')}
        </p>
      </div>
    </div>
  );
}
