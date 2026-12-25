// Original vector poses. Only built-in keys select artwork.
(() => {
 'use strict';
 let serial=0;
 const ink='#362f42';
 const mirror=shape=>shape+'<g transform="translate(200 0) scale(-1 1)">'+shape+'</g>';
 const star=(x,y,r)=>`<g transform="translate(${x} ${y}) scale(${r})"><path class="glint" fill="#ffdd54" stroke="#ed922e" stroke-width="2.8" d="M0-17Q2-2 14 0Q2 2 0 17Q-2 2-14 0Q-2-2 0-17Z"/></g>`;
 const faces={
  clap:'M75 70q6-9 13 0m24 0q6-9 13 0M92 78q8 8 16 0',
  angry:'M73 71l14 7m26 0 14-7M83 84h1m32 0h1M93 91q7-6 14 0',
  happy:'M73 77q6-10 14 0m26 0q8-10 14 0M90 85q10 23 20 0z',
  surprise:'M78 70v6m44-6v6M100 80a6 8 0 1 1-.1 0'
 };
 function svg(key){
  if(!Object.hasOwn(faces,key))return '';
  let body,detail='',fx='',defs='';
  if(key==='clap'){
   body='M100 22C45 22 36 77 66 99Q55 116 62 138C61 149 54 173 73 174Q86 175 94 154Q100 151 106 154Q114 175 127 174C146 173 139 149 138 138Q145 116 134 99C164 77 155 22 100 22Z';
   detail=mirror('<path class="palm" d="M64 104C52 115 62 139 80 133C93 129 100 110 100 98C100 85 87 83 83 95L79 103"/>');
   fx=mirror('<path class="stamp-clap-impact" stroke="#ff9a24" fill="none" stroke-width="6" d="M43 97l-16-9m15 26-20 3m28 12-12 11"/>');
  }else if(key==='angry'){
   body='M100 39C50 39 33 79 61 107C33 117 35 150 56 146Q61 145 65 139C65 150 51 174 73 175Q86 176 95 157H105Q114 176 127 175C149 174 135 150 135 139Q139 145 144 146C165 150 167 117 139 107C167 79 150 39 100 39Z';
   const id='heat-'+(++serial);
   defs='<defs><linearGradient id="'+id+'" x2="0" y2="1"><stop stop-color="#ff4141"/><stop offset=".6" stop-color="#ff8473"/><stop offset="1" stop-color="#fff"/></linearGradient></defs>';
   detail='<path class="stamp-flush" fill="url(#'+id+')" stroke="none" d="M100 42C61 42 44 70 59 99Q73 113 100 104Q127 113 141 99C156 70 139 42 100 42Z"/>'+
    '<path class="vein" stroke="#b9213f" fill="none" d="M116 46q8 2 9-7m8 1q-2 8 7 9m-1 8q-8-2-9 7m-8-1q2-8-7-9"/>'+
    mirror('<path fill="none" d="M65 139q3-6-2-12"/>');
   fx=mirror('<path class="steam" stroke="#82758a" stroke-width="3.5" fill="#fff" d="M75 41Q71 31 61 33C44 37 37 24 43 17Q37 4 55 6Q68 2 71 16Q83 16 78 26Z"/>');
  }else if(key==='happy'){
   body='M100 38C63 38 43 65 58 97Q49 95 37 74C28 57 10 66 17 85Q29 117 61 126L48 145C34 163 54 175 68 164L88 150Q99 154 111 150L134 169C148 180 166 164 153 149L139 126Q171 117 183 85C190 66 172 57 163 74Q151 95 142 97C157 65 137 38 100 38Z';
   fx=star(36,34,1)+star(163,36,.75)+star(21,139,.68)+star(176,136,1)+
    '<path stroke="#f48bad" d="M59 9l3 6m72 0 4-7M17 48l-6-2"/>';
  }else{
   body='M100 34C60 34 39 68 62 101Q48 93 40 70C33 50 13 56 18 78Q25 115 65 129L61 160C59 180 84 181 90 165L97 151H103L110 165C116 181 141 180 139 160L135 129Q175 115 182 78C187 56 167 50 160 70Q152 93 138 101C161 68 140 34 100 34Z';
   fx='<g transform="translate(10 0)"><g class="bang" fill="#ff664d" stroke="#732f42" stroke-width="3.5"><path d="M141 10Q156 3 163 16L146 44L137 40Z"/><circle cx="137" cy="53" r="5"/><path stroke="#ffad32" stroke-width="6" d="M167 41l13-6M40 43 29 29M51 32l-2-13"/></g></g>';
  }
  return `<svg class="stamp-art stamp-art-${key}" viewBox="0 0 200 190" aria-hidden="true">
   ${defs}<ellipse class="ground" cx="100" cy="177" rx="43" ry="6" fill="#44204e" opacity=".15"/>
   <g stroke="${ink}" fill="#fff" stroke-width="5.6" stroke-linejoin="round" stroke-linecap="round">
    <g class="pose"><path class="stamp-silhouette" d="${body}"/>${detail}
     <path class="stamp-face" fill="none" stroke-width="4.6" d="${faces[key]}"/>
    </g>${fx}
   </g></svg>`;
 }
 function element(record,{animate=true,faceless=false}={}){const box=document.createElement('span');box.className='stamp-picture'+(animate?'':' stamp-static')+(faceless?' stamp-faceless':'');if(record.builtin)box.innerHTML=svg(record.builtin);else if(record.image){const image=document.createElement('img');image.src=record.image;image.alt=record.name;image.decoding='async';if(!animate)image.onload=()=>{const canvas=document.createElement('canvas');canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;canvas.getContext('2d').drawImage(image,0,0);box.replaceChildren(canvas);};box.append(image);}return box;}
 window.listenerStampArt={svg,element};
})();
