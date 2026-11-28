async function api(path, method='GET', data) {
  const response=await fetch(path,{method,headers:method==='GET'?{}:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});
  if(response.status===401){location.assign('/?login=1');throw Error('Сессия завершена');}
  const value=await response.json();if(!response.ok)throw Error(value.error);return value;
}
window.verifyPin=async pin=>{try{await api('/api/verify','POST',{pin});return true;}catch{return false;}};
window.FS={db:null,collection:(_db,name)=>name,doc:(_db,col,id)=>[col,id],getDocs:async col=>({docs:Object.entries(await api(`/api/data/${col}`)).map(([id,value])=>({id,data:()=>value}))}),setDoc:async([col,id],value,options)=>api(`/api/data/${col}/${encodeURIComponent(id)}`,options?.merge?'PATCH':'PUT',value),deleteDoc:async([col,id])=>api(`/api/data/${col}/${encodeURIComponent(id)}`,'DELETE',{})};
window.dispatchEvent(new Event('firebase-ready'));
document.querySelector('#logout').onclick=async()=>{await api('/api/logout','POST',{});location.assign('/');};
const escapeText=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let loading=false;
async function loadRequests(){if(loading)return;loading=true;try{const rows=await api('/api/data/repairRequests');const container=document.querySelector('#requestsList');container.innerHTML='';window.clientRequests=rows;const entries=Object.values(rows).filter(r=>r.status==='new'&&!r.orderId).sort((a,b)=>b.created-a.created);document.querySelector('#requestCount').textContent=entries.filter(r=>r.status==='new').length;
  if(!entries.length)container.textContent='Новых заявок пока нет. Заявки с сайта появятся здесь.';
  for(const r of entries){const card=document.createElement('article');card.className='request-card';card.innerHTML=`<div><strong>${escapeText(r.name)}</strong> · ${escapeText(r.phone)}<p>${escapeText(r.category)} · ${new Date(r.created).toLocaleString('ru-RU')}</p><p>${escapeText(r.description)}</p></div>`;const button=document.createElement('button');button.className='btn btn-primary';button.textContent=r.orderId?'Заказ создан':'Принять в ремонт';button.disabled=Boolean(r.orderId);button.onclick=async()=>{button.disabled=true;try{await api(`/api/convert/${r.id}`,'POST',{});await loadFromFirestore();loading=false;await loadRequests();}catch(e){alert(e.message);button.disabled=false;}};card.append(button);container.append(card);}
}catch(e){document.querySelector('#requestsList').textContent=e.message;}finally{loading=false;}}
loadRequests();setInterval(loadRequests,15000);
