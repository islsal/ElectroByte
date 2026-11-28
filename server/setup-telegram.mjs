import {Writable} from 'node:stream';
import {normalizeBotToken} from './token-input.mjs';
import{mkdir,writeFile,readFile,rename}from'node:fs/promises';import{resolve}from'node:path';import{createInterface,emitKeypressEvents}from'node:readline';import{createInterface as questions}from'node:readline/promises';
const dir=resolve(process.env.DATA_DIR||'data');
async function secret(){
 if(!process.stdin.isTTY)throw Error('Откройте TELEGRAM_SETUP.cmd двойным щелчком.');
 console.log('Скопируйте токен из BotFather. Вставьте правой кнопкой мыши или Shift+Insert.');
 process.stdout.write('Токен (символы скрыты), затем Enter: ');
 const muted=new Writable({write(chunk,encoding,callback){callback();}});
 const input=questions({input:process.stdin,output:muted,terminal:true});
 try{return await input.question('');}finally{input.close();process.stdout.write('\n');}
}
let token;
async function call(method,data={}){let response;try{response=await fetch(`https://api.telegram.org/bot${token}/${method}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(15000)});}catch{throw Error('Не удалось связаться с Telegram. Проверьте интернет.');}const result=await response.json();if(!response.ok||!result.ok)throw Error('Telegram не подтвердил настройку. Проверьте токен, запуск бота и отсутствие другого подключения.');return result.result;}
try{
 token=normalizeBotToken(await secret());
 const me=await call('getMe');console.log('Бот подтверждён: @'+me.username);
 const webhook=await call('getWebhookInfo');if(webhook.url)throw Error('У бота уже настроено другое подключение (webhook). Используйте отдельного бота для ElectroByte.');
 const rl=questions({input:process.stdin,output:process.stdout});
 await rl.question('Откройте @'+me.username+' в Telegram, нажмите «Запустить» и отправьте /start. Затем нажмите Enter здесь.');
 const updates=await call('getUpdates',{timeout:0,allowed_updates:['message']});const chats=[...new Map(updates.filter(u=>u.message?.chat?.type==='private').map(u=>[String(u.message.chat.id),u.message.chat])).values()];
 if(!chats.length){rl.close();throw Error('Личный чат не найден. Отправьте боту /start и повторите настройку.');}
 console.log('Выберите СВОЙ чат для уведомлений:');chats.forEach((c,i)=>console.log(`${i+1}. ${c.first_name||''} ${c.last_name||''} (${c.id})`));const choice=Number(await rl.question('Номер чата: '));
 const chat=chats[choice-1];if(!chat){rl.close();throw Error('Чат не выбран.');}
 const confirm=await rl.question('Отправлять новые заявки с именем, телефоном и описанием в этот чат? Введите ДА: ');rl.close();if(confirm.trim().toUpperCase()!=='ДА')throw Error('Подключение отменено.');
 await call('sendMessage',{chat_id:chat.id,text:'⚡ ElectroByte: уведомления подключены. Новые заявки с сайта будут приходить сюда.'});
 await mkdir(dir,{recursive:true});const file=resolve(dir,'telegram.json');try{const old=await readFile(file);await writeFile(resolve(dir,'telegram.previous.json'),old,{mode:0o600});}catch(e){if(e.code!=='ENOENT')throw e;}
 await writeFile(resolve(dir,'telegram.tmp'),JSON.stringify({enabled:true,token,chatId:String(chat.id)}),{mode:0o600});await rename(resolve(dir,'telegram.tmp'),file);
 console.log('Готово. Настройка сохранена локально. Если сервер уже работает, повторный запуск не нужен.');
}catch(e){console.error(e.message);process.exitCode=1;}
