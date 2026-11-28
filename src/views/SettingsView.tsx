import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Seg } from '../components/controls.tsx';
import type { GameData } from '../data/types.ts';
import { useFormat, type Format } from '../format.ts';
import { LANGS, MODES, exportState, parseImport } from '../state/profile.ts';
import { useSettings, useStore } from '../state/store.ts';
import { THEMES } from '../theme/themes.ts';

const LANG_NAMES = { sv: 'Svenska', en: 'English' } as const;

/** A count with the names behind it folded away. */
function Names({ label, names }: { label: string; names: string[] }) {
  if (!names.length) return null;
  return (
    <details className="nm">
      <summary>{label}</summary>
      <ul lang="en">
        {names.map((name) => (
          <li key={name}>{name}</li>
        ))}
      </ul>
    </details>
  );
}

/** What the wiki step found when the snapshot was made. */
function WikiCheck({ data, format }: { data: GameData; format: Format }) {
  const { t } = useTranslation();
  const status = data.meta.parts.wiki;
  const wiki = data.wiki;
  if (!wiki) {
    return status && !status.startsWith('ok') ? (
      <p className="note warn">{t('settings.wikiFailed', { error: status.replace(/^failed: /, '') })}</p>
    ) : null;
  }
  const added = data.tasks.filter((task) => task.source === 'wiki').length;
  return (
    <div className="wcheck">
      <h4>{t('settings.wikiTitle')}</h4>
      <p className="note">{t('settings.wikiChecked', { date: format.date(wiki.fetchedAt) })}</p>
      <ul className="note">
        <li>{t('settings.wikiMatched', { count: wiki.matched })}</li>
        {added > 0 && <li>{t('settings.wikiAdded', { count: added })}</li>}
      </ul>
      <Names label={t('settings.wikiRemoved', { count: wiki.removed.length })} names={wiki.removed} />
      <Names label={t('settings.wikiNotInSeason', { count: wiki.notInSeason?.length ?? 0 })} names={wiki.notInSeason ?? []} />
      <Names label={t('settings.wikiUnmatched', { count: wiki.unmatched.length })} names={wiki.unmatched} />
      <p className="note">
        {t('settings.wikiDiffs', {
          quests: data.tasks.filter((task) => task.diffs?.length).length,
          maps: wiki.maps.length,
          hideout: wiki.hideout.length,
        })}
      </p>
    </div>
  );
}

export function SettingsView({ data }: { data: GameData | null }) {
  const { t } = useTranslation();
  const format = useFormat();
  const settings = useSettings();
  const { setLang, setTheme, setMode, resetProfile, replaceState } = useStore.getState();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const modeName = t(`modeInText.${settings.mode}`);

  const download = () => {
    const { settings: s, profiles } = useStore.getState();
    const blob = new Blob([exportState({ settings: s, profiles })], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tarkovfieldbook-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const importFile = async (file: File) => {
    const result = parseImport(await file.text(), settings);
    if (result.ok) {
      replaceState(result.state);
      setMessage({ ok: true, text: t('settings.importOk') });
    } else {
      setMessage({ ok: false, text: t(`settings.importError.${result.error}`) });
    }
  };

  // The wiki has its own line below: without it the data still works.
  const failedParts = data
    ? Object.entries(data.meta.parts)
        .filter(([name, status]) => name !== 'wiki' && !status.startsWith('ok'))
        .map(([name]) => name)
    : [];
  const source = data?.meta.source === 'fixtures' ? t('settings.sample') : data?.wiki ? t('settings.sourceWiki') : 'tarkov.dev';

  return (
    <div className="sv">
      <header className="vh">
        <h2>{t('settings.title')}</h2>
      </header>

      <section className="box">
        <h3>{t('settings.language')}</h3>
        <Seg label={t('settings.language')} value={settings.lang} onChange={setLang} options={LANGS.map((l) => ({ value: l, label: LANG_NAMES[l] }))} />
      </section>

      <section className="box">
        <h3>{t('settings.theme')}</h3>
        <div className="themes" role="group" aria-label={t('settings.theme')}>
          {THEMES.map((id) => (
            <button key={id} type="button" className="sw" data-theme={id} aria-pressed={settings.theme === id} onClick={() => setTheme(id)}>
              <i aria-hidden="true" />
              <span>{t(`themes.${id}.name`)}</span>
            </button>
          ))}
        </div>
        <p className="note">{t(`themes.${settings.theme}.desc`)}</p>
      </section>

      <section className="box">
        <h3>{t('settings.mode')}</h3>
        <Seg
          label={t('settings.mode')}
          value={settings.mode}
          onChange={setMode}
          options={MODES.map((mode) => ({ value: mode, label: t(`modes.${mode}`) }))}
        />
        <p className="note">{t('settings.modeHelp')}</p>
      </section>

      <section className="box">
        <h3>{t('settings.progress')}</h3>
        <p className="note">{t('settings.storedLocally')}</p>
        <div className="row">
          <button type="button" className="btn" onClick={download}>
            {t('settings.export')}
          </button>
          <button type="button" className="btn" onClick={() => fileInput.current?.click()}>
            {t('settings.import')}
          </button>
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void importFile(file);
              e.target.value = '';
            }}
          />
          {confirmReset ? (
            <>
              <button
                type="button"
                className="btn danger"
                onClick={() => {
                  resetProfile(settings.mode);
                  setConfirmReset(false);
                }}
              >
                {t('settings.resetConfirm', { mode: modeName })}
              </button>
              <button type="button" className="btn" onClick={() => setConfirmReset(false)}>
                {t('settings.cancel')}
              </button>
            </>
          ) : (
            <button type="button" className="btn" onClick={() => setConfirmReset(true)}>
              {t('settings.reset', { mode: modeName })}
            </button>
          )}
        </div>
        {message && (
          <p className={message.ok ? 'msg ok' : 'msg no'} role="status">
            {message.text}
          </p>
        )}
      </section>

      {data && (
        <section className="box">
          <h3>{t('settings.data')}</h3>
          <p className="note">
            {t('settings.source')}: {source} · {t('settings.fetched', { date: format.date(data.meta.fetchedAt) })}
          </p>
          <p className="note">{t('settings.counts', data.meta.counts)}</p>
          {failedParts.length > 0 && <p className="note warn">{t('settings.partsFailed', { parts: failedParts.join(', ') })}</p>}
          <WikiCheck data={data} format={format} />
        </section>
      )}
    </div>
  );
}
