import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    let readable = error.message;
    try {
      const parsed = JSON.parse(error.message) as { error?: string };
      if (parsed?.error) readable = parsed.error;
    } catch {
      // Keep original message
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('DR PAMI AI ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0B0D10] text-[#F3F4F6] flex items-center justify-center px-6">
          <div className="max-w-lg w-full border border-white/10 bg-[#13161B] rounded-lg p-8">
            <h2 className="text-2xl font-semibold tracking-tight text-white">
              Algo interrompeu a tela
            </h2>
            <p className="mt-3 text-sm text-neutral-300 leading-relaxed">
              {this.state.message || 'Ocorreu uma falha inesperada ao carregar os dados.'}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 px-5 py-2.5 text-sm font-semibold text-[#0B0D10] bg-amber-500 rounded-md hover:bg-amber-400 transition-colors"
            >
              Recarregar página
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
