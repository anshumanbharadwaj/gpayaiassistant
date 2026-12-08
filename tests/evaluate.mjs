import {readFile} from 'node:fs/promises';
import {understand} from '../core/intent.mjs';
import {BankingMachine} from '../core/banking.mjs';

const file=new URL('../data/evaluation.jsonl',import.meta.url);
const examples=(await readFile(file,'utf8')).trim().split('\n').map(line=>JSON.parse(line));
const counts={intent:{correct:0,total:0},amount:{correct:0,total:0},recipient:{correct:0,total:0},bank:{correct:0,total:0},field:{correct:0,total:0}};
const errors=[];
for(const e of examples){
  const actual=understand(e.text);
  for(const [field,expected] of Object.entries(e)){
    if(!(field in counts))continue;
    counts[field].total++;
    const value=field==='recipient'?(actual.contacts.length===1?actual.contacts[0]:null):actual[field];
    if(value===expected)counts[field].correct++;
    else errors.push({lang:e.lang,text:e.text,field,expected,actual:value});
  }
}
function task(actions,expect){const machine=new BankingMachine();for(const [action,text] of actions)machine.act(action,{text});return machine.view().screen===expect}
const tasks=[
  task([['voice'],['utterance','Check my balance']],'balances'),
  task([['voice'],['utterance','Show transaction history']],'transactions'),
  task([['voice'],['utterance','Open the QR scanner']],'scanner'),
  task([['voice'],['utterance','Send 500 to Ananya'],['utterance','yes'],['utterance','Axis'],['utterance','yes'],['pay'],['verify']],'success')
];
const summary=Object.fromEntries(Object.entries(counts).map(([k,v])=>[k,{...v,accuracy:v.total?Number((100*v.correct/v.total).toFixed(1)):null}]));
console.log(JSON.stringify({dataset:'synthetic held-out evaluation',examples:examples.length,metrics:summary,taskCompletion:{correct:tasks.filter(Boolean).length,total:tasks.length,accuracy:100*tasks.filter(Boolean).length/tasks.length},errors},null,2));
