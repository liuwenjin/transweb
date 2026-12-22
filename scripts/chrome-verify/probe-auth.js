const keys = {};
for (let i = 0; i < localStorage.length; i++) {
  const k = localStorage.key(i);
  const v = localStorage.getItem(k) || '';
  keys[k] = v.length > 40 ? v.slice(0, 40) + '…(' + v.length + ')' : v;
}
const token = localStorage.getItem('transweb-token') || localStorage.getItem('token');
return {
  origin: location.origin,
  url: location.href,
  hasToken: !!token,
  tokenPreview: token ? token.slice(0, 12) + '…' : null,
  localStorage: keys
};
