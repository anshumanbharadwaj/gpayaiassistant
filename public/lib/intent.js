// Deterministic, auditable understanding. Unknown or ambiguous values stay unset.
export const CONTACTS = [
  {name:'Ananya Das',aliases:['ananya','অনন্যা','अनन्या']},
  {name:'Nandana',aliases:['nandana','নন্দনা','नंदना']},
  {name:'Jacob',aliases:['jacob','জেকব','जैकब']},
  {name:'Tejas',aliases:['tejas','তেজস','तेजस']},
  {name:'Ajeet',aliases:['ajeet','অজিত','अजीत']},
  {name:'Rahul',aliases:['rahul','ৰাহুল','राहुल']},
  {name:'Priya',aliases:['priya','প্ৰিয়া','प्रिया']}
];

const nativeDigits = {'০১২৩৪৫৬৭৮৯':'0123456789','०१२३४५६७८९':'0123456789'};
const numbers = new Map(Object.entries({
  zero:0,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,
  eleven:11,twelve:12,twenty:20,thirty:30,forty:40,fifty:50,sixty:60,seventy:70,eighty:80,ninety:90,
  'এক':1,'দুই':2,'তিনি':3,'চাৰি':4,'পাঁচ':5,'দহ':10,'এশ':100,'একশ':100,'দুশ':200,'পাঁচশ':500,'হাজাৰ':1000,
  'एक':1,'दो':2,'तीन':3,'चार':4,'पाँच':5,'पांच':5,'दस':10,'सौ':100,'हज़ार':1000,'हजार':1000
}));

export function normalize(raw){
  let s=String(raw||'').toLowerCase().normalize('NFC');
  for(const [from,to] of Object.entries(nativeDigits))s=s.replace(new RegExp('['+from+']','g'),d=>to[from.indexOf(d)]);
  return s.replace(/[।!?.,]+$/u,'').replace(/\s+/gu,' ').trim();
}

export function extractAmount(raw){
  const s=normalize(raw);
  if(/(?:^|\s)-\s*\d|\b(?:minus|negative)\b|\d+\s*(?:or|to|বা|या)\s*\d+/u.test(s))return null;
  const digit=s.match(/(?:₹|rs\.?|inr\s*)?\s*(\d[\d,]*(?:\.\d{1,2})?)/u);
  if(digit){const n=Number(digit[1].replaceAll(',',''));return n>0&&n<=100000?n:null}
  const phrases=[[/পাঁচ\s*শ|पा[ँं]?च\s*सौ/u,500],[/আঠ\s*শ|आठ\s*सौ/u,800],[/এশ|একশ|एक\s*सौ/u,100],[/দুশ|দুইশ|दो\s*सौ/u,200],[/পাঁচ\s*হাজাৰ|पाँच\s*हजार|पांच\s*हजार/u,5000],[/এক\s*হাজাৰ|एक\s*हजार|एक\s*हज़ार/u,1000]];
  for(const [re,n] of phrases)if(re.test(s))return n;
  let current=0,total=0,found=false;
  for(const w of s.split(/\s+/u)){
    if(numbers.has(w)){const n=numbers.get(w);found=true;if(n===100)current=Math.max(1,current)*100;else if(n===1000){total+=Math.max(1,current)*1000;current=0}else current+=n}
    else if(w==='hundred'&&found)current*=100;
    else if(w==='thousand'&&found){total+=current*1000;current=0}
  }
  const n=total+current;return found&&n>0&&n<=100000?n:null;
}

export function extractContacts(raw,contacts=CONTACTS){
  const s=normalize(raw);
  return contacts.filter(c=>c.aliases.some(a=>s.includes(a)));
}

export function extractBank(raw){
  const s=normalize(raw);
  const hdfc = /\bh[\s.,-]*d[\s.,-]*f[\s.,-]*c\b|\baitch[\s-]+dee[\s-]+eff[\s-]+see\b|\b5602\b|(?:এইচ|এচ)[\s.-]*ডি[\s.-]*এফ[\s.-]*[চস]ি|(?:एच|एच्)[\s.-]*डी[\s.-]*एफ[\s.-]*सी/u.test(s);
  // Local ASR substitutions observed in generated English and Hindi bank requests.
  const hdfcTranscript = /\bh[\s.,-]*ddfc\s+bank\b|एचबीएफसी\s+बैंक/u.test(s);
  const axis = /\baxis\b|\b4066\b|এক্সিছ|এক্সিস|एक्सिस|ऐक्सिस/u.test(s);
  const matchesHdfc = hdfc || hdfcTranscript;
  if (matchesHdfc === axis || /\b(?:not|don.t|do not|either)\b|नहीं|নহয়/u.test(s)) return null;
  return matchesHdfc ? 'hdfc' : 'axis';
}

export function understand(raw,contacts=CONTACTS){
  const text=normalize(raw),matches=extractContacts(text,contacts);
  let intent='unknown',field=null;
  if(/^(?:(?:please\s+)?(?:cancel|stop|end|exit)\b|never mind|বাদ দিয়ক|বাদ দিয়া|নালাগে|रहने दीजिए|रहने दो|(?:इसे\s+)?रद्द|कैंसिल|कैंसल)/u.test(text))intent='cancel';
  else if(/^(?:repeat\b|again\b|(?:please\s+)?say (?:it|that) again\b|আকৌ|ফের|फिर|दोबारा)/u.test(text))intent='repeat';
  else if(/\b(change|instead)\b|সলনি|বদল|बदल|सुधार/u.test(text)){
    intent='change';
    if(/amount|রকম|পৰিমাণ|টকা|रकम|राशि/u.test(text))field='amount';
    else if(/name|person|recipient|contact|নাম|नाम/u.test(text))field='recipient';
    else if(/bank|account|বেংক|बैंक|खाता/u.test(text))field='bank';
  }
  else if(/^(no|wrong|not her|not him|নহয়|নহয়|নাই|না|नहीं|नही)(?:$|[\s,])/u.test(text))intent='no';
  else if(/^(yes|correct|okay|ok|continue|proceed|হয়|হয়|ঠিক আছে|हाँ|हां|जी हाँ|जी हां|ठीक है|सही है)(?:$|[\s,])/u.test(text))intent='yes';
  else if(/\b(balance|how much money|bank bal[aeo]n[sc]e?s?)\b|বেলেঞ্চ|বেলেন্স|বেলে|কিমান\s*[টত]কা\s*আছে|बैलेंस|बैलन्स|बैलेस|कितना\s*पैसा/u.test(text))intent='balance';
  else if(/\b(trans(?:n)?actions?|history|statement)\b|লেন[\s-]*দেন|लेन[\s-]*देन|[पम]िछल[ेा]\s*(?:पेमेंट|देन\s+देन)/u.test(text))intent='history';
  else if(/\b(q[\s.-]*r|scanner|scan)\b|স্কেন|কিউ\s*আৰ|स्क[ैे]?न|क्यू\s*आर/u.test(text))intent='scan';
  else if(/\b(send|pay|transfer|pothabo|pathabo|potabo|potham|patham|pothao|pothai)\b|পঠা(?:ব|ম|ওক|ই)|পঠিয়া\S*|পঠিয়\S*|পঠিওৱা|(?:টকা|পইচা|toka|poisa)\s*(?:দিব|দিম|dibo|dim)|ভेज\S*|भेज\S*|ट्रांसफर|पैसे\s*देने/u.test(text))intent='send';
  else if(/\bcontacts?\b|কণ্টেক্ট|কন্টেক্ট|যোগাযোগৰ তালিকা|कॉन्टैक्ट|कॉन्टेक्ट|संपर्क/u.test(text))intent='contacts';
  return {text,intent,field,amount:extractAmount(text),contacts:matches.map(c=>c.name),bank:extractBank(text),daughter:/daughter|ছোৱালী|बेटी/u.test(text)};
}
