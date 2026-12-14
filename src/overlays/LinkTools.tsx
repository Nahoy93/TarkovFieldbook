/** A link's buttons: copy it, share it where the device can, and show it as a QR code to scan with a phone. */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Ico } from '../app/icons.tsx';
import { Qr } from '../app/Qr.tsx';
import { linkUrl, type SyncLink } from '../app/route.ts';
import { copyText } from '../app/safe.ts';
import { toast } from '../app/ui.tsx';

export default function LinkTools({ link, label, qrOpen = false }: { link: SyncLink; label: string; qrOpen?: boolean }) {
  const { t } = useTranslation();
  const [qr, setQr] = useState(qrOpen);
  const url = linkUrl(link);
  const share = typeof navigator.share === 'function';
  return (
    <div className="lnktools">
      <div className="btns">
        <button
          type="button"
          className="btn sm"
          onClick={() =>
            copyText(url).then(
              () => toast({ title: t('sync.copied'), icon: 'copy' }),
              () => toast({ title: t('settings.copyFailed'), icon: 'info' }),
            )
          }
        >
          <Ico n="copy" className="sm" />
          {t('sync.copyLink')}
        </button>
        {share && (
          <button type="button" className="btn sm ghost" onClick={() => void navigator.share({ title: 'TarkovFieldbook', url }).catch(() => undefined)}>
            <Ico n="link" className="sm" />
            {t('sync.shareLink')}
          </button>
        )}
        <button type="button" className="btn sm ghost" aria-expanded={qr} onClick={() => setQr(!qr)}>
          <Ico n="qr" className="sm" />
          {qr ? t('sync.hideQr') : t('sync.showQr')}
        </button>
      </div>
      {qr && (
        <div className="qrbox">
          <Qr text={url} label={label} />
        </div>
      )}
    </div>
  );
}
