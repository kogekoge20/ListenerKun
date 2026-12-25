// Local UI study only; browser preferences persist, no remote participation.
(() => {
 'use strict';
 const $=id=>document.getElementById(id);
 const preferences=listenerPreferences.read();
 let output='bubble',recent=preferences.recent;
 function persist(){const state=listenerPreview.snapshot(),p=state.people[state.selected];preferences.recent=recent;listenerPreferences.save({...preferences,kind:p.kind,variant:p.variant,color:p.color,recent});}
 function sync(){
  const permitted=$('allow-effects').checked;
  if(!permitted)output='bubble';
  $('emoji-toss-mode').disabled=!permitted;
  $('emoji-bubble-mode').setAttribute('aria-pressed',String(output==='bubble'));
  $('emoji-toss-mode').setAttribute('aria-pressed',String(output==='toss'));
  $('emoji-permission').textContent=permitted?'絵文字を押すと、選んだ方法でリアクションします。':'ぽんは配信者が許可したときに使えます。';
 }
 function send(value){
  const emoji=value.trim();
  if(!window.listenerEmoji.isSingle(emoji)){$('emoji-error').textContent='絵文字を1つ入力してください。家族や国旗などの組合せも使えます。';return}
  $('emoji-error').textContent='';let accepted=false;
  if(output==='toss'){
   if(!$('allow-effects').checked){sync();return}
   if(![...$('toss-emoji').options].some(o=>o.value===emoji))$('toss-emoji').add(new Option(emoji,emoji));
   $('toss-emoji').value=emoji;const before=listenerPreview.snapshot().effects;$('emoji-toss').click();accepted=listenerPreview.snapshot().effects>before;
  }else accepted=listenerPreview.showEmoji(emoji);
  if(!accepted)return;
  recent=[emoji,...recent.filter(e=>e!==emoji)].slice(0,listenerPreferences.recentLimit);renderRecent();persist();editor.refresh();
 }
 function emojiButton(emoji){const b=document.createElement('button');b.type='button';b.textContent=emoji;b.setAttribute('aria-label',emoji+'で反応');b.onclick=()=>send(emoji);return b;}
 function renderRecent(){const label=document.createElement('small');label.textContent='最近使ったもの';$('recent-emojis').replaceChildren(label,...recent.map(emojiButton));}
 function favorites(){$('emoji-grid').replaceChildren(...preferences.favorites.map(emojiButton));}
 favorites();const editor=listenerPreferences.editor(document.querySelector('.listener-emojis'),preferences,()=>{persist();favorites()});
 $('listener-view').onclick=()=>{
  const active=document.body.classList.toggle('listener-mode');
  $('listener-view').setAttribute('aria-pressed',String(active));$('listener-view').textContent=active?'調整画面へ戻る':'リスナーUIを試す';
  document.querySelector('.listener-notice').hidden=!active;document.querySelector('.listener-emojis').hidden=!active;sync();
 };
 $('emoji-bubble-mode').onclick=()=>{output='bubble';sync()};
 $('emoji-toss-mode').onclick=()=>{if($('allow-effects').checked){output='toss';sync()}};
 $('allow-effects').addEventListener('change',sync);
 $('custom-emoji-form').onsubmit=e=>{e.preventDefault();send($('custom-emoji').value)};
 document.querySelector(`[data-kind="${preferences.kind}"]`).click();
 $('animal-variant').value=preferences.variant;$('animal-variant').dispatchEvent(new Event('change'));
 if(preferences.kind==='human')$('human-colors').querySelectorAll('button')[listenerPreferences.colors.indexOf(preferences.color)].click();
 $('species').addEventListener('click',persist);$('human-colors').addEventListener('click',persist);
 $('animal-variant').addEventListener('change',persist);
 if(recent.length)renderRecent();
 sync();
})();
