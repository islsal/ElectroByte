// Однократный перенос исходного интерфейса CRM без Firebase и клиентских секретов.
import { readFileSync, writeFileSync } from 'node:fs';
let html=readFileSync('legacy/ElectroByte/crm/index.html','utf8');
html=html.replace(/<script type="module">[\s\S]*?<\/script>/g,'<script src="/crm/adapter.js"></script>');
html=html.replace(/const DELETE_PIN = '[^']+';/,'');
html=html.replace('let isAdmin = false;','let isAdmin = true;');
html=html.replace('function toggleAdmin() {','async function toggleAdmin() {').replace(/if \(pin === '\d+'\)/,'if (await window.verifyPin(pin))');
html=html.replace(/function askDeletePin\(id\) \{[\s\S]*?\n\}/,`async function askDeletePin(id) {
  const pin = prompt('Для удаления введите PIN администратора:');
  if (pin === null) return;
  if (!await window.verifyPin(pin)) { alert('Неверный PIN или превышен лимит попыток'); return; }
  try {
    await FS.deleteDoc(FS.doc(FS.db, 'orders', id));
    orders = orders.filter(x => x.id !== id); renderAll();
  } catch(e) { alert(e.message); }
}`);
html=html.replace(/async function checkPinAndDelete\(\) \{[\s\S]*?\n\}/,'async function checkPinAndDelete() { closeModal("pinModal"); }');
html=html.replace('src="logo.png"','src="/logo.png"');
html=html.replace('href="logo.png"','href="/logo.png"');
html=html.replace('<select id="ordCategory">','<select id="ordCategory"><option>Аккумулятор</option><option>Контроллер</option><option>Дисплей</option><option>Мотор-колесо</option><option>Другая техника</option>');
html=html.replaceAll('→ ', '').replaceAll('← ', '');
html=html.replace(/font-size:(\s*)(\d+)px/g,(match,space,n)=>Number(n)<14?'font-size:'+space+'14px':match);
html=html.replace(/<link[^>]*href="https:\/\/fonts[^>]*>/g,'');
html=html.replace('</head>',`<style>
body{font-family:Segoe UI,Arial,sans-serif;font-size:16px}
header{position:sticky;top:0;z-index:20;flex-wrap:wrap}header .logo{width:145px;height:48px;position:relative;overflow:hidden;flex-shrink:0}header .logo img{position:absolute;max-width:none;width:240px;height:auto;left:50%;top:50%;transform:translate(-50%,-50%)}
.v2-banner{background:#0b1d3e;color:#b9dfff;padding:10px 28px;font:14px Segoe UI,sans-serif;display:flex;justify-content:space-between;gap:20px}
.v2-banner a{color:#b9dfff}.v2-banner button{color:white;background:transparent;border:1px solid #ffffff55;border-radius:5px;padding:4px 12px;cursor:pointer}
.requests-panel{max-width:1500px;margin:22px auto;padding:0 24px}.requests-panel summary{cursor:pointer;font-weight:700;font-size:18px;padding:18px 0}.request-card{padding:20px;border:1px solid var(--border,#d0d8e4);border-radius:12px;display:flex;align-items:center;justify-content:space-between;gap:20px;margin:12px 0}.request-card p{white-space:pre-wrap}.request-card p:last-child{margin-bottom:0}
button,input,select{font-size:14px}#requestsList{font-size:15px}.order-id,.order-phone{font-family:Consolas,monospace}
</style></head>`);
html=html.replace('<body>',`<body><div class="v2-banner"><span>ElectroByte v2.0 · Локальная база · Firebase отключён</span><div><a href="/">На сайт</a> · <button id="logout" type="button">Выйти</button></div></div>`);
html=html.replace('<div class="container">',`<section class="requests-panel"><details open><summary>Заявки с сайта <span id="requestCount">0</span></summary><div id="requestsList" role="status">Загрузка…</div></details></section><div class="container">`);
// При прямом открытии защищённой страницы сервер также проверяет сессию.
html=html.replaceAll("'Онлайн'","'Локальная база'");
writeFileSync('private/crm.html',html);
console.log('CRM перенесена; Firebase и клиентские PIN удалены.');
