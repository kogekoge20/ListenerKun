// Small bounded diagnostic log. Callers supply codes/numbers, never URLs or secrets.
const fs=require('node:fs'),path=require('node:path');
const allowed=new Set(['reason','exit_code','delay_ms','failures','http_status','error','gap_ms','elapsed_ms','opened','enabled']);
function createConnectionLog(directory){
 return (event,fields={})=>{try{
  if(!/^[a-z0-9-]{1,60}$/.test(event))return;
  const safe={};for(const [key,value]of Object.entries(fields))if(allowed.has(key)&&(typeof value==='number'&&Number.isFinite(value)||typeof value==='boolean'||typeof value==='string'&&/^[a-zA-Z0-9_.-]{1,80}$/.test(value)))safe[key]=value;
  fs.mkdirSync(directory,{recursive:true});const file=path.join(directory,'connection.log');if(fs.existsSync(file)&&fs.statSync(file).size>65536)fs.renameSync(file,file+'.previous');
  fs.appendFileSync(file,JSON.stringify({at:new Date().toISOString(),event,...safe})+'\n');
 }catch{}};
}
module.exports={createConnectionLog};
