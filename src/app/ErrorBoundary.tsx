/**
 * When a page breaks (for example on data the wiki changed in a way the app does not expect), the
 * rest of the app keeps working: the page shows what happened, a way to reload and a way to save the
 * progress as a file.
 */
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { downloadBackup } from './backup.ts';
import { Ico } from './icons.tsx';
import { isReloading } from './updates.ts';

interface Props {
  children: ReactNode;
  /** A new key (another page) tries again. */
  resetKey?: string;
  /** A small note instead of the full page, for overlays. */
  compact?: boolean;
  /** Closes what broke (an overlay); the note then goes away. */
  onClose?: () => void;
}

interface State {
  error: Error | null;
  /** The key the error belongs to. */
  key?: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, key: this.props.resetKey };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    return props.resetKey === state.key ? null : { error: null, key: props.resetKey };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    if (!isReloading()) console.error(error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    // A part of the old build that is gone, while the newer one loads: nothing to say.
    if (isReloading()) return null;
    const { compact, onClose } = this.props;
    const retry = () => this.setState({ error: null });
    return (
      <Broken
        error={this.state.error}
        compact={compact}
        retry={retry}
        close={
          onClose &&
          (() => {
            onClose();
            retry();
          })
        }
      />
    );
  }
}

function Broken({ error, compact, retry, close }: { error: Error; compact?: boolean; retry: () => void; close?: () => void }) {
  const { t } = useTranslation();
  return (
    <div className={compact ? 'broken compact' : 'broken'} role="alert">
      <Ico n="alert" />
      <div className="grow">
        <h2>{t('error.title')}</h2>
        <p className="mut">{t('error.text')}</p>
        <div className="btns">
          <button type="button" className="btn pri" onClick={() => location.reload()}>
            {t('error.reload')}
          </button>
          {!compact && (
            <button type="button" className="btn" onClick={retry}>
              {t('error.retry')}
            </button>
          )}
          <button type="button" className="btn ghost" onClick={() => downloadBackup()}>
            <Ico n="download" />
            {t('error.save')}
          </button>
          {close && (
            <button type="button" className="btn ghost" onClick={close}>
              {t('common.close')}
            </button>
          )}
        </div>
        <details>
          <summary>{t('error.details')}</summary>
          <pre>{error.message}</pre>
        </details>
      </div>
    </div>
  );
}
