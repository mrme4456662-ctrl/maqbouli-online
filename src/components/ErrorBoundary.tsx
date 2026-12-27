import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'حدث خطأ غير متوقع في التطبيق.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen app-shell-bg flex items-center justify-center p-6">
          <div className="w-full max-w-[400px] card-surface p-6 text-center space-y-4">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-[#ef4444]/15 flex items-center justify-center text-[#ef4444]">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-bold text-[#ffd97d]">تعذر عرض الصفحة</h2>
            <p className="text-sm text-[#9AA8BC] leading-relaxed">
              حدث خطأ تقني مؤقت. يرجى إعادة تحميل الصفحة للمتابعة بأمان.
            </p>
            {this.state.message && (
              <p className="text-[11px] text-[#ef4444] bg-[#ef4444]/10 border border-[#ef4444]/30 rounded-xl px-3 py-2 ltr-num break-words">
                {this.state.message.slice(0, 220)}
              </p>
            )}
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="btn-gold w-full flex items-center justify-center gap-2"
            >
              <RotateCcw className="w-4 h-4" />
              <span>إعادة التحميل</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
