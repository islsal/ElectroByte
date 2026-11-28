import{mkdtemp,writeFile,readFile,readdir,rm}from'node:fs/promises';import{join}from'node:path';import{tmpdir,homedir}from'node:os';import{execFile}from'node:child_process';import{promisify}from'node:util';
const run=promisify(execFile);
export function isHeic(buffer){if(buffer.length<16||buffer.toString('ascii',4,8)!=='ftyp')return false;const brands=buffer.toString('ascii',8,Math.min(buffer.length,64));return /heic|heix|hevc|hevx|mif1|msf1/.test(brands);}
function executable(){return process.env.HEIF_CONVERT_BIN||(process.platform==='win32'?join(homedir(),'.cache','codex-runtimes','codex-primary-runtime','dependencies','native','libheif','libheif','bin','heif-convert.exe'):'heif-convert');}
export async function convertHeic(buffer){
 const dir=await mkdtemp(join(tmpdir(),'electrobyte-heic-'));
 try{const input=join(dir,'input.heic'),output=join(dir,'output.jpg');await writeFile(input,buffer);await run(executable(),['--quiet','-q','85',input,output],{timeout:45000,maxBuffer:1024*1024,windowsHide:true});const files=(await readdir(dir)).filter(n=>/^output(?:-\d+)?\.jpg$/.test(n)).sort();if(!files.length)throw Error();const jpeg=await readFile(join(dir,files[0]));if(jpeg.length>20*1024*1024||jpeg[0]!==255||jpeg[1]!==216)throw Error();return jpeg;
 }catch(e){throw Object.assign(Error(e.code==='ENOENT'?'На сервере не найден конвертер HEIC. Установите libheif или задайте HEIF_CONVERT_BIN.':'Не удалось преобразовать HEIC. Попробуйте другое фото или отправьте его в Telegram как обычную фотографию.'),{status:400});}
 finally{await rm(dir,{recursive:true,force:true});}
}
