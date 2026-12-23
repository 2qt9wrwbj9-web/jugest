import {storeMetadata} from './store-access.mjs';

const COLLECTED='collector365-v1';
const EARLIER=new Set(['ana-slo-ios-relay','mankatsu7']);
const SUFFIX=/\s*[〔【［[（(]\s*収集\s*(?:[・･]\s*貸出区分\s*要確認)?\s*[〕】］\]）)]\s*$/u;

// Width, case, spaces and a final 店 do not make another store. 本店 does.
export function storeNameKey(name){
  const key=String(name??'').replace(SUFFIX,'').normalize('NFKC').toLowerCase().replace(/\s/g,'');
  return key.length>3&&key.endsWith('店')&&!key.endsWith('本店')?key.slice(0,-1):key;
}

// Stores registered before the server collected by itself carry another ID. Nothing is moved or deleted:
// they are read as the earlier history of the collected store with the same owner and the same name.
export function storeTwins(rows){
  const collected=new Map(),earlier=new Map(),main=new Map();
  const key=(row,metadata)=>{const channel=String(metadata.collectorChannelId??'').trim(),name=storeNameKey(row.name);return channel&&name?channel+'\0'+name:''};
  const items=rows.map(row=>({row,metadata:storeMetadata(row.source_metadata_json)}));
  for(const {row,metadata} of items){
    if(metadata.source!==COLLECTED)continue;
    const k=key(row,metadata);if(k)collected.set(k,collected.has(k)?null:row.id);   // two collected stores of one name: leave them alone
  }
  for(const {row,metadata} of items){
    if(!EARLIER.has(metadata.source))continue;
    const id=collected.get(key(row,metadata));if(!id)continue;
    main.set(row.id,id);earlier.set(id,[...(earlier.get(id)??[]),{id:row.id,name:row.name}]);
  }
  return {mainId:id=>main.get(id)??id,isEarlier:id=>main.has(id),earlier:id=>earlier.get(id)??[]};
}

export const readStoreTwins=db=>storeTwins(db.prepare('SELECT id,name,source_metadata_json FROM stores ORDER BY id').all());
