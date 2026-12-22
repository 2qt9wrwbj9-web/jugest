import {storeMetadata} from '../store-access.mjs';

const PIA_SOURCE='pia-public-ranking-top';

// A store ID is derived from a public URL or supplied by the client, so it never
// proves ownership. Only the channel that already owns a store may write to it.
export function storeOwnershipConflict(db,{storeId,channelId='',source=''}={}){
  const row=db.prepare('SELECT source_metadata_json FROM stores WHERE id=?').get(storeId);
  if(!row)return false;
  const metadata=storeMetadata(row.source_metadata_json);
  const owner=String(metadata.collectorChannelId??'').trim();
  if(owner&&owner!==String(channelId??'').trim())return true;
  return metadata.source===PIA_SOURCE&&source!==PIA_SOURCE;
}

export function assertStoreOwnership(db,input){
  if(!storeOwnershipConflict(db,input))return;
  throw Object.assign(new Error('この店舗は別の連携で管理されています'),{code:'store_owner_conflict',status:409});
}
