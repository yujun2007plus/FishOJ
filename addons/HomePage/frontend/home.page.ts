// [FOUC] 本插件的 CSS 已抽到 FishOjTheme/public/fishoj-addons.css，
// 由 layout/html5.html 用 <link> 渲染阻塞加载，不再随 entry.js 运行时注入。
import { addPage, NamedPage } from '@hydrooj/ui-default';

// 首页模板 page_name 为 "homepage"，同时兼容 "home" 避免遗漏
addPage(new NamedPage(['homepage', 'home'], () => {
    // 首页交互占位：后续可在此扩展打字机效果、统计数字滚动等
}));
