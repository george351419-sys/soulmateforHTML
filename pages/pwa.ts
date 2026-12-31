/**
 * PWA 启动逻辑：注册 Service Worker、处理版本更新、提供“安装到桌面”入口。
 * 只在浏览器环境运行；不影响排盘与解读逻辑，也不涉及任何出生资料存储。
 */

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice?: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

const BASE = import.meta.env.BASE_URL;
const DISMISS_KEY = 'soulmate-pwa-install-dismissed-at';
const DISMISS_DAYS = 14;

const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

const isIos = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

const dismissedRecently = () => {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY) || 0);
    return at > 0 && Date.now() - at < DISMISS_DAYS * 86400000;
  } catch {
    return false;
  }
};

const rememberDismiss = () => {
  try {
    localStorage.setItem(DISMISS_KEY, String(Date.now()));
  } catch {}
};

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const hadController = Boolean(navigator.serviceWorker.controller);

  navigator.serviceWorker
    .register(`${BASE}sw.js`, { scope: BASE, updateViaCache: 'none' })
    .then((registration) => {
      // 有新版本在等待时直接切换，避免长期停留在旧外壳
      if (registration.waiting && hadController) {
        registration.waiting.postMessage('SKIP_WAITING');
      }
      registration.addEventListener('updatefound', () => {
        const installing = registration.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed' && navigator.serviceWorker.controller) {
            installing.postMessage('SKIP_WAITING');
          }
        });
      });
      // 回到前台时检查一次更新
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') registration.update().catch(() => {});
      });
    })
    .catch(() => {});

  if (hadController) {
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    });
  }
}

function showInstallTip(mode: 'install' | 'ios', prompt?: InstallPromptEvent) {
  if (document.getElementById('pwa-install-tip')) return;

  const bar = document.createElement('div');
  bar.id = 'pwa-install-tip';
  bar.setAttribute('role', 'region');
  bar.setAttribute('aria-label', '安装到桌面');
  bar.style.cssText = [
    'position:fixed',
    'left:50%',
    'bottom:calc(16px + env(safe-area-inset-bottom))',
    'transform:translateX(-50%)',
    'z-index:80',
    'display:flex',
    'align-items:center',
    'gap:10px',
    'max-width:calc(100vw - 32px)',
    'padding:9px 10px 9px 16px',
    'border-radius:999px',
    'background:#143743',
    'color:#eef4f6',
    'border:1px solid rgba(214,172,113,.55)',
    'box-shadow:0 12px 32px rgba(16,43,55,.3)',
    'font-size:13px',
    'line-height:1.5',
    'font-family:Arial,"PingFang SC","Microsoft YaHei",sans-serif',
  ].join(';');

  const label = document.createElement('span');
  label.style.cssText = 'white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
  label.textContent =
    mode === 'ios' ? '点底部「分享」→ 添加到主屏幕' : '安装到桌面';

  const action = document.createElement('button');
  action.type = 'button';
  action.textContent = mode === 'ios' ? '知道了' : '安装';
  action.style.cssText = [
    'flex:none',
    'border:1px solid rgba(214,172,113,.6)',
    'background:transparent',
    'color:#e4c9a0',
    'border-radius:999px',
    'padding:4px 12px',
    'font-size:12px',
    'font-weight:600',
    'font-family:inherit',
    'cursor:pointer',
  ].join(';');

  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = '×';
  close.setAttribute('aria-label', '不再提示');
  close.style.cssText = [
    'flex:none',
    'border:0',
    'background:transparent',
    'color:#9fb5be',
    'font-size:16px',
    'line-height:1',
    'padding:2px 4px',
    'cursor:pointer',
  ].join(';');

  const remove = () => {
    rememberDismiss();
    bar.remove();
  };

  close.addEventListener('click', remove);
  action.addEventListener('click', async () => {
    if (mode === 'ios' || !prompt) {
      rememberDismiss();
      bar.remove();
      return;
    }
    try {
      await prompt.prompt();
      await prompt.userChoice;
    } catch {}
    rememberDismiss();
    bar.remove();
  });

  bar.appendChild(label);
  bar.appendChild(action);
  bar.appendChild(close);
  document.body.appendChild(bar);

  // 12 秒后自动收起，避免长期遮挡“生成”主按钮；手动关闭才记为不再提示
  window.setTimeout(() => bar.remove(), 12000);
}

function setupInstallEntry() {
  if (isStandalone()) return;

  let deferred: InstallPromptEvent | null = null;

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferred = event as InstallPromptEvent;
    if (!dismissedRecently()) window.setTimeout(() => showInstallTip('install', deferred ?? undefined), 3000);
  });

  window.addEventListener('appinstalled', () => {
    document.getElementById('pwa-install-tip')?.remove();
    rememberDismiss();
  });

  // iOS 不支持安装事件，只在 Safari 里给一次轻提示
  if (isIos() && !dismissedRecently()) {
    window.setTimeout(() => showInstallTip('ios'), 1200);
  }
}

export function initPwa() {
  if (typeof window === 'undefined') return;
  registerServiceWorker();
  setupInstallEntry();
}
