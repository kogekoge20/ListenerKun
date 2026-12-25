(() => {
 'use strict';
 const key='rescomget.listener.preferences.v1',kinds=listenerAppearance.kinds;
 const colors=['#80c4a3','#edb568','#87b8d7','#c5a6d8','#e99e9c','#b9c777'];
 const defaults={version:1,kind:'human',color:colors[0],recent:[],favorites:['❤️','✨','👍','😂','😮','😭','🙏','🎉','🍔','🐾','🔥','💤']};
 function clean(value){
  const v=value&&typeof value==='object'&&value.version===1?value:{};
  const emojiList=(list,fallback,max)=>Array.isArray(list)?[...new Set(list.filter(x=>window.listenerEmoji.isSingle(x)).map(x=>x.trim()))].slice(0,max):[...fallback];
  const kind=kinds.includes(v.kind)?v.kind:defaults.kind;
  return {version:1,kind,variant:listenerAppearance.normalize(kind,v.variant),color:colors.includes(v.color)?v.color:defaults.color,recent:emojiList(v.recent,[],16),favorites:emojiList(v.favorites,defaults.favorites,24)};
 }
 function editor(host,prefs,onChange){
  const details=document.createElement('details');details.className='control-panel emoji-library';
  const title=document.createElement('summary');title.textContent='よく使う絵文字を登録・編集';
  const note=document.createElement('p');note.className='intro';note.textContent='最大24個。このブラウザに保存します。履歴は最近16個を保持します。受付OFFでも編集できます。';
  const list=document.createElement('div');list.className='recent-emojis';list.id='saved-emoji-editor';
  const recent=document.createElement('div');recent.className='recent-emojis';recent.id='save-recent-emojis';
  const form=document.createElement('form');form.className='emoji-input';
  const input=document.createElement('input');input.maxLength=32;input.placeholder='登録したい絵文字を1つ';input.setAttribute('aria-label','登録する絵文字');input.id='saved-emoji-input';
  const add=document.createElement('button');add.textContent='登録';
  const status=document.createElement('p');status.setAttribute('role','status');status.id='saved-emoji-status';
  function change(value){const emoji=value.trim();if(!listenerEmoji.isSingle(emoji)){status.textContent='絵文字を1つ入力してください。';return}
   if(prefs.favorites.includes(emoji)){status.textContent='登録済みです。';return}
   if(prefs.favorites.length>=24){status.textContent='最大24個です。使わない登録を削除してください。';return}
   prefs.favorites.push(emoji);input.value='';onChange();refresh();status.textContent='登録しました。';
  }
  function chip(emoji,label,action){const b=document.createElement('button');b.type='button';b.textContent=emoji+label;b.setAttribute('aria-label',emoji+(label===' ×'?'の登録を削除':'を登録'));b.onclick=action;return b;}
  function refresh(){list.replaceChildren(...prefs.favorites.map(emoji=>chip(emoji,' ×',()=>{prefs.favorites=prefs.favorites.filter(e=>e!==emoji);onChange();refresh();status.textContent='登録を削除しました。';})));
   const label=document.createElement('small');label.textContent='履歴から登録（＋を押すと保存。送信はしません）';recent.replaceChildren(label,...prefs.recent.filter(e=>!prefs.favorites.includes(e)).map(e=>chip(e,' ＋',()=>change(e))));
  }
  form.append(input,add);form.onsubmit=e=>{e.preventDefault();change(input.value)};
  details.append(title,note,list,recent,form,status);host.after(details);refresh();return {refresh};
 }
 window.listenerPreferences={colors,recentLimit:16,editor,read(){try{const raw=localStorage.getItem(key);return clean(raw&&raw.length<=8192?JSON.parse(raw):null)}catch{return clean(null)}},save(value){try{localStorage.setItem(key,JSON.stringify(clean(value)));return true}catch{return false}}};
})();
