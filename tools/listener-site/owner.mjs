import {createListenerBridge} from './listener-bridge.mjs';

// This adapter is only for new sites. Never accept the verifier as a bearer token.
export async function owner(request, db, verifier) {
  const header = request.headers.get('authorization') || '';
  if (typeof verifier !== 'string' || !/^[a-f0-9]{64}$/.test(verifier) || !/^Bearer [a-f0-9]{64}$/.test(header))
    return new Response(null,{status:401});
  const token = header.slice(7);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token)));
  let diff = 0;
  for(let i=0;i<32;i++) diff |= digest[i] ^ parseInt(verifier.slice(i*2,i*2+2),16);
  if (diff) return new Response(null,{status:401});
  return createListenerBridge({db,token})(request);
}
