import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  public state: ErrorBoundaryState = { hasError: false };

  public static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  public componentDidCatch(error: Error): void {
    console.error('Erro na interface:', error.message);
  }

  public render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#08080A] text-[#F5F3EF] flex items-center justify-center p-6">
          <div className="max-w-md w-full p-6 rounded-2xl bg-[#111115] border border-white/10 space-y-4 text-center">
            <h1 className="font-editorial text-2xl font-bold">Atos Prime</h1>
            <p className="text-sm text-[#A19E97]">
              Ocorreu um problema ao carregar o catálogo. Recarregue a página para tentar novamente.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 rounded-lg bg-[#E5A93B] text-[#08080A] font-semibold text-sm cursor-pointer"
            >
              Recarregar
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
