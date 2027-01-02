// Smart caption generator — works fully inside the website, no AI key / no API needed.
// Mixes ready lines, emojis, call-to-action and EXACTLY 5 hashtags per caption.
// Admin can add more lines / hashtags in Admin → Captions.

export const HASHTAGS_PER_CAPTION = 5;

export const CATEGORIES = {
  motivation: {
    label: 'Motivation 💪',
    emoji: ['💪', '🔥', '🚀', '⚡', '🏆'],
    hindi: [
      'मेहनत इतनी खामोशी से करो कि सफलता शोर मचा दे',
      'हार मानने वालों का कोई इतिहास नहीं होता',
      'सपने वो नहीं जो सोते वक्त आएं, सपने वो हैं जो सोने न दें',
      'आज का दर्द ही कल की ताकत बनेगा',
      'रुकना मना है, जब तक मंज़िल न मिले',
      'खुद पर भरोसा रखो, वक्त ज़रूर बदलेगा',
    ],
    english: [
      'Small steps every day lead to big results',
      'Your only limit is your mind',
      'Work hard in silence, let success make the noise',
      'Discipline beats motivation every single time',
      'Dream big, start small, act now',
      'The comeback is always stronger than the setback',
    ],
    hinglish: [
      'Mehnat karo, result apne aap bolega',
      'Sapne bade rakho, aur haar kabhi mat maano',
      'Aaj ki hustle, kal ki success',
      'Log baatein karenge, tum kaam karte raho',
      'Waqt sabka aata hai, bas lage raho',
      'Khud pe believe karo, baaki sab ho jayega',
    ],
    tags: ['#motivation', '#success', '#hustle', '#mindset', '#motivationalquotes', '#grind', '#inspiration', '#goals', '#nevergiveup', '#selfimprovement'],
  },
  love: {
    label: 'Love ❤️',
    emoji: ['❤️', '💕', '🥰', '💖', '🌹'],
    hindi: [
      'तुम साथ हो तो हर पल खास है',
      'दिल की हर धड़कन में बस तुम हो',
      'मोहब्बत लफ़्ज़ों की मोहताज नहीं होती',
      'तेरी मुस्कान ही मेरी दुनिया है',
      'कुछ रिश्ते दिल से बनते हैं',
    ],
    english: [
      'You are my favorite notification',
      'Every love story is beautiful, but ours is my favorite',
      'Home is wherever I am with you',
      'You make my heart smile',
      'Forever starts with you',
    ],
    hinglish: [
      'Tum ho toh sab kuch perfect lagta hai',
      'Dil ne kaha, bas tum hi ho',
      'Teri smile hi meri weakness hai',
      'Pyaar ka matlab sirf tum',
      'Har din tumhare saath special hai',
    ],
    tags: ['#love', '#couplegoals', '#romantic', '#lovequotes', '#relationship', '#trueLove', '#couple', '#pyaar', '#ishq', '#lovestatus'],
  },
  sad: {
    label: 'Sad 💔',
    emoji: ['💔', '🥀', '😔', '🌧️', '🖤'],
    hindi: [
      'कुछ दर्द ऐसे होते हैं जो बताए नहीं जाते',
      'मुस्कुराहट के पीछे भी बहुत कुछ छुपा है',
      'भरोसा टूटने की आवाज़ नहीं होती',
      'अकेलापन भी बहुत कुछ सिखा देता है',
      'जो अपना था वही पराया हो गया',
    ],
    english: [
      'Some goodbyes never really end',
      'Smiling outside, breaking inside',
      'Silence says what words cannot',
      'Not everyone who stays is loyal',
      'Healing takes time, and that is okay',
    ],
    hinglish: [
      'Dil toota hai, par hausla nahi',
      'Kuch baatein sirf dil samajhta hai',
      'Akele rehna seekh liya maine',
      'Yaadein hi reh gayi ab bas',
      'Sabko khush rakhte rakhte khud ko bhool gaye',
    ],
    tags: ['#sad', '#broken', '#heartbroken', '#sadstatus', '#feelings', '#alone', '#emotional', '#sadquotes', '#dard', '#sadshayari'],
  },
  funny: {
    label: 'Funny 😂',
    emoji: ['😂', '🤣', '😜', '🤪', '😅'],
    hindi: [
      'ज़िंदगी में टेंशन बहुत है, इसलिए ये रील देख लो',
      'दिमाग मत लगाओ, बस हंसो',
      'हंसना मना है… पर रोक पाओगे नहीं',
      'ये देखकर भी हंसी न आए तो बताना',
    ],
    english: [
      'Tag that friend who does this every time',
      'Me trying to act normal',
      'This is my whole personality',
      'Nobody: … Me: 😂',
      'If laughing burned calories, I would be fit',
    ],
    hinglish: [
      'Ye toh bilkul main hoon yaar',
      'Dosto ke saath har din aisa hi hota hai',
      'Hasi rok ke dikhao',
      'Isko tag karo jo aisa karta hai',
      'Life me tension kam, comedy zyada',
    ],
    tags: ['#funny', '#comedy', '#memes', '#lol', '#funnyvideos', '#humor', '#comedyreels', '#memesdaily', '#masti', '#fun'],
  },
  attitude: {
    label: 'Attitude 😎',
    emoji: ['😎', '🔥', '👑', '💯', '🦁'],
    hindi: [
      'हम वो हैं जो पीठ पीछे भी तारीफ सुनते हैं',
      'अपना टाइम आएगा नहीं, आ गया है',
      'शेर अकेला ही चलता है',
      'पहचान बनाने में वक्त लगता है',
      'हमारी खामोशी को कमज़ोरी मत समझना',
    ],
    english: [
      'I am not for everyone, and that is fine',
      'Born to stand out',
      'Silence is my best answer',
      'Classy, sassy and a bit smart-assy',
      'My vibe speaks for itself',
    ],
    hinglish: [
      'Apna style, apni pehchaan',
      'Attitude nahi, standard hai',
      'Jalne walo ko bas dekhte raho',
      'King kabhi line me nahi lagte',
      'Hum alag hai, isliye khaas hai',
    ],
    tags: ['#attitude', '#swag', '#style', '#boss', '#king', '#attitudestatus', '#confidence', '#savage', '#vibes', '#royal'],
  },
  devotional: {
    label: 'Devotional 🙏',
    emoji: ['🙏', '🕉️', '🌸', '✨', '🪔'],
    hindi: [
      'जिसका कोई नहीं, उसका भगवान होता है',
      'भगवान पर भरोसा रखो, सब अच्छा होगा',
      'श्रद्धा और सबुरी, यही जीवन का सार है',
      'उसकी मर्ज़ी के बिना पत्ता भी नहीं हिलता',
      'जय श्री राम, सबका कल्याण हो',
    ],
    english: [
      'Faith over fear, always',
      'Blessed and grateful every single day',
      'Let go and let God',
      'Peace begins with a prayer',
      'Trust the divine timing',
    ],
    hinglish: [
      'Bhagwan sab dekh raha hai',
      'Dua mein bahut taakat hai',
      'Sab uski marzi hai',
      'Shukar hai har din ka',
      'Bharosa rakho, sab theek hoga',
    ],
    tags: ['#bhakti', '#god', '#spiritual', '#blessed', '#devotional', '#prayer', '#faith', '#mahadev', '#jaishreeram', '#peace'],
  },
  travel: {
    label: 'Travel ✈️',
    emoji: ['✈️', '🏔️', '🌍', '🌅', '🧳'],
    hindi: [
      'घूमना ही असली पढ़ाई है',
      'पहाड़ों में सुकून है',
      'सफर खूबसूरत है, मंज़िल से भी ज़्यादा',
      'नई जगह, नई यादें',
    ],
    english: [
      'Collect moments, not things',
      'Wander often, wonder always',
      'Take only memories, leave only footprints',
      'Adventure is out there',
      'Life is short, the world is wide',
    ],
    hinglish: [
      'Ghumna hi toh asli life hai',
      'Pahadon me dil lag gaya',
      'Safar yaadgaar ban gaya',
      'Bag pack karo aur nikal pado',
    ],
    tags: ['#travel', '#wanderlust', '#travelgram', '#explore', '#nature', '#trip', '#mountains', '#travelreels', '#adventure', '#incredibleindia'],
  },
  food: {
    label: 'Food 🍕',
    emoji: ['🍕', '😋', '🍔', '🍜', '🤤'],
    hindi: [
      'खाना अच्छा हो तो मूड अपने आप अच्छा हो जाता है',
      'पेट भरा तो मन खुश',
      'स्वाद ऐसा कि उंगलियां चाटते रह जाओ',
      'घर का खाना सबसे अच्छा',
    ],
    english: [
      'Good food, good mood',
      'Eat well, live well',
      'Calories don’t count on weekends',
      'Life is too short for boring food',
      'Save this recipe for later',
    ],
    hinglish: [
      'Dekh ke hi muh me paani aa gaya',
      'Aaj cheat day hai boss',
      'Isko try zaroor karna',
      'Swaad hi swaad',
    ],
    tags: ['#food', '#foodie', '#foodlover', '#yummy', '#recipe', '#streetfood', '#foodporn', '#indianfood', '#tasty', '#foodreels'],
  },
  fitness: {
    label: 'Fitness 🏋️',
    emoji: ['🏋️', '💪', '🔥', '🥗', '⏱️'],
    hindi: [
      'शरीर मंदिर है, इसका ख्याल रखो',
      'आज पसीना, कल ताकत',
      'फिट रहो, हिट रहो',
      'बहाने नहीं, बस वर्कआउट',
    ],
    english: [
      'No excuses, just results',
      'Sweat now, shine later',
      'Stronger every day',
      'Your body can do it, convince your mind',
      'Train insane or remain the same',
    ],
    hinglish: [
      'Gym jaana hai, bahane nahi',
      'Body banani hai toh lage raho',
      'Aaj leg day hai',
      'Fit rehna hi asli swag hai',
    ],
    tags: ['#fitness', '#gym', '#workout', '#fitnessmotivation', '#bodybuilding', '#health', '#fit', '#training', '#gymlife', '#fitindia'],
  },
  business: {
    label: 'Business 💼',
    emoji: ['💼', '📈', '💰', '🚀', '✅'],
    hindi: [
      'बिज़नेस में रिस्क लेना ही असली कमाई है',
      'नौकरी से नहीं, हुनर से अमीर बनते हैं',
      'ग्राहक खुश तो बिज़नेस बढ़ेगा',
      'छोटा शुरू करो, बड़ा सोचो',
    ],
    english: [
      'Build it and they will come',
      'Your network is your net worth',
      'Start before you are ready',
      'Save this for your next big idea',
      'Consistency builds brands',
    ],
    hinglish: [
      'Apna business, apne rules',
      'Kamai ka asli tareeka ye hai',
      'Ye tip follow karo, growth pakki',
      'Chhota start karo, bada socho',
    ],
    tags: ['#business', '#entrepreneur', '#success', '#startup', '#money', '#marketing', '#businesstips', '#growth', '#smallbusiness', '#onlinebusiness'],
  },
  fashion: {
    label: 'Fashion 👗',
    emoji: ['👗', '✨', '💄', '🕶️', '👠'],
    hindi: [
      'स्टाइल वो है जो दिल से पहना जाए',
      'सादगी में भी खूबसूरती है',
      'आज का लुक कैसा लगा?',
    ],
    english: [
      'Outfit of the day',
      'Style is a way to say who you are',
      'Dress like you mean it',
      'Which look is your favorite?',
    ],
    hinglish: [
      'Aaj ka look kaisa hai?',
      'Style apna apna',
      'Outfit on point',
      'Comment karo kaunsa best hai',
    ],
    tags: ['#fashion', '#ootd', '#style', '#outfit', '#fashionreels', '#trend', '#lookbook', '#fashionista', '#beauty', '#streetstyle'],
  },
  gaming: {
    label: 'Gaming 🎮',
    emoji: ['🎮', '🔥', '🕹️', '💥', '🏆'],
    hindi: ['गेम ऑन, टेंशन ऑफ', 'ये मूव देखो', 'जीत हमारी पक्की'],
    english: ['Clutch moment', 'GG, easy win', 'Watch till the end', 'Pro move only'],
    hinglish: ['Ye clutch dekho bhai', 'Booyah pakka', 'Last tak dekhna', 'Pro player vibes'],
    tags: ['#gaming', '#gamer', '#bgmi', '#freefire', '#gameplay', '#pubg', '#gamingreels', '#esports', '#clutch', '#gamers'],
  },
  study: {
    label: 'Study 📚',
    emoji: ['📚', '✍️', '🎯', '🧠', '📖'],
    hindi: ['पढ़ाई आज करो, आराम कल', 'मेहनत का कोई शॉर्टकट नहीं', 'टारगेट याद रखो'],
    english: ['Study now, shine later', 'Focus on the goal', 'Save this for exam time', 'One chapter at a time'],
    hinglish: ['Padhai karo, selection pakka', 'Exam ki tension mat lo', 'Ye trick yaad rakhna', 'Target pe focus'],
    tags: ['#study', '#studymotivation', '#students', '#exam', '#education', '#upsc', '#neet', '#jee', '#learning', '#studygram'],
  },
  friendship: {
    label: 'Friendship 🤝',
    emoji: ['🤝', '👬', '😂', '❤️', '✨'],
    hindi: ['दोस्ती से बड़ा कोई रिश्ता नहीं', 'यार हैं तो सब है', 'दोस्त ही असली परिवार हैं'],
    english: ['Friends who become family', 'Tag your partner in crime', 'Good friends, good times', 'Squad goals'],
    hinglish: ['Yaari hai imaan mera', 'Dosto ke bina life boring', 'Is dost ko tag karo', 'Apni gang sabse best'],
    tags: ['#friends', '#friendship', '#bestfriends', '#dosti', '#yaari', '#squad', '#bff', '#friendshipgoals', '#friendsforever', '#memories'],
  },
  nature: {
    label: 'Nature 🌿',
    emoji: ['🌿', '🌅', '🌊', '🌸', '🍃'],
    hindi: ['प्रकृति में ही सुकून है', 'कुदरत का करिश्मा', 'हरियाली देखकर मन खुश'],
    english: ['Nature is the best therapy', 'Peace in every leaf', 'Sunsets and good vibes', 'Breathe in the beauty'],
    hinglish: ['Nature ka view ekdum mast', 'Sukoon yahi hai', 'Ye nazara dekho', 'Fresh vibes only'],
    tags: ['#nature', '#naturelovers', '#sunset', '#beautiful', '#peace', '#green', '#naturephotography', '#sky', '#rain', '#earth'],
  },
  festival: {
    label: 'Festival 🎉',
    emoji: ['🎉', '🪔', '✨', '🎊', '🙏'],
    hindi: ['त्योहार की ढेर सारी शुभकामनाएं', 'खुशियों का त्योहार मुबारक', 'आपके घर सुख-समृद्धि आए'],
    english: ['Wishing you joy and happiness', 'Celebrate every moment', 'Festive vibes on', 'Happy festival to you and your family'],
    hinglish: ['Tyohaar mubarak ho', 'Festival vibes on hai', 'Khushiyan hi khushiyan', 'Celebration time'],
    tags: ['#festival', '#celebration', '#diwali', '#holi', '#eid', '#festivevibes', '#happiness', '#indianfestival', '#wishes', '#family'],
  },
};

const GENERAL_TAGS = ['#reels', '#reelsinstagram', '#trending', '#viral', '#explore', '#instagood', '#reelitfeelit', '#instareels', '#viralreels', '#explorepage', '#foryou', '#reelkarofeelkaro'];

const CTA = {
  hindi: ['अपने दोस्तों को टैग करें', 'पसंद आए तो शेयर करें', 'कमेंट में बताओ', 'ऐसी और रील्स के लिए फॉलो करें', 'सेव कर लो'],
  english: ['Tag someone who needs this', 'Share with your friends', 'Follow for more', 'Save this for later', 'Comment your thoughts'],
  hinglish: ['Dosto ko tag karo', 'Share zaroor karna', 'Aise aur reels ke liye follow karo', 'Save kar lo', 'Comment me batao'],
};

const HOOK_TOPIC = {
  hindi: ['{topic} 🔥', '{topic} – ज़रूर देखें', 'आज का {topic}'],
  english: ['{topic} 🔥', 'Watch this {topic}', 'Best {topic} ever'],
  hinglish: ['{topic} 🔥', 'Ye {topic} dekho', 'Aaj ka {topic}'],
};

function pick(arr, rnd) {
  return arr[Math.floor(rnd() * arr.length)];
}

function shuffle(arr, rnd) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function cleanTag(t) {
  const s = String(t || '').trim().replace(/^#+/, '').replace(/[^\p{L}\p{N}_]/gu, '');
  return s ? `#${s}` : '';
}

function topicTag(topic) {
  return cleanTag(String(topic || '').replace(/\s+/g, ''));
}

/** Keeps at most 5 hashtags in any caption text. */
export function limitHashtags(text, max = HASHTAGS_PER_CAPTION) {
  let count = 0;
  return String(text || '')
    .replace(/#[\p{L}\p{N}_]+/gu, (m) => {
      count += 1;
      return count <= max ? m : '';
    })
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

/**
 * Makes `count` different captions.
 * opts: { category, lang: 'hindi'|'english'|'hinglish'|'mix', topic, count, emojis, cta, extra }
 * extra = admin library rows [{ category, lang, kind: 'line'|'hashtag', text }]
 */
export function generateCaptions({ category = 'motivation', lang = 'hinglish', topic = '', count = 10, emojis = true, cta = true, extra = [] } = {}) {
  const cat = CATEGORIES[category] || CATEGORIES.motivation;
  const rnd = Math.random;
  const n = Math.max(1, Math.min(100, Number(count) || 10));
  const langs = lang === 'mix' ? ['hindi', 'english', 'hinglish'] : [lang];

  const extraLines = extra.filter((e) => e.kind !== 'hashtag' && e.category === category);
  const extraTags = extra.filter((e) => e.kind === 'hashtag' && (e.category === category || e.category === 'all')).map((e) => cleanTag(e.text)).filter(Boolean);
  const catTags = [...new Set([...extraTags, ...cat.tags.map(cleanTag)])];
  const tTag = topicTag(topic);

  const used = new Set();
  const out = [];
  let guard = 0;
  while (out.length < n && guard < n * 20) {
    guard += 1;
    const L = langs[out.length % langs.length];
    const pool = [...(cat[L] || cat.hinglish), ...extraLines.filter((e) => e.lang === L || e.lang === 'all').map((e) => e.text)];
    const line = pick(pool, rnd);
    const parts = [];

    if (topic && rnd() < 0.5) parts.push(pick(HOOK_TOPIC[L], rnd).replace('{topic}', String(topic).trim()));
    parts.push(emojis ? `${line} ${pick(cat.emoji, rnd)}` : line);
    if (cta) parts.push(`${pick(CTA[L], rnd)}${emojis ? ' 👇' : ''}`);

    // Exactly 5 hashtags: topic tag (if any) + 3 category + rest general
    const tags = [];
    if (tTag) tags.push(tTag);
    const has = (t) => tags.some((x) => x.toLowerCase() === t.toLowerCase());
    for (const t of shuffle(catTags, rnd)) {
      if (tags.length >= (tTag ? 4 : 3)) break;
      if (!has(t)) tags.push(t);
    }
    for (const t of shuffle(GENERAL_TAGS, rnd)) {
      if (tags.length >= HASHTAGS_PER_CAPTION) break;
      if (!has(t)) tags.push(t);
    }

    const caption = `${parts.join('\n\n')}\n\n${tags.slice(0, HASHTAGS_PER_CAPTION).join(' ')}`;
    if (used.has(caption)) continue;
    used.add(caption);
    out.push(caption);
  }
  return out;
}
