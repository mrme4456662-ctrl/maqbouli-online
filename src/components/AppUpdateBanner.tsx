import { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';
import { APP_VERSION, GITHUB_RELEASES_API, GITHUB_RELEASES_PAGE } from '../data/catalog';

function parseSemver(raw: string): number[] {
  return raw
    .trim()
    .replace(/^v/i, '')
    .split(/[^0-9]+/)
    .filter(Boolean)
    .slice(0, 3)
    .map((n) => Number(n) || 0);
}

function isNewerVersion(remoteTag: string, currentVersion: string): boolean {
  const r = parseSemver(remoteTag);
  const c = parseSemver(currentVersion);
  const len = Math.max(r.length, c.length, 3);
  for (let i = 0; i < len; i++) {
    const rv = r[i] || 0;
    const cv = c[i] || 0;
    if (rv > cv) return true;
    if (rv < cv) return false;
  }
  return false;
}

export function AppUpdateBanner() {
  const [updateInfo, setUpdateInfo] = useState<{ version: string; downloadUrl: string } | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let alive = true;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = window.setTimeout(() => {
      if (controller) controller.abort();
    }, 5000);

    fetch(GITHUB_RELEASES_API, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: controller?.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            tag_name?: string;
            html_url?: string;
            assets?: { name?: string; browser_download_url?: string }[];
          } | null,
        ) => {
          if (!alive || !data || !data.tag_name) return;
          if (!isNewerVersion(data.tag_name, APP_VERSION)) return;
          const apkAsset = Array.isArray(data.assets)
            ? data.assets.find((a) => a.name && a.name.toLowerCase().endsWith('.apk') && a.browser_download_url)
            : null;
          setUpdateInfo({
            version: data.tag_name,
            downloadUrl: apkAsset?.browser_download_url || data.html_url || GITHUB_RELEASES_PAGE,
          });
        },
      )
      .catch(() => {
        // Offline or rate-limited — silently skip update banner
      })
      .finally(() => {
        window.clearTimeout(timer);
      });

    return () => {
      alive = false;
      window.clearTimeout(timer);
      if (controller) controller.abort();
    };
  }, []);

  if (!updateInfo || dismissed) return null;

  return (
    <div className="no-print mx-4 mt-3 rounded-2xl bg-[#112642] border border-[#ffd97d]/55 p-3 flex items-center justify-between gap-2.5 shadow-lg">
      <div className="min-w-0">
        <p className="text-xs font-bold text-[#ffd97d] truncate">
          يتوفر تحديث جديد (<span className="ltr-num">{updateInfo.version}</span>)
        </p>
        <p className="text-[11px] text-[#9AA8BC] truncate">
          الإصدار الحالي: <span className="ltr-num">{APP_VERSION}</span>
        </p>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <a
          href={updateInfo.downloadUrl}
          target="_blank"
          rel="noreferrer"
          className="h-9 px-3 rounded-xl bg-[#ffd97d] text-[#071222] text-[11px] font-bold flex items-center gap-1"
        >
          <Download className="w-3.5 h-3.5" />
          <span>تحميل</span>
        </a>
        <button
          type="button"
          aria-label="إغلاق"
          onClick={() => setDismissed(true)}
          className="w-8 h-8 rounded-lg bg-white/5 text-[#9AA8BC] flex items-center justify-center"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
