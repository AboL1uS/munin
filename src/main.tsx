import {Component, ReactNode, StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

/** Если что-то сломалось, показываем понятный экран вместо белого окна */
class ErrorScreen extends Component<{children: ReactNode}, {error: Error | null}> {
  declare props: {children: ReactNode};
  state = {error: null as Error | null};
  static getDerivedStateFromError(error: Error) {
    return {error};
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div style={{fontFamily: 'sans-serif', padding: 40, color: '#e4e4e7', background: '#09090b', minHeight: '100vh'}}>
        <h2>Что-то пошло не так</h2>
        <p>Данные не пропали. Попробуй перезапустить Munin. Если ошибка повторяется, пришли автору текст ниже.</p>
        <pre style={{whiteSpace: 'pre-wrap', opacity: 0.7, fontSize: 12}}>{String(this.state.error.stack || this.state.error)}</pre>
        <button onClick={() => location.reload()} style={{marginRight: 8}}>Перезапустить</button>
        {window.munin?.openBackups && <button onClick={() => window.munin?.openBackups?.()}>Папка с копиями</button>}
      </div>
    );
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorScreen>
      <App />
    </ErrorScreen>
  </StrictMode>,
);
