// Kuwait's residence areas by governorate, as the Public Authority for Civil Information (PACI) registers them.
//
// Source: PACI's "Statistical Designer" (kuwaitstat.paci.gov.kw), the datasets "السكان وقوة العمل" and "Population and
// Labor Force": the field "منطقة السكن حسب المحافظة" (the Arabic names and the grouping) and the table "Population by
// Nationality Group, Residence Districts and Gender" (PACI's English names and the figures). Data as of 30 June 2026,
// total population 5,310,948; read on 2026-12-21. PACI issues the civil ID, so this is the grouping an address carries.
//
//   node projects/yascuts-pole/data/build-areas.mjs      writes kuwait-areas.json and kuwait-areas.md beside this file
//
// Every row below is "Arabic name | PACI's English name | Kuwaitis | all residents | the spelling the site uses".
// The rows are in PACI's own order. Before anything is written the figures are added up and compared with PACI's own
// total for each governorate, so a mistyped number stops the build.

import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));

const GOVERNORATES = [
  { id: 'capital', ar: 'العاصمة', en: 'Capital', paci: 'Capital Governorate', kuwaiti: 287465, population: 618017, rows: `
دسمان|Dasman|499|1930|Dasman
الشرق|Al Sharq|235|30437|Sharq
المرقاب|Mirqab|0|4817|Mirqab
حدائق السور|Soor Gardens|0|5|Al-Soor Gardens
القبلة|Qibla|73|10485|Qibla
الواجهة البحرية العاصمة|Coastal strip Capital|0|0|Capital Waterfront
بنيد القار|Bneid Al - Gar|713|33263|Bneid Al-Gar
الدسمة|Dasma|10161|18564|Dasma
المنصورية|Mansoriya|4718|8634|Mansouriya
ضاحية عبدالله السالم|Abdalla-Alsalim|10812|21802|Abdullah Al-Salem
الشامية|Shamiya|9545|18246|Shamiya
الدعية|Diya|9357|19585|Daiya
القادسية|Qadisiya|13321|24252|Qadsiya
النزهة|Nuzha|7632|14468|Nuzha
الفيحاء|Faiha|12572|22718|Faiha
كيفان|Kifan|15540|28416|Kaifan
الروضة|Rawda|22782|39783|Rawda
العديلية|Idailiya|12202|22077|Adailiya
الخالدية|Khaldiya|10959|19480|Khaldiya
السرة|Surra|21197|38847|Surra
قرطبة|Qurtuba|20879|36668|Qortuba
اليرموك|Al.yamouk|13943|25887|Yarmouk
الشويخ|Shuwaikh|2070|5282|Shuwaikh
الشويخ الصناعية|Shuaikh - Ind|62|1931|Shuwaikh Industrial
غرناطة|Garnada|5946|10851|Granada
معسكرات المباركية|Mubarakiya Comp|0|2713|Mubarakiya Camps
الشويخ الصحية|Al Shuwaikh Sanitary|102|602|Shuwaikh Health
الصليبيخات|Sulaibekhat|15606|34041|Sulaibikhat
الدوحة السكنية|Doha Residential|14165|30333|Doha
ميناء الدوحة|Doha port|0|414|Doha Port
جزيرة فيلكا|Failka Isl|0|0|Failaka Island
جزيرة مسكان|Miskan Isl|0|0|Miskan Island
جزيرة عوهه|Oha Isl|0|0|Auhah Island
جزيرة كبر|Kubar Isl|0|0|Kubbar Island
جزيرة قاروه|Qarowa Isl|0|0|Qaruh Island
جزيرة أم المرادم|Aum - Almaradim Isl|0|0|Umm Al-Maradim Island
جزيرة أم النمل|Aum - Alnamil Isl|0|0|Umm Al-Namil Island
شاليهات الدوحة|Doha Resort|0|8|Doha Chalets
المنطقة الحرة|Free Zone|0|2|Free Zone
شمال غرب الصليبيخات|North West Sulaibekhat|10176|17695|North West Sulaibikhat
مدينة جابر الأحمد|Jaber Al Ahmad City|42198|73781|Jaber Al-Ahmad City
الشويخ التعليمية|Shuwaikh Education|0|0|Shuwaikh Educational
جزيرة صناعية شمالية|Northern Artificial Island|0|0|Northern Artificial Island
جزيرة صناعية جنوبية|Southern Artificial Island|0|0|Southern Artificial Island` },

  { id: 'hawalli', ar: 'حولي', en: 'Hawalli', paci: 'Hawalii Governorate', kuwaiti: 240609, population: 1096225, rows: `
حولي|Hawalli|1614|257817|Hawalli
السالمية|Salmiya|6320|358825|Salmiya
الشعب|Shaab|5834|17548|Shaab
الرميثية|Rumaythiya|31233|56842|Rumaithiya
سلوى|Salwa|25930|80013|Salwa
البدع|Bedi|152|733|Bidaa
مشرف|Mushaif|28611|48811|Mishref
مبارك العبدالله|Mubarak Al-Abdel-Allah|9772|15991|Mubarak Al-Abdullah
بيان|Bayan|29299|50808|Bayan
المباركية|Mubarakiya|0|0|Mubarakiya
الجابرية|Jabriya|21423|76636|Jabriya
منطقة وزارات|Wizarat area|0|570|Ministries Area
الشهداء|Al-Shohadaa|12545|20065|Shuhada
الزهراء|Al-Zahraa|25361|41096|Zahra
حطين|Hetteen|17221|27569|Hitteen
الصديق|Al-Siddeek|4619|8228|Siddiq
السلام|Al-Salam|20609|34119|Salam
أنجفة|Anjafa|66|419|Anjafa
الواجهة البحرية حولي|Coastal strip Hawalli|0|6|Hawalli Waterfront
الضاحية الدبلوماسية|Diplomatic District|0|129|Diplomatic Area` },

  { id: 'farwaniya', ar: 'الفروانية', en: 'Farwaniya', paci: 'Farwaniya Governorate', kuwaiti: 268244, population: 1312612, rows: `
الفروانية|Farwaniya|3430|310630|Farwaniya
منتزه السرة|Surra Park|0|0|Surra Park
خيطان|Kheitan|11642|202857|Khaitan
الري|AlRaay|0|519|Al-Rai
العمرية|Omarya|10057|20276|Omariya
الرابية|Rabiya|11312|23119|Rabiya
الرحاب|Rihab|13556|22741|Rehab
جليب الشيوخ|Jleeb Al - Shuyoukh|4098|285471|Jleeb Al-Shuyoukh
الرقعي|Reggae|194|42903|Riggae
الأندلس|Andalus|21338|50901|Andalous
العارضية|Ardiya|35340|65353|Ardiya
صباح الناصر|Sabah Alnasir|28957|52133|Sabah Al-Nasser
العارضية استعمال الحكومة|Ardiya Gov Uses|0|261|Ardiya Government Use
اشبيلية|Ishbiliya|20376|40812|Ishbiliya
العارضية مخازن|Ardiya Stores|0|34|Ardiya Storage
الفردوس|Fordus|37007|72391|Firdous
الضجيج|Al Dajeej|0|13|Dajeej
المطار|Air Port|0|1956|Airport
عبدالله المبارك|Abdulla Al Mubarak|40419|70478|Abdullah Al-Mubarak
العارضية الحرفية|Ardiya craft|0|20|Ardiya Crafts
غرب عبدالله المبارك|Abdel-Allah Al-Mubarak-West|25936|41877|West Abdullah Al-Mubarak
صباح السالم الجامعية|Subah Al Salim University|0|298|Sabah Al-Salem University City
جنوب عبدالله المبارك|South Abdullah Al-Mubarak|4582|7569|South Abdullah Al-Mubarak
منطقة معارض ج خيطان|Exhibition District S. Kheitan|0|0|South Khaitan Exhibition Area
الشدادية|Al Shaddadeyah|0|0|Shadadiya
صيهد العوازم|Syhad Al-Awazim|0|0|Saihad Al-Awazem` },

  { id: 'mubarak-al-kabeer', ar: 'مبارك الكبير', en: 'Mubarak Al-Kabeer', paci: 'Mubarak Al-Kabeer Governorate', kuwaiti: 196808, population: 360658, rows: `
مبارك الكبير|Mubarak Kabeer|36350|58875|Mubarak Al-Kabeer
القرين|Qurain|25005|40902|Qurain
العدان|Al - Adan|29930|48974|Adan
القصور|Qosoor|28982|47269|Qusour
المسيلة|Misila|357|1473|Messila
المسايل|Masayel|5578|9573|Masayel
صباح السالم|Subah Al Salem|51888|109021|Sabah Al-Salem
الفنيطيس|Fanatees|5624|10237|Funaitees
صبحان الصناعية|Sabhan Ind|0|8017|Sabhan Industrial
أبو فطيرة|Abu - Fatira|12548|21858|Abu Fatira
المنطقة الوسطى|Mid - Reg|0|3175|Wista
غرب أبو فطيرة|West Abu Fateera Ind|0|19|West Abu Fatira Crafts
أبو الحصانية|Abu- Alhasniya|546|1265|Abu Al-Hasaniya` },

  { id: 'ahmadi', ar: 'الأحمدي', en: 'Ahmadi', paci: 'Amadi Governorate', kuwaiti: 341822, population: 1234877, rows: `
مدينة الأحمدي|Ahmadi city|9390|23629|Ahmadi
الفحيحيل|Fahaheel|16354|110180|Fahaheel
الصباحية|Sabahiya|42782|81634|Sabahiya
جنوب الصباحية|South - Sabahiya|0|1|South Sabahiya
الرقة|Rikka|28077|50695|Riqqa
هدية|Hadiya|16570|29155|Hadiya
الفنطاس|Fintas|7496|55860|Fintas
جابر العلي|Jaber Al-Ali|37616|62100|Jaber Al-Ali
العقيلة|Auqqila|9391|17781|Egaila
المهبولة|Mahbula|1855|257243|Mahboula
الأدعمي|Al- Adami|0|0|Adami
أبو حليفة|Abu-Halifa|4053|60675|Abu Halifa
المنقف|Munkaf|16257|146842|Mangaf
الظهر|Thaher|24576|43612|Dhaher
الشعيبة|Shuaiba|0|342|Shuaiba
الشعيبة الصناعية غ|Shuaiba-ind W|0|24460|West Shuaiba Industrial
ميناء عبدالله صناعية|Mina Abdullah Indust|0|1489|Mina Abdullah Industrial
شاليهات ميناء عبدالله|Abdulla Port-Resort|0|458|Mina Abdullah Chalets
شاليهات النويصيب|Nwaiseeb resort|0|5|Nuwaiseeb Chalets
شاليهات الخيران|Al-Kayron resorts|0|1713|Khairan Chalets
شاليهات الزور|Zoor Resort|0|23|Zour Chalets
شاليهات الجليعة|Jlaiaa Resort|0|395|Julaia Chalets
شاليهات بنيدر|Bedier Resort|0|48|Bnaider Chalets
شاليهات الضباعية|Dubaeeiya Resort|0|9|Dubaiya Chalets
الزور|Zoor|1|1158|Zour
النويصيب|Nwaiseeb|0|0|Nuwaiseeb
الصبيحية|Sbaihiya|0|0|Subaihiya
الوفرة|Wafra|1|428|Wafra
الوفرة السكنية|Al Wafra Residential|7117|15152|Wafra Residential
مزارع الوفرة|Wafra -Agriculture|0|20494|Wafra Farms
واره|Wara|0|0|Wara
المقوع|Muqwaa|0|2|Magwa
بر محافظة الأحمدي|Ahmadi- Desert|0|6123|Ahmadi Desert
الجواخير الجنوبية|Gawakheer-South|0|63|Southern Stables
فهد الأحمد الجابر|Fahd Al - Ahmad|20013|32730|Fahad Al-Ahmad
علي صباح السالم|Ali Sabah Alsalem|36677|67151|Ali Sabah Al-Salem
رجم خشمان|Rajm Khashman|0|298|Rajm Khashman
صباح الأحمد البحرية|Sabah Al-Ahmad Al-Marine|343|1856|Sabah Al-Ahmad Sea City
صباح الأحمد 1|Sabah Al-Ahmad 1|13603|23778|Sabah Al-Ahmad 1
صباح الأحمد 2|Sabah Al-Ahmad 2|12240|20896|Sabah Al-Ahmad 2
صباح الأحمد 3|Sabah Al-Ahmad 3|9971|17582|Sabah Al-Ahmad 3
صباح الأحمد 4|Sabah Al-Ahmad 4|14018|24267|Sabah Al-Ahmad 4
صباح الأحمد 5|Sabah Al-Ahmad 5|12378|20842|Sabah Al-Ahmad 5
كبد الزراعية|Kabad Agricultural|0|992|Kabd Farms
الخيران السكنية|Al-Kayron residential|1043|2021|Khairan Residential
صباح الأحمد الخدمية|Sabah Al-Ahmad Service|0|6|Sabah Al-Ahmad Services
صباح الأحمد الأستثمارية|Sabah Al-Ahmad Investment|0|2|Sabah Al-Ahmad Investment
جنوب صباح الأحمد|Sabah Al-Ahmad South|0|0|South Sabah Al-Ahmad
مصفاة ميناء عبدالله|Refinery Abdullah Port|0|0|Mina Abdullah Refinery
مصفاة ميناء الأحمدي|Refinery Ahmadi Port|0|0|Mina Al-Ahmadi Refinery
صباح الأحمد 6|Sabah Al-Ahmad 6|0|0|Sabah Al-Ahmad 6
الشدادية الصناعية|Alshdadiya - Indust|0|5982|Shadadiya Industrial
جنوب صباح الأحمد 1|Sabah Al-Ahmad South 1|0|0|South Sabah Al-Ahmad 1
جنوب صباح الأحمد 2|Sabah Al-Ahmad South 2|0|0|South Sabah Al-Ahmad 2
جنوب صباح الأحمد 3|Sabah Al-Ahmad South 3|0|0|South Sabah Al-Ahmad 3
جنوب صباح الأحمد 4|Sabah Al-Ahmad South 4|0|1050|South Sabah Al-Ahmad 4
جنوب صباح الأحمد 5|Sabah Al-Ahmad South 5|0|0|South Sabah Al-Ahmad 5
جنوب صباح الأحمد 6|Sabah Al-Ahmad South 6|0|0|South Sabah Al-Ahmad 6
جنوب صباح الأحمد 7|Sabah Al-Ahmad South 7|0|0|South Sabah Al-Ahmad 7
جنوب صباح الأحمد 8|Sabah Al-Ahmad South 8|0|0|South Sabah Al-Ahmad 8
جنوب صباح الأحمد 9|Sabah Al-Ahmad South 9|0|0|South Sabah Al-Ahmad 9
جنوب صباح الأحمد 10|Sabah Al-Ahmad South 10|0|0|South Sabah Al-Ahmad 10
جنوب صباح الأحمد 11|Sabah Al-Ahmad South 11|0|1682|South Sabah Al-Ahmad 11
شرق صباح الأحمد|Sabah Al-Ahmad East|0|1973|East Sabah Al-Ahmad
أم حجول|Um Hjol|0|0|Umm Hujul
ضليع الزنيف|Dulay al-Zneef|0|0|Dhulai Al-Zunaif` },

  { id: 'jahra', ar: 'الجهراء', en: 'Jahra', paci: 'Jahraa Governorate', kuwaiti: 232625, population: 683193, rows: `
الجهراء|Jahra|8133|73827|Jahra
القصر|Al-Kasser|22878|59808|Qasr
النعيم|Al -Naim|12228|23459|Naeem
النسيم|Al -Naseem|21016|39532|Naseem
تيماء|Taimaa|3850|68112|Taima
الواحة|Waha|18585|43203|Waha
العيون|Al -Auyon|24648|51759|Oyoun
منطقة السكراب|Sekrab -Reg|0|0|Scrap Yard Area
الجهراء الصناعية الحرفية 1|Jahraa Indust 1|0|287|Jahra Industrial 1
الصليبية السكنية|Sulaibiya Residential|3086|55753|Sulaibiya
الصليبية الصناعية 1|Sulaibiya - Ind 1|0|2487|Sulaibiya Industrial 1
الصليبية الصناعية 2|Sulaibiya - Ind 2|2|608|Sulaibiya Industrial 2
الصليبية الصناعية 3|Sulaibiya - Ind 3|0|4152|Sulaibiya Industrial 3
الصليبية الزراعية|Sulaibiya - Agriculture|0|3820|Sulaibiya Farms
العبدلي|Abdelli|0|18754|Abdali
أمغرة الصناعية|Amgara - Ind|0|11813|Amghara Industrial
المطلاع|Mitlaa|0|139|Mutlaa
كاظمة|Kathma|0|969|Kazma
الروضتين|Al - Rawadatain|0|1185|Rawdatain
أم العيش|Aum - Al -Ash|0|366|Umm Al-Aish
السالمي|Al - Salmi|0|1131|Salmi
كبد|Kabad|0|723|Kabd
الشقايا|Shegaya|0|342|Shagaya
الصبية|Al - Sebiya|0|181|Subiya
معسكرات الجهراء|Jahra - Camp|0|245|Jahra Camps
الأطراف|Al - Atraaf|0|0|Atraf
جزيرة وربة|Warba Isl|0|0|Warbah Island
جزيرة بوبيان|Bubyan Isl|0|0|Bubiyan Island
بر محافظة الجهراء|Jahara - Desert|0|709|Jahra Desert
سعد العبدالله|Saad Al Abdullah|68180|132343|Saad Al-Abdullah
القيروان|Qayrawan|16602|30008|Qairawan
جواخير الجهراء|Jahraa - Gawakheer|0|16|Jahra Stables
شاليهات كاظمة|Kazma Resort|0|0|Kazma Chalets
شاليهات الصبية|AlSubbiya Resort|0|0|Subiya Chalets
البحيث|Al - Behaith|0|0|Bahaith
شمال غرب الجهراء|Northwest Al_Jahra|0|62|North West Jahra
النعايم الصناعية|Al Neayem Indust|0|103|Naayem Industrial
مقبرة الصليبيخات|Sulaibekhat Cemetery|0|1|Sulaibikhat Cemetery
جنوب أمغرة|Amgara-South|0|1091|South Amghara
النهضة|Al - Nahda|6128|10689|Nahda
المطلاع السكنية 1|Al Mutlaa Residence 1|370|537|Mutlaa Residential 1
المطلاع السكنية 2|Al Mutlaa Residence 2|351|521|Mutlaa Residential 2
المطلاع السكنية 3|Al Mutlaa Residence 3|410|584|Mutlaa Residential 3
المطلاع السكنية 4|Al Mutlaa Residence 4|849|1344|Mutlaa Residential 4
المطلاع السكنية 5|Al Mutlaa Residence 5|1169|1706|Mutlaa Residential 5
المطلاع السكنية 6|Al Mutlaa Residence 6|2131|3354|Mutlaa Residential 6
المطلاع السكنية 7|Al Mutlaa Residence 7|2897|4623|Mutlaa Residential 7
المطلاع السكنية 8|Al Mutlaa Residence 8|3813|6102|Mutlaa Residential 8
المطلاع السكنية 9|Al Mutlaa Residence 9|4744|7610|Mutlaa Residential 9
المطلاع السكنية 10|Al Mutlaa Residence 10|3792|6254|Mutlaa Residential 10
المطلاع السكنية 11|Al Mutlaa Residence 11|5207|8283|Mutlaa Residential 11
المطلاع السكنية 12|Al Mutlaa Residence 12|1556|2407|Mutlaa Residential 12
منطقة منخفضة التكاليف|Low Cost Area|0|1294|Low-Cost Housing Area
جنوب سعدالعبدالله 1|Saad Al Abdullah-South 1|0|237|South Saad Al-Abdullah 1
جنوب سعدالعبدالله 2|Saad Al Abdullah-South 2|0|0|South Saad Al-Abdullah 2
جنوب سعدالعبدالله 3|Saad Al Abdullah-South 3|0|0|South Saad Al-Abdullah 3
جنوب سعدالعبدالله 4|Saad Al Abdullah-South 4|0|0|South Saad Al-Abdullah 4
جنوب سعدالعبدالله 5|Saad Al Abdullah-South 5|0|0|South Saad Al-Abdullah 5
جنوب سعدالعبدالله 6|Saad Al Abdullah-South 6|0|660|South Saad Al-Abdullah 6` },
];

// PACI's own figures for the whole country, and for residents whose area is "غير مبين" (not stated).
const COUNTRY = { kuwaiti: 1567730, population: 5310948 };
const NOT_STATED = { kuwaiti: 157, population: 5366 };
const COUNTS = { capital: 44, hawalli: 20, farwaniya: 26, 'mubarak-al-kabeer': 13, ahmadi: 66, jahra: 59 };

// What sort of place a name is, read from the Arabic name itself. "area" is everything that is not plainly one of the
// others: it does not promise that people live there (the figures say that).
const KINDS = [
  ['island', /^جزيرة/],
  ['chalets', /^شاليهات/],
  ['industrial', /صناعية|الحرفية|مخازن|مصفاة|السكراب/],
  ['farms', /الزراعية|مزارع|جواخير/],
  ['desert', /^بر محافظة/],
  ['facility', /^ميناء|^المطار$|معسكرات|مقبرة|منتزه|المنطقة الحرة|الواجهة البحرية|حدائق السور|الصحية|التعليمية|وزارات|الدبلوماسية|الجامعية|استعمال الحكومة|معارض/],
];
const KIND_OF = { 'غرب أبو فطيرة': 'industrial', 'جنوب أمغرة': 'industrial', 'الشعيبة': 'industrial' };

// The new cities are registered sector by sector; the site shows each as one place.
const GROUPS = [
  [/^صباح الأحمد \d+$/, { ar: 'مدينة صباح الأحمد', en: 'Sabah Al-Ahmad City' }],
  [/^جنوب صباح الأحمد( \d+)?$/, { ar: 'جنوب صباح الأحمد', en: 'South Sabah Al-Ahmad' }],
  [/^المطلاع السكنية \d+$/, { ar: 'مدينة المطلاع', en: 'Mutlaa City' }],
  [/^جنوب سعدالعبدالله \d+$/, { ar: 'جنوب سعد العبدالله', en: 'South Saad Al-Abdullah' }],
];

// Where lists in wide use disagree with PACI's grouping. Checked on 2026-12-21. The second official source is the
// Interior Ministry's reply to the Justice Ministry on which governorate six newer areas belong to, as Al-Rai printed it
// on 28 July 2022 (alraimedia.com/article/1600232): القيروان and النهضة Jahra, جابر الأحمد and شمال غرب الصليبيخات the
// Capital, جنوب عبدالله المبارك Farwaniya, and غرب عبدالله المبارك Ahmadi (the one place it differs from PACI).
const NOTES = {
  'القيروان': 'Jahra in PACI (2026) and in the Interior Ministry\'s 2022 reply. Wikipedia shows it under the Capital, and residents have asked for years to be moved there; no such move shows in the register.',
  'النهضة': 'Jahra in PACI (2026) and in the Interior Ministry\'s 2022 reply. Wikipedia shows it under the Capital (it was East Sulaibikhat), and a move has been asked for; none shows in the register.',
  'غرب عبدالله المبارك': 'Farwaniya in PACI (2026). The Interior Ministry\'s 2022 reply, as Al-Rai printed it, gives Ahmadi.',
};

const kindOf = (ar) => KIND_OF[ar] || (KINDS.find(([, re]) => re.test(ar)) || ['area'])[0];
const fail = (msg) => { console.error('STOP: ' + msg); process.exit(1); };

const out = [];
let sumK = 0, sumP = 0, n = 0;
for (const g of GOVERNORATES) {
  const areas = g.rows.trim().split('\n').map((line, i) => {
    const f = line.split('|');
    if (f.length !== 5) fail(`${g.id} row ${i + 1} has ${f.length} fields: ${line}`);
    const [ar, paci, k, p, en] = f.map((s) => s.trim());
    if (!/^\d+$/.test(k) || !/^\d+$/.test(p)) fail(`${g.id} row ${i + 1}: a figure is not a number: ${line}`);
    if (+k > +p) fail(`${g.id} row ${i + 1}: more Kuwaitis than residents: ${line}`);
    const a = { ar, en, paci, population: +p, kuwaiti: +k, kind: kindOf(ar) };
    const grp = GROUPS.find(([re]) => re.test(ar));
    if (grp) a.group = grp[1];
    if (NOTES[ar]) a.note = NOTES[ar];
    return a;
  });
  if (areas.length !== COUNTS[g.id]) fail(`${g.id}: ${areas.length} areas, PACI lists ${COUNTS[g.id]}`);
  const k = areas.reduce((s, a) => s + a.kuwaiti, 0), p = areas.reduce((s, a) => s + a.population, 0);
  if (k !== g.kuwaiti) fail(`${g.id}: Kuwaitis add up to ${k}, PACI's total is ${g.kuwaiti}`);
  if (p !== g.population) fail(`${g.id}: residents add up to ${p}, PACI's total is ${g.population}`);
  for (const key of ['ar', 'en']) {
    const seen = new Set();
    for (const a of areas) { if (seen.has(a[key])) fail(`${g.id}: "${a[key]}" appears twice`); seen.add(a[key]); }
  }
  sumK += k; sumP += p; n += areas.length;
  out.push({ id: g.id, ar: g.ar, en: g.en, population: p, kuwaiti: k, areas });
  console.log(`ok  ${g.en.padEnd(18)} ${String(areas.length).padStart(3)} areas  ${p.toLocaleString('en').padStart(9)} residents`);
}
if (sumK + NOT_STATED.kuwaiti !== COUNTRY.kuwaiti) fail(`Kuwaitis: ${sumK} + ${NOT_STATED.kuwaiti} is not ${COUNTRY.kuwaiti}`);
if (sumP + NOT_STATED.population !== COUNTRY.population) fail(`residents: ${sumP} + ${NOT_STATED.population} is not ${COUNTRY.population}`);
const everyAr = out.flatMap((g) => g.areas.map((a) => a.ar));
if (new Set(everyAr).size !== everyAr.length) fail('an Arabic name appears under two governorates');
console.log(`ok  ${n} areas in all; with "not stated" they add up to PACI's ${COUNTRY.population.toLocaleString('en')}`);

const doc = {
  source: {
    authority: 'Public Authority for Civil Information (PACI), الهيئة العامة للمعلومات المدنية',
    where: 'https://kuwaitstat.paci.gov.kw/webapi/ (Statistical Designer), datasets "السكان وقوة العمل" and "Population and Labor Force"',
    field: 'منطقة السكن حسب المحافظة',
    dataAsOf: '2026-06-30',
    read: '2026-12-21',
  },
  about: 'Every residence area PACI registers, under the governorate PACI groups it with, in PACI\'s order. "en" is the spelling the site uses, "paci" is PACI\'s own English label. "population" is all residents and "kuwaiti" the Kuwaitis among them. "kind" is read from the name: area, industrial, farms, chalets, island, desert or facility.',
  country: { ...COUNTRY, notStated: NOT_STATED },
  governorates: out,
};
writeFileSync(join(HERE, 'kuwait-areas.json'), JSON.stringify(doc, null, 2) + '\n');

// The same thing to read: one table a governorate, the most lived-in first.
const num = (v) => v.toLocaleString('en');
const md = [
  '# Kuwait: areas by governorate',
  '',
  'From the Public Authority for Civil Information (PACI), the body that issues the civil ID: the field "منطقة السكن حسب المحافظة" of its Statistical Designer (kuwaitstat.paci.gov.kw), data as of 30 June 2026, read on 21 December 2026. Written by `build-areas.mjs`; change that file, not this one.',
  '',
  `${n} areas in six governorates, ${num(COUNTRY.population)} residents (${num(NOT_STATED.population)} of them with no area stated).`,
  '',
  'Three areas are grouped differently in other lists:',
  '',
  ...Object.entries(NOTES).map(([ar, note]) => `- **${ar}**: ${note}`),
  '',
  'السرة, قرطبة and اليرموك are under the Capital here, not Hawalli. The five South Surra areas (الزهراء, الصديق, حطين, السلام, الشهداء) are under Hawalli.',
  '',
];
for (const g of out) {
  md.push(`## ${g.ar} · ${g.en}`, '', `${g.areas.length} areas, ${num(g.population)} residents, ${num(g.kuwaiti)} Kuwaitis.`, '',
    '| Area | English | Residents | Kuwaitis | Kind |', '|---|---|---:|---:|---|');
  for (const a of [...g.areas].sort((x, y) => y.population - x.population)) {
    md.push(`| ${a.ar} | ${a.en} | ${num(a.population)} | ${num(a.kuwaiti)} | ${a.kind}${a.note ? ' (see the note at the top)' : ''} |`);
  }
  md.push('');
}
writeFileSync(join(HERE, 'kuwait-areas.md'), md.join('\n'));
console.log('wrote kuwait-areas.json and kuwait-areas.md');
