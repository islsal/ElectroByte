import { createSign } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const encode = value => {
  if (value === null) return { nullValue: null };
  if (typeof value === 'string') return { stringValue: value };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encode) } };
  if (typeof value === 'object') return { mapValue: { fields: Object.fromEntries(Object.entries(value).map(([k,v]) => [k,encode(v)])) } };
  return { nullValue: null };
};
const decode = value => {
  if ('nullValue' in value) return null;
  if ('stringValue' in value) return value.stringValue;
  if ('booleanValue' in value) return value.booleanValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return value.doubleValue;
  if ('timestampValue' in value) return value.timestampValue;
  if ('arrayValue' in value) return (value.arrayValue.values || []).map(decode);
  if ('mapValue' in value) return Object.fromEntries(Object.entries(value.mapValue.fields || {}).map(([k,v]) => [k,decode(v)]));
  return null;
};
const encodeDoc = object => ({ fields: Object.fromEntries(Object.entries(object).map(([k,v]) => [k,encode(v)])) });
const decodeDoc = doc => Object.fromEntries(Object.entries(doc.fields || {}).map(([k,v]) => [k,decode(v)]));
const b64url = value => Buffer.from(value).toString('base64url');

export async function createFirestore({ root, projectId }) {
  const credentialPath = process.env.FIREBASE_SERVICE_ACCOUNT_FILE || resolve(root, 'private/secrets/firebase-service-account.json');
  const credential = JSON.parse(await readFile(credentialPath, 'utf8'));
  if (credential.project_id !== projectId || !credential.client_email || !credential.private_key) throw new Error('Ключ Firebase не соответствует проекту');
  let token = '', tokenUntil = 0;
  async function accessToken() {
    if (token && Date.now() < tokenUntil) return token;
    const now = Math.floor(Date.now()/1000);
    const header = b64url(JSON.stringify({ alg:'RS256', typ:'JWT' }));
    const claim = b64url(JSON.stringify({ iss:credential.client_email, sub:credential.client_email, aud:'https://oauth2.googleapis.com/token', iat:now, exp:now+3600, scope:'https://www.googleapis.com/auth/datastore' }));
    const unsigned = `${header}.${claim}`;
    const signer = createSign('RSA-SHA256'); signer.update(unsigned); signer.end();
    const assertion = `${unsigned}.${signer.sign(credential.private_key).toString('base64url')}`;
    const response = await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion})});
    const result = await response.json();
    if (!response.ok) throw new Error(`Firebase не выдал доступ (${response.status})`);
    token=result.access_token; tokenUntil=Date.now()+Math.max(60,(result.expires_in||3600)-120)*1000; return token;
  }
  const base=`https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;
  async function request(path,method='GET',payload,query='') {
    const response=await fetch(`${base}/${path}${query?`?${query}`:''}`,{method,headers:{authorization:`Bearer ${await accessToken()}`,...(payload?{'content-type':'application/json'}:{})},body:payload?JSON.stringify(payload):undefined});
    if(response.status===404)return null;
    if(!response.ok){const detail=await response.json().catch(()=>({}));throw new Error(`Firebase запрос не выполнен (${response.status}): ${detail.error?.status||'проверьте доступ аккаунта'}`);}
    return response.status===204?null:response.json();
  }
  const docPath=(collection,id)=>`${encodeURIComponent(collection)}/${encodeURIComponent(id)}`;
  return {
    async list(collection){let docs=[],pageToken='';do{const q=new URLSearchParams({pageSize:'1000'});if(pageToken)q.set('pageToken',pageToken);const result=await request(encodeURIComponent(collection),'GET',null,q.toString());if(!result)return{};for(const d of result.documents||[]){const id=decodeURIComponent(d.name.split('/').at(-1));docs.push([id,decodeDoc(d)]);}pageToken=result.nextPageToken||'';}while(pageToken);return Object.fromEntries(docs);},
    async get(collection,id){const result=await request(docPath(collection,id));return result?decodeDoc(result):null;},
    async set(collection,id,value,{merge=false,createOnly=false}={}){let query='';if(merge){const q=new URLSearchParams();for(const field of Object.keys(value))q.append('updateMask.fieldPaths',field);query=q.toString();}if(createOnly)query+=(query?'&':'')+'currentDocument.exists=false';await request(docPath(collection,id),'PATCH',encodeDoc(value),query);},
    async delete(collection,id){await request(docPath(collection,id),'DELETE');}
  };
}
