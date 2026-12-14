/** Countdowns on the screen: the time left, a form for the time, and what a notification needs. */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useFormat } from '../format.ts';
import { MAX_TIMER_NAME, type Timer } from '../state/profile.ts';
import { useStore } from '../state/store.ts';
import { Ico } from './icons.tsx';
import { askToNotify, startTimer, useNotify, useNow, withTime } from './timers.ts';

/** Whole minutes left, rounded up, so the last minute shows as "1 min"; none once the app told it is done. */
const minutesLeft = (timer: Timer, now: number) => (timer.told ? 0 : Math.ceil((Date.parse(timer.doneAt) - now) / 60_000));

/** "Done 14:32, in 5 h 59 min", or `short` "in 5 h 59 min"; "Done" once it is. */
export function TimerText({ timer, short }: { timer: Timer; short?: boolean }) {
  const { t } = useTranslation();
  const f = useFormat();
  const now = useNow();
  const minutes = minutesLeft(timer, now);
  if (minutes <= 0) return <>{t('timers.done')}</>;
  const left = f.duration(minutes * 60);
  return <>{short ? t('timers.in', { left }) : t('timers.left', { when: f.when(timer.doneAt, now), left })}</>;
}

/** Whether a notification will come, with a button where the browser has not been asked yet. */
export function NotifyNote() {
  const { t } = useTranslation();
  const state = useNotify((s) => s.state);
  return (
    <p className="tnote">
      <Ico n="bell" className="sm" />
      <span>
        {t(`timers.notify.${state}`)}{' '}
        {state === 'ask' && (
          <button type="button" className="lnk" onClick={askToNotify}>
            {t('timers.allow')}
          </button>
        )}
      </span>
    </p>
  );
}

/** Hours and minutes (and, for a craft, what is made); the time starts at `seconds`. */
export function TimeForm({
  seconds,
  named,
  onDone,
  onCancel,
}: {
  seconds: number;
  named?: boolean;
  onDone: (seconds: number, name: string) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const start = Math.max(0, Math.ceil(seconds / 60));
  const [hours, setHours] = useState(start ? String(Math.floor(start / 60)) : '');
  const [minutes, setMinutes] = useState(start ? String(start % 60) : '');
  const [name, setName] = useState('');
  const read = (text: string, max: number) => Math.min(max, Math.max(0, Math.floor(Number(text) || 0)));
  const total = read(hours, 999) * 3600 + read(minutes, 59) * 60;
  return (
    <form
      className="tform"
      onSubmit={(e) => {
        e.preventDefault();
        if (total > 0) onDone(total, name.trim());
      }}
    >
      {named && (
        <label className="fld">
          <input value={name} maxLength={MAX_TIMER_NAME} onChange={(e) => setName(e.target.value)} placeholder={t('timers.what')} aria-label={t('timers.what')} />
        </label>
      )}
      <span className="tfields">
        <label className="fld num">
          <input type="number" inputMode="numeric" min={0} max={999} value={hours} onChange={(e) => setHours(e.target.value)} placeholder="0" aria-label={t('timers.hours')} />
          <span>{t('timers.h')}</span>
        </label>
        <label className="fld num">
          <input type="number" inputMode="numeric" min={0} max={59} value={minutes} onChange={(e) => setMinutes(e.target.value)} placeholder="0" aria-label={t('timers.minutes')} />
          <span>{t('timers.min')}</span>
        </label>
        <button type="submit" className="btn pri sm" disabled={total <= 0}>
          {t('timers.start')}
        </button>
        <button type="button" className="btn ghost sm" onClick={onCancel}>
          {t('timers.cancel')}
        </button>
      </span>
    </form>
  );
}

/** A countdown in a station's panel: what it counts, the time left, and changing or removing it. */
export function TimerBox({ id, timer, title, doneTitle }: { id: string; timer: Timer; title: string; doneTitle: string }) {
  const { t } = useTranslation();
  const setTimer = useStore((x) => x.setTimer);
  const now = useNow();
  const [edit, setEdit] = useState(false);
  const minutes = minutesLeft(timer, now);
  const done = minutes <= 0;
  return (
    <div className={`timer${done ? ' done' : ''}`}>
      <div className="trow">
        <Ico n={done ? 'check' : 'clock'} />
        <div className="grow">
          <b>{done ? doneTitle : title}</b>
          {!done && (
            <small>
              <TimerText timer={timer} />
            </small>
          )}
        </div>
        <span className="tact">
          {!done && !edit && (
            <button type="button" className="btn sm" onClick={() => setEdit(true)}>
              {t('timers.change')}
            </button>
          )}
          <button type="button" className="btn sm ghost" onClick={() => setTimer(id, null)} aria-label={t('timers.removeLabel', { what: title })}>
            {done ? t('timers.ok') : t('timers.remove')}
          </button>
        </span>
      </div>
      {edit && (
        <TimeForm
          seconds={minutes * 60}
          onDone={(seconds) => {
            startTimer(id, withTime(timer, seconds));
            setEdit(false);
          }}
          onCancel={() => setEdit(false)}
        />
      )}
      {!done && <NotifyNote />}
    </div>
  );
}
