// [FOUC] 本插件的 CSS 已抽到 FishOjTheme/public/fishoj-addons.css，
// 由 layout/html5.html 用 <link> 渲染阻塞加载，不再随 entry.js 运行时注入。
import { addPage, NamedPage } from '@hydrooj/ui-default';
import { watchOfficialTextSol } from './textsol_ide';

addPage(new NamedPage(['problem_ide'], async () => {
    try {
        watchOfficialTextSol();
    } catch {
        /* 不得让 OfficialSolution 拖垮 problem_ide afterLoading */
    }
}));
