import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const here=path.dirname(fileURLToPath(import.meta.url));
export class LocalSpeech{
  constructor(){this.child=null;this.pending=new Map();this.nextId=0;this.lastError='';}
  start(){
    if(this.child)return;
    const python=process.env.MUNSHI_PYTHON||path.resolve(here,'../.venv/bin/python');
    const child=spawn(python,['-u',path.join(here,'worker.py')],{stdio:['pipe','pipe','pipe'],env:{...process.env,HF_HOME:process.env.HF_HOME||path.resolve(here,'../.cache/hf')}});
    this.child=child;
    createInterface({input:child.stdout}).on('line',line=>{
      let result;try{result=JSON.parse(line)}catch{return}
      const item=this.pending.get(result.id);if(!item)return;
      clearTimeout(item.timer);this.pending.delete(result.id);
      result.ok?item.resolve(result):item.reject(new Error(result.error||'Speech worker failed'));
    });
    child.stderr.on('data',chunk=>{this.lastError=String(chunk).slice(-300)});
    child.on('error',error=>{this.lastError=error.message});
    child.on('exit',()=>{this.child=null;for(const item of this.pending.values()){clearTimeout(item.timer);item.reject(new Error(this.lastError||'Speech worker exited'))}this.pending.clear()});
  }
  request(kind,lang,data){
    this.start();
    const id=++this.nextId;
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{this.pending.delete(id);reject(new Error('Local speech timed out'))},90000);
      this.pending.set(id,{resolve,reject,timer});
      try{this.child.stdin.write(JSON.stringify({id,kind,lang,...data})+'\n')}
      catch(error){clearTimeout(timer);this.pending.delete(id);reject(error)}
    });
  }
  close(){this.child?.kill()}
}
