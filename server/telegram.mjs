import {readFile}from'node:fs/promises';import{resolve}from'node:path';
export function notificationText(r){return ['⚡ ElectroByte · Новая заявка','',`Заявка №${String(r.id).slice(-6).toUpperCase()}`,`Время: ${new Date(r.created).toLocaleString('ru-RU',{timeZone:'Europe/Moscow'})}`,`Клиент: ${r.name}`,`Телефон: ${r.phone}`,`Техника: ${r.category}`,'',`Проблема: ${r.description}`,'','Откройте CRM → Заказы → Заявки с сайта.'].join('\n').slice(0,3800);}
export function startTelegram({dataDir,getState,mutate,transport=fetch,interval=15000}){
 let busy=false;
 async function tick(){if(busy)return;busy=true;try{
   let config;try{config=JSON.parse(await readFile(resolve(dataDir,'telegram.json'),'utf8'));}catch{return;}
   if(config.enabled!==true||!/^\d+:[A-Za-z0-9_-]+$/.test(config.token||'')||!/^\d+$/.test(String(config.chatId||'')))return;
   const pending=Object.values(getState().repairRequests).filter(r=>r.telegram?.state==='pending'&&(r.telegram.nextAttempt||0)<=Date.now()).slice(0,5);
   for(const r of pending){let ok=false,reason='network',retry=0;
     try{const response=await transport(`https://api.telegram.org/bot${config.token}/sendMessage`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:config.chatId,text:notificationText(r),protect_content:true}),signal:AbortSignal.timeout(10000)});const result=await response.json();ok=response.ok&&result.ok===true;reason=String(result.error_code||response.status);retry=Number(result.parameters?.retry_after)||0;}catch{/* Never log errors containing a credential URL. */}
     await mutate(s=>{const item=s.repairRequests[r.id];if(!item||item.telegram?.state!=='pending')return;const attempts=(item.telegram.attempts||0)+1;item.telegram=ok?{state:'sent',sentAt:Date.now(),attempts}:{state:'pending',attempts,lastError:reason,nextAttempt:Date.now()+Math.max(retry*1000,Math.min(3600000,15000*2**Math.min(attempts,8)))};});
   }
 }catch{console.error('Не удалось обработать очередь уведомлений Telegram.');}finally{busy=false;}}
 const timer=setInterval(()=>void tick(),interval);timer.unref();void tick();return{tick,stop:()=>clearInterval(timer)};
}
