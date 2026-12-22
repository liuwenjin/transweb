const header = document.querySelector('header');
const st = (el) => getComputedStyle(el);
const before = { height: st(header).height, transform: getComputedStyle(document.body).transform };
const style = document.createElement('style');
style.textContent = 'html:root body.hara .header{height:99px!important;min-height:99px!important}';
document.head.appendChild(style);
const after = { height: st(header).height };
return {
  before, after,
  changed: before.height !== after.height,
  bodyScale: before.transform,
  rectH: Math.round(header.getBoundingClientRect().height),
  cssRules: Array.from(document.styleSheets).reduce((n, s) => { try { return n + (s.cssRules ? s.cssRules.length : 0); } catch (e) { return n; } }, 0)
};
