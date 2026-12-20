import test from 'node:test';
import assert from 'node:assert/strict';
import '../../machine-names.js';
test('collector groups medal and smart editions within the same Hana title',()=>{
 for(const [key,name] of Object.entries({dragon:'ドラゴンハナハナ閃光',houou:'ハナハナホウオウ天翔',king:'キングハナハナ',newkingv:'ニューキングハナハナV',star:'スターハナハナ'})){
   for(const label of [name+'-25',name+'-30','スマート沖スロ '+name,'L'+name])assert.equal(globalThis.JugestMachineNames.resolve(label),key,label);
 }
 for(const [name,key] of [['Lドラゴンハナハナ','dragon'],['S ハナハナホウオウ-30','houou'],['ハナハナ',null]])assert.equal(globalThis.JugestMachineNames.resolve(name),key);
});
