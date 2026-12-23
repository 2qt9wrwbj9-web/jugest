import {createHash,createPublicKey,verify} from 'node:crypto';

// An administrator's key that lives in one iPhone's Secure Enclave. It signs these exact lines, which no other flow uses.
export const DEVICE_KEY='device-key';
export const deviceMessage=(kind,origin,...parts)=>['JUGEST device '+kind+' v1',origin,...parts].join('\n');
const bytes=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,200}$/.test(value)?Buffer.from(value,'base64url'):null;
export function devicePoint(value){
  const raw=Buffer.isBuffer(value)||value instanceof Uint8Array?Buffer.from(value):bytes(value);
  if(raw?.length!==65||raw[0]!==4)return null;
  try{createPublicKey({format:'jwk',key:{kty:'EC',crv:'P-256',x:raw.subarray(1,33).toString('base64url'),y:raw.subarray(33).toString('base64url')}});return raw}catch{return null}
}
export const deviceKeyId=raw=>'device:'+createHash('sha256').update(raw).digest('base64url');
export function deviceSigned(value,message,signature){
  const raw=devicePoint(value),proof=bytes(signature);if(!raw||!proof)return false;
  const key=createPublicKey({format:'jwk',key:{kty:'EC',crv:'P-256',x:raw.subarray(1,33).toString('base64url'),y:raw.subarray(33).toString('base64url')}});
  try{return verify('sha256',Buffer.from(message),key,proof)}catch{return false}
}
