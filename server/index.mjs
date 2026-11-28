import { startTelegram } from './telegram.mjs';
import http from 'node:http';
import { createFirestore } from './firestore-rest.mjs';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
const firestore=await createFirestore({root,projectId:'electrobyte-c0bbf'});
const dataDir = resolve(process.env.DATA_DIR || resolve(root, 'data'));
const port = Number(process.env.PORT || 3000);
await mkdir(dataDir, { recursive: true });
let state;
try { state = JSON.parse(await readFile(resolve(dataDir, 'store.json'), 'utf8')); }
catch (e) { if (e.code !== 'ENOENT') throw e; state = { orders: {}, expenses: {}, catalog: {}, clients: {}, repairRequests: {} }; }
const sessions = new Map(), attempts = new Map(), submissions = new Map();
const collections = new Set(['orders', 'expenses', 'catalog', 'clients', 'repairRequests']);
let queue = Promise.resolve();
function mutate(fn) {
  const task = queue.then(async () => {
    const next = structuredClone(state); const result = fn(next);
    const temp = resolve(dataDir, 'store.tmp');
    await writeFile(temp, JSON.stringify(next), { mode: 0o600 });
    await rename(temp, resolve(dataDir, 'store.json')); state = next; return result;
  }); queue = task.catch(() => {}); return task;
}
function send(res, status, value) { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(value)); }
async function body(req) {
  let size = 0, chunks = [];
  for await (const chunk of req) { size += chunk.length; if (size > 8_000_000) throw Object.assign(Error('Слишком большой запрос'), { status: 413 }); chunks.push(chunk); }
  try { return JSON.parse(Buffer.concat(chunks).toString()); } catch { throw Object.assign(Error('Некорректный JSON'), { status: 400 }); }
}
function limited(map, key, max, period) {
  const now = Date.now(); let item = map.get(key);
  if (!item || now > item.until) { item = { count: 0, until: now + period }; map.set(key, item); }
  return ++item.count > max;
}
async function verify(pin) {
  let auth; try { auth = JSON.parse(await readFile(resolve(dataDir, 'auth.json'), 'utf8')); } catch { return false; }
  if (typeof pin !== 'string' || !/^\d{6,12}$/.test(pin)) return false;
  return timingSafeEqual(scryptSync(pin, auth.salt, 64), Buffer.from(auth.hash, 'hex'));
}
const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('X-Frame-Options', 'DENY'); res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'same-origin');
  if (!/^(127\.0\.0\.1|localhost):\d+$/.test(req.headers.host || '')) return send(res, 403, { error: 'Недопустимый адрес сервера' });
  let url, path;
  try { url = new URL(req.url, `http://${req.headers.host}`); path = decodeURIComponent(url.pathname); }
  catch { return send(res, 400, { error: 'Некорректный адрес' }); }
  const ip = req.socket.remoteAddress;
  const token = /(?:^|;\s*)eb_session=([a-f0-9]+)/.exec(req.headers.cookie || '')?.[1];
  const session = sessions.get(token); const authorized = session && session.expires > Date.now();
  try {
    if (!['GET', 'HEAD'].includes(req.method)) {
      const origin = req.headers.origin;
      if (!origin || origin !== `http://${req.headers.host}`) return send(res, 403, { error: 'Недопустимый источник запроса' });
      if (!(req.headers['content-type'] || '').startsWith('application/json')) return send(res, 415, { error: 'Ожидается JSON' });
    }
    if (path === '/api/login' && req.method === 'POST') {
      if (limited(attempts, ip, 5, 15 * 60_000)) return send(res, 429, { error: 'Слишком много попыток. Повторите через 15 минут.' });
      if (!await verify((await body(req)).pin)) return send(res, 401, { error: 'Неверный PIN или сервер ещё не настроен' });
      const id = randomBytes(32).toString('hex'); sessions.set(id, { expires: Date.now() + 8 * 3600_000 });
      res.setHeader('Set-Cookie', `eb_session=${id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800`); return send(res, 200, { ok: true });
    }
    if (path === '/api/requests' && req.method === 'POST') {
      if (limited(submissions, ip, 10, 3600_000)) return send(res, 429, { error: 'Лимит заявок. Позвоните в мастерскую.' });
      const b = await body(req);
      if (!b || typeof b.name !== 'string' || !b.name.trim() || b.name.length > 100 || typeof b.phone !== 'string' || !/^\+?[\d ()-]{10,25}$/.test(b.phone) || !/^\d{10,15}$/.test(b.phone.replace(/\D/g,'')) || typeof b.description !== 'string' || !b.description.trim() || b.description.length > 2000 || b.consent !== true) return send(res, 400, { error: 'Проверьте имя, телефон, описание и согласие.' });
      const id = randomBytes(12).toString('hex');
      const categories=["Электросамокат","Электровелосипед","Электромопед","Электромашинка","Сигвей","Гироскутер","RC-модель","Другая техника"];
      await firestore.set('repairRequests',id,{ id, name:b.name.trim(), phone:b.phone, description:b.description.trim(), category:categories.includes(b.category)?b.category:'Другая техника', serviceType:'electric-transport', status:'new', created:Date.now() },{createOnly:true});
      return send(res, 201, { id });
    }
    if (path.startsWith('/api/') || path === '/crm' || path.startsWith('/crm/')) {
      if (!authorized) { if (path.startsWith('/api/')) return send(res, 401, { error: 'Войдите в CRM' }); res.writeHead(302, { Location: '/?login=1' }); return res.end(); }
    }
    if (path === '/api/logout' && req.method === 'POST') { sessions.delete(token); res.setHeader('Set-Cookie', 'eb_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'); return send(res, 200, { ok: true }); }
    if (path === '/api/verify' && req.method === 'POST') {
      if (limited(attempts, ip, 5, 15 * 60_000)) return send(res, 429, { error: 'Слишком много попыток' });
      return send(res, await verify((await body(req)).pin) ? 200 : 401, { ok: true });
    }
    const conversion = /^\/api\/convert\/([a-f0-9]+)$/.exec(path);
    if (conversion && req.method === 'POST') {
      const requestId=conversion[1], r=await firestore.get('repairRequests',requestId);
      if(!r)return send(res,404,{error:'Заявка не найдена'});
      if(r.orderId)return send(res,200,{id:r.orderId});
      const id=randomBytes(12).toString('hex'), now=Date.now();
      const order={id,autoId:String(r.phone||'').replace(/\D/g,'').slice(-4),phone:r.phone,category:r.category,desc:r.description,clientName:r.name,date:new Date().toLocaleDateString('en-CA'),model:'',brand:'',status:'work',price:0,cost:0,created:now,updated:now,serviceType:r.serviceType||'electric-transport',historyLog:[{ts:now,text:'Заказ создан из заявки сайта'}]};
      await firestore.set('orders',id,order,{createOnly:true});
      await firestore.set('repairRequests',requestId,{status:'converted',orderId:id},{merge:true});
      return send(res,200,{id});
    }
    const match = /^\/api\/data\/([a-zA-Z]+)(?:\/([a-zA-Z0-9_+.-]{1,100}))?$/.exec(path);
    if (match && collections.has(match[1])) {
      const [, col, id] = match;
      if (['__proto__','constructor','prototype'].includes(id)) return send(res,400,{error:'Недопустимый идентификатор'});
      if (req.method === 'GET' && !id) return send(res, 200, await firestore.list(col));
      if (id && ['PUT', 'PATCH'].includes(req.method)) {
        const record = await body(req); if (!record || Array.isArray(record) || typeof record !== 'object') return send(res, 400, { error: 'Некорректная запись' });
        if(col==='orders')record.serviceType||='electric-transport'; await firestore.set(col,id,record,{merge:req.method==='PATCH'}); return send(res, 200, { ok: true });
      }
      if (id && req.method === 'DELETE') { await firestore.delete(col,id); return send(res, 200, { ok: true }); }
    }
    if (path.startsWith('/api/')) return send(res, 404, { error: 'Не найдено' });
    if (!['GET', 'HEAD'].includes(req.method)) return send(res, 405, { error: 'Метод не поддерживается' });
    const relative = path === '/crm' || path === '/crm/' ? 'private/crm.html' : path === '/crm/adapter.js' ? 'private/adapter.js' : `public${path === '/' ? '/index.html' : path}`;
    const file = resolve(root, relative);
    if (!file.startsWith(resolve(root, path.startsWith('/crm') ? 'private' : 'public') + '/'.replace('/', process.platform === 'win32' ? '\\' : '/'))) return send(res, 404, { error: 'Не найдено' });
    const content = await readFile(file); const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp' };
    res.writeHead(200, { 'Content-Type': mime[extname(file)] || 'application/octet-stream' }); res.end(req.method === 'HEAD' ? undefined : content);
  } catch (e) { send(res, e.status || (e.code === 'ENOENT' ? 404 : 500), { error: e.status ? e.message : 'Не удалось выполнить запрос' }); }
});
const cleanup = setInterval(() => { for (const map of [sessions, attempts, submissions]) for (const [k, v] of map) if ((v.expires || v.until) < Date.now()) map.delete(k); }, 60_000); cleanup.unref();
if (process.env.ENABLE_TELEGRAM === 'true') {
  startTelegram({dataDir,getState:()=>state,mutate});
}
server.listen(port, '127.0.0.1', () => console.log(`ElectroByte v2.0: http://127.0.0.1:${server.address().port}`));
