/**
 * Asks before a sync or friend link is used. A device link joins this device to the player's own
 * sync, merged with what is here or replacing it; a friend link adds the friend, and then offers to
 * share back with a link of the player's own.
 */
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Ico } from '../app/icons.tsx';
import type { SyncLink } from '../app/route.ts';
import { toast, useUI } from '../app/ui.tsx';
import { addFriend, addShare, join, setName, type AddFriendResult, type JoinResult } from '../sync/engine.ts';
import { MAX_NAME, type Share } from '../sync/merge.ts';
import { useSync, type Friend } from '../sync/state.ts';
import { MODES, type Profile } from '../state/profile.ts';
import { useStore } from '../state/store.ts';
import LinkTools from './LinkTools.tsx';

const close = () => useUI.getState().set({ link: null });

/** Whether this device has any progress of its own (else joining needs no choice). */
const hasProgress = (p: Profile) =>
  Object.keys(p.tasks).length > 0 || Object.keys(p.objectives).length > 0 || Object.keys(p.hideout).length > 0 || p.level > 1 || Object.keys(p.items).length > 0;

export default function LinkDialog({ link }: { link: SyncLink }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);
  useEffect(() => {
    ref.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || busyRef.current) return;
      e.stopPropagation();
      close();
    };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  }, []);
  const title = link.kind === 'device' ? t('link.deviceTitle') : t('link.friendTitle');
  return (
    <>
      <div className="scrim top" onClick={() => !busy && close()} />
      <div className="modal lnkd" role="dialog" aria-modal="true" aria-labelledby="lnkd-title" tabIndex={-1} ref={ref}>
        <div className="hd">
          <h2 id="lnkd-title">{title}</h2>
          <button type="button" className="btn ghost ic" onClick={close} disabled={busy} aria-label={t('common.close')}>
            <Ico n="close" />
          </button>
        </div>
        <div className="lnkb">
          {link.kind === 'device' ? <JoinDevice link={link} busy={busy} setBusy={setBusy} /> : <AddFriend link={link} busy={busy} setBusy={setBusy} />}
        </div>
      </div>
    </>
  );
}

interface StepProps<L> {
  link: L;
  busy: boolean;
  setBusy: (busy: boolean) => void;
}

function JoinDevice({ link, busy, setBusy }: StepProps<Extract<SyncLink, { kind: 'device' }>>) {
  const { t } = useTranslation();
  const me = useSync((s) => s.me);
  const profiles = useStore((s) => s.profiles);
  const [error, setError] = useState<Exclude<JoinResult, 'ok'> | null>(null);
  const mine = MODES.some((m) => hasProgress(profiles[m]));

  const go = async (merge: boolean) => {
    setBusy(true);
    setError(null);
    const result = await join(link, merge);
    setBusy(false);
    if (result !== 'ok') {
      setError(result);
      return;
    }
    // A device that joins is not new to the app: the intro is for a first visit.
    useStore.getState().setOnboarded(true);
    close();
    toast({ title: t('link.joined'), sub: merge ? t('link.joinedMerged') : undefined, icon: 'check' });
  };

  if (me?.id === link.id)
    return (
      <>
        <p>{t('link.already')}</p>
        <div className="btns">
          <button type="button" className="btn pri" onClick={close}>
            {t('link.done')}
          </button>
        </div>
      </>
    );

  return (
    <>
      <p>{t('link.deviceText')}</p>
      {me && (
        <p className="note warn">
          <Ico n="alert" className="sm" />
          {t('link.other')}
        </p>
      )}
      {error && (
        <p className="note warn" role="alert">
          <Ico n="alert" className="sm" />
          {t(`link.${error}`)}
        </p>
      )}
      {mine ? (
        <div className="choices">
          <button type="button" className="choice pri" onClick={() => void go(true)} disabled={busy}>
            <b>{t('link.merge')}</b>
            <small>{t('link.mergeHelp')}</small>
          </button>
          <button type="button" className="choice" onClick={() => void go(false)} disabled={busy}>
            <b>{t('link.replace')}</b>
            <small>{t('link.replaceHelp')}</small>
          </button>
        </div>
      ) : (
        <div className="btns">
          <button type="button" className="btn pri" onClick={() => void go(false)} disabled={busy}>
            <Ico n="refresh" />
            {busy ? t('link.joining') : t('link.join')}
          </button>
        </div>
      )}
      {busy && mine && <p className="mut small">{t('link.joining')}</p>}
    </>
  );
}

function AddFriend({ link, busy, setBusy }: StepProps<Extract<SyncLink, { kind: 'friend' }>>) {
  const { t } = useTranslation();
  const [error, setError] = useState<Extract<AddFriendResult, { ok: false }>['why'] | null>(null);
  const [friend, setFriend] = useState<Friend | null>(null);
  const [share, setShare] = useState<Share | null>(null);
  // The name the friend will see: asked for here when the player has none yet.
  const myName = useSync((s) => s.name);
  const [named] = useState(() => !!useSync.getState().name);
  const [name, setNameText] = useState(myName);

  const shareBack = (to: Friend) => {
    if (!named && name.trim()) setName(name.trim());
    setShare(addShare(to.name));
  };

  const add = async () => {
    setBusy(true);
    setError(null);
    const result = await addFriend(link);
    setBusy(false);
    if (result.ok) setFriend(result.friend);
    else setError(result.why);
  };

  if (share && friend)
    return (
      <>
        <p>{t('link.shareReady', { name: friend.name })}</p>
        <LinkTools link={{ kind: 'friend', id: share.id, key: share.key }} label={t('sync.shareQr', { name: friend.name })} />
        <div className="btns">
          <button type="button" className="btn pri" onClick={close}>
            {t('link.done')}
          </button>
        </div>
      </>
    );

  if (friend)
    return (
      <>
        <p className="note ok">
          <Ico n="check" className="sm" />
          {t('link.added', { name: friend.name })}
        </p>
        <p>{t('link.shareBack', { name: friend.name })}</p>
        {!named && (
          <>
            <span className="fld">
              <input value={name} maxLength={MAX_NAME} autoComplete="nickname" onChange={(e) => setNameText(e.target.value)} placeholder={t('sync.namePlaceholder')} aria-label={t('sync.name')} />
            </span>
            <p className="mut small">{t('link.nameFirst', { name: friend.name })}</p>
          </>
        )}
        <div className="btns">
          <button type="button" className="btn pri" onClick={() => shareBack(friend)}>
            <Ico n="link" />
            {t('link.shareBackButton', { name: friend.name })}
          </button>
          <button type="button" className="btn ghost" onClick={close}>
            {t('link.notNow')}
          </button>
        </div>
      </>
    );

  return (
    <>
      <p>{t('link.friendText')}</p>
      {error && (
        <p className="note warn" role="alert">
          <Ico n="alert" className="sm" />
          {t(`link.friend.${error}`)}
        </p>
      )}
      <div className="btns">
        <button type="button" className="btn pri" onClick={() => void add()} disabled={busy || error === 'self' || error === 'known'}>
          <Ico n="users" />
          {busy ? t('link.adding') : t('link.addFriend')}
        </button>
        <button type="button" className="btn ghost" onClick={close} disabled={busy}>
          {t('link.cancel')}
        </button>
      </div>
    </>
  );
}
