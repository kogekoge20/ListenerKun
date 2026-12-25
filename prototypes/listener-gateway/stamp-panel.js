(() => {
 'use strict';const admin=document.body.dataset.role==='admin',root=document.createElement('section');root.className='control-panel stamp-panel';root.id='stamp-panel';document.querySelector('main').append(root);
 const heading=document.createElement('h2');heading.textContent=admin?'スタンプの管理':'スタンプ';root.append(heading);
 const status=document.createElement('p');status.className='stamp-status';status.id='stamp-status';status.setAttribute('role','status');root.append(status);
 const grid=document.createElement('div');grid.className='stamp-grid';grid.id='stamp-grid';root.append(grid);
 const libraryTitle=document.createElement('h3');if(admin)root.insertBefore(libraryTitle,grid);
 let current=null,revision='',busy=false,submitting=false,settingsForm=null,reviewList=null,manager=null,selectedId=null;
 const gateway=()=>window.listenerGateway;
 const base64=async file=>{const bytes=new Uint8Array(await file.arrayBuffer());let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s);};
 function soundBadge(){const badge=document.createElement('span');badge.className='stamp-sound-badge';badge.textContent='音付き';return badge;}
 async function post(route,data,success){if(busy)return false;busy=true;status.dataset.notice='true';try{await gateway().request(route,data);status.textContent=success;try{await gateway().refresh();revision='';render(gateway().snapshot());}catch{status.textContent=success+' 一覧の更新は「更新」を押してください。';}return true;}catch(e){status.textContent=e.message;return false;}finally{busy=false;}}
 function input(label,type,value){const box=document.createElement('label');box.textContent=label;const field=document.createElement('input');field.type=type;if(type==='checkbox')field.checked=!!value;else field.value=value??'';box.append(field);return {box,field};}
 function text(value){const p=document.createElement('p');p.textContent=value;return p;}
 function formButton(label,handler){const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=handler;return b;}
 function openManager(id){
  const stamps=current.stamps,record=stamps.records.find(r=>r.id===id)||stamps.catalog.find(r=>r.id===id);if(!record)return;selectedId=id;manager.replaceChildren();
  const title=document.createElement('h3');title.id='stamp-manager-title';title.textContent=record.name;const preview=listenerStampArt.element(record,{animate:stamps.settings.animation,faceless:!!stamps.settings.faceless});preview.classList.add('stamp-manager-preview');
  const close=formButton('閉じる',()=>manager.close());close.className='stamp-manager-close';manager.append(close,title,preview);
  const send=formButton('このスタンプを画面に出す',async()=>{if(await post('/api/stamp-admin-send',{epoch:current.epoch,request_id:crypto.randomUUID(),stampId:id},'「'+record.name+'」を画面に送りました。'))feedback.textContent='画面に送りました。';else feedback.textContent=status.textContent;});send.id='stamp-manager-send';send.disabled=!current.enabled||!!current.test||!stamps.settings.enabled||!stamps.catalog.some(r=>r.id===id);manager.append(send);
  const feedback=text('');feedback.setAttribute('role','status');
  if(!current.enabled||!stamps.settings.enabled)manager.append(text('参加受付とスタンプをONにすると送信できます。'));
  const fields=document.createElement('fieldset');fields.className='stamp-form stamp-edit-fields';
  const name=record.builtin?null:input('スタンプ名','text',record.name);
  const sound=record.builtin?null:input('この音声を採用する','checkbox',record.soundApproved);
  if(name){
   name.field.id='stamp-manager-name';name.field.maxLength=40;name.field.required=true;
   sound.field.id='stamp-manager-sound-enabled';sound.field.disabled=!record.sound;
   fields.append(name.box,text('出所・利用許可：'+record.source),sound.box);
  }
  const volume=input('このスタンプの音量（%）','number',record.volume??100);
  volume.field.id='stamp-manager-volume';volume.field.min=0;volume.field.max=200;volume.field.step=1;volume.field.required=true;
  const audio=document.createElement('audio');audio.hidden=true;audio.preload='none';
  const playbackVolume=()=>Math.min(1,(current.stamps.settings.volume/100)*(volume.field.valueAsNumber/100));
  const listen=formButton('この音量で試聴',()=>{
   if(!volume.field.reportValidity())return;
   audio.pause();
   const gain=playbackVolume();
   if(!gain){feedback.textContent='現在の音量設定では無音です。';return;}
   audio.src=(record.builtin||sound?.field.checked?record.sound:null)||'/api/stamp-media/builtin-pop/sound';
   audio.volume=gain;feedback.textContent='';
   audio.play().catch(()=>{feedback.textContent='音声を試聴できませんでした。';});
  });
  volume.field.oninput=()=>{if(volume.field.validity.valid&&!audio.paused)audio.volume=playbackVolume();};
  fields.append(volume.box,text('100%は全体音量のまま、0%は無音。再生音量の上限は100%です。'),listen,audio);
  const action=async kind=>{
   if(fields.disabled||busy||kind!=='delete'&&(!volume.field.reportValidity()||name&&!name.field.reportValidity()))return;
   const data={id,action:kind,volume:volume.field.valueAsNumber};
   if(name){data.name=name.field.value;data.sound=sound.field.checked;}
   if(kind==='delete'){delete data.volume;delete data.name;}
   fields.disabled=true;close.disabled=true;feedback.textContent='';
   try{
    if(await post('/api/stamp-review',data,kind==='delete'?'スタンプを削除しました。':'スタンプを更新しました。'))manager.close();
    else feedback.textContent=status.textContent;
   }finally{fields.disabled=false;close.disabled=false;}
  };
  fields.append(formButton('変更を保存',()=>action('update')));
  if(name)fields.append(formButton(record.status==='approved'?'非公開にする':'承認して公開',()=>action(record.status==='approved'?'hide':'approve')),formButton('削除する',()=>action('delete')));
  manager.append(fields);
  manager.append(feedback);if(!manager.open)manager.showModal();
 }
 if(admin){
  settingsForm=document.createElement('form');settingsForm.className='stamp-form';const settings={};
  for(const [key,label,type,initial]of [['enabled','スタンプを許可','checkbox',true],['submissions','リスナーからの素材申請を許可','checkbox',true],['animation','アニメーションを有効にする','checkbox',true],['faceless','標準スタンプは顔なし（目・鼻・口なし）','checkbox',true],['sound','OBSでスタンプ音を再生','checkbox',false],['volume','音量（0～100%）','number',30],['size','表示サイズ（60～200px）','number',110],['duration','表示時間（1000～6000ms）','number',4000],['cooldown','1人の送信間隔（2000～30000ms）','number',4000]]){
   const {box,field}=input(label,type,initial);field.dataset.stampSetting=key;settings[key]=field;if(type==='number'){const limits={volume:[0,100],size:[60,200],duration:[1000,6000],cooldown:[2000,30000]}[key];field.min=limits[0];field.max=limits[1];field.required=true;}settingsForm.append(box);
  }
  const save=document.createElement('button');save.textContent='スタンプ設定を保存';settingsForm.append(save);settingsForm.onsubmit=e=>{e.preventDefault();const data={};for(const [key,field]of Object.entries(settings))data[key]=field.type==='checkbox'?field.checked:Number(field.value);post('/api/stamp-settings',data,'スタンプ設定を保存しました。');};const settingsDetails=document.createElement('details');settingsDetails.id='stamp-settings-details';const settingsSummary=document.createElement('summary');settingsSummary.textContent='スタンプ全体の設定';settingsDetails.append(settingsSummary,settingsForm);root.append(settingsDetails);
  const audioStatus=text('');audioStatus.id='stamp-audio-status';root.append(audioStatus);root.append(text('専用SEがないスタンプは「ポコッ」という出現音になります。音はOBS用の共通表示だけで再生し、手元表示・管理プレビュー・操作パネルは無音です。下のボタンで出現音と拍手を試聴できます。'));
  const sound=document.createElement('audio');sound.controls=true;sound.preload='none';sound.src='/api/stamp-media/builtin-clap/sound';root.append(formButton('出現音を試聴',()=>{sound.src='/api/stamp-media/builtin-pop/sound';sound.play().catch(()=>{status.textContent='音声を再生できませんでした。';});}),formButton('拍手SEを試聴',()=>{sound.src='/api/stamp-media/builtin-clap/sound';sound.play().catch(()=>{status.textContent='音声を再生できませんでした。';});}),sound);
  if(document.body.classList.contains('embedded')){
   const faceNote=document.createElement('p');faceNote.id='stamp-face-note';faceNote.className='note';
   root.insertBefore(faceNote,libraryTitle);
   const group=document.createElement('section');group.className='control-panel';group.id='stamp-options';
   const first=Array.from(root.children).indexOf(settingsDetails);
   group.append(...Array.from(root.children).slice(first));
   const info=document.createElement('p');info.className='note';info.id='option-message';group.append(info);
   new MutationObserver(()=>info.textContent=status.textContent).observe(status,{childList:true,subtree:true});
   settingsSummary.textContent='スタンプの表示・音・受付設定';
   root.before(group);
   const advanced=document.createElement('details');advanced.id='obs-tools';advanced.className='control-panel';
   advanced.innerHTML='<summary>詳細設定 · OBS負荷試験（共通表示に反映）</summary>';
   advanced.append(document.getElementById('obs-load'));group.after(advanced);
   window.showControlTab=tab=>{
    // Hiding the panel alone leaves a modal dialog blocking the entire document.
    if(tab!==2&&manager?.open){
     manager.querySelectorAll('audio').forEach(audio=>audio.pause());
     manager.close();
    }
    document.body.dataset.tab=String(tab);
    window.scrollTo(0,0);
    if(tab===1)window.dispatchEvent(new Event('resize'));
   };
   // Native navigation completion selects the initial tab.
  }
  reviewList=document.createElement('div');reviewList.id='stamp-reviews';root.append(reviewList);
  manager=document.createElement('dialog');manager.id='stamp-manager';manager.setAttribute('aria-labelledby','stamp-manager-title');manager.addEventListener('close',()=>{selectedId=null;manager.querySelector('audio')?.pause();});root.append(manager);
  manager.addEventListener('cancel',event=>{if(manager.querySelector('.stamp-edit-fields:disabled'))event.preventDefault();});
 }else{
  const details=document.createElement('details');details.id='stamp-submit-details';const summary=document.createElement('summary');summary.textContent='スタンプ素材を申請する';details.append(summary);
  const form=document.createElement('form');form.className='stamp-form';form.id='stamp-submit-form';const name=input('スタンプ名（40文字まで）','text',''),image=input('画像・アニメ：PNG / GIF / WebP、1MB・1024px以内。アニメは8秒以内','file',''),sound=input('音（任意）：16bit PCM WAV、5秒・512KB以内','file',''),source=input('素材の出所・使用許可について（管理者だけに表示）','text',''),declaration=input('自作、またはこの配信で画像・音を使用・公開する許可を得た素材です','checkbox',false);
  name.field.maxLength=40;name.field.required=true;name.field.id='stamp-name';image.field.accept='image/png,image/gif,image/webp';image.field.required=true;image.field.id='stamp-image';sound.field.accept='audio/wav,.wav';sound.field.id='stamp-sound';source.field.maxLength=300;source.field.required=true;source.field.id='stamp-source';declaration.field.required=true;declaration.field.id='stamp-declaration';
  form.append(name.box,image.box,sound.box,source.box,declaration.box);const send=document.createElement('button');send.textContent='承認待ちへ送る';form.append(send);details.append(form,text('画像と音は管理者の確認後に公開します。申請は1日3件まで。ファイルを変える場合は新しく申請してください。'));root.append(details);
  const receipt=text('');receipt.id='stamp-submit-status';receipt.setAttribute('role','status');receipt.setAttribute('aria-live','polite');form.append(receipt);
  form.onsubmit=async e=>{
   e.preventDefault();if(busy||submitting)return;const img=image.field.files[0],se=sound.field.files[0];if(!img||img.size>1048576||se?.size>524288){receipt.dataset.state='error';receipt.textContent='画像は1MB、音声は512KB以内にしてください。';return;}
   submitting=true;busy=true;send.disabled=true;send.textContent='送信中…';receipt.dataset.state='sending';receipt.textContent='申請を送信しています。そのままお待ちください。';
   try{const label=name.field.value;await gateway().request('/api/stamp-submit',{name:label,image:await base64(img),sound:se?await base64(se):null,source:source.field.value,declaration:declaration.field.checked});receipt.dataset.state='success';receipt.textContent='「'+label+'」の申請を受け付けました。配信者の承認をお待ちください。もう一度送る必要はありません。';form.reset();try{await gateway().refresh();}catch{}receipt.scrollIntoView({block:'nearest',behavior:'smooth'});}
   catch(e){receipt.dataset.state='error';receipt.textContent=['TimeoutError','AbortError','TypeError'].includes(e.name)?'送信結果を確認できませんでした。重複を避けるため、再送する前に配信者へ確認してください。':e.message;}
   finally{submitting=false;busy=false;send.textContent='承認待ちへ送る';revision='';render(gateway().snapshot());}
  };
 }
 function render(state){
  current=state;const stamps=state?.stamps;if(!stamps){status.textContent='スタンプを使うには配信者側で「まとめて停止 → まとめて準備」を行ってください。';return;}
  const key=JSON.stringify([stamps.revision,state.enabled,state.joined,state.test?.count]);if(revision===key)return;revision=key;
  grid.setAttribute('aria-label',admin?'使用可能なスタンプ':'押すと送れるスタンプ');
  grid.replaceChildren(...stamps.catalog.map(record=>{const b=document.createElement('button');b.type='button';b.dataset.stamp=record.id;b.title=record.name;b.setAttribute('aria-label',record.name+(record.sound?'（音付き）':'')+(admin?'の管理を開く':'を送る'));b.append(listenerStampArt.element(record,{animate:false,faceless:!!stamps.settings.faceless}),text(record.name));if(record.sound)b.append(soundBadge());b.disabled=!admin&&(!state.enabled||!state.joined||!!state.test||!stamps.settings.enabled);b.onclick=()=>admin?openManager(record.id):post('/api/stamp',{epoch:current.epoch,request_id:crypto.randomUUID(),stampId:record.id},'スタンプを送りました。');return b;}));
  if(!admin){const form=document.getElementById('stamp-submit-form');form.querySelector('button').disabled=submitting||!state.enabled||!state.joined||!stamps.settings.submissions||!!state.test;if(!status.dataset.notice)status.textContent=state.enabled&&state.joined?'サムネイルを押すと、スタンプを送れます。':'参加受付がONになったら、先に「参加する」を押してください。';return;}
  libraryTitle.textContent='使用可能なスタンプ（'+stamps.catalog.length+'）';
  const faceNote=document.getElementById('stamp-face-note');
  if(faceNote)faceNote.textContent='標準スタンプは'+(stamps.settings.faceless?'顔なし':'顔付き')+'です。変更は「表示設定」→「スタンプの表示・音・受付設定」で行えます。';
  if(!status.dataset.notice)status.textContent='使用可能：'+stamps.catalog.length+'件。サムネイルを押すと送信・編集できます。';
  document.getElementById('stamp-audio-status').textContent=stamps.settings.sound?'スタンプ音：ON（音量 '+stamps.settings.volume+'%）':'スタンプ音：OFF — 音を出すには上のチェックをONにして保存してください。';
  if(!settingsForm.contains(document.activeElement))for(const field of settingsForm.querySelectorAll('[data-stamp-setting]'))if(field.type==='checkbox')field.checked=stamps.settings[field.dataset.stampSetting];else field.value=stamps.settings[field.dataset.stampSetting];
  const pending=stamps.records.filter(r=>r.status==='pending'),hidden=stamps.records.filter(r=>r.status==='hidden');reviewList.replaceChildren();const pendingTitle=document.createElement('h3');pendingTitle.textContent='承認待ち（'+pending.length+'）';reviewList.append(pendingTitle);if(!pending.length)reviewList.append(text('いま承認待ちの申請はありません。'));
  if(faceNote&&!hidden.length)reviewList.append(text('非公開のスタンプはありません。'));
  for(const record of pending){const card=document.createElement('div');card.className='stamp-review-card';card.dataset.review=record.id;const title=document.createElement('h3');title.textContent=record.name+' — 承認待ち';card.append(title,listenerStampArt.element(record,{animate:false}),text('出所・利用許可：'+record.source));const allow=input('音声も採用する','checkbox',record.soundApproved);allow.field.disabled=!record.sound;card.append(allow.box);if(record.sound){const a=document.createElement('audio');a.controls=true;a.preload='none';a.src=record.sound;card.append(a);}
   for(const [action,label]of [['approve','承認して公開'],['hide','非公開にする'],['delete','削除する']])card.append(formButton(label,()=>post('/api/stamp-review',{id:record.id,action,sound:allow.field.checked},'スタンプの公開状態を更新しました。')));card.append(formButton('詳細・音声を編集',()=>openManager(record.id)));reviewList.append(card);
  }
  if(hidden.length){const details=document.createElement('details'),summary=document.createElement('summary'),list=document.createElement('div');summary.textContent='非公開のスタンプ（'+hidden.length+'）';list.className='stamp-grid';list.id='stamp-hidden-grid';for(const r of hidden){const b=formButton('',()=>openManager(r.id));b.setAttribute('aria-label',r.name+'の管理を開く');b.append(listenerStampArt.element(r,{animate:false}),text(r.name));list.append(b);}details.append(summary,list);reviewList.append(details);}
  if(manager.open){if(!stamps.catalog.some(r=>r.id===selectedId)&&!stamps.records.some(r=>r.id===selectedId))manager.close();else document.getElementById('stamp-manager-send').disabled=!state.enabled||!!state.test||!stamps.settings.enabled||!stamps.catalog.some(r=>r.id===selectedId);}
 }
 window.addEventListener('listener-state',e=>render(e.detail));render(gateway()?.snapshot());
})();
