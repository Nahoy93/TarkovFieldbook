/**
 * Sharing and sync, in the settings panel: the name friends see; this device's sync with the
 * player's other devices (a link or QR code to open there, or to paste here); a link for each friend
 * to share with; and the friends whose links the player has added.
 */
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Ico } from '../app/icons.tsx';
import { canFollow } from '../app/logsFolder.ts';
import { readLink } from '../app/route.ts';
import { Chk, Confirm, toast, useUI } from '../app/ui.tsx';
import { num, useFormat } from '../format.ts';
import {
  addShare,
  deleteAll,
  leave,
  refreshFriends,
  removeFriend,
  removeShare,
  restart,
  restoreFriend,
  setName,
  setSharePosition,
  syncNow,
  toggleFriend,
  turnOn,
} from '../sync/engine.ts';
import { friendColor } from '../sync/friends.ts';
import { MAX_NAME, type Share } from '../sync/merge.ts';
import { setOwnDevices } from '../sync/spot.ts';
import { useSync, type Friend } from '../sync/state.ts';
import { useStore } from '../state/store.ts';
import LinkTools from './LinkTools.tsx';

export default function SyncTab() {
  const { t } = useTranslation();
  const name = useSync((s) => s.name);
  return (
    <>
      <div className="sec">
        <label className="lbl" htmlFor="sync-name">
          {t('sync.name')}
        </label>
        <span className="fld">
          <input
            id="sync-name"
            value={name}
            maxLength={MAX_NAME}
            autoComplete="nickname"
            placeholder={t('sync.namePlaceholder')}
            onChange={(e) => setName(e.target.value)}
          />
        </span>
        <p className="note">{t('sync.nameHelp')}</p>
      </div>
      <Devices />
      <Shares />
      <Friends />
      <p className="note">
        <Ico n="lock" className="sm" />
        {t('sync.privacy')}
      </p>
    </>
  );
}

/** This device's sync with the player's other devices. */
function Devices() {
  const { t } = useTranslation();
  const format = useFormat();
  const me = useSync((s) => s.me);
  const status = useSync((s) => s.status);
  const ownDevices = useSync((s) => s.ownDevices);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);

  const remove = async () => {
    setBusy(true);
    try {
      await deleteAll();
      toast({ title: t('sync.deleteAllDone'), icon: 'trash' });
    } catch {
      toast({ title: t('sync.deleteAllFailed'), icon: 'alert' });
    } finally {
      setBusy(false);
    }
  };

  if (!me)
    return (
      <div className="sec">
        <span className="lbl">{t('sync.devices')}</span>
        <p className="mut small">{t('sync.devicesHelp')}</p>
        <div className="btns">
          <button type="button" className="btn pri" onClick={turnOn}>
            <Ico n="refresh" />
            {t('sync.turnOn')}
          </button>
        </div>
        <p className="note">
          <Ico n="info" className="sm" />
          {t('sync.joinHelp')}
        </p>
        <PasteLink label={t('sync.pasteDevice')} id="sync-bad-device" />
      </div>
    );

  const icon = status === 'ok' ? 'check' : status === 'busy' ? 'refresh' : status === 'offline' ? 'info' : 'alert';
  const said =
    status === 'ok' || status === 'off'
      ? me.syncedAt
        ? t('sync.status.ok', { when: format.when(me.syncedAt) })
        : t('sync.status.on')
      : t(`sync.status.${status}`);
  return (
    <div className="sec">
      <span className="lbl">{t('sync.devices')}</span>
      <p className={`syncstat ${status}`} role="status">
        <Ico n={icon} className="sm" />
        <span>{said}</span>
        {status === 'error' && (
          <button type="button" className="lnk" onClick={() => void syncNow()}>
            {t('sync.retry')}
          </button>
        )}
      </p>
      {status === 'gone' ? (
        <div className="btns">
          <button type="button" className="btn pri" onClick={restart}>
            <Ico n="refresh" />
            {t('sync.restart')}
          </button>
          <button type="button" className="btn ghost" onClick={leave}>
            {t('sync.leave')}
          </button>
        </div>
      ) : (
        <>
          {adding ? (
            <div className="addev">
              <p className="mut small">{t('sync.addDeviceHelp')}</p>
              <p className="note warn">
                <Ico n="alert" className="sm" />
                {t('sync.deviceWarn')}
              </p>
              <LinkTools link={{ kind: 'device', id: me.id, token: me.token, key: me.key }} label={t('sync.deviceQr')} qrOpen />
              <div>
                <button type="button" className="btn ghost sm" onClick={() => setAdding(false)}>
                  {t('sync.hideLink')}
                </button>
              </div>
            </div>
          ) : (
            <div className="btns">
              <button type="button" className="btn" onClick={() => setAdding(true)}>
                <Ico n="phone" />
                {t('sync.addDevice')}
              </button>
            </div>
          )}
          <button type="button" className="tgl" role="switch" aria-checked={ownDevices} onClick={() => void setOwnDevices(!ownDevices)}>
            <i />
            {t('sync.ownDevices')}
          </button>
          <p className="mut small">{t('sync.ownDevicesHelp')}</p>
          <div className="btns">
            <Confirm
              className="ghost sm"
              ask={t('sync.leaveConfirm')}
              onConfirm={() => {
                leave();
                toast({ title: t('sync.leaveDone'), icon: 'info' });
              }}
            >
              {t('sync.leave')}
            </Confirm>
            {busy ? (
              <button type="button" className="btn ghost sm" disabled>
                {t('sync.deleting')}
              </button>
            ) : (
              <Confirm className="ghost sm" ask={t('sync.deleteAllConfirm')} onConfirm={() => void remove()}>
                <Ico n="trash" className="sm" />
                {t('sync.deleteAll')}
              </Confirm>
            )}
          </div>
          <p className="mut small">{t('sync.leaveHelp')}</p>
        </>
      )}
    </div>
  );
}

/** The links given to friends. */
function Shares() {
  const { t } = useTranslation();
  const format = useFormat();
  const shares = useSync((s) => s.shares);
  const sharePosition = useSync((s) => s.sharePosition);
  const [label, setLabel] = useState('');
  const [open, setOpen] = useState<string | null>(null);

  const create = (e: FormEvent) => {
    e.preventDefault();
    const share = addShare(label);
    setLabel('');
    setOpen(share.id);
  };

  const stop = (share: Share) => {
    void removeShare(share.id);
    toast({ title: t('sync.stopShareDone', { name: share.label || t('sync.unnamed') }), icon: 'trash' });
  };

  return (
    <div className="sec">
      <span className="lbl">{t('sync.shares')}</span>
      <p className="mut small">{t('sync.sharesHelp')}</p>
      <form className="addrow" onSubmit={create}>
        <span className="fld">
          <input value={label} maxLength={MAX_NAME} onChange={(e) => setLabel(e.target.value)} placeholder={t('sync.shareLabel')} aria-label={t('sync.shareLabel')} />
        </span>
        <button type="submit" className="btn">
          <Ico n="link" />
          {t('sync.createShare')}
        </button>
      </form>
      {shares.length > 0 && (
        <ul className="archive" aria-label={t('sync.shares')}>
          {shares.map((share) => {
            const who = share.label || t('sync.unnamed');
            return (
              <li key={share.id} className="sharerow">
                <div className="srow">
                  <div className="grow">
                    <b>{who}</b>
                    {share.created && <small>{t('sync.shareCreated', { date: format.date(share.created) })}</small>}
                  </div>
                  <button type="button" className="btn ghost sm" aria-expanded={open === share.id} onClick={() => setOpen(open === share.id ? null : share.id)}>
                    <Ico n="link" className="sm" />
                    {t('sync.link')}
                  </button>
                  <Confirm className="ghost sm" ask={t('sync.stopShareConfirm')} onConfirm={() => stop(share)}>
                    {t('sync.stopShare')}
                  </Confirm>
                </div>
                {open === share.id && <LinkTools link={{ kind: 'friend', id: share.id, key: share.key }} label={t('sync.shareQr', { name: who })} />}
              </li>
            );
          })}
        </ul>
      )}
      {/* Only a computer that can read the Screenshots folder has a position to show. */}
      {canFollow() && (
        <>
          <button type="button" className="tgl" role="switch" aria-checked={sharePosition} onClick={() => void setSharePosition(!sharePosition)}>
            <i />
            {t('sync.sharePosition')}
          </button>
          <p className="mut small">{t('sync.sharePositionHelp')}</p>
        </>
      )}
    </div>
  );
}

/** The friends whose links the player added: what their shares say, shown on the map or not. */
function Friends() {
  const { t } = useTranslation();
  const format = useFormat();
  const mode = useStore((s) => s.settings.mode);
  const friends = useSync((s) => s.friends);
  const [busy, setBusy] = useState(false);

  const refresh = async () => {
    setBusy(true);
    await refreshFriends(true);
    setBusy(false);
  };

  const line = (f: Friend) => {
    const view = f.data?.profiles[mode];
    if (!view) return t('sync.notRead');
    const done = Object.values(view.tasks).filter((v) => v === 'done').length;
    return [
      t('sync.friendLine', { level: view.level, count: done, n: num(done) }),
      view.faction && view.faction.toUpperCase(),
      f.fetchedAt && t('sync.friendUpdated', { when: format.when(f.data?.updatedAt || f.fetchedAt) }),
    ]
      .filter(Boolean)
      .join(' · ');
  };

  return (
    <div className="sec">
      <span className="lbl">{t('sync.friends')}</span>
      <p className="mut small">{t('sync.friendsHelp')}</p>
      <PasteLink label={t('sync.pasteFriend')} id="sync-bad" />
      {friends.length > 0 && (
        <>
          <ul className="archive" aria-label={t('sync.friends')}>
            {friends.map((f) => (
              <li key={f.id}>
                <span className="fdot" style={{ background: friendColor(f.color) }} aria-hidden="true" />
                <div className="grow">
                  <b>{f.name || t('sync.friendNoName')}</b>
                  <small className={f.gone ? 'warn' : undefined}>{f.gone ? t('sync.friendGone') : line(f)}</small>
                </div>
                <Chk on={!f.hidden} onChange={() => toggleFriend(f.id)} label={t('sync.showOnMap', { name: f.name })} />
                <button
                  type="button"
                  className="btn ghost ic sm"
                  onClick={() => {
                    removeFriend(f.id);
                    toast({ title: t('sync.removeFriendDone', { name: f.name }), icon: 'trash', undo: () => restoreFriend(f) });
                  }}
                  aria-label={t('sync.removeFriend', { name: f.name })}
                  title={t('sync.removeFriend', { name: f.name })}
                >
                  <Ico n="trash" className="sm" />
                </button>
              </li>
            ))}
          </ul>
          <div>
            <button type="button" className="btn ghost sm" onClick={() => void refresh()} disabled={busy}>
              <Ico n="refresh" className="sm" />
              {busy ? t('sync.refreshing') : t('sync.refresh')}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * A field to paste a device or friend link in, either kind: the dialog asks what to do with it. An
 * installed app is not always where a link opens (the browser may open it, and on an iPhone or iPad
 * the app keeps its own progress, apart from Safari's).
 */
function PasteLink({ label, id }: { label: string; id: string }) {
  const { t } = useTranslation();
  const [paste, setPaste] = useState('');
  const [bad, setBad] = useState(false);

  const add = (e: FormEvent) => {
    e.preventDefault();
    const link = readLink(paste);
    if (!link) {
      setBad(true);
      return;
    }
    setBad(false);
    setPaste('');
    useUI.getState().set({ link });
  };

  return (
    <>
      <form className="addrow" onSubmit={add}>
        <span className="fld">
          <input
            value={paste}
            onChange={(e) => {
              setPaste(e.target.value);
              setBad(false);
            }}
            placeholder={label}
            aria-label={label}
            aria-invalid={bad || undefined}
            aria-describedby={bad ? id : undefined}
          />
        </span>
        <button type="submit" className="btn" disabled={!paste.trim()}>
          <Ico n="plus" />
          {t('sync.add')}
        </button>
      </form>
      {bad && (
        <p className="note warn" id={id} role="alert">
          <Ico n="alert" className="sm" />
          {t('sync.badLink')}
        </p>
      )}
    </>
  );
}
