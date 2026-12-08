import {CONTACTS,understand} from './intent.mjs';

const seedAccounts=[{id:'hdfc',name:'HDFC Bank',last:'5602',balance:12840},{id:'axis',name:'Axis Bank',last:'4066',balance:24560}];
const seedTransactions=[{name:'Emerson Bator',amount:-40,date:'15 October'},{name:'Kaylynn Press',amount:-72,date:'15 October'},{name:'Abram Dokidis',amount:-450,date:'12 October'},{name:'Flipkart',amount:-665,date:'10 October'},{name:'Marley',amount:1000,date:'10 October'}];
const prompts={start:'How can I help you today?',amount:'How much would you like to send?',recipient:'What is the recipient’s name?',daughter:"What is your daughter's name?",confirmContact:'Is this the person you want to pay?',bank:'Which bank account would you like to use?',confirm:'Are these details correct?',correct:'What would you like to change?',ended:'No money was sent.'};
const navPrompts={balances:'Your linked accounts are here. Verify to view your balances. No money will be transferred.',transactions:'Here is your transaction history.',scanner:'The scanner is open. Use the sample QR for this demo.',review:'Please check the name and amount. No money has been sent yet.'};

export class BankingMachine{
  constructor(){this.reset()}
  reset(){
    this.accounts=structuredClone(seedAccounts);this.transactions=structuredClone(seedTransactions);
    this.screen='home';this.stage='start';this.draft={amount:null,recipient:null,bank:null};
    this.candidate=null;this.confirmed=false;this.reviewVersion=null;this.authVersion=null;this.version=0;
    this.authPurpose=null;this.revealed=false;this.paid=null;this.message='';this.paymentCounter=0;
    this.consumed=new Set();this.lastEvent='reset';
  }
  clearDraft(){this.draft={amount:null,recipient:null,bank:null};this.candidate=null;this.confirmed=false;this.reviewVersion=null;this.authVersion=null;this.version++}
  change(field,value){this.draft[field]=value;this.confirmed=false;this.reviewVersion=null;this.authVersion=null;this.version++}
  question(){return this.message||prompts[this.stage]||prompts.start}
  view(){
    return {screen:this.screen,stage:this.stage,draft:{...this.draft,bank:this.accounts.find(a=>a.id===this.draft.bank)?.id||null},
      candidate:this.candidate,confirmed:this.confirmed,authPurpose:this.authPurpose,revealed:this.revealed,
      accounts:this.accounts.map(({balance,...rest})=>({...rest,balance:this.screen==='balances'&&this.revealed?balance:null})),
      transactions:structuredClone(this.transactions),paid:this.paid?structuredClone(this.paid):null,
      message:this.message,question:this.question(),event:this.lastEvent};
  }
  navigate(screen){
    if(screen==='balances')this.revealed=false;
    this.screen=screen;this.message=navPrompts[screen]||'';this.lastEvent='navigate';
  }
  ask(stage,message=''){this.screen='conversation';this.stage=stage;this.message=message;this.lastEvent='question'}
  nextMissing(){
    if(!this.draft.amount)this.ask('amount');
    else if(!this.draft.recipient)this.ask('recipient');
    else if(!this.draft.bank)this.ask('bank');
    else this.ask('confirm');
  }
  selectCandidate(name, family=false){
    this.candidate=name;this.change('recipient',null);
    this.ask('confirmContact',family?'Is this your daughter?':'Is this the person you want to pay?');
  }
  cancel(){this.clearDraft();this.ask('ended');this.lastEvent='cancelled'}
  utter(raw,parsedOverride=null){
    if(this.screen!=='conversation'||this.stage==='ended')return;
    const p=parsedOverride||understand(raw),s=this.stage;
    if(p.intent==='cancel'){this.cancel();return}
    if(p.intent==='repeat'){this.lastEvent='repeat';return}
    if(p.intent==='contacts'){this.ask('recipient');return}
    if(p.intent==='change'){
      if(p.field==='bank'&&p.bank&&s!=='start'){
        this.change('bank',p.bank);
        if(s==='confirmContact'&&this.candidate)this.ask('confirmContact');
        else this.nextMissing();
        return;
      }
      if(p.field){this.change(p.field,null);this.ask(p.field==='recipient'?'recipient':p.field)}
      else this.ask('correct');
      return;
    }
    if(s!=='start'&&s!=='bank'&&p.bank&&/from|use|using|bank|account|बैंक|खात|से|বেংক|পৰা/u.test(p.text)){
      this.change('bank',p.bank);
      if(s==='confirmContact'&&this.candidate)this.ask('confirmContact');
      else this.nextMissing();
      return;
    }
    if(s==='start'){
      if(p.intent==='balance'){this.clearDraft();this.navigate('balances');return}
      if(p.intent==='history'){this.clearDraft();this.navigate('transactions');return}
      if(p.intent==='scan'){this.clearDraft();this.navigate('scanner');return}
      if(p.intent==='send'||(p.intent==='unknown'&&p.contacts.length)){
        if(p.amount)this.change('amount',p.amount);
        if(p.bank)this.change('bank',p.bank);
        if(p.contacts.length===1){this.selectCandidate(p.contacts[0],p.daughter);return}
        if(p.contacts.length>1){this.ask('recipient','I heard more than one name. Which person do you mean?');return}
        if(p.daughter){this.ask('daughter');return}
        this.nextMissing();return;
      }
      this.ask('start',p.reply||'I can help you send money, check a balance, scan a QR code or view transactions. Which would you like?');return;
    }
    if(s==='amount'){
      if(!p.amount){this.ask('amount','Please say or type a valid amount, up to ₹100,000.');return}
      this.change('amount',p.amount);this.nextMissing();return;
    }
    if(s==='recipient'||s==='daughter'){
      if(p.contacts.length===1){
        if(p.amount)this.change('amount',p.amount);
        if(p.bank)this.change('bank',p.bank);
        this.selectCandidate(p.contacts[0],s==='daughter');return;
      }
      this.ask(s,p.contacts.length>1?'I heard more than one name. Which person do you mean?':"I couldn't find that contact. Could you say the name again?");return;
    }
    if(s==='confirmContact'){
      if(p.intent==='yes'&&this.candidate){this.change('recipient',this.candidate);this.candidate=null;this.nextMissing();return}
      if(p.intent==='no'){this.candidate=null;this.ask('recipient');return}
      if(p.contacts.length===1){this.selectCandidate(p.contacts[0]);return}
      this.ask(s,'Please confirm the person, or say another name.');return;
    }
    if(s==='bank'){
      if(!p.bank){this.ask('bank','Please choose HDFC Bank or Axis Bank.');return}
      this.change('bank',p.bank);this.nextMissing();return;
    }
    if(s==='confirm'){
      if(p.amount&&/\b(instead|make it|change to)\b/u.test(p.text)){this.change('amount',p.amount);this.nextMissing();return}
      if(p.intent==='yes'&&this.validDraft()){
        this.confirmed=true;this.reviewVersion=this.version;this.navigate('review');return;
      }
      if(p.intent==='no'){this.ask('correct');return}
      this.ask('confirm','Please confirm these details, or choose Change details.');return;
    }
    if(s==='correct'){
      this.ask('correct','Would you like to change the amount, person or bank account?');return;
    }
  }
  validDraft(){return Number.isFinite(this.draft.amount)&&this.draft.amount>0&&this.draft.amount<=100000&&CONTACTS.some(c=>c.name===this.draft.recipient||this.draft.recipient==='Demo Merchant')&&this.accounts.some(a=>a.id===this.draft.bank)}
  act(action,payload={}){
    this.lastEvent='ignored';
    switch(action){
      case 'reset':this.reset();return;
      case 'home':this.clearDraft();this.navigate('home');return;
      case 'voice':this.clearDraft();this.ask('start');return;
      case 'payManual':this.clearDraft();this.ask('recipient');return;
      case 'utterance':this.utter(payload.text,payload.parsed);return;
      case 'contact':{
        const c=CONTACTS[Number(payload.index)];if(!c)return;this.clearDraft();this.selectCandidate(c.name);return;
      }
      case 'chooseContact':{
        const c=CONTACTS[Number(payload.index)];
        if(c&&this.screen==='conversation'&&['recipient','daughter'].includes(this.stage)){
          this.selectCandidate(c.name,this.stage==='daughter');
        }
        return;
      }
      case 'balances':this.clearDraft();this.navigate('balances');return;
      case 'transactions':this.clearDraft();this.navigate('transactions');return;
      case 'scanner':this.clearDraft();this.navigate('scanner');return;
      case 'demoQR':if(this.screen!=='scanner')return;this.clearDraft();this.change('recipient','Demo Merchant');this.ask('amount');return;
      case 'cancelPay':this.cancel();return;
      case 'pay':
        if(this.screen!=='review'||!this.confirmed||this.reviewVersion!==this.version||!this.validDraft())return;
        this.authPurpose='pay';this.authVersion=this.version;this.navigate('auth');return;
      case 'verifyBalance':if(this.screen!=='balances'||this.revealed)return;this.authPurpose='balance';this.navigate('auth');return;
      case 'verify':
        if(this.screen!=='auth')return;
        if(this.authPurpose==='balance'){this.navigate('balances');this.revealed=true;this.lastEvent='balanceVerified';return}
        if(this.authPurpose!=='pay'||this.authVersion!==this.version||!this.confirmed||!this.validDraft())return;
        {
          const key=`${this.version}:${this.draft.recipient}:${this.draft.amount}:${this.draft.bank}`;
          if(this.consumed.has(key))return;
          const bank=this.accounts.find(a=>a.id===this.draft.bank);
          if(this.draft.amount>bank.balance){this.confirmed=false;this.ask('bank','There is not enough demo balance. Choose another bank account.');return}
          this.consumed.add(key);bank.balance=Math.round((bank.balance-this.draft.amount)*100)/100;
          this.paid={...this.draft,id:`DEMO-${++this.paymentCounter}`};
          this.transactions.unshift({name:this.draft.recipient,amount:-this.draft.amount,date:'Just now',id:this.paid.id});
          this.clearDraft();this.navigate('success');this.lastEvent='paymentSimulated';return;
        }
      case 'unsupported':this.message='This feature is outside the four-task research prototype.';this.lastEvent='notice';return;
    }
  }
}
