(() => {
 'use strict';const $=id=>document.getElementById(id),admin=document.body.dataset.role==='admin';
 if(!admin&&!['127.0.0.1','localhost'].includes(location.hostname))document.querySelector('.intro').textContent='配信者が受付ONにしている間だけ参加できます。「参加する」を押して、配信画面のキャラを操作してみてください。映像には配信の遅延があります。';
 let state=null,csrf='',pending=false,timer=null,generation=0,sceneDirty=false,sceneSaveError='',clockOffset=0,prefs=listenerPreferences.read(),updateVariantOptions=()=>{};
 const embedded=admin&&window.chrome?.webview&&window===window.top;
 if(admin){
  document.body.classList.toggle('embedded',!!embedded);
  const section=document.createElement('details');
  section.className='control-panel';section.id='connection-management';
  section.innerHTML='<summary>公開接続の管理</summary><p id="public-status" role="status"></p><input id="public-url" aria-label="公開URL" readonly><p class="note">参加OFFは受付の一時停止です。公開接続を閉じると参加もOFFになり、再開には再接続が必要です。</p><button id="close-public">公開接続を閉じる</button>';
  document.querySelector('main').append(section);
  $('close-public').onclick=()=>operation('/api/public',{origin:null});
  const preview=$('scene-preview');
  try{preview.open=localStorage.getItem('listener.scene.open')!=='no';}catch{}
  preview.ontoggle=()=>{
   try{localStorage.setItem('listener.scene.open',preview.open?'yes':'no');}catch{}
   if(preview.open&&state)render();
  };
 }
 if(admin){const note=document.createElement('p');note.id='settings-status';note.className='note';note.setAttribute('role','status');$('scene-form').after(note);}
 const messages={stamp_cooldown:'少し待ってから次のスタンプをどうぞ。',stamp_declaration_required:'素材の出所と利用許可の確認が必要です。',stamp_submission_limit:'申請は1日3件までです。',raster_required:'画像はPNG・GIF・WebPを選んでください。',pcm_wav_required:'音声は5秒以内の16bit PCM WAVを選んでください。',animation_too_long:'アニメは8秒・200コマまでです。',image_dimensions:'画像は1024×1024以内にしてください。',stamps_disabled:'スタンプは配信者がOFFにしています。',stamp_storage_full:'申請の保管上限に達しています。',test_in_progress:'OBS負荷試験中です。試験を終了してから操作してください。',participation_off:'配信者が受付をOFFにしています。',stale_epoch:'受付が切り替わりました。もう一度参加してください。',not_joined:'「参加する」を押してください。',effect_not_allowed:'ぽんは配信者が許可していません。',room_full:'いまは満員です。',slow_down:'少し待ってからもう一度どうぞ。',command_expired:'時間が経った操作は送信しませんでした。',invalid_emoji:'絵文字を1つ入力してください。'};
 async function api(route,body){const response=await fetch(route,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json','X-CSRF-Token':csrf}:{},body:body?JSON.stringify(body):undefined,cache:'no-store',signal:AbortSignal.timeout(route==='/api/stamp-submit'?20000:5000)});const data=await response.json();if(!response.ok)throw new Error(messages[data.error]||'受付できませんでした。接続を確認してください。');return data;}
 function avatar(kind,color,variant){return kind==='human'?`<svg viewBox="0 0 40 70"><g fill="${color}" stroke="#334c40" stroke-width="2"><circle cx="20" cy="13" r="10"/><rect x="10" y="28" width="20" height="23" rx="8"/><rect x="11" y="49" width="7" height="18" rx="3"/><rect x="22" y="49" width="7" height="18" rx="3"/></g></svg>`:(animalStyle()==='illustrated'&&window.listenerIllustratedAnimals?.icon(kind,variant)||listenerAnimals.icon(kind,variant));}
 function animalStyle(){return (admin?state?.scene?.animalStyle:state?.animalStyle)??'illustrated';}
 function variantName({kind,variant}){
  const style=animalStyle();
  const value=style==='illustrated'?listenerAppearance.illustratedVariant(kind,variant):variant;
  return listenerAppearance.forStyle(kind,style)?.find(([id])=>id===value)?.[1]||kind;
 }
 function renderAvatar(){if(admin)return;updateVariantOptions();$('avatar').innerHTML=avatar(prefs.kind,prefs.color,$('variant')?.value||prefs.variant);const note=$('design-note');if(note)note.textContent=animalStyle()==='illustrated'?'配信画面：イラスト調':'配信画面：プロトタイプ';}
 window.addEventListener('listener-illustrations-ready',()=>{if(admin)render();else renderAvatar();});
 function render(){
  if(!state)return;window.dispatchEvent(new CustomEvent('listener-state',{detail:state}));document.querySelector('main').toggleAttribute('data-off',!state.enabled);
  $('state-title').textContent=state.enabled?'参加受付：ON':'参加受付：OFF';
  $('connection').textContent=admin?(state.enabled?'受付中です。操作は共通表示へ反映します。':'停止中です。リスナーの操作は受付側でも拒否します。'):(state.enabled?(state.joined?'参加中です。操作できます。':'参加できます。下の「参加する」を押してください。'):'配信者がONにするまで待機しています。見た目や絵文字の設定は変更できます。');
  if(admin){$('toggle').disabled=pending||(!state.enabled&&state.connectionMode==='quick'&&!state.publicUrl);$('toggle').textContent=state.enabled?'参加をOFFにする':'参加をONにする';if(!pending)$('effects').checked=state.effects;$('effects').disabled=pending;$('count').textContent=state.count+' / '+state.limit;
   $('public-url').hidden=!!embedded||!(state.fixedPublicUrl||state.publicUrl);$('public-url').value=state.fixedPublicUrl||state.publicUrl||'';$('close-public').disabled=pending||!state.publicUrl;$('public-status').textContent=state.connectionMode==='local'?'ローカル動作確認中です。インターネットには公開していません。':
    state.connectionMode==='quick'?(state.publicUrl?'一時URLを公開中です。参加OFFでもページは開けます。公開を終えるときは「まとめて停止」を押してください。':'一時URLは発行されていません。接続状態を確認してください。'):
    state.publicUrl?'公開パネルを準備済みです。参加受付は上のON/OFFで操作します。':state.fixedPublicUrl?'固定URLは準備済みです。「まとめて準備」で接続してから参加をONにしてください。':state.publicAvailable?'公開URLは発行されていません。':'この起動では外部公開機能を使用していません。';
   if(embedded)window.chrome.webview.postMessage(JSON.stringify({
    count:$('count').textContent,url:state.fixedPublicUrl||state.publicUrl||'',
    rows:state.participants.map(p=>'リスナー '+p.number+'  ·  '+variantName(p)+(p.latest?'   '+(p.latest.emoji||p.latest.action):''))
   }));
   else $('participants').replaceChildren(...state.participants.map(p=>{const row=document.createElement('div');row.className='participant';const icon=document.createElement('span');icon.innerHTML=avatar(p.kind,p.color,p.variant);const text=document.createElement('span');const label=variantName(p);text.textContent='リスナー '+p.number+' ／ '+label+(p.latest?' ／ 受付：'+(p.latest.emoji||p.latest.action):' ／ 参加済み');row.append(icon,text);return row}));
   if(state.renderOrigin&&$('scene-preview').open){const frame=$('render-preview');if(frame.dataset.origin!==state.renderOrigin){frame.src=state.renderOrigin+'/preview';frame.dataset.origin=state.renderOrigin;}$('render-url').value=state.renderOrigin+'/';frame.height=Math.ceil(state.scene.height*Math.max(320,frame.clientWidth)/state.scene.width)+32;}
   if(!sceneDirty&&state.scene)for(const input of document.querySelectorAll('[data-scene]'))if(input.type==='checkbox')input.checked=state.scene[input.dataset.scene];else input.value=state.scene[input.dataset.scene];
   $('settings-status').textContent=state.settingsWarning||sceneSaveError||(sceneDirty?'変更中です。入力が整い次第、自動保存します。':state.settingsPersistent?'表示設定は保存済みです。次回も復元します。参加受付は毎回OFFから始まります。':'この起動では表示設定をディスク保存しません。');
   $('test-status').textContent=state.test?'試験 '+state.test.count+'体・残り '+state.test.remaining+'秒（通常表示は一時休止中）':'通常表示です。';for(const b of document.querySelectorAll('[data-test-count]'))b.disabled=pending||(!state.enabled&&b.dataset.testCount!=='0')||(!state.test&&b.dataset.testCount==='0');
  }else{renderAvatar();$('join').disabled=!state.enabled||!!state.test||pending;$('join').textContent=state.joined?'見た目を反映':'参加する';$('commands').disabled=!state.enabled||!state.joined||!!state.test||pending;$('toss-option').disabled=!state.effects;if(!state.effects)$('delivery').value='bubble';if(state.test)$('connection').textContent='OBS負荷試験中です。終了後に操作できます。';}
 }
 async function refresh(bootstrap=false){if(pending)return;const requestGeneration=generation;try{const next=await api(bootstrap?'/api/session':'/api/state');if(pending||requestGeneration!==generation)return;if(Number.isFinite(next.server_time))clockOffset=next.server_time-Date.now();state=next;if(state.csrf)csrf=state.csrf;render();}catch{$('connection').textContent='受付との接続を確認できません。操作は停止しています。';if(embedded)window.chrome.webview.postMessage(JSON.stringify({count:'',url:'',rows:['接続を確認中です']}));if(!admin){$('join').disabled=true;$('commands').disabled=true;}}}
 function schedule(){clearTimeout(timer);if(document.hidden)return;timer=setTimeout(async()=>{await refresh();schedule()},state?.enabled?1000:5000)}
 async function operation(route,body){if(pending)return false;generation++;pending=true;render();let failed=false;try{const result=await api(route,body);if(admin||route==='/api/join')state=result;else $('result').textContent='操作を受け付けました。';return true;}catch(e){failed=true;$(admin?'connection':'result').textContent=e.message;return false;}finally{pending=false;render();if(failed)await refresh();}}
 $('refresh').onclick=()=>refresh();document.addEventListener('visibilitychange',()=>{clearTimeout(timer);if(!document.hidden)refresh().then(schedule)});
 if(admin){$('toggle').onclick=()=>operation('/api/config',{enabled:!state.enabled,effects:$('effects').checked});$('effects').onchange=()=>operation('/api/config',{enabled:state.enabled,effects:$('effects').checked});}
 if(admin){let saveTimer=null,revision=0,savingScene=false;
  async function saveScene(){clearTimeout(saveTimer);if(!sceneDirty)return;if(pending||savingScene){saveTimer=setTimeout(saveScene,400);return;}if(!$('scene-form').checkValidity()){sceneSaveError='保存できません。入力欄の範囲を確認してください。';render();return;}
   const scene={};for(const input of document.querySelectorAll('[data-scene]'))scene[input.dataset.scene]=input.type==='checkbox'?input.checked:input.tagName==='SELECT'?input.value:Number(input.value);
   if(scene.autoAfter>scene.sleepAfter||scene.sleepAfter>scene.fadeAfter){sceneSaveError='自律再開 → 寝る → 消え始めの順になるよう秒数を設定してください。未保存です。';render();return;}
   const sent=revision;savingScene=true;const ok=await operation('/api/scene',scene);savingScene=false;if(ok&&sent===revision){sceneDirty=false;sceneSaveError='';render();}else if(ok)saveTimer=setTimeout(saveScene,400);else {sceneSaveError='設定を保存できませんでした。接続・入力範囲を確認し「今すぐ適用・保存」で再試行してください。';render();}
  }
  $('scene-form').oninput=e=>{sceneDirty=true;sceneSaveError='';revision++;const sleep=document.querySelector('[data-scene="sleepAfter"]'),fade=document.querySelector('[data-scene="fadeAfter"]');if(e.target===sleep&&sleep.checkValidity()&&Number(sleep.value)>Number(fade.value))fade.value=sleep.value;render();clearTimeout(saveTimer);saveTimer=setTimeout(saveScene,800);};
  $('scene-form').onsubmit=e=>{e.preventDefault();saveScene()};
 }
 if(admin)$('load-tests').onclick=e=>{const button=e.target.closest('[data-test-count]');if(button)operation('/api/test',{count:Number(button.dataset.testCount)})};
 else{
  const designNote=document.createElement('p');designNote.id='design-note';designNote.className='note';$('avatar').closest('.avatar-row').after(designNote);
  const variantLabel=document.createElement('label');variantLabel.textContent='柄・犬種・色';variantLabel.id='variant-label';const variantSelect=document.createElement('select');variantSelect.id='variant';variantSelect.setAttribute('aria-label','柄・犬種・色');variantLabel.append(variantSelect);$('color-label').before(variantLabel);
  $('kind').value=prefs.kind;$('color').value=prefs.color;
  let variantSignature='';
  function variants(force=false){const kind=$('kind').value,style=animalStyle(),signature=kind+':'+style;if(!force&&signature===variantSignature)return;variantSignature=signature;const list=listenerAppearance.forStyle(kind,style);variantSelect.replaceChildren(...list.map(([id,label])=>new Option(label,id)));const preferred=style==='illustrated'?listenerAppearance.illustratedVariant(kind,prefs.variant):listenerAppearance.normalize(kind,prefs.variant);variantSelect.value=list.some(([id])=>id===preferred)?preferred:list[0][0];variantLabel.hidden=list.length<2;}
  updateVariantOptions=variants;
  function save(appearance=false){if(appearance){prefs.kind=$('kind').value;prefs.variant=listenerAppearance.normalize(prefs.kind,variantSelect.value);prefs.color=$('color').value;}const ok=listenerPreferences.save(prefs);$('storage').textContent=ok?'見た目・絵文字はこのブラウザに保存しました。参加は自動再開しません。':'このブラウザでは設定を保存できません。今回の操作は続けられます。';$('color-label').hidden=prefs.kind!=='human';renderAvatar();}
  $('kind').onchange=()=>{variants(true);save(true)};variantSelect.onchange=()=>save(true);$('color').onchange=()=>save(true);variants();save();
  $('join').onclick=()=>operation('/api/join',{epoch:state.epoch,kind:prefs.kind,variant:variantSelect.value,color:prefs.color});
  async function command(action,emoji){if(!state?.enabled||!state.joined||pending)return;const data={epoch:state.epoch,request_id:crypto.randomUUID(),issued_at:Date.now()+clockOffset,action};if(emoji){data.emoji=emoji;data.delivery=$('delivery').value;}const ok=await operation('/api/command',data);if(ok&&emoji){prefs.recent=[emoji,...prefs.recent.filter(e=>e!==emoji)].slice(0,listenerPreferences.recentLimit);save();recent();editor.refresh();}}
  for(const id of ['quick','motions'])$(id).onclick=e=>{const b=e.target.closest('[data-action]');if(b)command(b.dataset.action)};
  function sendEmoji(value){const text=value.trim();if(!listenerEmoji.isSingle(text)){$('result').textContent='絵文字を1つ入力してください。';return}command('emoji',text)}
  function button(text){const b=document.createElement('button');b.type='button';b.textContent=text;b.setAttribute('aria-label',text+'で反応');b.onclick=()=>sendEmoji(text);return b;}
  function recent(){$('recent').replaceChildren(...prefs.recent.map(button))}
  function favorites(){$('emoji-grid').replaceChildren(...prefs.favorites.map(button));}
  favorites();recent();const editor=listenerPreferences.editor($('commands').closest('section'),prefs,()=>{save();favorites()});
  $('emoji-form').onsubmit=e=>{e.preventDefault();sendEmoji($('emoji-input').value)};
 }
 window.listenerGateway={snapshot:()=>state,request:api,refresh:()=>refresh()};
 refresh(true).then(schedule);
})();
