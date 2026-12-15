// [FOUC] CSS 已抽到 FishOjTheme/public/fishoj-tutor.css，由 html5.html 的 <link> 加载。
import { addPage, NamedPage } from '@hydrooj/ui-default';
import { initAiTutor } from './aiTutor';

addPage(new NamedPage(['problem_ide'], async () => {
    initAiTutor();
}));
