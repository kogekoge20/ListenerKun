// Store broadcaster appearance and emoji permission only; never restore participation or identities.
const fs=require('node:fs'),path=require('node:path');
function createSettingsStore(directory){
 const file=path.join(directory,'scene.json');
 const permission=path.join(directory,'emoji.json');
 return{
  loadEffects(){
   try{
    const data=JSON.parse(fs.readFileSync(permission,'utf8'));
    if(typeof data.effects!=='boolean')throw new Error('invalid_permission');
    return data.effects;
   }catch(e){if(e.code==='ENOENT')return false;throw e;}
  },
  saveEffects(effects){
   fs.mkdirSync(directory,{recursive:true});
   fs.writeFileSync(permission+'.tmp',JSON.stringify({effects}),{mode:0o600});
   fs.renameSync(permission+'.tmp',permission);
  },
  load(){try{if(fs.statSync(file).size>4096)throw new Error('settings_too_large');const value=JSON.parse(fs.readFileSync(file,'utf8'));if(value.version!==1||!value.scene)throw new Error('settings_version');return value.scene;}catch(e){if(e.code==='ENOENT')return null;throw new Error('saved_scene_invalid');}},
  save(scene){fs.mkdirSync(directory,{recursive:true});const temporary=file+'.tmp';try{fs.writeFileSync(temporary,JSON.stringify({version:1,scene},null,2),{mode:0o600});fs.renameSync(temporary,file);}finally{try{fs.unlinkSync(temporary)}catch(e){if(e.code!=='ENOENT')throw e}}}
 };
}
module.exports={createSettingsStore};
