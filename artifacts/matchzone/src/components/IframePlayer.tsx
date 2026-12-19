import { useRef, useState, useEffect } from 'react';
import { Loader2, AlertTriangle } from 'lucide-react';
import { API_BASE } from '@/lib/api';

export interface IframePlayerProps {
  src: string;
  title?: string;
  onError?: () => void;
  onSwitchNext?: () => void;
}

export function IframePlayer({ src, title, onError, 
  onSwitchNext }: IframePlayerProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
  }, [src]);

  // Programmatically neutralize popup windows while player is active
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const originalOpen = window.open;
    window.open = function (...args) {
      console.log('[MatchZone] Neutralized popup window:', args[0]);
      return null;
    };

    const handleGlobalClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const link = target?.closest?.('a');
      if (link && link.target === '_blank' && !link.href.includes(window.location.host)) {
        console.log('[MatchZone] Blocked untrusted target=_blank redirect:', link.href);
        e.preventDefault();
        e.stopPropagation();
      }
    };

    window.addEventListener('click', handleGlobalClick, true);

    const handleStreamMessage = (e: MessageEvent) => {
      if (e.data && e.data.type === 'mz-stream-error') {
        setLoading(false);
        if (onError) onError();
      }
    };
    window.addEventListener('message', handleStreamMessage);

    return () => {
      window.open = originalOpen;
      window.removeEventListener('click', handleGlobalClick, true);
      window.removeEventListener('message', handleStreamMessage);
    };
  }, [onError]);

  // Prevent self-nesting and known dead/ad parked domains
  const isInvalidOrSelf =
    !src ||
    src.includes('embedme.top') ||
    (typeof window !== 'undefined' && (src.includes(window.location.host) || (src.startsWith('/') && !src.startsWith('//'))));

  if (isInvalidOrSelf) {
    return (
      <div
        style={{
          position: 'relative',
          width: '100%',
          aspectRatio: '16/9',
          background: '#040711',
          borderRadius: 14,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 12,
          padding: 24,
          textAlign: 'center',
          border: '1px solid hsl(var(--border))',
        }}
      >
        <div style={{ width: 56, height: 56, borderRadius: 28, background: 'rgba(245, 158, 11, 0.1)', display: 'grid', placeItems: 'center' }}>
          <AlertTriangle size={28} style={{ color: '#f59e0b' }} />
        </div>
        <h4 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: '#fff' }}>المصدر الحالي غير متاح</h4>
        <p style={{ margin: 0, fontSize: 13, color: 'hsl(var(--muted-foreground))', maxWidth: 460, lineHeight: 1.6 }}>
          تعذر تشغيل هذا المصدر في الوقت الحالي.
        </p>
        {(onSwitchNext || onError) && (
          <button
            onClick={() => {
              if (onSwitchNext) onSwitchNext();
              else if (onError) onError();
            }}
            className="btn btn-primary"
            style={{ fontSize: 13, padding: '8px 16px', borderRadius: 8, marginTop: 4 }}
          >
            الانتقال للمصدر التالي
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        aspectRatio: '16/9',
        background: '#03060c',
        borderRadius: 14,
        overflow: 'hidden',
        border: '1px solid hsl(var(--border))',
      }}
    >
      {/* Loading overlay */}
      {loading && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            background: '#03060c',
            zIndex: 10,
            gap: 14,
          }}
        >
          <Loader2 size={32} style={{ color: 'hsl(var(--primary))', animation: 'spin 1s linear infinite' }} />
          <p style={{ color: 'hsl(var(--muted-foreground))', fontSize: 13, margin: 0 }}>
            جاري الاتصال بسيرفر البث المباشر...
          </p>
        </div>
      )}

      {/* Responsive Video Player Iframe */}
      {(() => {
        const isMatchoraUrl = /matchora\.(?:to|pro|com|me|live|cyou|st)/i.test(src);
        const finalPlayerSrc = isMatchoraUrl
          ? `${API_BASE}/streams/clean-embed?url=${encodeURIComponent(src)}`
          : src;

        return (
          <iframe
            key={finalPlayerSrc}
            ref={iframeRef}
            src={finalPlayerSrc}
            title={title || 'Live Stream'}
            width="100%"
            height="100%"
            frameBorder="0"
            scrolling="no"
            sandbox="allow-scripts allow-same-origin allow-forms allow-presentation"
            allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
            allowFullScreen
            onLoad={() => setLoading(false)}
            onError={() => {
              setLoading(false);
              if (onError) onError();
            }}
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              border: 'none',
              background: '#000',
            }}
          />
        );
      })()}
    </div>
  );
}
