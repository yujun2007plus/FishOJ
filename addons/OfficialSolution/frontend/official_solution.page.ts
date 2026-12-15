// [FOUC] 本插件的 CSS 已抽到 FishOjTheme/public/fishoj-addons.css，
// 由 layout/html5.html 用 <link> 渲染阻塞加载，不再随 entry.js 运行时注入。
import { addPage, NamedPage } from '@hydrooj/ui-default';

addPage(new NamedPage(['problem_edit', 'problem_create', 'markdown_edit'], async () => {
    document.documentElement.classList.add('fish-cf-edit');
}));
