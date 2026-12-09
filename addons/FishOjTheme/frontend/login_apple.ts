/**
 * FishOJ · Apple 官网风格登录页 & 弹窗交互增强
 * 1. 密码明文/密文切换（事件委托，兼容弹窗动态显隐）
 * 2. 同步 .is-filled 状态，兜底浏览器自动填充未触发 :placeholder-shown 的场景
 */

let installed = false;

function syncFieldState(input: HTMLInputElement): void {
  const field = input.closest('.apple-auth__field');
  if (!field) return;
  field.classList.toggle('is-filled', input.value.length > 0);
}

function syncAllFields(): void {
  document.querySelectorAll<HTMLInputElement>('.apple-auth__input').forEach(syncFieldState);
}

export function initAppleLogin(): void {
  if (typeof document === 'undefined') return;
  syncAllFields();
  // 浏览器自动填充常在首帧之后写入 value，延迟再扫一次
  window.setTimeout(syncAllFields, 250);

  if (installed) return;
  installed = true;

  document.addEventListener('input', (ev) => {
    const target = ev.target as HTMLInputElement | null;
    if (target?.classList?.contains('apple-auth__input')) {
      syncFieldState(target);
    }
  });

  document.addEventListener('change', (ev) => {
    const target = ev.target as HTMLInputElement | null;
    if (target?.classList?.contains('apple-auth__input')) {
      syncFieldState(target);
    }
  });

  document.addEventListener('click', (ev) => {
    const btn = (ev.target as Element | null)?.closest?.('[data-apple-pw-toggle]') as HTMLButtonElement | null;
    if (!btn) return;
    const field = btn.closest('.apple-auth__field');
    const input = field?.querySelector<HTMLInputElement>(
      'input[data-apple-pw-input], input[name="password"], input[name="verifyPassword"]',
    );
    if (!input) return;

    const nextVisible = input.type === 'password';
    input.type = nextVisible ? 'text' : 'password';
    btn.setAttribute('data-visible', nextVisible ? 'true' : 'false');
    btn.setAttribute('aria-pressed', nextVisible ? 'true' : 'false');
    btn.setAttribute('aria-label', nextVisible ? '隐藏密码' : '显示密码');
    input.focus();
  });
}
