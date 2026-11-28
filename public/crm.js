import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import { getFirestore, collection, doc, getDocs, getDoc, setDoc, deleteDoc, writeBatch } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';

const app = initializeApp({
  apiKey: 'AIzaSyCmntj_7a_n6C62eb8cGNI1Qr3aXmvSU08',
  authDomain: 'electrobyte-c0bbf.firebaseapp.com',
  projectId: 'electrobyte-c0bbf',
  storageBucket: 'electrobyte-c0bbf.firebasestorage.app',
  messagingSenderId: '1090663127679',
  appId: '1:1090663127679:web:063eb41c09937bd4727d4a'
});
const auth = getAuth(app);
const db = getFirestore(app);
const ADMIN_EMAIL = 'islam.saliev777@gmail.com';
const escapeText=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let loading=false;
window.FS={db,auth,collection,doc,getDocs,setDoc,deleteDoc};
window.isOwnerSession=async()=>Boolean(auth.currentUser && auth.currentUser.email?.toLowerCase()===ADMIN_EMAIL);

async function crmAction(action,id){
  if(action==='logout')return signOut(auth);
  if(action==='requests')return getDocs(collection(db,'repairRequests')).then(s=>Object.fromEntries(s.docs.map(d=>[d.id,{id:d.id,...d.data()}])));
  if(action==='convert')return convertRequest(id);
  throw new Error('Действие не поддерживается');
}async function convertRequest(requestId){
  const requestRef=doc(db,'repairRequests',requestId),snapshot=await getDoc(requestRef);
  if(!snapshot.exists())throw new Error('Заявка не найдена');
  const r=snapshot.data();if(r.orderId)return {id:r.orderId};
  const now=Date.now(),orderRef=doc(collection(db,'orders'));
  const order={id:orderRef.id,autoId:String(r.phone||'').replace(/\D/g,'').slice(-4),phone:r.phone,category:r.category,desc:r.description,clientName:r.name,date:new Date().toLocaleDateString('en-CA'),model:'',brand:'',status:'work',price:0,cost:0,created:now,updated:now,serviceType:r.serviceType||'electric-transport',historyLog:[{ts:now,text:'Заказ создан из заявки сайта'}]};
  const batch=writeBatch(db);batch.set(orderRef,order);batch.update(requestRef,{status:'converted',orderId:orderRef.id});await batch.commit();return {id:orderRef.id};
}
async function loadRequests(){
  if(loading||!auth.currentUser)return;loading=true;
  try{
    const rows=await crmAction('requests');const container=document.querySelector('#requestsList');if(!container)return;
    container.replaceChildren();window.clientRequests=rows;
    const entries=Object.values(rows).filter(r=>r.status==='new'&&!r.orderId).sort((a,b)=>(b.created||0)-(a.created||0));
    document.querySelector('#requestCount').textContent=String(entries.length);
    if(!entries.length)container.textContent='Новых заявок пока нет. Заявки с сайта появятся здесь.';
    for(const r of entries){
      const card=document.createElement('article');card.className='request-card';
      card.innerHTML=`<div><strong>${escapeText(r.name)}</strong> · ${escapeText(r.phone)}<p>${escapeText(r.category)} · ${new Date(r.created||0).toLocaleString('ru-RU')}</p><p>${escapeText(r.description)}</p></div>`;
      const button=document.createElement('button');button.className='btn btn-primary';button.textContent='Принять в ремонт';
      button.onclick=async()=>{button.disabled=true;try{await crmAction('convert',r.id);await loadFromFirestore();await loadRequests();}catch(e){alert(e.message);button.disabled=false;}};
      card.append(button);container.append(card);
    }
  }catch(e){const target=document.querySelector('#requestsList');if(target)target.textContent='Не удалось загрузить заявки: '+e.message;}
  finally{loading=false;}
}
const logout=document.querySelector('#logout');if(logout)logout.onclick=async()=>{await crmAction('logout');location.assign('/');};
let poll;
onAuthStateChanged(auth,async user=>{
  if(!user){location.replace('/?login=1');return;}
  if((user.email||'').toLowerCase()!==ADMIN_EMAIL){await signOut(auth);location.replace('/?login=1&denied=1');return;}
  window.dispatchEvent(new Event('firebase-ready'));
  await loadRequests();poll=setInterval(loadRequests,15000);
});
