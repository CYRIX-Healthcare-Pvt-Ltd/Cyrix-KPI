import type { Phrase } from './i18n'

/**
 * What the chat panel says when the answer is a number rather than a
 * page from the manual.
 *
 * These were English string literals inside the component, which made
 * the language picker a half-truth: choosing മലയാളം translated anything
 * quoted from the manual and left every figure in English. A person who
 * needs the Malayalam manual needs the Malayalam sentence around their
 * score more, not less.
 *
 * Same rules as help-strings.ts. Literal and short rather than fluent,
 * because these state figures that decide an appraisal. Anything the
 * software prints stays in English inside the sentence — band names
 * (Good, Excellent), KPI, Job Role, Core Values, ESMS — so the reader
 * can find it on a screen afterwards. See KEEP_ENGLISH.
 *
 * Not reviewed by a native speaker. The four sit on adjacent lines so
 * somebody who reads one can correct it against the English above it.
 */
export const CHAT: Record<string, Phrase> = {
  greeting: {
    en: 'Hello {name}. Ask me about your KPI, your score, or any month of this year.',
    ml: 'ഹലോ {name}. നിങ്ങളുടെ KPI, സ്കോർ, അല്ലെങ്കിൽ ഈ വർഷത്തെ ഏതെങ്കിലും മാസത്തെക്കുറിച്ച് ചോദിക്കൂ.',
    hi: 'नमस्ते {name}। अपने KPI, अपने स्कोर, या इस वर्ष के किसी भी महीने के बारे में पूछें।',
    te: 'హలో {name}. మీ KPI, మీ స్కోర్, లేదా ఈ సంవత్సరంలోని ఏ నెల గురించైనా అడగండి.',
    ta: 'வணக்கம் {name}. உங்கள் KPI, மதிப்பெண், அல்லது இந்த ஆண்டின் எந்த மாதம் பற்றியும் என்னிடம் கேளுங்கள்.',
  },
  /*
    What Cyra says before being asked anything.

    Everything here is something the person is holding up or is held up
    by, and every one of them already exists as a badge somewhere — on a
    tab, on a bell, on a tile. A badge is a number you have to go and
    interpret. These are the same facts as a sentence with the way to
    fix them attached, which is the difference between being told and
    being nagged.

    Deliberately short and finite. Cyra opens with at most a handful,
    never a list of everything that could be said, because a panel that
    greets somebody with eight paragraphs is one they stop opening.
  */
  /*
    "Did you know" — one per opening, rotating. See lib/tips.ts.

    Written the way a colleague mentions something in passing, which is
    the register BEMMP's Cyra uses and the one that suits a fact nobody
    asked for: short, a contraction or two, no exclamation marks and no
    "Pro tip!". Each one names a thing that exists and is one tap away,
    and the tap is attached.

    They state what the feature IS FOR rather than where it lives. "You
    can add a photo on your profile" is a map reference; "put a face to
    your name — your manager sees it on every list" is a reason, and the
    link handles the where.
  */
  'tip.lead': {
    en: 'Did you know —',
    ml: 'നിങ്ങൾക്കറിയാമോ —',
    hi: 'क्या आप जानते हैं —',
    te: 'మీకు తెలుసా —',
    ta: 'உங்களுக்குத் தெரியுமா —',
  },
  'tip.photo': {
    en: 'you can put a photo on your profile? It shows up wherever your name does, so you are a face rather than a code.',
    ml: 'നിങ്ങളുടെ പ്രൊഫൈലിൽ ഒരു ഫോട്ടോ ചേർക്കാം? നിങ്ങളുടെ പേര് വരുന്നിടത്തെല്ലാം അത് കാണും, അപ്പോൾ നിങ്ങൾ ഒരു കോഡല്ല, ഒരു മുഖമാണ്.',
    hi: 'आप अपनी प्रोफ़ाइल पर फ़ोटो लगा सकते हैं? जहाँ भी आपका नाम आता है वहाँ वह दिखती है — आप कोड नहीं, एक चेहरा होते हैं।',
    te: 'మీ ప్రొఫైల్‌కు ఫోటో పెట్టవచ్చు? మీ పేరు కనిపించే ప్రతిచోటా అది కనిపిస్తుంది — మీరు కోడ్ కాదు, ఒక ముఖం.',
    ta: 'உங்கள் சுயவிவரத்தில் புகைப்படம் சேர்க்கலாம்? உங்கள் பெயர் வரும் இடமெல்லாம் அது தெரியும் — நீங்கள் ஒரு குறியீடு அல்ல, ஒரு முகம்.',
  },
  'tip.rank': {
    en: 'you can see where you stand in your team? Your Dashboard shows your rank among everybody who reports to your manager, by total score, sets your score month by month against the team average, and shows your rank for each month as a medal under the chart. If two people have the same total score, the higher Job Role score comes first, then the higher score on the Job Role KRA with the most weightage, then the higher year average.',
    ml: 'ടീമിൽ നിങ്ങൾ എവിടെ നിൽക്കുന്നു എന്ന് കാണാം? നിങ്ങളുടെ manager-ന് റിപ്പോർട്ട് ചെയ്യുന്ന എല്ലാവരിലും ആകെ സ്കോർ അനുസരിച്ചുള്ള നിങ്ങളുടെ റാങ്ക് Dashboard കാണിക്കുന്നു, നിങ്ങളുടെ മാസം തോറുമുള്ള സ്കോർ ടീം ശരാശരിയുമായി താരതമ്യം ചെയ്ത് കാണിക്കുന്നു, ചാർട്ടിനു താഴെ ഓരോ മാസത്തെയും റാങ്ക് ഒരു മെഡലായി കാണിക്കുന്നു. രണ്ടുപേർക്ക് ഒരേ ആകെ സ്കോർ ആണെങ്കിൽ, ഉയർന്ന Job Role സ്കോർ ഉള്ളയാൾ മുന്നിൽ; അതും ഒന്നാണെങ്കിൽ ഏറ്റവും കൂടുതൽ വെയിറ്റേജ് ഉള്ള Job Role KRA-യിലെ ഉയർന്ന സ്കോർ; പിന്നെ ഉയർന്ന വർഷ ശരാശരി.',
    hi: 'आप देख सकते हैं कि टीम में आप कहाँ खड़े हैं? Dashboard आपके manager को रिपोर्ट करने वाले सभी लोगों में कुल स्कोर से आपकी रैंक दिखाता है, आपका महीने-दर-महीने स्कोर टीम औसत के सामने दिखाता है, और चार्ट के नीचे हर महीने की आपकी रैंक एक मेडल के रूप में दिखाता है। अगर दो लोगों का कुल स्कोर बराबर हो, तो जिसका Job Role स्कोर ज़्यादा है वह आगे; वह भी बराबर हो तो सबसे ज़्यादा वेटेज वाले Job Role KRA का ज़्यादा स्कोर; फिर ज़्यादा सालाना औसत।',
    te: 'టీమ్‌లో మీరు ఎక్కడ ఉన్నారో చూడవచ్చు? మీ manager కి రిపోర్ట్ చేసే అందరిలో మొత్తం స్కోరుతో మీ ర్యాంక్‌ను Dashboard చూపిస్తుంది, మీ నెలవారీ స్కోరును టీమ్ సగటుతో పోల్చి చూపిస్తుంది, చార్ట్ కింద ప్రతి నెల మీ ర్యాంక్‌ను ఒక పతకంగా చూపిస్తుంది. ఇద్దరికి మొత్తం స్కోరు సమానమైతే, ఎక్కువ Job Role స్కోరు ఉన్నవారు ముందు; అదీ సమానమైతే అత్యధిక వెయిటేజ్ ఉన్న Job Role KRAలో ఎక్కువ స్కోరు; తర్వాత ఎక్కువ సంవత్సర సగటు.',
    ta: 'குழுவில் நீங்கள் எங்கே இருக்கிறீர்கள் என்று பார்க்கலாம்? உங்கள் manager க்கு அறிக்கை செய்யும் அனைவரிலும் மொத்த மதிப்பெண்ணால் உங்கள் தரவரிசையை Dashboard காட்டுகிறது, உங்கள் மாதாந்திர மதிப்பெண்ணை அணியின் சராசரியுடன் ஒப்பிட்டுக் காட்டுகிறது, விளக்கப்படத்தின் கீழே ஒவ்வொரு மாதமும் உங்கள் தரவரிசையை ஒரு பதக்கமாகக் காட்டுகிறது. இருவருக்கு மொத்த மதிப்பெண் சமமாக இருந்தால், அதிக Job Role மதிப்பெண் உள்ளவர் முன்னால்; அதுவும் சமமானால் அதிக வெயிட்டேஜ் உள்ள Job Role KRA-வில் அதிக மதிப்பெண்; பிறகு அதிக ஆண்டு சராசரி.',
  },
  'tip.language': {
    en: 'I speak Malayalam, Hindi, Telugu and Tamil? Change it at the top of this panel — the manual changes with it.',
    ml: 'ഞാൻ മലയാളം, ഹിന്ദി, തെലുങ്ക്, തമിഴ് സംസാരിക്കും? ഈ പാനലിന്റെ മുകളിൽ അത് മാറ്റാം — മാനുവലും അതിനൊപ്പം മാറും.',
    hi: 'मैं मलयालम, हिंदी, तेलुगु और तमिल बोलती हूँ? इस पैनल के ऊपर से बदल लीजिए — मैनुअल भी साथ बदल जाएगा।',
    te: 'నేను మలయాళం, హిందీ, తెలుగు, తమిళం మాట్లాడతాను? ఈ ప్యానెల్ పైన మార్చుకోండి — మాన్యువల్ కూడా దానితో మారుతుంది.',
    ta: 'நான் மலையாளம், இந்தி, தெலுங்கு, தமிழ் பேசுவேன்? இந்தப் பலகத்தின் மேலே மாற்றிக்கொள்ளுங்கள் — கையேடும் அதனுடன் மாறும்.',
  },
  'tip.manual': {
    en: 'the whole manual is one page, in your language? Plain answers, no difficult words — and it only shows what your own login can do.',
    ml: 'മുഴുവൻ മാനുവലും നിങ്ങളുടെ ഭാഷയിൽ ഒരൊറ്റ പേജിലാണ്? ലളിതമായ ഉത്തരങ്ങൾ, സാങ്കേതിക പദങ്ങളില്ല — നിങ്ങളുടെ ലോഗിന് ചെയ്യാനാകുന്നത് മാത്രം കാണിക്കും.',
    hi: 'पूरा मैनुअल आपकी भाषा में एक ही पेज पर है? सीधे जवाब, कोई तकनीकी भाषा नहीं — और उसमें सिर्फ़ वही है जो आपका लॉगिन कर सकता है।',
    te: 'మొత్తం మాన్యువల్ మీ భాషలో ఒకే పేజీలో ఉంది? సూటి సమాధానాలు, సాంకేతిక పదాలు లేవు — మీ లాగిన్ చేయగలిగేవి మాత్రమే చూపిస్తుంది.',
    ta: 'முழு கையேடும் உங்கள் மொழியில் ஒரே பக்கத்தில் உள்ளது? நேரடி பதில்கள், தொழில்நுட்பச் சொற்கள் இல்லை — உங்கள் லாகின் செய்யக்கூடியவை மட்டுமே காட்டப்படும்.',
  },
  'tip.videos': {
    en: 'the manual has short videos? Setting up your KPI and filling in a month — and, for managers, approving a KPI and scoring one. They are at the top, and each plays right there on the page.',
    ml: 'മാനുവലിൽ ചെറിയ വീഡിയോകളുണ്ട്? നിങ്ങളുടെ KPI സജ്ജമാക്കുന്നതും ഒരു മാസം പൂരിപ്പിക്കുന്നതും — മാനേജർമാർക്ക്, ഒരു KPI അംഗീകരിക്കുന്നതും സ്കോർ ചെയ്യുന്നതും. അവ മുകളിലുണ്ട്, ഓരോന്നും ആ പേജിൽ തന്നെ പ്ലേ ആകും.',
    hi: 'मैनुअल में छोटे वीडियो हैं? अपना KPI सेट करना और महीना भरना — और मैनेजरों के लिए, KPI मंज़ूर करना और स्कोर करना। वे सबसे ऊपर हैं, और हर वीडियो उसी पेज पर चलता है।',
    te: 'మాన్యువల్‌లో చిన్న వీడియోలు ఉన్నాయి? మీ KPI సెట్ చేయడం, ఒక నెల నింపడం — మేనేజర్లకు, ఒక KPI ఆమోదించడం, స్కోర్ చేయడం. అవి పైభాగంలో ఉన్నాయి, ప్రతిదీ ఆ పేజీలోనే ప్లే అవుతుంది.',
    ta: 'கையேட்டில் சிறிய வீடியோக்கள் உள்ளன? உங்கள் KPI ஐ அமைப்பது, ஒரு மாதத்தை நிரப்புவது — மேலாளர்களுக்கு, ஒரு KPI க்கு ஒப்புதல் அளிப்பதும் மதிப்பெண் அளிப்பதும். அவை மேலே உள்ளன, ஒவ்வொன்றும் அந்தப் பக்கத்திலேயே இயங்கும்.',
  },
  'video.link': {
    en: 'Watch the video',
    ml: 'വീഡിയോ കാണുക',
    hi: 'वीडियो देखें',
    te: 'వీడియో చూడండి',
    ta: 'வீடியோவைப் பார்க்கவும்',
  },
  'tip.months': {
    en: 'every month of your year is on one screen? Open one to fill it in, or an old one to see what it came to.',
    ml: 'നിങ്ങളുടെ വർഷത്തിലെ എല്ലാ മാസവും ഒരൊറ്റ സ്ക്രീനിലുണ്ട്? പൂരിപ്പിക്കാൻ ഒന്ന് തുറക്കൂ, അല്ലെങ്കിൽ പഴയത് എത്രയായി എന്ന് കാണാൻ.',
    hi: 'आपके साल का हर महीना एक ही स्क्रीन पर है? भरने के लिए कोई खोलिए, या पुराना खोलकर देखिए कि कितना बना।',
    te: 'మీ సంవత్సరంలోని ప్రతి నెలా ఒకే స్క్రీన్‌లో ఉంది? నింపడానికి ఒకటి తెరవండి, లేదా పాతది ఎంత వచ్చిందో చూడండి.',
    ta: 'உங்கள் ஆண்டின் ஒவ்வொரு மாதமும் ஒரே திரையில் உள்ளது? நிரப்ப ஒன்றைத் திறங்கள், அல்லது பழையது எவ்வளவு ஆனது எனப் பாருங்கள்.',
  },
  'tip.query': {
    en: 'you can query a score you disagree with? Tick the rows, say why, and your manager has to answer.',
    ml: 'നിങ്ങൾ യോജിക്കാത്ത ഒരു സ്കോറിനെക്കുറിച്ച് ചോദിക്കാം? വരികൾ ടിക്ക് ചെയ്ത് കാരണം പറയൂ, മാനേജർ മറുപടി പറയണം.',
    hi: 'जिस स्कोर से आप सहमत नहीं, उस पर सवाल उठा सकते हैं? पंक्तियाँ चुनिए, कारण लिखिए — मैनेजर को जवाब देना होगा।',
    te: 'మీరు అంగీకరించని స్కోరుపై ప్రశ్న అడగవచ్చు? వరుసలు ఎంచుకుని కారణం చెప్పండి, మేనేజర్ సమాధానం ఇవ్వాలి.',
    ta: 'நீங்கள் ஒப்புக்கொள்ளாத மதிப்பெண்ணைக் கேள்வி கேட்கலாம்? வரிசைகளைத் தேர்வுசெய்து காரணம் சொல்லுங்கள், மேலாளர் பதிலளிக்க வேண்டும்.',
  },
  'tip.split': {
    en: 'you can see exactly how your KPI is built? Every row, its weightage, its target and how it is scored.',
    ml: 'നിങ്ങളുടെ KPI എങ്ങനെ ഉണ്ടാക്കിയിരിക്കുന്നു എന്ന് കൃത്യമായി കാണാം? ഓരോ വരിയും, അതിന്റെ weightage, ടാർഗറ്റ്, എങ്ങനെ സ്കോർ ചെയ്യുന്നു എന്നതും.',
    hi: 'आप देख सकते हैं कि आपका KPI कैसे बना है? हर पंक्ति, उसका weightage, उसका टारगेट और वह कैसे स्कोर होती है।',
    te: 'మీ KPI ఎలా తయారైందో ఖచ్చితంగా చూడవచ్చు? ప్రతి వరుస, దాని weightage, టార్గెట్, ఎలా స్కోర్ అవుతుందో కూడా.',
    ta: 'உங்கள் KPI எப்படி உருவாக்கப்பட்டுள்ளது என்பதைத் துல்லியமாகப் பார்க்கலாம்? ஒவ்வொரு வரிசையும், அதன் weightage, இலக்கு, எப்படி மதிப்பெண் பெறுகிறது என்பதும்.',
  },
  'tip.startmonth': {
    en: 'a KPI can start from the month you joined? You are not asked about months that were never yours.',
    ml: 'നിങ്ങൾ ജോലിക്ക് ചേർന്ന മാസം മുതൽ KPI തുടങ്ങാം? നിങ്ങളുടേതല്ലാത്ത മാസങ്ങളെക്കുറിച്ച് ചോദിക്കില്ല.',
    hi: 'KPI उस महीने से शुरू हो सकता है जब आप जुड़े थे? जो महीने आपके थे ही नहीं, उनके बारे में नहीं पूछा जाता।',
    te: 'మీరు చేరిన నెల నుంచి KPI మొదలవ్వచ్చు? మీవి కాని నెలల గురించి అడగరు.',
    ta: 'நீங்கள் சேர்ந்த மாதத்திலிருந்து KPI தொடங்கலாம்? உங்களுடையதல்லாத மாதங்களைப் பற்றி கேட்கப்படாது.',
  },
  'tip.install': {
    en: 'you can put Cyrix on your phone\'s home screen? Open Modules and press the install icon at the top, beside the light and dark switch. It opens like an app, no browser in the way.',
    ml: 'Cyrix നിങ്ങളുടെ ഫോണിന്റെ ഹോം സ്ക്രീനിൽ ഇടാം? Modules തുറന്ന് മുകളിൽ ലൈറ്റ്/ഡാർക്ക് സ്വിച്ചിന് അടുത്തുള്ള ഇൻസ്റ്റാൾ ഐക്കൺ അമർത്തുക. ഒരു ആപ്പ് പോലെ തുറക്കും, ബ്രൗസർ ഇടയിൽ വരില്ല.',
    hi: 'Cyrix को अपने फ़ोन की होम स्क्रीन पर रख सकते हैं? Modules खोलें और ऊपर लाइट/डार्क स्विच के बगल वाला इंस्टॉल आइकन दबाएँ। ऐप की तरह खुलता है, बीच में ब्राउज़र नहीं।',
    te: 'Cyrixను మీ ఫోన్ హోమ్ స్క్రీన్‌లో పెట్టుకోవచ్చు? Modules తెరిచి, పైన లైట్/డార్క్ స్విచ్ పక్కన ఉన్న ఇన్‌స్టాల్ ఐకాన్ నొక్కండి. యాప్‌లా తెరుచుకుంటుంది, మధ్యలో బ్రౌజర్ ఉండదు.',
    ta: 'Cyrix-ஐ உங்கள் தொலைபேசியின் முகப்புத் திரையில் வைக்கலாம்? Modules திறந்து, மேலே லைட்/டார்க் சுவிட்சுக்கு அருகில் உள்ள நிறுவு ஐகானை அழுத்துங்கள். பயன்பாடு போலத் திறக்கும், இடையில் உலாவி இல்லை.',
  },
  'tip.dark': {
    en: 'there is a dark mode? The sun icon at the top of the page switches it, and it remembers.',
    ml: 'ഒരു ഡാർക്ക് മോഡ് ഉണ്ട്? പേജിന്റെ മുകളിലുള്ള സൂര്യന്റെ ചിഹ്നം അത് മാറ്റും, അത് ഓർത്തുവയ്ക്കുകയും ചെയ്യും.',
    hi: 'एक डार्क मोड भी है? पेज के ऊपर सूरज वाले निशान से बदलिए, वह याद भी रखता है।',
    te: 'డార్క్ మోడ్ ఉంది? పేజీ పైన ఉన్న సూర్యుడి గుర్తుతో మార్చండి, అది గుర్తుంచుకుంటుంది కూడా.',
    ta: 'இருண்ட பயன்முறை உள்ளது? பக்கத்தின் மேலுள்ள சூரிய சின்னத்தால் மாற்றுங்கள், அது நினைவிலும் வைத்துக்கொள்ளும்.',
  },
  'tip.support': {
    en: 'you can send a question straight to HR or to Software from here? Type it and pick who it goes to.',
    ml: 'ഇവിടെ നിന്ന് നേരിട്ട് HR-നോ Software-നോ ഒരു ചോദ്യം അയക്കാം? ടൈപ്പ് ചെയ്ത് ആർക്ക് പോകണമെന്ന് തിരഞ്ഞെടുക്കൂ.',
    hi: 'यहीं से सीधे HR या Software को सवाल भेज सकते हैं? लिखिए और चुनिए कि किसे जाए।',
    te: 'ఇక్కడి నుంచే నేరుగా HR కి లేదా Software కి ప్రశ్న పంపవచ్చు? టైప్ చేసి ఎవరికి వెళ్ళాలో ఎంచుకోండి.',
    ta: 'இங்கிருந்தே நேரடியாக HR அல்லது Software க்கு கேள்வி அனுப்பலாம்? தட்டச்சு செய்து யாருக்குச் செல்ல வேண்டும் எனத் தேர்வுசெய்யுங்கள்.',
  },
  'tip.ask': {
    en: 'you can just ask me things? "What was my August score", "which row is weakest", "am I on track".',
    ml: 'നിങ്ങൾക്ക് എന്നോട് നേരിട്ട് ചോദിക്കാം? "എന്റെ ഓഗസ്റ്റ് സ്കോർ എത്ര", "ഏത് വരിയാണ് ദുർബലം", "ഞാൻ ശരിയായ വഴിയിലാണോ".',
    hi: 'आप मुझसे सीधे पूछ सकते हैं? "अगस्त का मेरा स्कोर क्या था", "कौन सी पंक्ति कमज़ोर है", "क्या मैं ठीक चल रहा हूँ"।',
    te: 'మీరు నన్ను నేరుగా అడగవచ్చు? "నా ఆగస్టు స్కోరు ఎంత", "ఏ వరుస బలహీనం", "నేను సరైన దారిలో ఉన్నానా".',
    ta: 'நீங்கள் என்னிடம் நேரடியாகக் கேட்கலாம்? "என் ஆகஸ்ட் மதிப்பெண் என்ன", "எந்த வரிசை பலவீனம்", "நான் சரியான பாதையில் இருக்கிறேனா".',
  },
  'tip.templates': {
    en: 'you can save a KPI as a template for your team? Your direct reports can start from it, or you can hand it to people with Assign to.',
    ml: 'ഒരു KPI നിങ്ങളുടെ ടീമിനായി template ആയി സേവ് ചെയ്യാം? നേരിട്ട് റിപ്പോർട്ട് ചെയ്യുന്നവർക്ക് അതിൽ നിന്ന് തുടങ്ങാം, അല്ലെങ്കിൽ Assign to ഉപയോഗിച്ച് നിങ്ങൾക്ക് അത് ആളുകൾക്ക് നൽകാം.',
    hi: 'आप किसी KPI को अपनी टीम के लिए template के रूप में सेव कर सकते हैं? सीधे रिपोर्ट करने वाले उससे शुरू कर सकते हैं, या आप Assign to से उसे लोगों को दे सकते हैं।',
    te: 'ఒక KPI ని మీ టీమ్ కోసం template గా సేవ్ చేయవచ్చు? నేరుగా రిపోర్ట్ చేసేవారు దాని నుండి మొదలుపెట్టవచ్చు, లేదా Assign to తో మీరే దాన్ని వ్యక్తులకు ఇవ్వవచ్చు.',
    ta: 'ஒரு KPI ஐ உங்கள் குழுவுக்கான template ஆகச் சேமிக்கலாம்? நேரடியாக அறிக்கை செய்பவர்கள் அதிலிருந்து தொடங்கலாம், அல்லது Assign to மூலம் நீங்களே அதை ஆட்களுக்கு வழங்கலாம்.',
  },
  'tip.analysis': {
    en: 'your team screen draws a bell curve and a trend? It shows where the team sits, not just each person.',
    ml: 'നിങ്ങളുടെ ടീം സ്ക്രീൻ ഒരു ബെൽ കർവും ട്രെൻഡും വരയ്ക്കുന്നു? ഓരോ വ്യക്തിയെയും മാത്രമല്ല, ടീം എവിടെ നിൽക്കുന്നു എന്നും കാണിക്കും.',
    hi: 'आपकी टीम स्क्रीन बेल कर्व और ट्रेंड बनाती है? सिर्फ़ हर व्यक्ति नहीं, पूरी टीम कहाँ है यह दिखता है।',
    te: 'మీ టీమ్ స్క్రీన్ బెల్ కర్వ్ మరియు ట్రెండ్ గీస్తుంది? ప్రతి ఒక్కరినే కాదు, టీమ్ ఎక్కడ ఉందో కూడా చూపిస్తుంది.',
    ta: 'உங்கள் குழுத் திரை மணி வளைவும் போக்கும் வரைகிறது? ஒவ்வொருவரையும் மட்டுமல்ல, குழு எங்கே உள்ளது என்பதையும் காட்டும்.',
  },
  'tip.drill': {
    en: 'you can look into a report\'s own team, and theirs? The whole line below you, not just the first rung.',
    ml: 'നിങ്ങളുടെ കീഴിലുള്ള ഒരാളുടെ ടീമിലേക്കും അവരുടെ ടീമിലേക്കും നോക്കാം? ആദ്യ പടി മാത്രമല്ല, നിങ്ങളുടെ കീഴിലുള്ള മുഴുവൻ ലൈനും.',
    hi: 'आप अपने किसी रिपोर्ट की टीम, और उनकी भी देख सकते हैं? सिर्फ़ पहली सीढ़ी नहीं, आपके नीचे की पूरी लाइन।',
    te: 'మీ కింది వ్యక్తి టీమ్‌నూ, వాళ్ళ టీమ్‌నూ చూడవచ్చు? మొదటి మెట్టు మాత్రమే కాదు, మీ కింద ఉన్న మొత్తం లైన్.',
    ta: 'உங்கள் கீழுள்ள ஒருவரின் குழுவையும், அவர்களுடையதையும் பார்க்கலாம்? முதல் படி மட்டுமல்ல, உங்களுக்குக் கீழ் உள்ள முழு வரிசையும்.',
  },
  'tip.approveall': {
    en: 'you can approve a whole queue of KPIs at once? Each one is still checked for a valid 80 / 20 split.',
    ml: 'ഒരു കൂട്ടം KPI-കൾ ഒരുമിച്ച് അംഗീകരിക്കാം? ഓരോന്നും ശരിയായ 80 / 20 വിഭജനത്തിനായി ഇപ്പോഴും പരിശോധിക്കപ്പെടും.',
    hi: 'आप एक साथ पूरी कतार के KPI मंज़ूर कर सकते हैं? हर एक की 80 / 20 जाँच फिर भी होती है।',
    te: 'మొత్తం క్యూలోని KPI లను ఒకేసారి ఆమోదించవచ్చు? ప్రతి ఒక్కటీ సరైన 80 / 20 విభజన కోసం ఇంకా తనిఖీ అవుతుంది.',
    ta: 'ஒரே நேரத்தில் முழு வரிசை KPI களையும் அங்கீகரிக்கலாம்? ஒவ்வொன்றும் சரியான 80 / 20 பிரிவுக்காக இன்னும் சரிபார்க்கப்படும்.',
  },
  'tip.reopen': {
    en: 'a month closed by its last day can be asked open once? Request to open is on that month, for whoever missed the day.',
    ml: 'അവസാന ദിവസം കൊണ്ട് അടച്ച ഒരു മാസം തുറക്കാൻ ഒരിക്കൽ അപേക്ഷിക്കാം? ആ ദിവസം നഷ്ടപ്പെടുത്തിയ ആൾക്ക് ആ മാസത്തിൽ Request to open ഉണ്ട്.',
    hi: 'आख़िरी दिन से बंद हुआ महीना एक बार खोलने का अनुरोध किया जा सकता है? जिससे वह दिन छूटा, उसके लिए उसी महीने पर Request to open है।',
    te: 'చివరి రోజుతో మూసిన నెలను ఒక్కసారి తెరవమని అభ్యర్థించవచ్చు? ఆ రోజు తప్పినవారికి ఆ నెలపై Request to open ఉంటుంది.',
    ta: 'கடைசி நாளால் மூடிய மாதத்தை ஒருமுறை திறக்கக் கோரலாம்? அந்த நாளைத் தவறவிட்டவருக்கு அந்த மாதத்தில் Request to open உள்ளது.',
  },
  'tip.assess': {
    en: 'you can see anyone\'s assessments month by month? Reports, KPI assessment: type a name or ECODE.',
    ml: 'ആരുടെയും വിലയിരുത്തലുകൾ മാസം തോറും കാണാം? Reports, KPI assessment: പേരോ ECODE-ഓ ടൈപ്പ് ചെയ്യുക.',
    hi: 'किसी के भी असेसमेंट महीने-दर-महीने देख सकते हैं? Reports, KPI assessment: नाम या ECODE लिखें।',
    te: 'ఎవరి అసెస్‌మెంట్‌లనైనా నెలవారీగా చూడవచ్చు? Reports, KPI assessment: పేరు లేదా ECODE టైప్ చేయండి.',
    ta: 'யாருடைய மதிப்பீடுகளையும் மாதவாரியாகப் பார்க்கலாம்? Reports, KPI assessment: பெயர் அல்லது ECODE ஐ தட்டச்சு செய்யுங்கள்.',
  },
  'tip.export': {
    en: 'you can export your team\'s scores to Excel? The month on screen, or the whole year.',
    ml: 'നിങ്ങളുടെ ടീമിന്റെ സ്കോറുകൾ Excel-ലേക്ക് എടുക്കാം? സ്ക്രീനിലുള്ള മാസം, അല്ലെങ്കിൽ വർഷം മുഴുവൻ.',
    hi: 'अपनी टीम के स्कोर Excel में निकाल सकते हैं? स्क्रीन वाला महीना, या पूरा साल।',
    te: 'మీ టీమ్ స్కోర్లను Excel కి ఎగుమతి చేయవచ్చు? స్క్రీన్‌లోని నెల, లేదా మొత్తం సంవత్సరం.',
    ta: 'உங்கள் குழுவின் மதிப்பெண்களை Excel க்கு ஏற்றுமதி செய்யலாம்? திரையில் உள்ள மாதம், அல்லது முழு ஆண்டு.',
  },

  /*
    The bubble that leans out of the button. See lib/peek.ts.

    Cyra's own voice, first person, because it comes from her rather
    than from the app: the point of it is that somebody who has never
    noticed the button learns there is somebody in it. Once a day, and
    only when something is actually waiting.
  */
  'peek.one': {
    en: 'Hey {name} — I have something for you.',
    ml: 'ഹായ് {name} — നിങ്ങൾക്കായി എനിക്ക് ഒരു കാര്യമുണ്ട്.',
    hi: 'नमस्ते {name} — आपके लिए मेरे पास एक बात है।',
    te: 'హాయ్ {name} — మీ కోసం నా దగ్గర ఒక విషయం ఉంది.',
    ta: 'ஹாய் {name} — உங்களுக்காக என்னிடம் ஒரு விஷயம் இருக்கிறது.',
  },
  'peek.many': {
    en: 'Hey {name} — I have {n} things for you.',
    ml: 'ഹായ് {name} — നിങ്ങൾക്കായി എനിക്ക് {n} കാര്യങ്ങളുണ്ട്.',
    hi: 'नमस्ते {name} — आपके लिए मेरे पास {n} बातें हैं।',
    te: 'హాయ్ {name} — మీ కోసం నా దగ్గర {n} విషయాలు ఉన్నాయి.',
    ta: 'ஹாய் {name} — உங்களுக்காக என்னிடம் {n} விஷயங்கள் இருக்கின்றன.',
  },
  /*
    The hello, by the reader's own clock. See lib/greeting.ts.

    It replaced "here is where you stand today", which announced the
    cards below instead of greeting the person reading them. Late at
    night it is a plain hello: "good night" sends somebody away.
  */
  'hi.morning': {
    en: 'Hey {name} — good morning.',
    ml: 'ഹായ് {name} — സുപ്രഭാതം.',
    hi: 'नमस्ते {name} — सुप्रभात।',
    te: 'హాయ్ {name} — శుభోదయం.',
    ta: 'ஹாய் {name} — காலை வணக்கம்.',
  },
  'hi.afternoon': {
    en: 'Hey {name} — good afternoon.',
    ml: 'ഹായ് {name} — ഉച്ചവണക്കം.',
    hi: 'नमस्ते {name} — शुभ दोपहर।',
    te: 'హాయ్ {name} — శుభ మధ్యాహ్నం.',
    ta: 'ஹாய் {name} — மதிய வணக்கம்.',
  },
  'hi.evening': {
    en: 'Hey {name} — good evening.',
    ml: 'ഹായ് {name} — ശുഭ സായാഹ്നം.',
    hi: 'नमस्ते {name} — शुभ संध्या।',
    te: 'హాయ్ {name} — శుభ సాయంత్రం.',
    ta: 'ஹாய் {name} — மாலை வணக்கம்.',
  },
  'hi.late': {
    en: 'Hey {name} — hello.',
    ml: 'ഹായ് {name} — ഹലോ.',
    hi: 'नमस्ते {name} — हैलो।',
    te: 'హాయ్ {name} — హలో.',
    ta: 'ஹாய் {name} — வணக்கம்.',
  },
  'nudge.clear': {
    en: 'Hey {name} — you have no pending work right now.',
    ml: 'ഹായ് {name} — ഇപ്പോൾ നിങ്ങൾക്ക് ബാക്കിയുള്ള ജോലി ഒന്നുമില്ല.',
    hi: 'नमस्ते {name} — अभी आपका कोई काम बाकी नहीं है।',
    te: 'హాయ్ {name} — ప్రస్తుతం మీకు పెండింగ్ పని ఏదీ లేదు.',
    ta: 'ஹாய் {name} — இப்போது உங்களுக்கு நிலுவையில் வேலை எதுவும் இல்லை.',
  },
  /*
    When nothing is waiting, ask about the work instead.

    "All caught up" is true and is a dead end — it closes the
    conversation on the one occasion somebody has the time to have it.
    Everything needed to say something better is already loaded: which
    core value is lowest, which KRA would repay the effort, whether the
    year is climbing.

    Phrased as a question, and as a question about a PLAN rather than
    about a number. "Customer Delight is at 42%" is an accusation with a
    decimal point; "what is the plan for Customer Delight?" hands the
    person the next move, which is the only thing they can actually do
    with the information. Cyra has no idea what the answer is and does
    not pretend to — she is asking, not advising.
  */
  'nudge.plancore': {
    en: 'Hey {name} — you have no pending work. Your lowest core value is {name2}, at {pct}%. How will you improve it?',
    ml: 'ഹായ് {name} — ബാക്കിയുള്ള ജോലി ഒന്നുമില്ല. നിങ്ങളുടെ ഏറ്റവും കുറഞ്ഞ കോർ വാല്യൂ {name2} ആണ്, {pct}%. ഇത് എങ്ങനെ മെച്ചപ്പെടുത്തും?',
    hi: 'नमस्ते {name} — कोई काम बाकी नहीं है। आपका सबसे कम कोर वैल्यू {name2} है, {pct}%। इसे कैसे सुधारेंगे?',
    te: 'హాయ్ {name} — పెండింగ్ పని ఏదీ లేదు. మీ అత్యల్ప కోర్ వాల్యూ {name2}, {pct}%. దీన్ని ఎలా మెరుగుపరుస్తారు?',
    ta: 'ஹாய் {name} — நிலுவையில் வேலை எதுவும் இல்லை. உங்கள் மிகக் குறைந்த கோர் வேல்யூ {name2}, {pct}%. இதை எப்படி மேம்படுத்துவீர்கள்?',
  },
  'nudge.planlever': {
    en: 'Hey {name} — you have no pending work. {kra} is the best area to work on now. If it reaches {target}%, your total score goes up by about {gain} marks.',
    ml: 'ഹായ് {name} — ബാക്കിയുള്ള ജോലി ഒന്നുമില്ല. ഇപ്പോൾ ശ്രദ്ധിക്കാൻ ഏറ്റവും നല്ലത് {kra} ആണ്. അത് {target}% എത്തിയാൽ നിങ്ങളുടെ ആകെ സ്കോർ ഏകദേശം {gain} മാർക്ക് കൂടും.',
    hi: 'नमस्ते {name} — कोई काम बाकी नहीं है। अभी काम करने के लिए सबसे अच्छा हिस्सा {kra} है। यह {target}% तक पहुँचे तो आपका कुल स्कोर लगभग {gain} अंक बढ़ेगा।',
    te: 'హాయ్ {name} — పెండింగ్ పని ఏదీ లేదు. ఇప్పుడు పని చేయడానికి ఉత్తమమైనది {kra}. అది {target}% చేరితే మీ మొత్తం స్కోరు సుమారు {gain} మార్కులు పెరుగుతుంది.',
    ta: 'ஹாய் {name} — நிலுவையில் வேலை எதுவும் இல்லை. இப்போது கவனம் செலுத்த சிறந்தது {kra}. அது {target}% அடைந்தால் உங்கள் மொத்த மதிப்பெண் சுமார் {gain} அதிகரிக்கும்.',
  },
  'nudge.planclimb': {
    en: 'Hey {name} — you have no pending work, and your score is going up: {soFar} for the year, {recent} in the last few months. Keep doing what you are doing.',
    ml: 'ഹായ് {name} — ബാക്കിയുള്ള ജോലി ഒന്നുമില്ല, നിങ്ങളുടെ സ്കോർ കൂടിവരുന്നു: വർഷത്തിൽ {soFar}, കഴിഞ്ഞ കുറച്ച് മാസങ്ങളിൽ {recent}. ഇതുപോലെ തുടരുക.',
    hi: 'नमस्ते {name} — कोई काम बाकी नहीं है, और आपका स्कोर बढ़ रहा है: साल में {soFar}, पिछले कुछ महीनों में {recent}। ऐसे ही करते रहिए।',
    te: 'హాయ్ {name} — పెండింగ్ పని ఏదీ లేదు, మీ స్కోరు పెరుగుతోంది: సంవత్సరంలో {soFar}, గత కొన్ని నెలల్లో {recent}. ఇలాగే కొనసాగించండి.',
    ta: 'ஹாய் {name} — நிலுவையில் வேலை எதுவும் இல்லை, உங்கள் மதிப்பெண் உயர்ந்து வருகிறது: ஆண்டில் {soFar}, கடந்த சில மாதங்களில் {recent}. இதேபோல் தொடருங்கள்.',
  },
  'nudge.newmonth': {
    en: '{month} is open now — you can fill it in.',
    ml: '{month} ഇപ്പോൾ തുറന്നിരിക്കുന്നു — നിങ്ങൾക്ക് ഇത് പൂരിപ്പിക്കാം.',
    hi: '{month} अब खुला है — आप इसे भर सकते हैं।',
    te: '{month} ఇప్పుడు తెరిచి ఉంది — మీరు దీన్ని పూరించవచ్చు.',
    ta: '{month} இப்போது திறந்துள்ளது — நீங்கள் இதை நிரப்பலாம்.',
  },
  'nudge.draft': {
    en: '{month} is saved as a draft. Finish it and send it to your manager.',
    ml: '{month} ഒരു ഡ്രാഫ്റ്റായി സേവ് ചെയ്തിട്ടുണ്ട്. പൂർത്തിയാക്കി മാനേജർക്ക് അയയ്ക്കുക.',
    hi: '{month} ड्राफ्ट के रूप में सेव है। इसे पूरा करके अपने मैनेजर को भेजें।',
    te: '{month} డ్రాఫ్ట్‌గా సేవ్ అయింది. పూర్తి చేసి మీ మేనేజర్‌కు పంపండి.',
    ta: '{month} வரைவாகச் சேமிக்கப்பட்டுள்ளது. முடித்து உங்கள் மேலாளருக்கு அனுப்புங்கள்.',
  },
  // The last days (0153). {day} is "12 Oct", filled from the live setting.
  'nudge.lastday': {
    en: 'The last day to submit {month} is {day}. Not submitted by then, the month is scored 0.',
    ml: '{month} സമർപ്പിക്കാനുള്ള അവസാന ദിവസം {day} ആണ്. അതിനുള്ളിൽ സമർപ്പിച്ചില്ലെങ്കിൽ, ആ മാസത്തിന് സ്കോർ 0 ആകും.',
    hi: '{month} भेजने का आख़िरी दिन {day} है। तब तक न भेजा तो उस महीने का स्कोर 0 होगा।',
    te: '{month} సమర్పించడానికి చివరి రోజు {day}. అప్పటిలోగా సమర్పించకపోతే, ఆ నెల స్కోరు 0 అవుతుంది.',
    ta: '{month} சமர்ப்பிக்க கடைசி நாள் {day}. அதற்குள் சமர்ப்பிக்காவிட்டால், அந்த மாதத்தின் மதிப்பெண் 0 ஆகும்.',
  },
  'nudge.scoreday': {
    en: 'The last day to score {month} is {day}. Not scored by then, their own job role score counts, with full marks for core values.',
    ml: '{month} സ്കോർ ചെയ്യാനുള്ള അവസാന ദിവസം {day} ആണ്. അതിനുള്ളിൽ സ്കോർ ചെയ്തില്ലെങ്കിൽ, അവരുടെ സ്വന്തം job role സ്കോറും core values-ന് മുഴുവൻ മാർക്കും കണക്കാക്കും.',
    hi: '{month} स्कोर करने का आख़िरी दिन {day} है। तब तक स्कोर न किया तो उनका अपना job role स्कोर और core values के पूरे अंक गिने जाएँगे।',
    te: '{month} స్కోర్ చేయడానికి చివరి రోజు {day}. అప్పటిలోగా స్కోర్ చేయకపోతే, వారి సొంత job role స్కోరు, core values కి పూర్తి మార్కులు లెక్కించబడతాయి.',
    ta: '{month} மதிப்பிட கடைசி நாள் {day}. அதற்குள் மதிப்பிடாவிட்டால், அவர்களின் சொந்த job role மதிப்பெண்ணும் core values-க்கு முழு மதிப்பெண்ணும் கணக்கிடப்படும்.',
  },
  // Notifications on this device (0154), with a button to turn them on.
  'nudge.push': {
    en: 'Turn on notifications on this device, so reminders and messages reach you even when Cyrix is closed.',
    ml: 'ഈ ഉപകരണത്തിൽ നോട്ടിഫിക്കേഷനുകൾ ഓൺ ചെയ്യുക, Cyrix അടച്ചിരിക്കുമ്പോഴും ഓർമ്മപ്പെടുത്തലുകളും സന്ദേശങ്ങളും നിങ്ങൾക്ക് ലഭിക്കും.',
    hi: 'इस डिवाइस पर नोटिफ़िकेशन चालू करें, ताकि Cyrix बंद होने पर भी रिमाइंडर और संदेश आप तक पहुँचें।',
    te: 'ఈ పరికరంలో నోటిఫికేషన్‌లను ఆన్ చేయండి, Cyrix మూసి ఉన్నా రిమైండర్‌లు, సందేశాలు మీకు అందుతాయి.',
    ta: 'இந்தச் சாதனத்தில் அறிவிப்புகளை இயக்குங்கள், Cyrix மூடியிருந்தாலும் நினைவூட்டல்களும் செய்திகளும் உங்களை வந்தடையும்.',
  },
  'nudge.pushinstall': {
    en: 'On iPhone, add Cyrix to your Home Screen (Share → Add to Home Screen), then open it from there to turn on notifications.',
    ml: 'iPhone-ൽ, Cyrix ഹോം സ്ക്രീനിലേക്ക് ചേർക്കുക (Share → Add to Home Screen), തുടർന്ന് അവിടെ നിന്ന് തുറന്ന് നോട്ടിഫിക്കേഷനുകൾ ഓൺ ചെയ്യുക.',
    hi: 'iPhone पर, Cyrix को होम स्क्रीन पर जोड़ें (Share → Add to Home Screen), फिर वहीं से खोलकर नोटिफ़िकेशन चालू करें।',
    te: 'iPhoneలో, Cyrixని హోమ్ స్క్రీన్‌కు జోడించండి (Share → Add to Home Screen), తర్వాత అక్కడి నుండి తెరిచి నోటిఫికేషన్‌లను ఆన్ చేయండి.',
    ta: 'iPhone-இல், Cyrix-ஐ முகப்புத் திரையில் சேர்க்கவும் (Share → Add to Home Screen), பிறகு அங்கிருந்து திறந்து அறிவிப்புகளை இயக்கவும்.',
  },
  'nudge.kpi': {
    en: 'You have not set up your KPI for this year yet. Nothing can be submitted until it is approved.',
    ml: 'ഈ വർഷത്തെ KPI നിങ്ങൾ ഇതുവരെ സെറ്റ് ചെയ്തിട്ടില്ല. അത് അംഗീകരിക്കുന്നതുവരെ ഒന്നും സമർപ്പിക്കാൻ കഴിയില്ല.',
    hi: 'आपने इस साल का KPI अभी तक नहीं बनाया है। मंज़ूरी मिलने तक कुछ भी नहीं भेजा जा सकता।',
    te: 'ఈ సంవత్సరం KPI ని మీరు ఇంకా సెట్ చేయలేదు. అది ఆమోదం పొందే వరకు ఏదీ సమర్పించలేరు.',
    ta: 'இந்த ஆண்டுக்கான KPI ஐ நீங்கள் இன்னும் அமைக்கவில்லை. அது ஒப்புதல் பெறும் வரை எதுவும் சமர்ப்பிக்க முடியாது.',
  },
  'nudge.rejected': {
    en: 'Your manager sent your KPI back with a reason. Change it and send it again.',
    ml: 'നിങ്ങളുടെ മാനേജർ ഒരു കാരണത്തോടെ KPI തിരികെ അയച്ചു. മാറ്റം വരുത്തി വീണ്ടും അയയ്ക്കുക.',
    hi: 'आपके मैनेजर ने कारण के साथ आपका KPI वापस भेजा है। बदलकर फिर से भेजें।',
    te: 'మీ మేనేజర్ కారణంతో మీ KPI ని తిరిగి పంపారు. మార్చి మళ్లీ పంపండి.',
    ta: 'உங்கள் மேலாளர் ஒரு காரணத்துடன் உங்கள் KPI ஐத் திருப்பி அனுப்பியுள்ளார். மாற்றம் செய்து மீண்டும் அனுப்புங்கள்.',
  },
  /*
    One reads as one.

    "1 assessment(s) are waiting" is the sort of line that tells somebody
    a machine wrote it, on the panel whose whole job is to sound like a
    colleague. Only English needs the pair -- the other four count the
    same way whatever the number.
  */
  'nudge.score1': {
    en: 'One assessment from your team is waiting for you to score.',
    ml: 'നിങ്ങളുടെ ടീമിൽ നിന്ന് ഒരു വിലയിരുത്തൽ നിങ്ങൾ സ്കോർ ചെയ്യാൻ കാത്തിരിക്കുന്നു.',
    hi: 'आपकी टीम का एक आकलन आपके स्कोर देने का इंतज़ार कर रहा है।',
    te: 'మీ టీమ్ నుండి ఒక అంచనా మీ స్కోరు కోసం ఎదురుచూస్తోంది.',
    ta: 'உங்கள் குழுவிலிருந்து ஒரு மதிப்பீடு உங்கள் மதிப்பெண்ணுக்காகக் காத்திருக்கிறது.',
  },
  'nudge.score': {
    en: '{n} assessments from your team are waiting for you to score.',
    ml: 'നിങ്ങളുടെ ടീമിൽ നിന്ന് {n} വിലയിരുത്തൽ നിങ്ങൾ സ്കോർ ചെയ്യാൻ കാത്തിരിക്കുന്നു.',
    hi: 'आपकी टीम के {n} आकलन आपके स्कोर देने का इंतज़ार कर रहे हैं।',
    te: 'మీ టీమ్ నుండి {n} అంచనాలు మీ స్కోరు కోసం ఎదురుచూస్తున్నాయి.',
    ta: 'உங்கள் குழுவிலிருந்து {n} மதிப்பீடுகள் உங்கள் மதிப்பெண்ணுக்காகக் காத்திருக்கின்றன.',
  },
  'nudge.approve1': {
    en: 'One KPI is waiting for your approval. That person cannot start a month until you approve it.',
    ml: 'ഒരു KPI നിങ്ങളുടെ അംഗീകാരത്തിനായി കാത്തിരിക്കുന്നു. നിങ്ങൾ അംഗീകരിക്കുന്നതുവരെ അവർക്ക് ഒരു മാസവും തുടങ്ങാൻ കഴിയില്ല.',
    hi: 'एक KPI आपकी मंज़ूरी का इंतज़ार कर रहा है। जब तक आप मंज़ूरी नहीं देते, वह व्यक्ति कोई महीना शुरू नहीं कर सकता।',
    te: 'ఒక KPI మీ ఆమోదం కోసం ఎదురుచూస్తోంది. మీరు ఆమోదించే వరకు ఆ వ్యక్తి ఏ నెలనూ మొదలుపెట్టలేరు.',
    ta: 'ஒரு KPI உங்கள் ஒப்புதலுக்காகக் காத்திருக்கிறது. நீங்கள் ஒப்புதல் அளிக்கும் வரை அவர் எந்த மாதத்தையும் தொடங்க முடியாது.',
  },
  'nudge.approve': {
    en: '{n} KPIs are waiting for your approval. Nobody can start a month until you approve theirs.',
    ml: '{n} KPI നിങ്ങളുടെ അംഗീകാരത്തിനായി കാത്തിരിക്കുന്നു. നിങ്ങൾ അംഗീകരിക്കുന്നതുവരെ അവർക്ക് ഒരു മാസവും തുടങ്ങാൻ കഴിയില്ല.',
    hi: '{n} KPI आपकी मंज़ूरी का इंतज़ार कर रहे हैं। जब तक आप मंज़ूरी नहीं देते, वे कोई महीना शुरू नहीं कर सकते।',
    te: '{n} KPI లు మీ ఆమోదం కోసం ఎదురుచూస్తున్నాయి. మీరు ఆమోదించే వరకు వారు ఏ నెలనూ మొదలుపెట్టలేరు.',
    ta: '{n} KPI உங்கள் ஒப்புதலுக்காகக் காத்திருக்கின்றன. நீங்கள் ஒப்புதல் அளிக்கும் வரை அவர்கள் எந்த மாதத்தையும் தொடங்க முடியாது.',
  },

  /*
    Where you stand, and the one thing that moves it. See lib/standing.ts.

    Each of these states a position the reader can already find on a
    screen, and attaches the lever that belongs to THAT position -- a
    manager's own KRA does not move the manager table, and saying it did
    would be advice that cannot work. One per opening, rotating.

    No medals and no taunts. "160th of 177" on its own is an accusation;
    the same fact with the next move attached is a plan.
  */
  'stand.mgrlowest': {
    en: '{name2} is averaging {score} this year, the lowest in your team. Your team\'s own scores are 70% of your standing — worth a word?',
    ml: '{name2} ഈ വർഷം ശരാശരി {score} ആണ്, നിങ്ങളുടെ ടീമിലെ ഏറ്റവും കുറവ്. ടീമിന്റെ സ്കോറുകളാണ് നിങ്ങളുടെ റാങ്കിന്റെ 70% — ഒന്ന് സംസാരിച്ചാലോ?',
    hi: '{name2} इस साल औसतन {score} पर हैं, आपकी टीम में सबसे कम। टीम के स्कोर आपकी रैंकिंग का 70% हैं — एक बार बात कर लें?',
    te: '{name2} ఈ సంవత్సరం సగటున {score}, మీ టీమ్‌లో అత్యల్పం. టీమ్ స్కోర్లే మీ ర్యాంకింగ్‌లో 70% — ఒకసారి మాట్లాడతారా?',
    ta: '{name2} இந்த ஆண்டு சராசரியாக {score}, உங்கள் குழுவில் மிகக் குறைவு. குழுவின் மதிப்பெண்களே உங்கள் தரவரிசையில் 70% — ஒருமுறை பேசலாமா?',
  },
  'stand.mgrslow': {
    en: 'You are taking {days} days past the {allow}-day allowance to score what your team sends in. That is 20% of your manager standing.',
    ml: 'നിങ്ങളുടെ ടീം അയക്കുന്നത് സ്കോർ ചെയ്യാൻ {allow} ദിവസത്തെ അനുവാദത്തിനപ്പുറം {days} ദിവസം എടുക്കുന്നു. അത് നിങ്ങളുടെ മാനേജർ റാങ്കിന്റെ 20% ആണ്.',
    hi: 'आपकी टीम जो भेजती है उसे स्कोर करने में आप {allow} दिन की छूट से {days} दिन ज़्यादा ले रहे हैं। यह आपकी मैनेजर रैंकिंग का 20% है।',
    te: 'మీ టీమ్ పంపినదాన్ని స్కోర్ చేయడానికి {allow} రోజుల గడువు దాటి {days} రోజులు తీసుకుంటున్నారు. అది మీ మేనేజర్ ర్యాంకింగ్‌లో 20%.',
    ta: 'உங்கள் குழு அனுப்புவதற்கு மதிப்பெண் அளிக்க {allow} நாள் சலுகையைத் தாண்டி {days} நாட்கள் எடுக்கிறீர்கள். அது உங்கள் மேலாளர் தரவரிசையில் 20%.',
  },
  'stand.mgrlate': {
    en: 'Your team sends months in {days} days past their {allow}-day allowance. That is 10% of your standing, and a word from you moves it.',
    ml: 'നിങ്ങളുടെ ടീം {allow} ദിവസത്തെ അനുവാദത്തിനപ്പുറം {days} ദിവസം വൈകിയാണ് മാസങ്ങൾ അയക്കുന്നത്. അത് നിങ്ങളുടെ റാങ്കിന്റെ 10% ആണ്, നിങ്ങളുടെ ഒരു വാക്ക് അത് മാറ്റും.',
    hi: 'आपकी टीम {allow} दिन की छूट से {days} दिन देर से महीने भेजती है। यह आपकी रैंकिंग का 10% है, और आपकी एक बात इसे बदल देती है।',
    te: 'మీ టీమ్ {allow} రోజుల గడువు దాటి {days} రోజులు ఆలస్యంగా నెలలు పంపుతోంది. అది మీ ర్యాంకింగ్‌లో 10%, మీ ఒక మాట దాన్ని మారుస్తుంది.',
    ta: 'உங்கள் குழு {allow} நாள் சலுகையைத் தாண்டி {days} நாட்கள் தாமதமாக மாதங்களை அனுப்புகிறது. அது உங்கள் தரவரிசையில் 10%, உங்கள் ஒரு வார்த்தை அதை மாற்றும்.',
  },
  'stand.mgrdone': {
    en: 'You have scored {done} of the {due} months your team owes this year. Until a month is scored it counts for nothing — not in your standing, and not in theirs.',
    ml: 'ഈ വർഷം ടീം നൽകേണ്ട {due} മാസങ്ങളിൽ {done} എണ്ണം നിങ്ങൾ സ്കോർ ചെയ്തു. സ്കോർ ചെയ്യാത്ത ഒരു മാസം എവിടെയും കണക്കാക്കില്ല — നിങ്ങളുടെ റാങ്കിലുമില്ല, അവരുടെ റാങ്കിലുമില്ല.',
    hi: 'इस साल आपकी टीम के {due} महीनों में से {done} आपने स्कोर किए हैं। जब तक कोई महीना स्कोर नहीं होता, वह कहीं नहीं गिना जाता — न आपकी रैंकिंग में, न उनकी।',
    te: 'ఈ సంవత్సరం మీ టీమ్ ఇవ్వాల్సిన {due} నెలల్లో {done} మీరు స్కోర్ చేశారు. స్కోర్ చేయని నెల ఎక్కడా లెక్కలోకి రాదు — మీ ర్యాంకింగ్‌లోనూ కాదు, వారి ర్యాంకింగ్‌లోనూ కాదు.',
    ta: 'இந்த ஆண்டு உங்கள் குழு தர வேண்டிய {due} மாதங்களில் {done} மதிப்பெண் அளித்துள்ளீர்கள். மதிப்பெண் அளிக்காத மாதம் எங்கும் கணக்கில் வராது — உங்கள் தரவரிசையிலும் இல்லை, அவர்களுடையதிலும் இல்லை.',
  },

  'stand.mgrteam': {
    en: 'Your team is averaging {avg} out of 100 this year.',
    ml: 'ഈ വർഷം നിങ്ങളുടെ ടീമിന്റെ ശരാശരി 100-ൽ {avg} ആണ്.',
    hi: 'इस साल आपकी टीम का औसत 100 में से {avg} है।',
    te: 'ఈ సంవత్సరం మీ టీమ్ సగటు 100కి {avg}.',
    ta: 'இந்த ஆண்டு உங்கள் குழுவின் சராசரி 100-இல் {avg}.',
  },
  'stand.ranktop': {
    en: 'You are {rank} of {of} in your team this year — near the top. Hold it there.',
    ml: 'ഈ വർഷം ടീമിൽ നിങ്ങൾ {of}-ൽ {rank} ആണ് — മുൻനിരയ്ക്കടുത്ത്. അവിടെ നിലനിർത്തുക.',
    hi: 'इस साल टीम में आप {of} में से {rank} पर हैं — ऊपर के पास। इसे बनाए रखिए।',
    te: 'ఈ సంవత్సరం టీమ్‌లో మీరు {of}లో {rank} — పైభాగానికి దగ్గరగా. అలాగే నిలబెట్టుకోండి.',
    ta: 'இந்த ஆண்டு குழுவில் நீங்கள் {of}-இல் {rank} — மேல் இடங்களுக்கு அருகில். அதைத் தக்கவைத்துக் கொள்ளுங்கள்.',
  },
  'stand.ranklever': {
    en: 'You are {rank} of {of} in your team this year. {kra} is where the next marks are: at {target}% it adds about {gain}.',
    ml: 'ഈ വർഷം ടീമിൽ നിങ്ങൾ {of}-ൽ {rank} ആണ്. അടുത്ത മാർക്കുകൾ {kra}-യിലാണ്: {target}% എത്തിയാൽ ഏകദേശം {gain} കൂടും.',
    hi: 'इस साल टीम में आप {of} में से {rank} पर हैं। अगले अंक {kra} में हैं: {target}% पर यह लगभग {gain} बढ़ाता है।',
    te: 'ఈ సంవత్సరం టీమ్‌లో మీరు {of}లో {rank}. తర్వాతి మార్కులు {kra}లో ఉన్నాయి: {target}% చేరితే సుమారు {gain} పెరుగుతుంది.',
    ta: 'இந்த ஆண்டு குழுவில் நீங்கள் {of}-இல் {rank}. அடுத்த மதிப்பெண்கள் {kra}-இல் உள்ளன: {target}% அடைந்தால் சுமார் {gain} கூடும்.',
  },
  'stand.rank': {
    en: 'You are {rank} of {of} in your team this year.',
    ml: 'ഈ വർഷം ടീമിൽ നിങ്ങൾ {of}-ൽ {rank} ആണ്.',
    hi: 'इस साल टीम में आप {of} में से {rank} पर हैं।',
    te: 'ఈ సంవత్సరం టీమ్‌లో మీరు {of}లో {rank}.',
    ta: 'இந்த ஆண்டு குழுவில் நீங்கள் {of}-இல் {rank}.',
  },
  'rank.team': {
    en: 'You are {rank} of {of} in your team this year — by total score, against everybody who reports to your manager, the same figure as on your Dashboard and under your name on your profile.',
    ml: 'ഈ വർഷം ടീമിൽ നിങ്ങൾ {of}-ൽ {rank} ആണ് — ആകെ സ്കോർ അനുസരിച്ച്, നിങ്ങളുടെ manager-ന് റിപ്പോർട്ട് ചെയ്യുന്ന എല്ലാവരോടും താരതമ്യം ചെയ്ത്, Dashboard-ലും പ്രൊഫൈലിൽ പേരിന് താഴെയുമുള്ള അതേ കണക്ക്.',
    hi: 'इस साल टीम में आप {of} में से {rank} पर हैं — कुल स्कोर से, आपके manager को रिपोर्ट करने वाले सभी लोगों में गिनकर, वही आँकड़ा जो Dashboard पर और प्रोफ़ाइल पर आपके नाम के नीचे है।',
    te: 'ఈ సంవత్సరం టీమ్‌లో మీరు {of}లో {rank} — మొత్తం స్కోరుతో, మీ manager కి రిపోర్ట్ చేసే అందరితో పోల్చి, Dashboard లో మరియు ప్రొఫైల్‌లో మీ పేరు కింద ఉన్న అదే సంఖ్య.',
    ta: 'இந்த ஆண்டு குழுவில் நீங்கள் {of}-இல் {rank} — மொத்த மதிப்பெண்ணால், உங்கள் manager க்கு அறிக்கை செய்யும் அனைவருடனும் ஒப்பிட்டு, Dashboard-இலும் சுயவிவரத்தில் உங்கள் பெயருக்குக் கீழும் உள்ள அதே எண்.',
  },
  'rank.alone': {
    en: 'You are the only person reporting to your manager, so there is nobody in your team to rank you against.',
    ml: 'നിങ്ങളുടെ manager-ന് റിപ്പോർട്ട് ചെയ്യുന്നത് നിങ്ങൾ മാത്രമാണ്, അതിനാൽ ടീമിൽ താരതമ്യം ചെയ്യാൻ മറ്റാരുമില്ല.',
    hi: 'आपके manager को रिपोर्ट करने वाले आप अकेले हैं, इसलिए टीम में आपकी तुलना करने के लिए कोई नहीं है।',
    te: 'మీ manager కి రిపోర్ట్ చేసేది మీరు ఒక్కరే, కాబట్టి టీమ్‌లో మిమ్మల్ని పోల్చడానికి ఎవరూ లేరు.',
    ta: 'உங்கள் manager க்கு அறிக்கை செய்பவர் நீங்கள் ஒருவர் மட்டுமே, எனவே குழுவில் உங்களை ஒப்பிட யாரும் இல்லை.',
  },
  'rank.none': {
    en: 'You do not have a rank yet. It appears once a month of yours has been scored.',
    ml: 'നിങ്ങൾക്ക് ഇതുവരെ റാങ്ക് ഇല്ല. നിങ്ങളുടെ ഒരു മാസം സ്കോർ ചെയ്തുകഴിഞ്ഞാൽ അത് വരും.',
    hi: 'अभी आपकी कोई रैंक नहीं है। आपका एक महीना स्कोर होते ही यह दिखेगी।',
    te: 'మీకు ఇంకా ర్యాంక్ లేదు. మీ ఒక నెల స్కోర్ అయిన తర్వాత అది కనిపిస్తుంది.',
    ta: 'உங்களுக்கு இன்னும் தரவரிசை இல்லை. உங்கள் ஒரு மாதத்திற்கு மதிப்பெண் வழங்கப்பட்டதும் அது தோன்றும்.',
  },
  'stand.climb': {
    en: 'Your last few months average {recent}, against {soFar} for the year. Keep that going.',
    ml: 'കഴിഞ്ഞ കുറച്ച് മാസങ്ങളിൽ ശരാശരി {recent}, വർഷത്തിൽ {soFar}. ഇതുപോലെ തുടരുക.',
    hi: 'पिछले कुछ महीनों का औसत {recent} है, जबकि साल का {soFar}। ऐसे ही करते रहिए।',
    te: 'గత కొన్ని నెలల సగటు {recent}, సంవత్సరానికి {soFar}. ఇలాగే కొనసాగించండి.',
    ta: 'கடந்த சில மாதங்களின் சராசரி {recent}, ஆண்டுக்கு {soFar}. இதேபோல் தொடருங்கள்.',
  },

  lost: {
    en: 'I do not know that one, {name}. The manual may — or ask your manager.',
    ml: 'അത് എനിക്ക് അറിയില്ല, {name}. മാനുവലിൽ ഉണ്ടാകാം — അല്ലെങ്കിൽ നിങ്ങളുടെ മാനേജറോട് ചോദിക്കുക.',
    hi: 'यह मुझे नहीं पता, {name}। मैनुअल में हो सकता है — या अपने मैनेजर से पूछें।',
    te: 'అది నాకు తెలియదు, {name}. మాన్యువల్‌లో ఉండవచ్చు — లేదా మీ మేనేజర్‌ను అడగండి.',
    ta: 'அது எனக்குத் தெரியாது, {name}. மேனுவலில் இருக்கலாம் — அல்லது உங்கள் மேலாளரிடம் கேளுங்கள்.',
  },

  /*
    When Cyra cannot answer, and a person can.

    This is the honest end of a bot that refuses to guess: it says it does
    not know, and the very next thing it offers is somebody who does. The
    question they already typed becomes the request, so nobody writes it
    twice.
  */
  'sup.mode': {
    en: 'Writing to {desk}. Send it as it is, or change it first.',
    ml: '{desk}-ന് എഴുതുന്നു. ഇതേപടി അയയ്ക്കുക, അല്ലെങ്കിൽ ആദ്യം മാറ്റുക.',
    hi: '{desk} को लिख रहे हैं। ऐसे ही भेजें, या पहले बदल लें।',
    te: '{desk} కు రాస్తున్నారు. ఇలాగే పంపండి, లేదా ముందు మార్చండి.',
    ta: '{desk} க்கு எழுதுகிறீர்கள். இப்படியே அனுப்புங்கள், அல்லது முதலில் மாற்றுங்கள்.',
  },
  'sup.sent': {
    en: 'Sent to {desk}. Their answer will be under Contact support on your profile.',
    ml: '{desk}-ന് അയച്ചു. അവരുടെ മറുപടി നിങ്ങളുടെ പ്രൊഫൈലിലെ Contact support-ൽ ഉണ്ടാകും.',
    hi: '{desk} को भेज दिया। उनका जवाब आपकी प्रोफ़ाइल पर Contact support में मिलेगा।',
    te: '{desk} కు పంపాం. వారి సమాధానం మీ ప్రొఫైల్‌లోని Contact support లో ఉంటుంది.',
    ta: '{desk} க்கு அனுப்பப்பட்டது. அவர்களின் பதில் உங்கள் சுயவிவரத்தில் Contact support இல் இருக்கும்.',
  },
  'sup.failed': {
    en: 'That did not send. {why}',
    ml: 'അത് അയയ്ക്കാൻ കഴിഞ്ഞില്ല. {why}',
    hi: 'यह नहीं भेजा जा सका। {why}',
    te: 'అది పంపబడలేదు. {why}',
    ta: 'அதை அனுப்ப முடியவில்லை. {why}',
  },

  manual: {
    en: 'The manual is one short page about your own login — what to do each month, and when.',
    ml: 'മാനുവൽ എന്നത് നിങ്ങളുടെ ലോഗിനെക്കുറിച്ചുള്ള ഒരു ചെറിയ പേജാണ് — ഓരോ മാസവും എന്ത് ചെയ്യണം, എപ്പോൾ ചെയ്യണം.',
    hi: 'मैनुअल आपके अपने लॉगिन के बारे में एक छोटा पृष्ठ है — हर महीने क्या करना है, और कब।',
    te: 'మాన్యువల్ అనేది మీ లాగిన్ గురించిన ఒక చిన్న పేజీ — ప్రతి నెలా ఏమి చేయాలి, ఎప్పుడు చేయాలి.',
    ta: 'மேனுவல் என்பது உங்கள் சொந்த லாகின் பற்றிய ஒரு சிறிய பக்கம் — ஒவ்வொரு மாதமும் என்ன செய்ய வேண்டும், எப்போது செய்ய வேண்டும்.',
  },

  /*
   * ---- who the bot is ------------------------------------------
   *
   * Named, because "who are you" is one of the first things anybody
   * types into a chat window and "I do not know that one" is a poor
   * first impression. Cyra is what the assistant is called in BEMMP
   * too — one name across the modules, like the mark and the toggle.
   *
   * The second sentence is the honest part. It answers from the manual
   * and from figures already on the screen; saying so sets the
   * expectation that it will decline rather than invent, which is the
   * whole design of this thing.
   */
  whoisbot: {
    en: 'I am Cyra, the Cyrix assistant. I answer from the KPI manual and from your own figures — I do not guess.',
    ml: 'ഞാൻ Cyra ആണ്, Cyrix അസിസ്റ്റന്റ്. KPI മാനുവലിൽ നിന്നും നിങ്ങളുടെ സ്വന്തം കണക്കുകളിൽ നിന്നുമാണ് ഞാൻ ഉത്തരം നൽകുന്നത് — ഞാൻ ഊഹിക്കില്ല.',
    hi: 'मैं Cyra हूँ, Cyrix सहायक। मैं KPI मैनुअल और आपके अपने आँकड़ों से उत्तर देती हूँ — मैं अनुमान नहीं लगाती।',
    te: 'నేను Cyra, Cyrix సహాయకి. నేను KPI మాన్యువల్ నుండి, మీ స్వంత లెక్కల నుండి సమాధానం ఇస్తాను — నేను ఊహించను.',
    ta: 'நான் Cyra, Cyrix உதவியாளர். KPI மேனுவலிலிருந்தும் உங்கள் சொந்த எண்களிலிருந்தும் பதில் சொல்கிறேன் — நான் ஊகிப்பதில்லை.',
  },

  // ---- who am I ------------------------------------------------
  whoami: {
    en: 'You are {name}, employee code {ecode}.',
    ml: 'നിങ്ങൾ {name} ആണ്, employee code {ecode}.',
    hi: 'आप {name} हैं, employee code {ecode}।',
    te: 'మీరు {name}, employee code {ecode}.',
    ta: 'நீங்கள் {name}, ஊழியர் குறியீடு {ecode}.',
  },

  // ---- one month -----------------------------------------------
  'month.scored': {
    en: '{month} came to {score} out of 100 — {band}.',
    ml: '{month} മാസത്തെ സ്കോർ 100-ൽ {score} ആണ് — {band}.',
    hi: '{month} में आपका स्कोर 100 में से {score} रहा — {band}।',
    te: '{month} నెలలో మీ స్కోర్ 100కి {score} — {band}.',
    ta: '{month} 100 இல் {score} ஆக வந்தது — {band}.',
  },
  'month.none': {
    en: '{month} has not been assessed. Nothing was submitted for it.',
    ml: '{month} മാസം വിലയിരുത്തിയിട്ടില്ല. അതിന് ഒന്നും സമർപ്പിച്ചിട്ടില്ല.',
    hi: '{month} का मूल्यांकन नहीं हुआ है। उसके लिए कुछ भी जमा नहीं किया गया।',
    te: '{month} నెల మదింపు జరగలేదు. దాని కోసం ఏమీ సమర్పించలేదు.',
    ta: '{month} மதிப்பிடப்படவில்லை. அதற்கு எதுவும் சமர்ப்பிக்கப்படவில்லை.',
  },
  'month.waiting': {
    en: '{month} is with your manager and has not been scored yet.',
    ml: '{month} മാസം നിങ്ങളുടെ മാനേജറുടെ അടുത്താണ്, ഇതുവരെ സ്കോർ ചെയ്തിട്ടില്ല.',
    hi: '{month} आपके मैनेजर के पास है और अभी तक स्कोर नहीं हुआ है।',
    te: '{month} మీ మేనేజర్ వద్ద ఉంది, ఇంకా స్కోర్ చేయలేదు.',
    ta: '{month} உங்கள் மேலாளரிடம் உள்ளது, இன்னும் மதிப்பெண் அளிக்கப்படவில்லை.',
  },
  'month.draft': {
    en: '{month} is still a draft — it has not been sent in yet.',
    ml: '{month} ഇപ്പോഴും draft ആണ് — ഇതുവരെ അയച്ചിട്ടില്ല.',
    hi: '{month} अभी भी draft है — अभी तक भेजा नहीं गया है।',
    te: '{month} ఇంకా draft లోనే ఉంది — ఇంకా పంపలేదు.',
    ta: '{month} இன்னும் வரைவாகவே உள்ளது — இன்னும் அனுப்பப்படவில்லை.',
  },

  // ---- the year ------------------------------------------------
  year: {
    en: 'Your FY {fy} average is {avg} across {n} scored month(s) — {band}.',
    ml: 'FY {fy}-ലെ നിങ്ങളുടെ ശരാശരി {avg} ആണ്, {n} മാസത്തെ സ്കോർ അടിസ്ഥാനമാക്കി — {band}.',
    hi: 'FY {fy} में आपका औसत {avg} है, {n} महीनों के स्कोर पर — {band}।',
    te: 'FY {fy}లో మీ సగటు {avg}, {n} నెలల స్కోర్ ఆధారంగా — {band}.',
    ta: 'உங்கள் FY {fy} சராசரி {avg}, மதிப்பெண் பெற்ற {n} மாதங்களில் — {band}.',
  },
  'year.none': {
    en: 'Nothing has been scored yet this year, so there is no average to show.',
    ml: 'ഈ വർഷം ഇതുവരെ ഒന്നും സ്കോർ ചെയ്തിട്ടില്ല, അതിനാൽ ശരാശരി കാണിക്കാനില്ല.',
    hi: 'इस वर्ष अभी तक कुछ भी स्कोर नहीं हुआ है, इसलिए कोई औसत नहीं है।',
    te: 'ఈ సంవత్సరం ఇంకా ఏమీ స్కోర్ కాలేదు, కాబట్టి సగటు చూపడానికి లేదు.',
    ta: 'இந்த ஆண்டு இன்னும் எதற்கும் மதிப்பெண் அளிக்கப்படவில்லை, எனவே சராசரி எதுவும் இல்லை.',
  },
  split: {
    en: 'On average this year: {parts}.',
    ml: 'ഈ വർഷത്തെ ശരാശരി: {parts}.',
    hi: 'इस वर्ष का औसत: {parts}।',
    te: 'ఈ సంవత్సరం సగటు: {parts}.',
    ta: 'இந்த ஆண்டு சராசரியாக: {parts}.',
  },
  months: {
    en: '{done} month(s) scored so far.',
    ml: 'ഇതുവരെ {done} മാസം സ്കോർ ചെയ്തു.',
    hi: 'अब तक {done} महीने स्कोर हुए हैं।',
    te: 'ఇప్పటివరకు {done} నెలలు స్కోర్ అయ్యాయి.',
    ta: 'இதுவரை {done} மாதங்களுக்கு மதிப்பெண் அளிக்கப்பட்டுள்ளது.',
  },
  'months.open': {
    en: '{done} month(s) scored so far, and {open} still with you or your manager.',
    ml: 'ഇതുവരെ {done} മാസം സ്കോർ ചെയ്തു, {open} മാസം ഇപ്പോഴും നിങ്ങളുടെയോ മാനേജറുടെയോ അടുത്താണ്.',
    hi: 'अब तक {done} महीने स्कोर हुए, और {open} अभी भी आपके या आपके मैनेजर के पास हैं।',
    te: 'ఇప్పటివరకు {done} నెలలు స్కోర్ అయ్యాయి, {open} ఇంకా మీ లేదా మీ మేనేజర్ వద్ద ఉన్నాయి.',
    ta: 'இதுவரை {done} மாதங்களுக்கு மதிப்பெண் அளிக்கப்பட்டுள்ளது, {open} மாதங்கள் இன்னும் உங்களிடம் அல்லது உங்கள் மேலாளரிடம் உள்ளன.',
  },
  bestworst: {
    en: 'Your best month is {best} ({bestScore}) and your lowest is {worst} ({worstScore}).',
    ml: 'നിങ്ങളുടെ ഏറ്റവും മികച്ച മാസം {best} ({bestScore}), ഏറ്റവും കുറഞ്ഞത് {worst} ({worstScore}).',
    hi: 'आपका सबसे अच्छा महीना {best} ({bestScore}) है और सबसे कम {worst} ({worstScore}) है।',
    te: 'మీ ఉత్తమ నెల {best} ({bestScore}), అత్యల్పం {worst} ({worstScore}).',
    ta: 'உங்கள் சிறந்த மாதம் {best} ({bestScore}), குறைந்த மாதம் {worst} ({worstScore}).',
  },
  'bestworst.none': {
    en: 'Nothing has been scored yet this year.',
    ml: 'ഈ വർഷം ഇതുവരെ ഒന്നും സ്കോർ ചെയ്തിട്ടില്ല.',
    hi: 'इस वर्ष अभी तक कुछ भी स्कोर नहीं हुआ है।',
    te: 'ఈ సంవత్సరం ఇంకా ఏమీ స్కోర్ కాలేదు.',
    ta: 'இந்த ஆண்டு இன்னும் எதற்கும் மதிப்பெண் அளிக்கப்படவில்லை.',
  },

  // ---- one row of the KPI, not the block it sits in ---------------
  'kra.weakest': {
    en: 'Your weakest row is {kra} at {pct}% of its {weightage}% — {band}. Strongest is {best} at {bestPct}%.',
    ml: 'ഏറ്റവും ദുർബലമായ വരി {kra} ആണ് — അതിന്റെ {weightage}%-ൽ {pct}%, {band}. ഏറ്റവും മികച്ചത് {best} ({bestPct}%).',
    hi: 'आपकी सबसे कमज़ोर पंक्ति {kra} है — उसके {weightage}% में से {pct}%, {band}। सबसे मज़बूत {best} ({bestPct}%)।',
    te: 'మీ బలహీన వరుస {kra} — దాని {weightage}%లో {pct}%, {band}. బలమైనది {best} ({bestPct}%).',
    ta: 'உங்கள் பலவீனமான வரிசை {kra}, அதன் {weightage}% இல் {pct}% — {band}. மிகச் சிறந்தது {best}, {bestPct}%.',
  },
  'kra.best': {
    en: 'Your strongest row is {kra} at {pct}% of its {weightage}% — {band}.',
    ml: 'ഏറ്റവും മികച്ച വരി {kra} ആണ് — അതിന്റെ {weightage}%-ൽ {pct}%, {band}.',
    hi: 'आपकी सबसे मज़बूत पंक्ति {kra} है — उसके {weightage}% में से {pct}%, {band}।',
    te: 'మీ బలమైన వరుస {kra} — దాని {weightage}%లో {pct}%, {band}.',
    ta: 'உங்கள் மிகச் சிறந்த வரிசை {kra}, அதன் {weightage}% இல் {pct}% — {band}.',
  },
  'kra.declining': {
    en: '{kra} is falling — {from}% earlier in the year, {to}% lately.',
    ml: '{kra} കുറയുന്നു — വർഷത്തിന്റെ തുടക്കത്തിൽ {from}%, അടുത്തിടെ {to}%.',
    hi: '{kra} गिर रहा है — वर्ष की शुरुआत में {from}%, हाल में {to}%।',
    te: '{kra} తగ్గుతోంది — సంవత్సర ఆరంభంలో {from}%, ఇటీవల {to}%.',
    ta: '{kra} குறைந்து வருகிறது — ஆண்டின் தொடக்கத்தில் {from}%, சமீபத்தில் {to}%.',
  },
  'kra.steady': {
    en: 'Nothing is falling. The lowest is {kra} at {pct}%, and it is not dropping.',
    ml: 'ഒന്നും കുറയുന്നില്ല. ഏറ്റവും കുറവ് {kra} ({pct}%), അത് കുറയുന്നുമില്ല.',
    hi: 'कुछ भी नहीं गिर रहा। सबसे कम {kra} ({pct}%) है, और वह गिर नहीं रहा।',
    te: 'ఏదీ తగ్గడం లేదు. అత్యల్పం {kra} ({pct}%), అది తగ్గడం లేదు.',
    ta: 'எதுவும் குறையவில்லை. குறைந்தது {kra}, {pct}%, அது குறையவும் இல்லை.',
  },
  'kra.none': {
    en: 'No month has been scored yet, so there is nothing to compare.',
    ml: 'ഇതുവരെ ഒരു മാസവും സ്കോർ ചെയ്തിട്ടില്ല, താരതമ്യം ചെയ്യാൻ ഒന്നുമില്ല.',
    hi: 'अभी तक कोई महीना स्कोर नहीं हुआ, तुलना करने के लिए कुछ नहीं है।',
    te: 'ఇంకా ఏ నెలా స్కోర్ కాలేదు, పోల్చడానికి ఏమీ లేదు.',
    ta: 'இன்னும் எந்த மாதத்திற்கும் மதிப்பெண் அளிக்கப்படவில்லை, எனவே ஒப்பிட எதுவும் இல்லை.',
  },
  /*
    Where the year is heading, and what to do about it.

    Warmer than the figures around them on purpose. Everything else here
    reports something that already happened, where plainness is the whole
    virtue; these two are the answers somebody came looking for when they
    are worried, and a bare decimal in reply to "am I going to be alright"
    is technically responsive and no help at all.

    The hedging is in the words rather than the arithmetic. "If the last
    few months are anything to go by" is the honest description of what
    the number is, and it stops a projection being read as a promise —
    which matters, because this figure will be quoted back at somebody's
    appraisal.
  */
  'forecast.tooearly': {
    en: 'It is too early to say. One month cannot show how the full year will go. Ask me again after two or three more months are scored.',
    ml: 'ഇപ്പോൾ പറയാൻ നേരത്തെയാണ്. ഒരു മാസം കൊണ്ട് വർഷം മുഴുവൻ എങ്ങനെയാകും എന്ന് പറയാൻ കഴിയില്ല. രണ്ടോ മൂന്നോ മാസം കൂടി സ്കോർ ചെയ്ത ശേഷം വീണ്ടും ചോദിക്കൂ.',
    hi: 'अभी कहना जल्दबाज़ी होगी। एक महीने से पूरे साल का पता नहीं चलता। दो-तीन महीने और स्कोर होने के बाद फिर पूछिए।',
    te: 'ఇప్పుడు చెప్పడం తొందరపాటు. ఒక నెలతో సంవత్సరం మొత్తం ఎలా ఉంటుందో చెప్పలేము. మరో రెండు మూడు నెలలు స్కోరు అయ్యాక మళ్ళీ అడగండి.',
    ta: 'இப்போது சொல்வது சீக்கிரம். ஒரு மாதத்தை வைத்து ஆண்டு முழுவதும் எப்படி இருக்கும் என்று சொல்ல முடியாது. இன்னும் இரண்டு மூன்று மாதங்கள் மதிப்பிட்ட பிறகு மீண்டும் கேளுங்கள்.',
  },
  'forecast.low': {
    en: 'Only {scored} months are scored, so this is a rough guess. Your average is {soFar}. At this rate the year will end near {projected} — {band}.',
    ml: '{scored} മാസം മാത്രമേ സ്കോർ ചെയ്തിട്ടുള്ളൂ, അതിനാൽ ഇത് ഏകദേശ കണക്കാണ്. നിങ്ങളുടെ ശരാശരി {soFar}. ഈ നിലയിൽ പോയാൽ വർഷം {projected} അടുത്ത് അവസാനിക്കും — {band}.',
    hi: 'सिर्फ़ {scored} महीने स्कोर हुए हैं, इसलिए यह मोटा अनुमान है। आपका औसत {soFar} है। इसी दर से साल {projected} के आसपास खत्म होगा — {band}।',
    te: '{scored} నెలలు మాత్రమే స్కోరు అయ్యాయి, కాబట్టి ఇది సుమారు అంచనా. మీ సగటు {soFar}. ఈ రేటులో సంవత్సరం {projected} దగ్గర ముగుస్తుంది — {band}.',
    ta: '{scored} மாதங்கள் மட்டுமே மதிப்பிடப்பட்டுள்ளன, எனவே இது தோராயமான கணிப்பு. உங்கள் சராசரி {soFar}. இதே வேகத்தில் ஆண்டு {projected} அருகில் முடியும் — {band}.',
  },
  'forecast.flat': {
    en: 'Your score is steady: {soFar} over {scored} months. Keep this up for the {remaining} months left and the year will end near {projected} — {band}.',
    ml: 'നിങ്ങളുടെ സ്കോർ സ്ഥിരമാണ്: {scored} മാസത്തിൽ {soFar}. ബാക്കിയുള്ള {remaining} മാസവും ഇതുപോലെ തുടർന്നാൽ വർഷം {projected} അടുത്ത് അവസാനിക്കും — {band}.',
    hi: 'आपका स्कोर स्थिर है: {scored} महीनों में {soFar}। बाकी {remaining} महीने भी ऐसे ही रहे तो साल {projected} के आसपास खत्म होगा — {band}।',
    te: 'మీ స్కోరు స్థిరంగా ఉంది: {scored} నెలల్లో {soFar}. మిగిలిన {remaining} నెలలు ఇలాగే ఉంటే సంవత్సరం {projected} దగ్గర ముగుస్తుంది — {band}.',
    ta: 'உங்கள் மதிப்பெண் நிலையாக உள்ளது: {scored} மாதங்களில் {soFar}. மீதமுள்ள {remaining} மாதங்களும் இப்படியே இருந்தால் ஆண்டு {projected} அருகில் முடியும் — {band}.',
  },
  'forecast.up': {
    en: 'Your score is going up: {soFar} for the year, {recent} in the last few months. If this continues, the year will end near {projected} — {band}.',
    ml: 'നിങ്ങളുടെ സ്കോർ കൂടിവരുന്നു: വർഷത്തിൽ {soFar}, കഴിഞ്ഞ കുറച്ച് മാസങ്ങളിൽ {recent}. ഇതുപോലെ തുടർന്നാൽ വർഷം {projected} അടുത്ത് അവസാനിക്കും — {band}.',
    hi: 'आपका स्कोर बढ़ रहा है: साल में {soFar}, पिछले कुछ महीनों में {recent}। ऐसा ही चला तो साल {projected} के आसपास खत्म होगा — {band}।',
    te: 'మీ స్కోరు పెరుగుతోంది: సంవత్సరంలో {soFar}, గత కొన్ని నెలల్లో {recent}. ఇలాగే కొనసాగితే సంవత్సరం {projected} దగ్గర ముగుస్తుంది — {band}.',
    ta: 'உங்கள் மதிப்பெண் உயர்ந்து வருகிறது: ஆண்டில் {soFar}, கடந்த சில மாதங்களில் {recent}. இதேபோல் தொடர்ந்தால் ஆண்டு {projected} அருகில் முடியும் — {band}.',
  },
  'forecast.down': {
    en: 'Your score is going down: {soFar} for the year, but {recent} in the last few months. If this continues, the year will end near {projected} — {band}. You have {remaining} months left to improve it.',
    ml: 'നിങ്ങളുടെ സ്കോർ കുറഞ്ഞുവരുന്നു: വർഷത്തിൽ {soFar}, പക്ഷേ കഴിഞ്ഞ കുറച്ച് മാസങ്ങളിൽ {recent}. ഇതുപോലെ തുടർന്നാൽ വർഷം {projected} അടുത്ത് അവസാനിക്കും — {band}. മെച്ചപ്പെടുത്താൻ {remaining} മാസം ബാക്കിയുണ്ട്.',
    hi: 'आपका स्कोर घट रहा है: साल में {soFar}, लेकिन पिछले कुछ महीनों में {recent}। ऐसा ही चला तो साल {projected} के आसपास खत्म होगा — {band}। सुधारने के लिए {remaining} महीने बाकी हैं।',
    te: 'మీ స్కోరు తగ్గుతోంది: సంవత్సరంలో {soFar}, కానీ గత కొన్ని నెలల్లో {recent}. ఇలాగే కొనసాగితే సంవత్సరం {projected} దగ్గర ముగుస్తుంది — {band}. మెరుగుపరచడానికి {remaining} నెలలు మిగిలి ఉన్నాయి.',
    ta: 'உங்கள் மதிப்பெண் குறைந்து வருகிறது: ஆண்டில் {soFar}, ஆனால் கடந்த சில மாதங்களில் {recent}. இதேபோல் தொடர்ந்தால் ஆண்டு {projected} அருகில் முடியும் — {band}. மேம்படுத்த {remaining} மாதங்கள் உள்ளன.',
  },
  'forecast.done': {
    en: 'The year is over. {scored} months were scored, average {soFar} — {band}.',
    ml: 'വർഷം കഴിഞ്ഞു. {scored} മാസം സ്കോർ ചെയ്തു, ശരാശരി {soFar} — {band}.',
    hi: 'साल पूरा हो गया। {scored} महीने स्कोर हुए, औसत {soFar} — {band}।',
    te: 'సంవత్సరం పూర్తయింది. {scored} నెలలు స్కోరు అయ్యాయి, సగటు {soFar} — {band}.',
    ta: 'ஆண்டு முடிந்தது. {scored} மாதங்கள் மதிப்பிடப்பட்டன, சராசரி {soFar} — {band}.',
  },
  'lever': {
    en: 'Work on {kra} first. It carries {weightage}% of your score and you are getting {pct}% of that. If it reaches {target}%, your total goes up by about {gain} marks — more than any other area.',
    ml: 'ആദ്യം {kra} യിൽ ശ്രദ്ധിക്കുക. നിങ്ങളുടെ സ്കോറിൽ അതിന് {weightage}% ഭാരമുണ്ട്, അതിൽ {pct}% നിങ്ങൾ നേടുന്നു. അത് {target}% എത്തിയാൽ ആകെ സ്കോർ ഏകദേശം {gain} മാർക്ക് കൂടും — മറ്റേതിനെക്കാളും കൂടുതൽ.',
    hi: 'पहले {kra} पर काम कीजिए। आपके स्कोर में इसका भार {weightage}% है, और उसमें से आप {pct}% ले रहे हैं। यह {target}% तक पहुँचे तो कुल स्कोर लगभग {gain} अंक बढ़ेगा — किसी और हिस्से से ज़्यादा।',
    te: 'ముందుగా {kra} పై పని చేయండి. మీ స్కోరులో దీని బరువు {weightage}%, అందులో మీరు {pct}% పొందుతున్నారు. అది {target}% చేరితే మొత్తం స్కోరు సుమారు {gain} మార్కులు పెరుగుతుంది — మిగతా వాటికంటే ఎక్కువ.',
    ta: 'முதலில் {kra} இல் கவனம் செலுத்துங்கள். உங்கள் மதிப்பெண்ணில் இதன் எடை {weightage}%, அதில் {pct}% பெறுகிறீர்கள். அது {target}% அடைந்தால் மொத்த மதிப்பெண் சுமார் {gain} அதிகரிக்கும் — வேறு எந்தப் பகுதியையும் விட அதிகம்.',
  },
  'lever.none': {
    en: 'Every area is at 90% or above. There is nothing that needs fixing.',
    ml: 'എല്ലാ ഭാഗവും 90% അല്ലെങ്കിൽ അതിനു മുകളിലാണ്. ശരിയാക്കാൻ ഒന്നുമില്ല.',
    hi: 'हर हिस्सा 90% या उससे ऊपर है। सुधारने को कुछ नहीं है।',
    te: 'ప్రతి భాగం 90% లేదా అంతకంటే ఎక్కువ ఉంది. సరిచేయడానికి ఏమీ లేదు.',
    ta: 'எல்லாப் பகுதியும் 90% அல்லது அதற்கு மேல் உள்ளது. சரிசெய்ய எதுவும் இல்லை.',
  },
  'core.weakest': {
    en: 'Your lowest core value is {name}, averaging {pct} out of 100.',
    ml: 'ഏറ്റവും കുറഞ്ഞ core value {name} ആണ്, ശരാശരി 100-ൽ {pct}.',
    hi: 'आपका सबसे कम core value {name} है, औसत 100 में से {pct}।',
    te: 'మీ అత్యల్ప core value {name}, సగటు 100కి {pct}.',
    ta: 'உங்கள் குறைந்த core value {name}, சராசரியாக 100 இல் {pct}.',
  },
  'core.declining': {
    en: '{name} is slipping — {from} earlier in the year, {to} lately.',
    ml: '{name} കുറയുന്നു — വർഷത്തിന്റെ തുടക്കത്തിൽ {from}, അടുത്തിടെ {to}.',
    hi: '{name} गिर रहा है — वर्ष की शुरुआत में {from}, हाल में {to}।',
    te: '{name} తగ్గుతోంది — సంవత్సర ఆరంభంలో {from}, ఇటీవల {to}.',
    ta: '{name} சரிந்து வருகிறது — ஆண்டின் தொடக்கத்தில் {from}, சமீபத்தில் {to}.',
  },
  'core.steady': {
    en: 'No core value is slipping. The lowest is {name} at {pct} out of 100.',
    ml: 'ഒരു core value-ഉം കുറയുന്നില്ല. ഏറ്റവും കുറവ് {name} (100-ൽ {pct}).',
    hi: 'कोई core value नहीं गिर रहा। सबसे कम {name} (100 में से {pct}) है।',
    te: 'ఏ core value తగ్గడం లేదు. అత్యల్పం {name} (100కి {pct}).',
    ta: 'எந்த core value ம் சரியவில்லை. குறைந்தது {name}, 100 இல் {pct}.',
  },
  'core.none': {
    en: 'No core value ratings yet this year.',
    ml: 'ഈ വർഷം ഇതുവരെ core value റേറ്റിംഗുകൾ ഇല്ല.',
    hi: 'इस वर्ष अभी तक कोई core value रेटिंग नहीं है।',
    te: 'ఈ సంవత్సరం ఇంకా core value రేటింగ్‌లు లేవు.',
    ta: 'இந்த ஆண்டு இன்னும் core value மதிப்பீடுகள் இல்லை.',
  },

  // ---- the KPI itself -------------------------------------------
  'kpi.active': {
    en: 'Your KPI is approved and in force for the year.',
    ml: 'നിങ്ങളുടെ KPI അംഗീകരിച്ചു, ഈ വർഷത്തേക്ക് പ്രാബല്യത്തിലാണ്.',
    hi: 'आपका KPI स्वीकृत है और इस वर्ष के लिए लागू है।',
    te: 'మీ KPI ఆమోదించబడింది, ఈ సంవత్సరానికి అమలులో ఉంది.',
    ta: 'உங்கள் KPI ஒப்புதல் பெற்று இந்த ஆண்டுக்கு அமலில் உள்ளது.',
  },
  'kpi.pending': {
    en: 'Your KPI is with your manager, waiting to be approved.',
    ml: 'നിങ്ങളുടെ KPI മാനേജറുടെ അടുത്താണ്, അംഗീകാരത്തിനായി കാത്തിരിക്കുന്നു.',
    hi: 'आपका KPI आपके मैनेजर के पास है, स्वीकृति की प्रतीक्षा में।',
    te: 'మీ KPI మీ మేనేజర్ వద్ద ఉంది, ఆమోదం కోసం వేచి ఉంది.',
    ta: 'உங்கள் KPI உங்கள் மேலாளரிடம் உள்ளது, ஒப்புதலுக்காகக் காத்திருக்கிறது.',
  },
  'kpi.rejected': {
    en: 'Your manager sent your KPI back. Open My KPI to see why, change it and send it again.',
    ml: 'നിങ്ങളുടെ മാനേജർ KPI തിരികെ അയച്ചു. കാരണം കാണാൻ My KPI തുറക്കുക, മാറ്റി വീണ്ടും അയക്കുക.',
    hi: 'आपके मैनेजर ने आपका KPI वापस भेजा है। कारण देखने के लिए My KPI खोलें, बदलें और फिर से भेजें।',
    te: 'మీ మేనేజర్ మీ KPIని వెనక్కి పంపారు. కారణం చూడటానికి My KPI తెరవండి, మార్చి మళ్లీ పంపండి.',
    ta: 'உங்கள் மேலாளர் உங்கள் KPI ஐத் திருப்பி அனுப்பியுள்ளார். ஏன் என்று பார்க்க My KPI ஐத் திறங்கள், மாற்றம் செய்து மீண்டும் அனுப்புங்கள்.',
  },
  'kpi.draft': {
    en: 'Your KPI is still a draft. Finish it and send it to your manager.',
    ml: 'നിങ്ങളുടെ KPI ഇപ്പോഴും draft ആണ്. പൂർത്തിയാക്കി മാനേജർക്ക് അയക്കുക.',
    hi: 'आपका KPI अभी भी draft है। इसे पूरा करके अपने मैनेजर को भेजें।',
    te: 'మీ KPI ఇంకా draft లోనే ఉంది. పూర్తి చేసి మీ మేనేజర్‌కు పంపండి.',
    ta: 'உங்கள் KPI இன்னும் வரைவாகவே உள்ளது. முடித்து உங்கள் மேலாளருக்கு அனுப்புங்கள்.',
  },
  'kpi.none': {
    en: 'You have not set up a KPI for this year yet.',
    ml: 'ഈ വർഷത്തേക്ക് നിങ്ങൾ ഇതുവരെ KPI സെറ്റ് ചെയ്തിട്ടില്ല.',
    hi: 'आपने इस वर्ष के लिए अभी तक KPI सेट नहीं किया है।',
    te: 'ఈ సంవత్సరానికి మీరు ఇంకా KPI సెట్ చేయలేదు.',
    ta: 'இந்த ஆண்டுக்கு நீங்கள் இன்னும் KPI அமைக்கவில்லை.',
  },

  // ---- a manager's team ------------------------------------------
  'team.size': {
    en: '{n} people report to you.',
    ml: '{n} പേർ നിങ്ങൾക്ക് കീഴിൽ റിപ്പോർട്ട് ചെയ്യുന്നു.',
    hi: '{n} लोग आपको रिपोर्ट करते हैं।',
    te: '{n} మంది మీకు రిపోర్ట్ చేస్తారు.',
    ta: '{n} பேர் உங்களிடம் அறிக்கை செய்கிறார்கள்.',
  },
  'team.average': {
    en: 'Your team averaged {avg} {scope}, across {n} people — {band}.',
    ml: 'നിങ്ങളുടെ ടീമിന്റെ ശരാശരി {scope} {avg} ആണ്, {n} പേരുടെ അടിസ്ഥാനത്തിൽ — {band}.',
    hi: 'आपकी टीम का औसत {scope} {avg} है, {n} लोगों पर — {band}।',
    te: 'మీ టీమ్ సగటు {scope} {avg}, {n} మంది ఆధారంగా — {band}.',
    ta: 'உங்கள் குழு {scope} சராசரியாக {avg}, {n} பேரில் — {band}.',
  },
  'team.lowest': {
    en: 'Lowest {scope}: {name} ({ecode}) at {score} — {band}.',
    ml: 'ഏറ്റവും കുറവ് {scope}: {name} ({ecode}) — {score}, {band}.',
    hi: 'सबसे कम {scope}: {name} ({ecode}) — {score}, {band}।',
    te: 'అత్యల్పం {scope}: {name} ({ecode}) — {score}, {band}.',
    ta: '{scope} குறைந்தது: {name} ({ecode}) {score} — {band}.',
  },
  'team.highest': {
    en: 'Highest {scope}: {name} ({ecode}) at {score} — {band}.',
    ml: 'ഏറ്റവും ഉയർന്നത് {scope}: {name} ({ecode}) — {score}, {band}.',
    hi: 'सबसे अधिक {scope}: {name} ({ecode}) — {score}, {band}।',
    te: 'అత్యధికం {scope}: {name} ({ecode}) — {score}, {band}.',
    ta: '{scope} அதிகபட்சம்: {name} ({ecode}) {score} — {band}.',
  },
  'team.notdone': {
    en: '{n} of {total} have not sent {month} in yet: {names}.',
    ml: '{total}-ൽ {n} പേർ {month} ഇതുവരെ അയച്ചിട്ടില്ല: {names}.',
    hi: '{total} में से {n} ने {month} अभी तक नहीं भेजा: {names}।',
    te: '{total}లో {n} మంది {month} ఇంకా పంపలేదు: {names}.',
    ta: '{total} இல் {n} பேர் இன்னும் {month} அனுப்பவில்லை: {names}.',
  },
  'team.alldone': {
    en: 'Everybody has sent {month} in.',
    ml: 'എല്ലാവരും {month} അയച്ചു കഴിഞ്ഞു.',
    hi: 'सभी ने {month} भेज दिया है।',
    te: 'అందరూ {month} పంపారు.',
    ta: 'அனைவரும் {month} அனுப்பிவிட்டார்கள்.',
  },
  'team.weak': {
    en: '{n} below Good {scope}: {names}.',
    ml: '{scope} Good-ന് താഴെ {n} പേർ: {names}.',
    hi: '{scope} Good से नीचे {n} लोग: {names}।',
    te: '{scope} Good కంటే తక్కువ {n} మంది: {names}.',
    ta: '{scope} Good க்குக் கீழே {n} பேர்: {names}.',
  },
  'team.allgood': {
    en: 'Nobody is below Good {scope}.',
    ml: '{scope} ആരും Good-ന് താഴെ അല്ല.',
    hi: '{scope} कोई भी Good से नीचे नहीं है।',
    te: '{scope} ఎవరూ Good కంటే తక్కువ లేరు.',
    ta: '{scope} யாரும் Good க்குக் கீழே இல்லை.',
  },
  'team.person': {
    en: '{name} ({ecode}) {scope}: {score} — {band}.',
    ml: '{name} ({ecode}) {scope}: {score} — {band}.',
    hi: '{name} ({ecode}) {scope}: {score} — {band}।',
    te: '{name} ({ecode}) {scope}: {score} — {band}.',
    ta: '{name} ({ecode}) {scope}: {score} — {band}.',
  },
  'team.person.none': {
    en: '{name} ({ecode}) has no scored month {scope}.',
    ml: '{name} ({ecode}) — {scope} സ്കോർ ചെയ്ത മാസമില്ല.',
    hi: '{name} ({ecode}) का {scope} कोई स्कोर किया महीना नहीं है।',
    te: '{name} ({ecode}) కు {scope} స్కోర్ చేసిన నెల లేదు.',
    ta: '{name} ({ecode}) க்கு {scope} மதிப்பெண் பெற்ற மாதம் இல்லை.',
  },
  'team.overview': {
    en: '{n} people, averaging {avg} {scope}. Highest {best}, lowest {worst}.',
    ml: '{n} പേർ, ശരാശരി {avg} {scope}. ഏറ്റവും ഉയർന്നത് {best}, കുറവ് {worst}.',
    hi: '{n} लोग, औसत {avg} {scope}। सबसे अधिक {best}, सबसे कम {worst}।',
    te: '{n} మంది, సగటు {avg} {scope}. అత్యధికం {best}, అత్యల్పం {worst}.',
    ta: '{n} பேர், {scope} சராசரி {avg}. அதிகபட்சம் {best}, குறைந்தது {worst}.',
  },
  'team.nodata': {
    en: 'Nothing has been scored for your team {scope}.',
    ml: 'നിങ്ങളുടെ ടീമിന് {scope} ഒന്നും സ്കോർ ചെയ്തിട്ടില്ല.',
    hi: 'आपकी टीम के लिए {scope} कुछ भी स्कोर नहीं हुआ है।',
    te: 'మీ టీమ్‌కు {scope} ఏమీ స్కోర్ కాలేదు.',
    ta: '{scope} உங்கள் குழுவுக்கு எதற்கும் மதிப்பெண் அளிக்கப்படவில்லை.',
  },
  'scope.year': { en: 'this year', ml: 'ഈ വർഷം', hi: 'इस वर्ष', te: 'ఈ సంవత్సరం', ta: 'இந்த ஆண்டு' },

  // ---- a manager's queue -----------------------------------------
  'team.clear': {
    en: 'Nothing is waiting on you right now.',
    ml: 'ഇപ്പോൾ നിങ്ങളുടെ അടുത്ത് ഒന്നും കാത്തിരിക്കുന്നില്ല.',
    hi: 'अभी आपके पास कुछ भी लंबित नहीं है।',
    te: 'ప్రస్తుతం మీ వద్ద ఏమీ పెండింగ్‌లో లేదు.',
    ta: 'இப்போது உங்களிடம் எதுவும் காத்திருக்கவில்லை.',
  },
  'team.waiting': {
    en: 'Waiting on you: {parts}. It is all in Approvals.',
    ml: 'നിങ്ങളുടെ അടുത്ത് കാത്തിരിക്കുന്നത്: {parts}. എല്ലാം Approvals-ൽ ഉണ്ട്.',
    hi: 'आपके पास लंबित: {parts}। सब Approvals में है।',
    te: 'మీ వద్ద పెండింగ్: {parts}. అన్నీ Approvals లో ఉన్నాయి.',
    ta: 'உங்களிடம் காத்திருப்பவை: {parts}. அனைத்தும் Approvals-இல் உள்ளன.',
  },
  'team.approvals': {
    en: '{n} KPI(s) to approve',
    ml: '{n} KPI അംഗീകരിക്കാൻ',
    hi: '{n} KPI स्वीकृत करने हैं',
    te: '{n} KPI ఆమోదించాలి',
    ta: 'ஒப்புதல் அளிக்க {n} KPI',
  },
  'team.scoring': {
    en: '{n} month(s) to score',
    ml: '{n} മാസം സ്കോർ ചെയ്യാൻ',
    hi: '{n} महीने स्कोर करने हैं',
    te: '{n} నెలలు స్కోర్ చేయాలి',
    ta: 'மதிப்பெண் அளிக்க {n} மாதம்',
  },
}
