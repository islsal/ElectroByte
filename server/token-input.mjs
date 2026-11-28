export function normalizeBotToken(input){
 const text=String(input||'').replace(/\u001b\[(?:200|201)~/g,'').replace(/[\u200B-\u200D\uFEFF]/g,'').trim();
 if(!text)throw Error('Вставка не получена. Скопируйте токен ещё раз и вставьте правой кнопкой мыши или Shift+Insert.');
 const matches=text.match(/\d{5,}:[A-Za-z0-9_-]{20,}/g)||[];
 const unique=[...new Set(matches)];
 if(unique.length!==1)throw Error('Не удалось выделить один полный токен. Скопируйте строку токена из BotFather: цифры, двоеточие и длинная часть из букв и цифр.');
 return unique[0];
}
