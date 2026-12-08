import test from 'node:test';
import assert from 'node:assert/strict';
import {BankingMachine} from '../core/banking.mjs';
import {understand} from '../core/intent.mjs';

function step(m,action,text){m.act(action,{text});return m.view()}
function ready(){const m=new BankingMachine();step(m,'voice');step(m,'utterance','Send 500 to Ananya');step(m,'utterance','yes');step(m,'utterance','Axis');step(m,'utterance','yes');return m}

test('balance stays hidden until separate verification',()=>{
  const m=new BankingMachine();step(m,'voice');let v=step(m,'utterance','Check my balance');
  assert.equal(v.screen,'balances');assert.ok(v.accounts.every(a=>a.balance===null));
  step(m,'verify');assert.ok(m.view().accounts.every(a=>a.balance===null));
  step(m,'verifyBalance');v=step(m,'verify');assert.equal(v.accounts[0].balance,12840);
  v=step(m,'home');assert.ok(v.accounts.every(a=>a.balance===null));
});

test('four complete workflows navigate to their native screens',()=>{
  for(const [text,screen] of [['Check my balance','balances'],['Show transactions','transactions'],['Scan QR','scanner']]){
    const m=new BankingMachine();step(m,'voice');assert.equal(step(m,'utterance',text).screen,screen);
  }
  const m=ready();assert.equal(m.view().screen,'review');assert.equal(step(m,'pay').screen,'auth');
  const v=step(m,'verify');assert.equal(v.screen,'success');assert.equal(v.transactions[0].amount,-500);
});

test('spoken confirmation never authorizes or executes a payment',()=>{
  const m=ready();const count=m.view().transactions.length;
  step(m,'utterance','yes');step(m,'verify');
  assert.equal(m.view().screen,'review');assert.equal(m.view().transactions.length,count);
  step(m,'pay');assert.equal(m.view().transactions.length,count);
});

test('changing a detail invalidates review and biometric authorization',()=>{
  const m=ready();step(m,'pay');const count=m.view().transactions.length;
  m.change('amount',800);step(m,'verify');
  assert.equal(m.view().transactions.length,count);
  assert.equal(m.view().paid,null);
});

test('verification is idempotent and simulated balances update once',()=>{
  const m=ready();step(m,'pay');step(m,'verify');const count=m.view().transactions.length;
  step(m,'verify');assert.equal(m.view().transactions.length,count);
  step(m,'balances');step(m,'verifyBalance');const v=step(m,'verify');
  assert.equal(v.accounts.find(a=>a.id==='axis').balance,24060);
});

test('cancellation removes draft and cannot fabricate success',()=>{
  const m=ready();let v=step(m,'cancelPay');assert.equal(v.stage,'ended');assert.equal(v.draft.amount,null);
  v=step(m,'pay');assert.equal(v.paid,null);assert.equal(v.transactions.length,5);
});

test('ambiguous contact and unknown amount require clarification',()=>{
  const m=new BankingMachine();step(m,'voice');let v=step(m,'utterance','Send money to Ananya and Priya');
  assert.equal(v.stage,'recipient');assert.equal(v.draft.recipient,null);
  v=step(m,'utterance','Ananya');assert.equal(v.stage,'confirmContact');
  assert.equal(understand('Send 500 or 800').amount,null);
});

test('mid-conversation correction keeps the user in control',()=>{
  const m=ready();step(m,'cancelPay');step(m,'voice');
  step(m,'utterance','Send 500 to Ananya');
  const v=step(m,'utterance','No, change recipient');
  assert.equal(v.stage,'recipient');assert.equal(v.draft.recipient,null);
  assert.equal(understand('মোৰ বেলে চাব লাগে').intent,'balance');
  assert.equal(understand('मेरा बैलेस दिखाओ').intent,'balance');
});

test('contacts can be opened by voice and selected without losing a draft amount', () => {
  const machine = new BankingMachine();
  for (const command of ['Show my contacts', 'मेरे संपर्क दिखाओ', 'যোগাযোগৰ তালিকা দেখুৱাওক']) {
    step(machine, 'voice');
    assert.equal(step(machine, 'utterance', command).stage, 'recipient');
  }
  step(machine, 'voice');
  step(machine, 'utterance', 'Send 500');
  step(machine, 'utterance', 'Show contacts');
  machine.act('chooseContact', {index: 5});
  assert.equal(machine.view().candidate, 'Rahul');
  assert.equal(machine.view().draft.recipient, null);
  const confirmed = step(machine, 'utterance', 'yes');
  assert.equal(confirmed.draft.recipient, 'Rahul');
  assert.equal(confirmed.draft.amount, 500);
  assert.equal(confirmed.stage, 'bank');

  step(machine, 'voice');
  assert.equal(step(machine, 'utterance', 'প্ৰিয়া').candidate, 'Priya');
});

test('recognizes spoken HDFC formats and keeps payment review separate', () => {
  const machine = new BankingMachine();
  for (const command of [
    'I want to send it from HDFC Bank',
    'Please use H. D. F. C. Bank',
    'I want to send it from H. dDFC Bank',
    'Use aitch dee eff see',
    'एच. डी. एफ. सी. बैंक से भेजो',
    'एचबीएफसी बैंक से भेजना है',
    'এইচ ডি এফ চি বেংকৰ পৰা পঠিয়াওক'
  ]) assert.equal(understand(command).bank, 'hdfc');
  assert.equal(understand('HDFC or Axis?').bank, null);
  assert.equal(understand('Not HDFC').bank, null);

  step(machine, 'voice');
  step(machine, 'utterance', 'Send 500 to Rahul');
  const whileConfirming = step(machine, 'utterance', 'I want to send it from H. D. F. C. Bank');
  assert.equal(whileConfirming.candidate, 'Rahul');
  assert.equal(whileConfirming.stage, 'confirmContact');
  const payment = step(machine, 'utterance', 'yes');
  assert.equal(payment.draft.bank, 'hdfc');
  assert.equal(payment.stage, 'confirm');
  assert.equal(payment.paid, null);
});
