import { Component, ReactNode, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import { exportRaw } from './utils/backup';

/** Если что-то сломалось, показываем понятный экран вместо белого окна */
class ErrorScreen extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const button = 'min-h-11 px-5 rounded-full text-[15px] font-medium';
    return (
      <main className="min-h-dvh flex items-center justify-center p-6">
        <div className="card rounded-3xl p-6 sm:p-8 max-w-lg w-full">
          <h1 className="text-xl font-semibold">Что-то сломалось</h1>
          <p className="text-[15px] text-muted mt-2">Данные на месте. Перезапусти Munin. Если не помогло, сохрани данные в файл и пришли автору текст ошибки.</p>
          <div className="flex flex-wrap gap-2 mt-5">
            <button type="button" onClick={() => window.location.reload()} className={`${button} bg-accent text-on-accent`}>Перезапустить</button>
            <button type="button" onClick={() => void exportRaw().catch(console.error)} className={`${button} bg-subtle border border-line`}>Сохранить данные</button>
            {window.munin && (
              <button type="button" onClick={() => window.munin?.openBackups()} className={`${button} bg-subtle border border-line`}>Папка с копиями</button>
            )}
          </div>
          <details className="mt-5 text-sm text-muted">
            <summary className="cursor-pointer min-h-8">Текст ошибки</summary>
            <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap text-xs select-text">{error.stack ?? String(error)}</pre>
          </details>
        </div>
      </main>
    );
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorScreen>
      <App />
    </ErrorScreen>
  </StrictMode>
);
