/**
 * The chat between friends: what the player and the friends they follow wrote this past week, newest
 * at the bottom; a box to write in, once the player shares with a friend (what they write goes to
 * everyone they share with), or what it takes to chat; and the choices for the Morse code: hearing
 * it, and writing in it with keys of the player's own (morseKey.ts) or the browser add-on's.
 */
import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Ico } from '../app/icons.tsx';
import { playMorse } from '../app/morse.ts';
import { ADDON_ZIP, clearDraft, endLetter, setChoosing } from '../app/morseKey.ts';
import { Seg, Sheet, toast, useUI } from '../app/ui.tsx';
import { inShell, type KeyName } from '../desktop/bridge.ts';
import { applyKeys } from '../desktop/keys.ts';
import { useDesktop } from '../desktop/state.ts';
import { useFormat } from '../format.ts';
import { discard, resend, send } from '../sync/chat.ts';
import { markRead, MAX_TEXT, SPEEDS, useChat, useChatPrefs, useMorse, type BoundKey, type ChatMessage, type ChatPrefs } from '../sync/chatState.ts';
import { friendColor, nameList } from '../sync/friends.ts';
import { useSync } from '../sync/state.ts';

export default function ChatSheet() {
  const { t, i18n } = useTranslation();
  const format = useFormat();
  const set = useUI((s) => s.set);
  const messages = useChat((c) => c.messages);
  const rooms = useChat((c) => c.rooms);
  const online = useChat((c) => c.online);
  const prefs = useChatPrefs();
  const room = useSync((s) => s.room);
  const sharing = useSync((s) => s.shares.length > 0);
  const friends = useSync((s) => s.friends);
  // The friends whose chat the app follows, and those whose share has no chat room: their app is older.
  const chatting = friends.filter((f) => f.data?.room && !f.gone);
  const behind = friends.filter((f) => f.data && !f.data.room && !f.gone);
  const playing = useMorse((m) => m.playing);
  const stopMorse = useMorse((m) => m.stop);
  const draft = useChat((c) => c.draft);
  const keying = useChat((c) => c.keying);
  const addon = useChat((c) => c.addon);
  // The Windows app: which of the keys its shell got from Windows, to work in the game.
  const desktop = inShell();
  const gameKeys = useDesktop((d) => d.keys);
  const list = useRef<HTMLOListElement>(null);
  // The key being chosen: the next key pressed is it (Escape or Tab leaves it as it was).
  const [choose, setChoose] = useState<'morseKey' | 'sendKey' | null>(null);
  const ids = useId();

  useEffect(() => {
    if (!choose) return;
    setChoosing(true);
    // The Windows app lets go of the keys it holds, so the key pressed next reaches this window.
    if (desktop) void applyKeys();
    const on = (e: globalThis.KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return;
      if (e.key !== 'Escape' && e.key !== 'Tab') {
        const other = useChatPrefs.getState()[choose === 'morseKey' ? 'sendKey' : 'morseKey'];
        if (other?.code === e.code) {
          toast({ title: t('chat.sameKey'), icon: 'info' });
          return;
        }
        useChatPrefs.setState({ [choose]: { code: e.code, label: e.key.length === 1 && e.key !== ' ' ? e.key.toUpperCase() : e.code } });
      }
      setChoose(null);
    };
    addEventListener('keydown', on, true);
    return () => {
      removeEventListener('keydown', on, true);
      setChoosing(false);
      if (desktop) void applyKeys();
    };
  }, [choose, t, desktop]);

  // Read while open and in view: the friends' messages are no longer new.
  useEffect(() => {
    const read = () => document.visibilityState !== 'hidden' && markRead();
    read();
    document.addEventListener('visibilitychange', read);
    return () => document.removeEventListener('visibilitychange', read);
  }, [messages]);

  // The newest message in view, at the bottom.
  useLayoutEffect(() => {
    const el = list.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    endLetter();
    if (send(useChat.getState().draft)) clearDraft();
  };
  // Enter sends; Shift and Enter starts a new line.
  const key = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    submit();
  };

  const friend = (m: ChatMessage) => friends.find((f) => f.id === m.from);
  const who = (m: ChatMessage) => (m.from === 'me' ? t('chat.me') : friend(m)?.name || t('sync.friendNoName'));
  const play = (m: ChatMessage) =>
    void playMorse(m.text, who(m)).then((ok) => ok || toast({ title: t('chat.noSound'), icon: 'info' }));
  const toggle = (key: 'morseIn' | 'morseRaid' | 'morseOut') => useChatPrefs.setState({ [key]: !prefs[key] } as Partial<ChatPrefs>);
  const keyName = (k: BoundKey) => (k.code === 'Space' ? t('chat.keySpace') : k.label);
  // What became of a key in the game (the Windows app): it works there, another program has it, or it types.
  const inGame = (name: KeyName) => {
    if (!desktop || !gameKeys?.on) return null;
    const state = gameKeys.got.includes(name) ? 'got' : gameKeys.busy.includes(name) ? 'busy' : gameKeys.refused.includes(name) ? 'refused' : null;
    return state && <small className={`keystate ${state}`}>{t(`desktop.key.${state}`)}</small>;
  };
  const keyRow = (which: 'morseKey' | 'sendKey') => {
    const bound = prefs[which];
    return (
      <div className="keyrow" role="group" aria-labelledby={`${ids}-${which}`}>
        <span className="grow" id={`${ids}-${which}`}>
          {t(which === 'morseKey' ? 'chat.morseKey' : 'chat.sendKey')}
          {bound && choose !== which && inGame(which === 'morseKey' ? 'morse' : 'own-send')}
        </span>
        {choose === which ? (
          <span className="mut small" role="status">
            {t('chat.pressKey')}
          </span>
        ) : (
          bound && <kbd>{keyName(bound)}</kbd>
        )}
        <button type="button" className="btn sm" onClick={() => setChoose(choose === which ? null : which)} aria-pressed={choose === which}>
          {t(bound ? 'chat.changeKey' : 'chat.chooseKey')}
        </button>
        {bound && (
          <button type="button" className="btn ghost ic sm" onClick={() => useChatPrefs.setState({ [which]: null })} aria-label={t('chat.removeKey')} title={t('chat.removeKey')}>
            <Ico n="close" className="sm" />
          </button>
        )}
      </div>
    );
  };
  const status = rooms > 0 && online < rooms ? (online ? t('chat.someOffline') : t('chat.offline')) : null;

  return (
    <Sheet title={t('chat.title')} onClose={() => set({ chat: false })} body="chatsb">
      {status && (
        <p className="note warn chatnote">
          <Ico n="alert" className="sm" />
          {status}
        </p>
      )}
      <ol className="chatlist" ref={list} aria-label={t('chat.messages')} tabIndex={0}>
        {messages.length === 0 && <li className="mut small chatempty">{room || chatting.length ? t('chat.empty') : t('chat.nobody')}</li>}
        {messages.map((m) => (
          <li key={m.id ? `${m.room}:${m.id}` : m.n} className={`cmsg${m.from === 'me' ? ' me' : ''}${m.id ? '' : m.failed ? ' bad' : ' wait'}`}>
            <div className="cmeta">
              <b style={m.from === 'me' ? undefined : { color: friendColor(friend(m)?.color ?? 0) }}>{who(m)}</b>
              <small>{m.id ? format.when(m.at) : m.failed ? t(m.failed === 'rate' ? 'chat.tooMany' : 'chat.notSent') : t('chat.sending')}</small>
              {/* A friend who turned the Morse code off for their messages is not played here either. */}
              {(m.morse || m.from === 'me') && (
                <button type="button" className="btn ghost ic sm" onClick={() => play(m)} aria-label={t('chat.playMorse')} title={t('chat.playMorse')}>
                  <Ico n="sound" className="sm" />
                </button>
              )}
            </div>
            <p>{m.text}</p>
            {m.failed && m.n && (
              <div className="crow">
                <button type="button" className="btn sm" onClick={() => resend(m.n!)}>
                  <Ico n="refresh" className="sm" />
                  {t('chat.retry')}
                </button>
                <button type="button" className="btn ghost sm" onClick={() => discard(m.n!)}>
                  {t('chat.discard')}
                </button>
              </div>
            )}
          </li>
        ))}
      </ol>
      <div className="chatfoot">
        {/* The Morse code playing (the bar that shows it elsewhere would cover the chat). */}
        {playing && (
          <div className="note chatnote chatplay" role="status">
            <Ico n="sound" className="sm" />
            <span className="grow">
              <b>{t('chat.morseFrom', { name: playing.from })}</b>
              <code aria-hidden="true">{playing.code}</code>
            </span>
            <button type="button" className="btn ghost sm" onClick={stopMorse}>
              <Ico n="stop" className="sm" />
              {t('chat.stopMorse')}
            </button>
          </div>
        )}
        {behind.length > 0 && (
          <p className="mut small chatwait">
            {t('chat.notYet', { count: behind.length, names: nameList(i18n.language, behind.map((f) => f.name || t('sync.friendNoName'))) })}
          </p>
        )}
        {(keying || (!room && draft)) && (
          <p className="mut small chatwait" role="status">
            {t('chat.keyed')}: {!room && draft} <code>{keying}</code>
          </p>
        )}
        {room ? (
          <form className="chatin" onSubmit={submit}>
            <textarea
              value={draft}
              maxLength={MAX_TEXT}
              rows={2}
              onChange={(e) => useChat.setState({ draft: e.target.value })}
              onKeyDown={key}
              placeholder={t('chat.placeholder')}
              aria-label={t('chat.write')}
            />
            <button type="submit" className="btn" disabled={!draft.trim() && !keying}>
              <Ico n="send" />
              {t('chat.send')}
            </button>
          </form>
        ) : (
          <div className="note chatnote">
            <Ico n="info" className="sm" />
            <span className="grow">{sharing ? t('chat.making') : chatting.length ? t('chat.shareFirst') : t('chat.howTo')}</span>
            {!sharing && (
              <button type="button" className="btn sm" onClick={() => set({ chat: false, sheet: 'sync' })}>
                {t('chat.toSync')}
              </button>
            )}
          </div>
        )}
        <details className="chatset">
          <summary>
            <Ico n="sound" className="sm" />
            {t('chat.morse')}
          </summary>
          <button type="button" className="tgl" role="switch" aria-checked={prefs.morseIn} onClick={() => toggle('morseIn')}>
            <i />
            {t('chat.morseIn')}
          </button>
          <button type="button" className="tgl" role="switch" aria-checked={prefs.morseIn && prefs.morseRaid} disabled={!prefs.morseIn} onClick={() => toggle('morseRaid')}>
            <i />
            {t('chat.morseRaid')}
          </button>
          <button type="button" className="tgl" role="switch" aria-checked={prefs.morseOut} onClick={() => toggle('morseOut')}>
            <i />
            {t('chat.morseOut')}
          </button>
          <p className="mut small">{t('chat.morseHelp')}</p>
          <h4 className="lbl">{t('chat.keysTitle')}</h4>
          {keyRow('morseKey')}
          {keyRow('sendKey')}
          <Seg
            label={t('chat.speed')}
            value={String(prefs.wpm)}
            onChange={(v) => useChatPrefs.setState({ wpm: Number(v) })}
            options={SPEEDS.map((wpm, i) => ({ id: String(wpm), label: t((['chat.speedSlow', 'chat.speedNormal', 'chat.speedFast'] as const)[i]) }))}
          />
          <p className="mut small">{t('chat.keysHelp')}</p>
          {desktop ? (
            <>
              <h4 className="lbl">{t('desktop.key.title')}</h4>
              <button type="button" className="tgl" role="switch" aria-checked={prefs.gameKeys} onClick={() => useChatPrefs.setState({ gameKeys: !prefs.gameKeys })}>
                <i />
                {t('desktop.key.on')}
              </button>
              {prefs.gameKeys && gameKeys?.on && (
                <ul className="keylist">
                  {(['dot', 'dash', 'send'] as const).map((name, i) => (
                    <li key={name}>
                      <kbd>Ctrl</kbd>
                      <kbd>Shift</kbd>
                      <kbd>{i + 1}</kbd>
                      <span className="grow">{t(`desktop.key.${name}`)}</span>
                      {inGame(name)}
                    </li>
                  ))}
                </ul>
              )}
              {prefs.gameKeys && !gameKeys?.on && <p className="mut small">{t('desktop.key.later')}</p>}
              <p className="mut small">{t('desktop.key.help')}</p>
            </>
          ) : (
            <>
              <h4 className="lbl">{t('chat.addonTitle')}</h4>
              <p className="mut small">{addon ? t('chat.addonOn', { version: addon }) : t('chat.addonOff')}</p>
              <p className="mut small">{t('chat.addonHelp')}</p>
              <a className="btn sm" href={`${import.meta.env.BASE_URL}${ADDON_ZIP}`} download>
                <Ico n="download" className="sm" />
                {t('chat.addonDownload')}
              </a>
            </>
          )}
          <p className="mut small">{t('chat.privacy')}</p>
        </details>
      </div>
    </Sheet>
  );
}
