// [FOUC] 本插件的 CSS 已抽到 FishOjTheme/public/fishoj-addons.css，
// 由 layout/html5.html 用 <link> 渲染阻塞加载，不再随 entry.js 运行时注入。
import { addPage, NamedPage } from '@hydrooj/ui-default';
import { initCheckout } from './checkout';
import { initFAQ } from './faq';
import { initPaymentSelection } from './payment';
import { initPlanSelection } from './plan';
import { initTuanCardToggle } from './tuanCard';

addPage(new NamedPage(['vip'], async () => {
    document.querySelectorAll('button').forEach((btn) => {
        btn.setAttribute('style', 'transform:none !important;');
    });
    initPlanSelection();
    initPaymentSelection();
    initTuanCardToggle();
    initCheckout();
    initFAQ();
}));
