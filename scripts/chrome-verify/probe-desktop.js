const h = document.querySelector('header');
const rect = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; };
const out = {
  header: rect(h),
  lang: rect(document.querySelector('#langToggle')),
  cta: rect(document.querySelector('.hero-cta')),
  login: rect(document.querySelector('#loginMenuItem')),
  overflowX: document.documentElement.scrollWidth > innerWidth,
  innerWidth
};
// simulate a "code change": inject a rule and re-measure
const before = out.header && out.header.h;
const st = document.createElement('style');
st.textContent = 'header{height:99px!important}';
document.head.appendChild(st);
const after = Math.round(h.getBoundingClientRect().height);
return Object.assign(out, { before, after, changed: before !== after });
