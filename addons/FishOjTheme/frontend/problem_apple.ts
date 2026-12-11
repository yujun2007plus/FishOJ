/**
 * FishOJ · 题库列表页轻量视觉增强 (problem_apple.ts)
 * 职责：
 *   无侵入地把表格中「难度」单元格（td.col--difficulty）的数字包装为分档彩色胶囊：
 *     1–2 → easy（翡翠绿）
 *     3–4 → medium（苹果蓝）
 *     5–7 → hard（琥珀橙）
 *     8+  → expert（玫瑰红）
 *     空 / 无 → none（浅灰短横）
 *   同时通过 MutationObserver 兼容 Hydro 的局部异步翻页与筛选重绘。
 */

function classifyDifficulty(raw: string): { tier: string; label: string } {
  const text = raw.trim();
  if (!text || text === '-' || text === '—' || text === '(None)' || text === '无') {
    return { tier: 'none', label: '—' };
  }
  const num = Number(text);
  if (!Number.isFinite(num) || num <= 0) {
    return { tier: 'none', label: text };
  }
  if (num <= 2) return { tier: 'easy', label: String(num) };
  if (num <= 4) return { tier: 'medium', label: String(num) };
  if (num <= 7) return { tier: 'hard', label: String(num) };
  return { tier: 'expert', label: String(num) };
}

function enhanceDifficultyCells(root: ParentNode): void {
  const cells = root.querySelectorAll<HTMLTableCellElement>('td.col--difficulty');
  cells.forEach((td) => {
    if (td.dataset.appleDiffStyled === '1') return;
    const raw = (td.textContent || '').trim();
    const { tier, label } = classifyDifficulty(raw);
    const badge = document.createElement('span');
    badge.className = `apple-diff-badge apple-diff-badge--${tier}`;
    badge.textContent = label;
    td.textContent = '';
    td.appendChild(badge);
    td.dataset.appleDiffStyled = '1';
  });
}

export function initAppleProblemList(): void {
  if (typeof document === 'undefined') return;
  const html = document.documentElement;
  if (!html.classList.contains('page--problem_main') && !html.classList.contains('page--problem_category')) {
    return;
  }

  const run = () => enhanceDifficultyCells(document);
  run();

  if (typeof MutationObserver === 'undefined') return;
  const host = document.querySelector('[data-fragment-id="problem_list"]') || document.querySelector('.main');
  if (!host) return;

  let timer: number | undefined;
  const observer = new MutationObserver(() => {
    window.clearTimeout(timer);
    timer = window.setTimeout(run, 40);
  });
  observer.observe(host, { childList: true, subtree: true });
}
