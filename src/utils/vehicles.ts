export type VehicleSize = 'small' | 'medium' | 'heavy';

export interface VehicleItem {
  id: string;
  titleFa: string;
  titleEn: string;
  filename: string;
  src: string;
  vehicleSize: VehicleSize;
  sizeLabel: string;
  roleLabel: string;
  modelingMethod: string;
  summary: string;
  rearFocus: string;
  baseParts: string[];
  accentHex: string;
  estimatedTris: string;
}

export type VehicleFilter = 'all' | VehicleSize;

export const VEHICLES: VehicleItem[] = [
  // --- SMALL / MICRO (5) ---
  {
    id: 'compact-hatch',
    titleFa: 'هاچ‌بک شهری کوچولو',
    titleEn: 'Drift Compact Hatch',
    filename: 'drift-compact-hatch.jpg',
    src: '/src/assets/images/drift_compact_hatch_1798183365402.jpg',
    vehicleSize: 'small',
    sizeLabel: 'کوچک',
    roleLabel: 'چابک و خوش‌دریفت',
    modelingMethod: 'وایدبادی نرم‌تر',
    summary:
      'هاچ‌بک کوتاه آبی‌آسمونی با سقف سفید، فاصله محور کم، باله‌ی سقفی کوچک و گلگیرهای پهن برای پیچ‌های تند. بدنه‌ی نرم‌تر، قوس گلگیر گردتر و چرخ‌های گرد با رینگ پنج‌پره.',
    rearFocus: 'عرض زیاد نسبت به طول کم و اسپویلر سقفی باعث میشه تو تغییر مسیرهای سریع خیلی تیز دیده بشه.',
    baseParts: [
      'مکعب کوتاه و پهن بدون صندوق عقب',
      'باله‌ی سقفی ساده متصل به بالای شیشه عقب',
      'شیشه‌های آبی مات بدون جزئیات داخل کابین',
      'گلگیرهای بیرون‌زده و چرخ‌های درشت دریفت',
    ],
    accentHex: '#56b4e9',
    estimatedTris: '5,200–6,400',
  },
  {
    id: 'micro-kei',
    titleFa: 'کوچولوی ژاپنی (Kei)',
    titleEn: 'Drift Micro Kei',
    filename: 'drift-micro-kei.jpg',
    src: '/src/assets/images/drift_micro_kei_1798183367293.jpg',
    vehicleSize: 'small',
    sizeLabel: 'کوچک',
    roleLabel: 'فوق‌فرز و بامزه',
    modelingMethod: 'وایدبادی Low-Poly',
    summary:
      'کوچک‌ترین ماشین گاراژ با رنگ سبز لیمویی و سقف کرم، دماغه‌ی فوق‌کوتاه و چرخ‌های آجدار دریفتی بزرگ.',
    rearFocus: 'کوچک بودنش کنار اتوبوس و ون بستنی کنتراست سایزی فوق‌العاده‌ای توی مسابقه می‌سازه.',
    baseParts: [
      'فرم مکعب جمع‌وجور با کاپوت خیلی کوتاه',
      'چهار لاستیک آجدار درشت‌تر از نسبت واقعی',
      'اسپویلر لبه‌ای ریز روی عقب سقف',
      'متریال دو رنگ سبز/کرم با چراغ‌های گرد',
    ],
    accentHex: '#9fd15b',
    estimatedTris: '3,600–4,100',
  },
  {
    id: 'beach-buggy',
    titleFa: 'باگی ساحلی',
    titleEn: 'Drift Beach Buggy',
    filename: 'drift-beach-buggy.jpg',
    src: '/src/assets/images/drift_beach_buggy_1798183371833.jpg',
    vehicleSize: 'small',
    sizeLabel: 'کوچک',
    roleLabel: 'آفرود و جهنده',
    modelingMethod: 'فریم + چرخ درشت',
    summary:
      'باگی فیروزه‌ای و زرد با میله‌های حفاظ سقف (Roll Cage)، مهشکن‌های سقفی، موتور عقب نمایان و چرخ‌های خیلی پهن.',
    rearFocus: 'موتور نقره‌ای بیرون‌زده و اسپویلر عقبش از دوربین سوم‌شخص خیلی خاص و پرانرژی به نظر میاد.',
    baseParts: [
      'شاسی کوتاه و باریک بدون گلگیر بسته',
      'میله‌های Roll Cage از مکعب‌های نازک زرد',
      'چهار تایر پهن و آجدار بیرون از بدنه',
      'بلوک موتور ساده در عقب با اگزوزهای کوتاه',
    ],
    accentHex: '#35c4b8',
    estimatedTris: '3,400–3,900',
  },
  {
    id: 'street-kart',
    titleFa: 'کارت خیابانی',
    titleEn: 'Street Drift Kart',
    filename: 'drift-street-kart.jpg',
    src: '/src/assets/images/drift_street_kart_1798183661975.jpg',
    vehicleSize: 'small',
    sizeLabel: 'کوچک',
    roleLabel: 'شتاب انفجاری',
    modelingMethod: 'فریم باز Low-Poly',
    summary:
      'گوکارت کوتاه و فوق‌العاده پهن با اسپویلر عقب بزرگ برای رسیدن سریع به بالاترین سرعت در پیست‌های فنی.',
    rearFocus: 'باله‌ی عقب بلند و تایرهای عقب بزرگ‌تر از جلو، حس مسابقه‌ی آرکید خالص رو منتقل می‌کنه.',
    baseParts: [
      'پلتفرم تخت و خیلی کوتاه نزدیک زمین',
      'دماغه‌ی زاویه‌دار ساده و چراغ جلوی نوارمانند',
      'باله‌ی عقب دوپایه روی بخش موتور',
      'چرخ‌های عقب پهن‌تر از چرخ‌های جلو',
    ],
    accentHex: '#ff784f',
    estimatedTris: '3,200–3,700',
  },
  {
    id: 'rally-coupe',
    titleFa: 'کوپه‌ی رالی',
    titleEn: 'Pocket Rally Coupe',
    filename: 'drift-rally-coupe.jpg',
    src: '/src/assets/images/drift_rally_coupe_1798183667603.jpg',
    vehicleSize: 'small',
    sizeLabel: 'کوچک',
    roleLabel: 'تعادل پیچ و نیترو',
    modelingMethod: 'وایدبادی Low-Poly',
    summary:
      'هاچ‌بک رالی سفید و قرمز با چراغ‌های مهشکن جلو و باله‌ی عقب تهاجمی، الهام‌گرفته از ماشین‌های کلاسیک رالی.',
    rearFocus: 'نوار قرمز کناری و باله‌ی عقب زاویه‌دار، استایل سرعتی تمیزی کنار ماشین‌های شهری می‌سازه.',
    baseParts: [
      'بدنه‌ی پایه مشترک با هاچ‌بک شهری (Kitbash)',
      'دو تا ۴ چراغ گرد اضافه روی جلوپنجره',
      'اسپویلر عقب پهن‌تر و دو تکه',
      'رنگ‌بندی دو رنگ سفید و قرمز مسابقه‌ای',
    ],
    accentHex: '#e63946',
    estimatedTris: '3,600–4,100',
  },

  // --- MEDIUM / STREET & PICKUP (6) ---
  {
    id: 'taxi-sedan',
    titleFa: 'تاکسی دریفت',
    titleEn: 'Drift Taxi Sedan',
    filename: 'drift-taxi-sedan.jpg',
    src: '/src/assets/images/drift_taxi_sedan_1798183369778.jpg',
    vehicleSize: 'medium',
    sizeLabel: 'متوسط',
    roleLabel: 'متعادل و استاندارد',
    modelingMethod: 'وایدبادی Low-Poly',
    summary:
      'تاکسی کلاسیک زرد-نارنجی با ارتفاع کوتاه‌شده، نوار شطرنجی مسابقه‌ای، تابلوی نورانی TAXI و اسپویلر لبه‌ای مشکی.',
    rearFocus: 'تابلوی TAXI درخشان و نوار شطرنجی بغل فوراً هویت ماشین رو حتی از راه دور مشخص می‌کنن.',
    baseParts: [
      'سدان جعبه‌ای کوتاه‌شده با Mirror Modifier',
      'تکسچر نوار شطرنجی روی فیس‌های کناری در',
      'تابلوی سقفی با متریال Emission گرم',
      'گلگیرهای وایدبادی و تایرهای عمیق دریفت',
    ],
    accentHex: '#f5a95a',
    estimatedTris: '3,400–3,900',
  },
  {
    id: 'police-sedan',
    titleFa: 'پلیس رهگیر',
    titleEn: 'Drift Police Sedan',
    filename: 'drift-police-sedan.jpg',
    src: '/src/assets/images/drift_police_sedan_1798183368718.jpg',
    vehicleSize: 'medium',
    sizeLabel: 'متوسط',
    roleLabel: 'سرعت و برخورد',
    modelingMethod: 'وایدبادی Low-Poly',
    summary:
      'ماشین پلیس مشکی و سفید با سپر ضربه‌گیر جلو، آژیر قرمز-سفید-آبی نورانی، ستاره‌ی زرد روی در و لاستیک‌های پهن.',
    rearFocus: 'آژیر سقفی درخشان و اسپویلر عقب مشکی توی پیست‌های تاریک یا شب خیلی چشم‌گیر میشن.',
    baseParts: [
      'شاسی مشترک با تاکسی برای سرعت تولید بالا',
      'سپر ضربه‌گیر جلو (Push-bar) از ۳ مکعب ساده',
      'آژیر سقفی سه‌تکه با متریال Emission',
      'دیکال ستاره‌ی زرد روی در سفید',
    ],
    accentHex: '#6ea8fe',
    estimatedTris: '3,500–4,000',
  },
  {
    id: 'pink-lowrider',
    titleFa: 'لورایدر صورتی',
    titleEn: 'Drift Pink Lowrider',
    filename: 'drift-pink-lowrider.jpg',
    src: '/src/assets/images/drift_pink_lowrider_1798183369065.jpg',
    vehicleSize: 'medium',
    sizeLabel: 'متوسط',
    roleLabel: 'استایل و اسلاید طولانی',
    modelingMethod: 'وایدبادی Low-Poly',
    summary:
      'لورایدر کلاسیک صورتی و کرم بدون داخل کابین، با ۴ چراغ گرد جلو، نوار گل‌دار کناری، سپر کروم و رینگ‌های پره‌ای براق.',
    rearFocus: 'کف‌خواب بودن، عرض زیاد و رنگ صورتی تند، یه هویت کاملاً خاص توی گاراژ می‌سازه.',
    baseParts: [
      'بدنه‌ی کشیده و خوابیده با شیب ملایم سقف',
      'چهار چراغ گرد در جلو و سپر کروم برجسته',
      'دیکال گل‌دار روی نوار کناری بدنه',
      'شیشه‌ی مات آبی و رینگ‌های عمیق Low-Poly',
    ],
    accentHex: '#f06ba8',
    estimatedTris: '3,400–3,900',
  },
  {
    id: 'pizza-pickup',
    titleFa: 'وانت پیک پیتزا',
    titleEn: 'Drift Pizza Pickup',
    filename: 'drift-pizza-pickup.jpg',
    src: '/src/assets/images/drift_pizza_pickup_1798147742321.jpg',
    vehicleSize: 'medium',
    sizeLabel: 'متوسط',
    roleLabel: 'فرز و دریفت‌باز',
    modelingMethod: 'وایدبادی Low-Poly',
    summary:
      'وانت قرمز کوتاه با گلگیرهای بیرون‌زده، لاستیک‌های درشت، تابلوی نورانی PIZZA، جعبه‌های پیتزا و اگزوز دوتایی.',
    rearFocus: 'اگزوزهای دوتایی و جعبه‌های روی هم داخل بار، نمای عقب ماشین رو موقع نیترو خیلی جذاب می‌کنن.',
    baseParts: [
      'شاسی پهن با خالی کردن قسمت بار پشت (Inset + Extrude)',
      'کابین کوتاه‌تر با شیشه‌های آبی مات',
      'گلگیرهای وایدبادی جدا با لاستیک‌های پهن',
      'تابلوی سقفی Emission و جعبه‌های تخت روی هم',
    ],
    accentHex: '#f1613b',
    estimatedTris: '3,400–3,900',
  },
  {
    id: 'surfer-van',
    titleFa: 'ون موج‌سوار',
    titleEn: 'Surfer Camper Van',
    filename: 'drift-surfer-van.jpg',
    src: '/src/assets/images/drift_surfer_van_1798183667995.jpg',
    vehicleSize: 'medium',
    sizeLabel: 'متوسط',
    roleLabel: 'پایدار و روان',
    modelingMethod: 'باکس + پِراپ سقف',
    summary:
      'ون کمپر دو رنگ آبی و سفید با تخته‌ی موج‌سواری زرد بسته شده روی سقف و حس سفر ساحلی.',
    rearFocus: 'تخته‌ی موج‌سواری روی سقف سیلوئت کاملاً متمایزی از بالا و عقب می‌سازه.',
    baseParts: [
      'بدنه‌ی ون مکعبی پهن با لبه‌های کمی گرد',
      'شیشه‌های کناری ردیفی بدون داخل کابین',
      'تخته‌ی موج‌سواری تخت روی باربند سقف',
      'رینگ‌های کلاسیک سفید و سپر ساده',
    ],
    accentHex: '#38a3e6',
    estimatedTris: '3,400–3,900',
  },
  {
    id: 'taco-van',
    titleFa: 'فودتراک تاکو',
    titleEn: 'Street Taco Truck',
    filename: 'drift-taco-van.jpg',
    src: '/src/assets/images/drift_taco_van_1798183669038.jpg',
    vehicleSize: 'medium',
    sizeLabel: 'متوسط',
    roleLabel: 'پاورآپ و شوخی',
    modelingMethod: 'باکس + پِراپ سقف',
    summary:
      'ون فودتراک مکزیکی با پنجره‌ی فروش کناری، سایبان قرمز و ماکت تاکوی گنده روی سقف؛ هم‌خانواده‌ی ون بستنی!',
    rearFocus: 'استفاده از شاسی مشترک ون بستنی با تغییر ماکت سقف و رنگ‌بندی خیلی سریع ساخته میشه.',
    baseParts: [
      'شاسی مشترک با ون بستنی (Kitbash)',
      'نیم‌استوانه‌ی ساده و رنگی برای تاکوی سقف',
      'پنجره‌ی بسته با سایبان تخت قرمز',
      'رنگ‌بندی گرم نارنجی، قرمز و زرد',
    ],
    accentHex: '#f4a261',
    estimatedTris: '3,500–4,000',
  },

  // --- HEAVY / UTILITY (5) ---
  {
    id: 'short-school-bus',
    titleFa: 'مینی‌اتوبوس مدرسه',
    titleEn: 'Drift School Bus',
    filename: 'drift-school-bus.jpg',
    src: '/src/assets/images/drift_school_bus_1798147743559.jpg',
    vehicleSize: 'heavy',
    sizeLabel: 'سنگین',
    roleLabel: 'پهن و بلاکر',
    modelingMethod: 'وایدبادی Low-Poly',
    summary:
      'اتوبوس زردِ تپل و پهن با نوارهای مشکی بغل، گلگیرهای قطور، لاستیک‌های درشت، چراغ سقفی کهربایی و تابلوی Stop.',
    rearFocus: 'نمای پهن عقب و نوارهای مشکی روی رنگ زرد، کنتراست عالی و حس پایداری می‌سازه.',
    baseParts: [
      'مکعب پهن برای اتاق و کاپوت کوتاه با مرکز ثقل پایین',
      'گلگیرهای بیرون‌زده با تایرهای درشت و پهن',
      'شیشه‌های کناری با Loop Cut و Inset بدون داخل کابین',
      'چراغ‌های Emission سقف و تابلوی ۸ضلعی Stop',
    ],
    accentHex: '#f2b705',
    estimatedTris: '3,400–3,900',
  },
  {
    id: 'mini-firetruck',
    titleFa: 'آتش‌نشانی کوچولو',
    titleEn: 'Drift Mini Firetruck',
    filename: 'drift-mini-firetruck.jpg',
    src: '/src/assets/images/drift_mini_firetruck_1798147744504.jpg',
    vehicleSize: 'heavy',
    sizeLabel: 'سنگین',
    roleLabel: 'بوست و ضربه‌گیر',
    modelingMethod: 'وایدبادی Low-Poly',
    summary:
      'کامیونت آتش‌نشانی دو رنگ قرمز و سفید با آژیر سه‌تکه نورانی، نردبون نقره‌ای سقف، کرکره بغل و چرخ‌های قطور.',
    rearFocus: 'نردبون سقفی و آژیر نورانی کنار لاستیک‌های پهن عقب، سیلوئت بسیار مشخصی می‌سازه.',
    baseParts: [
      'کابین کوتاه دو رنگ قرمز/سفید با شیشه‌های تخت آبی',
      'گلگیرهای قوس‌دار ضخیم و رینگ‌های ساده Low-Poly',
      'آژیر سقفی از سه مکعب کوچک با متریال درخشان',
      'نردبون با مکعب‌های باریک و Array Modifier',
    ],
    accentHex: '#e13b4d',
    estimatedTris: '3,600–4,100',
  },
  {
    id: 'ice-cream-truck',
    titleFa: 'ون بستنی‌فروشی',
    titleEn: 'Drift Ice Cream Truck',
    filename: 'drift-ice-cream-truck.jpg',
    src: '/src/assets/images/drift_ice_cream_truck_1798147741745.jpg',
    vehicleSize: 'heavy',
    sizeLabel: 'سنگین',
    roleLabel: 'تانک و مقاوم',
    modelingMethod: 'وایدبادی Low-Poly',
    summary:
      'ون پاستلی نعنایی و کرم با ارتفاع کوتاه‌تر و پایه‌ی پهن‌تر، گلگیرهای قطور، قیف بستنی بزرگ روی سقف و سایبان راهراه.',
    rearFocus: 'قیف بستنی بزرگ و چرخ‌های پهن هم بامزه‌ست، هم حس وزن و پایداری در دریفت میده.',
    baseParts: [
      'مکعب پهن با Mirror Modifier و ارتفاع کنترل‌شده',
      'گلگیرهای بیرون‌زده برای جا گرفتن چرخ‌های درشت',
      'قیف ساده (Cone) و دو کره Low-Poly برای بستنی سقف',
      'پنجره‌ی بسته با متریال آبی مات و سایبان ۵تکه',
    ],
    accentHex: '#8ce0c6',
    estimatedTris: '2,800–3,200',
  },
  {
    id: 'mini-ambulance',
    titleFa: 'آمبولانس شهری',
    titleEn: 'Drift Mini Ambulance',
    filename: 'drift-mini-ambulance.jpg',
    src: '/src/assets/images/drift_mini_ambulance_1798183669303.jpg',
    vehicleSize: 'heavy',
    sizeLabel: 'سنگین',
    roleLabel: 'شیلد و مقاومت',
    modelingMethod: 'کیت‌بش + باکس',
    summary:
      'آمبولانس سفید و قرمزِ کوتاه و پهن با آژیر دوتایی و نشان صلیب قرمز بزرگ روی پهلو و عقب.',
    rearFocus: 'ساختش روی شاسی ون بستنی یا آتش‌نشانی تنها چند دقیقه طول می‌کشه و اکیپ امدادی رو کامل می‌کنه.',
    baseParts: [
      'شاسی مشترک با ون بستنی / کامیونت شهری',
      'نشان صلیب قرمز تخت روی دیوارهای کناری',
      'آژیر سقفی قرمز و آبی با Emission',
      'سپر جلو و عقب قطور برای حس تانک',
    ],
    accentHex: '#ef4444',
    estimatedTris: '2,500–3,000',
  },
  {
    id: 'mini-tractor',
    titleFa: 'مینی‌لودر / تراکتور',
    titleEn: 'Mini Drift Tractor',
    filename: 'drift-mini-tractor.jpg',
    src: '/src/assets/images/drift_mini_tractor_1798183669887.jpg',
    vehicleSize: 'heavy',
    sizeLabel: 'سنگین',
    roleLabel: 'هل‌دهنده و خشن',
    modelingMethod: 'باکس + چرخ نامتقارن',
    summary:
      'تراکتور/لودر فسقلی زرد با بیل کوتاه جلو، لوله‌ی اگزوز عمودی و چرخ‌های عقب خیلی بزرگ‌تر از جلو.',
    rearFocus: 'چرخ‌های غول‌پیکر عقب و دودکش عمودی اگزوز، عجیب‌ترین و خنده‌دارترین سیلوئت کل گاراژه!',
    baseParts: [
      'کابین جعبه‌ای کوتاه و موتور باریک جلو',
      'چرخ‌های عقب حدود ۱.۷ برابر چرخ جلو',
      'بیل جلوی ساده از چند مستطیل زاویه‌دار',
      'لوله‌ی اگزوز عمودی برای افکت دود و نیترو',
    ],
    accentHex: '#eab308',
    estimatedTris: '2,200–2,700',
  },
];

export function filterVehicles(items: VehicleItem[], filter: VehicleFilter): VehicleItem[] {
  if (filter === 'all') {
    return items;
  }
  return items.filter((item) => item.vehicleSize === filter);
}

export function countBySize(items: VehicleItem[]) {
  let small = 0;
  let medium = 0;
  let heavy = 0;
  for (const item of items) {
    if (item.vehicleSize === 'small') {
      small += 1;
    } else if (item.vehicleSize === 'medium') {
      medium += 1;
    } else {
      heavy += 1;
    }
  }
  return {
    all: items.length,
    small,
    medium,
    heavy,
  };
}

export function stepVehicleIndex(currentIndex: number, delta: number, length: number): number {
  if (length <= 0) {
    return -1;
  }
  return (((currentIndex + delta) % length) + length) % length;
}

export function resolveComparePair(
  items: VehicleItem[],
  leftId: string,
  rightId: string
): [VehicleItem, VehicleItem] | null {
  if (items.length === 0) {
    return null;
  }
  const left = items.find((item) => item.id === leftId) ?? items[0];
  const fallbackRight = items.find((item) => item.id !== left.id) ?? items[0];
  const right = items.find((item) => item.id === rightId) ?? fallbackRight;
  return [left, right];
}

export function formatDownloadName(item: VehicleItem): string {
  return item.filename.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '-');
}

const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

export function toPersianDigits(value: number | string): string {
  return String(value).replace(/\d/g, (digit) => PERSIAN_DIGITS[Number(digit)] ?? digit);
}
