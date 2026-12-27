import type { AccountType, BankName, ServiceCategory } from '../types/app';

const envAdminList = (import.meta.env.VITE_ADMIN_EMAILS || '')
  .split(',')
  .map((item: string) => item.trim().toLowerCase())
  .filter(Boolean);

export const ADMIN_EMAILS: string[] =
  envAdminList.length > 0 ? envAdminList : ['mrme4456662@gmail.com'];
export const ADMIN_EMAIL = ADMIN_EMAILS[0];
export const SUPPORT_WHATSAPP_PHONE = import.meta.env.VITE_SUPPORT_WHATSAPP || '770000000';
export const BRAND_LOGO_URL = './icons/app-icon-192.png';
export const BALANCE_CARD_BG_URL = './images/navy_gold_card_bg.jpg';
export const APP_VERSION = '2.0.0';
export const GITHUB_RELEASES_API = 'https://api.github.com/repos/mrme4456662-ctrl/maqbouli-online/releases/latest';
export const GITHUB_RELEASES_PAGE = 'https://github.com/mrme4456662-ctrl/maqbouli-online/releases/latest';

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  user: 'مستخدم',
  agent: 'وكيل',
  merchant: 'تاجر',
  point: 'نقطة حساب',
};

export const ACTIVITY_TYPES = [
  'بقالة',
  'سوبرماركت',
  'صيدلية',
  'مركز إلكترونيات',
  'محل جوالات وصيانة',
  'شخصي',
];

export const YEMEN_CITIES = [
  'صنعاء',
  'عدن',
  'تعز',
  'إب',
  'الحديدة',
  'حضرموت',
  'ذمار',
  'مأرب',
  'صعدة',
  'عمران',
  'البيضاء',
  'شبوة',
  'أبين',
  'لحج',
  'المهرة',
  'حجة',
  'الضالع',
  'الجوف',
  'المحويت',
  'ريمة',
];

export const DEFAULT_SAR_TO_YER_RATE = 140;
export const DEFAULT_POINT_COMMISSION_PERCENT = 1.5;

export interface BankAccountInfo {
  name: BankName;
  currency: 'YER' | 'SAR';
  accountHolder: string;
  accountNumber: string;
  hint: string;
}

export const TOPUP_BANK_ACCOUNTS: BankAccountInfo[] = [
  {
    name: 'الحساب اليمني',
    currency: 'YER',
    accountHolder: 'المقبولي أونلاين',
    accountNumber: '3185254018',
    hint: 'إيداع أو تحويل بالريال اليمني (YER)',
  },
  {
    name: 'الحساب السعودي',
    currency: 'SAR',
    accountHolder: 'المقبولي أونلاين',
    accountNumber: '3219539915',
    hint: 'تحويل بالريال السعودي (SAR) — إيداع في محفظة SAR أو تحويل لـ YER',
  },
  {
    name: 'الكريمي',
    currency: 'YER',
    accountHolder: 'المقبولي أونلاين للخدمات المالية',
    accountNumber: '3185254018',
    hint: 'إيداع أو تحويل عبر تطبيق الكريمي جوال',
  },
  {
    name: 'أم فلوس',
    currency: 'YER',
    accountHolder: 'المقبولي أونلاين',
    accountNumber: '774512890',
    hint: 'تحويل فوري عبر محفظة أم فلوس',
  },
  {
    name: 'ون كاش',
    currency: 'YER',
    accountHolder: 'المقبولي أونلاين',
    accountNumber: '734512890',
    hint: 'تحويل مباشر عبر تطبيق ون كاش',
  },
  {
    name: 'حوالة',
    currency: 'YER',
    accountHolder: 'محمد عبدالله المقبولي',
    accountNumber: '770123456',
    hint: 'حوالة باسم المستلم عبر الشبكات المحلية',
  },
];

export const SERVICE_CATEGORIES: ServiceCategory[] = [
  {
    id: 'chat',
    title: 'دردشة وتواصل',
    shortTitle: 'دردشة وتواصل',
    iconName: 'MessageCircle',
    services: [
      {
        id: 'yalla_ludo',
        name: 'يلا لودو',
        targetLabel: 'آيدي الحساب',
        targetPlaceholder: 'مثال: 48291034',
        packages: [
          { id: 'yl_1', name: '1,200 ألماس', priceYER: 1150, description: 'شحن فوري مباشر' },
          { id: 'yl_2', name: '3,500 ألماس', priceYER: 3100, description: 'شحن مباشر سريع' },
          { id: 'yl_3', name: '10,000 ألماس', priceYER: 8500, description: 'باقة التوفير الكبرى' },
        ],
      },
      {
        id: 'bigo',
        name: 'بيجو لايف',
        targetLabel: 'معرف بيجو ID',
        targetPlaceholder: 'مثال: 71930482',
        packages: [
          { id: 'bg_1', name: '100 ماسة', priceYER: 1200, description: 'تفعيل خلال دقائق' },
          { id: 'bg_2', name: '500 ماسة', priceYER: 5700, description: 'شحن سريع' },
        ],
      },
      {
        id: 'tiktok',
        name: 'تيك توك',
        targetLabel: 'اسم المستخدم',
        targetPlaceholder: '@username',
        packages: [
          { id: 'tt_1', name: '150 عملة', priceYER: 1100, description: 'إرسال فوري' },
          { id: 'tt_2', name: '700 عملة', priceYER: 4950, description: 'أفضل سعر' },
        ],
      },
    ],
  },
  {
    id: 'games',
    title: 'شحن الألعاب',
    shortTitle: 'شحن الألعاب',
    iconName: 'Gamepad2',
    services: [
      {
        id: 'pubg',
        name: 'ببجي موبايل',
        targetLabel: 'آيدي اللاعب ID',
        targetPlaceholder: '5192038471',
        packages: [
          { id: 'pg_60', name: '60 شدة UC', priceYER: 550, description: 'شحن مباشر بالآيدي' },
          { id: 'pg_325', name: '325 شدة UC', priceYER: 2700, description: 'الأكثر طلباً' },
          { id: 'pg_660', name: '660 شدة UC', priceYER: 5250, description: 'توفير إضافي' },
          { id: 'pg_1800', name: '1800 شدة UC', priceYER: 13200, description: 'باقة المحترفين' },
        ],
      },
      {
        id: 'freefire',
        name: 'فري فاير',
        targetLabel: 'آيدي اللاعب ID',
        targetPlaceholder: '2938475610',
        packages: [
          { id: 'ff_100', name: '100 جوهرة', priceYER: 620, description: 'شحن فوري' },
          { id: 'ff_310', name: '310 جوهرة', priceYER: 1850, description: 'شحن مباشر' },
          { id: 'ff_1060', name: '1060 جوهرة', priceYER: 5900, description: 'خصم خاص' },
        ],
      },
    ],
  },
  {
    id: 'telecom',
    title: 'رصيد وشبكات',
    shortTitle: 'رصيد وشبكات',
    iconName: 'Smartphone',
    services: [
      {
        id: 'yemen_mobile',
        name: 'يمن موبايل',
        targetLabel: 'رقم الهاتف',
        targetPlaceholder: '77XXXXXXX',
        packages: [
          { id: 'ym_500', name: 'رصيد 500 ريال', priceYER: 500, description: 'تسديد فوري' },
          { id: 'ym_1000', name: 'رصيد 1,000 ريال', priceYER: 1000, description: 'تسديد فوري' },
          { id: 'ym_mazaya', name: 'باقة مزايا الأسبوعية', priceYER: 750, description: 'مكالمات + رسائل + نت' },
          { id: 'ym_month', name: 'باقة مزايا الشهرية', priceYER: 2500, description: 'تفعيل مباشر' },
        ],
      },
      {
        id: 'you',
        name: 'يو YOU',
        targetLabel: 'رقم الهاتف',
        targetPlaceholder: '73XXXXXXX',
        packages: [
          { id: 'you_1000', name: 'رصيد 1,000 ريال', priceYER: 1000, description: 'سداد فوري' },
          { id: 'you_smart', name: 'باقة سمارت الشهرية', priceYER: 2800, description: 'بيانات ومكالمات' },
        ],
      },
      {
        id: 'sabafon',
        name: 'سبأفون',
        targetLabel: 'رقم الهاتف',
        targetPlaceholder: '71XXXXXXX',
        packages: [
          { id: 'sb_500', name: 'وحدات سبأفون 500', priceYER: 500, description: 'تعبئة فورية' },
          { id: 'sb_2000', name: 'باقة سوبر الشهرية', priceYER: 2000, description: 'تفعيل فوري' },
        ],
      },
      {
        id: 'way',
        name: 'واي Y',
        targetLabel: 'رقم الهاتف',
        targetPlaceholder: '70XXXXXXX',
        packages: [
          { id: 'wy_500', name: 'رصيد واي 500 ريال', priceYER: 500, description: 'تحويل مباشر' },
          { id: 'wy_1000', name: 'رصيد واي 1,000 ريال', priceYER: 1000, description: 'تحويل مباشر' },
        ],
      },
    ],
  },
  {
    id: 'internet',
    title: 'إنترنت وباقات',
    shortTitle: 'إنترنت وباقات',
    iconName: 'Wifi',
    services: [
      {
        id: 'yemen_net',
        name: 'يمن نت ADSL',
        targetLabel: 'رقم الهاتف الأرضي',
        targetPlaceholder: '01XXXXXX',
        packages: [
          { id: 'yn_1', name: 'باقة 14 جيجا - 2 ميجا', priceYER: 2200, description: 'تجديد شهري' },
          { id: 'yn_2', name: 'باقة 30 جيجا - 4 ميجا', priceYER: 4600, description: 'سرعة مستقرة' },
          { id: 'yn_3', name: 'باقة 60 جيجا - 8 ميجا', priceYER: 8800, description: 'للعائلة والعمل' },
        ],
      },
      {
        id: 'yemen_4g',
        name: 'يمن 4G',
        targetLabel: 'رقم الاشتراك 4G',
        targetPlaceholder: '10XXXXXXX',
        packages: [
          { id: 'y4_1', name: 'باقة 15 جيجا', priceYER: 2400, description: 'تفعيل فوري' },
          { id: 'y4_2', name: 'باقة 30 جيجا', priceYER: 4500, description: 'تفعيل فوري' },
          { id: 'y4_3', name: 'باقة 60 جيجا', priceYER: 8500, description: 'أفضل قيمة' },
        ],
      },
    ],
  },
  {
    id: 'virtual_numbers',
    title: 'أرقام افتراضية',
    shortTitle: 'أرقام افتراضية',
    iconName: 'Globe',
    services: [
      {
        id: 'whatsapp_num',
        name: 'تفعيل واتساب',
        targetLabel: 'اسم الدولة المطلوبة',
        targetPlaceholder: 'مثال: بريطانيا / هولندا',
        packages: [
          { id: 'vn_uk', name: 'رقم بريطاني مؤقت', priceYER: 1600, description: 'استلام كود التفعيل' },
          { id: 'vn_us', name: 'رقم أمريكي مؤقت', priceYER: 1400, description: 'تسليم عبر الطلبات' },
        ],
      },
      {
        id: 'telegram_num',
        name: 'تفعيل تيليجرام',
        targetLabel: 'الدولة المطلوبة',
        targetPlaceholder: 'مثال: ألمانيا / كندا',
        packages: [
          { id: 'tg_1', name: 'رقم تيليجرام جاهز', priceYER: 1800, description: 'كود تفعيل فوري' },
        ],
      },
    ],
  },
  {
    id: 'sim',
    title: 'شرائح وتفعيل',
    shortTitle: 'شرائح وتفعيل',
    iconName: 'Cpu',
    services: [
      {
        id: 'sim_new',
        name: 'بدل فاقد / شريحة جديدة',
        targetLabel: 'الشبكة ورقم التواصل',
        targetPlaceholder: 'مثال: يمن موبايل - 77XXXXXXX',
        packages: [
          { id: 'sm_1', name: 'شريحة يمن موبايل 4G', priceYER: 1500, description: 'مع التفعيل بالهوية' },
          { id: 'sm_2', name: 'شريحة يو YOU جديدة', priceYER: 1200, description: 'تفعيل فوري' },
          { id: 'sm_3', name: 'تحويل شريحة إلى 4G', priceYER: 1000, description: 'نفس الرقم السابق' },
        ],
      },
    ],
  },
  {
    id: 'offers',
    title: 'عروض يومية',
    shortTitle: 'عروض يومية',
    iconName: 'Sparkles',
    services: [
      {
        id: 'daily_deals',
        name: 'عروض المقبولي الحصرية',
        targetLabel: 'الرقم أو الآيدي المستهدف',
        targetPlaceholder: 'أدخل الرقم أو ID',
        packages: [
          { id: 'of_1', name: 'عرض ببجي 385 شدة', priceYER: 2950, description: 'سعر مخفض لليوم فقط' },
          { id: 'of_2', name: 'عرض نت يمن موبايل 10GB', priceYER: 1850, description: 'لفترة محدودة' },
        ],
      },
    ],
  },
  {
    id: 'bills',
    title: 'دفع فواتير',
    shortTitle: 'دفع فواتير',
    iconName: 'Receipt',
    services: [
      {
        id: 'water_elec',
        name: 'كهرباء ومياه',
        targetLabel: 'رقم الحساب / العداد',
        targetPlaceholder: 'أدخل رقم المشترك',
        packages: [
          { id: 'bl_1', name: 'سداد فاتورة مياه 3,000', priceYER: 3000, description: 'توثيق بالإيصال' },
          { id: 'bl_2', name: 'سداد كهرباء 5,000', priceYER: 5000, description: 'سداد رسمي' },
          { id: 'bl_3', name: 'سداد كهرباء 10,000', priceYER: 10000, description: 'سداد رسمي' },
        ],
      },
      {
        id: 'landline',
        name: 'هاتف ثابت',
        targetLabel: 'رقم الهاتف الثابت',
        targetPlaceholder: '01XXXXXX',
        packages: [
          { id: 'll_1', name: 'سداد 1,500 ريال', priceYER: 1500, description: 'مباشر' },
          { id: 'll_2', name: 'سداد 3,000 ريال', priceYER: 3000, description: 'مباشر' },
        ],
      },
    ],
  },
  {
    id: 'cards',
    title: 'كروت وبطاقات',
    shortTitle: 'كروت وبطاقات',
    iconName: 'CreditCard',
    services: [
      {
        id: 'google_play',
        name: 'جوجل بلاي أمريكي',
        targetLabel: 'بريد أو هاتف الاستلام',
        targetPlaceholder: '77XXXXXXX',
        packages: [
          { id: 'gp_5', name: 'بطاقة 5$', priceYER: 2900, description: 'كود رقمي فوري' },
          { id: 'gp_10', name: 'بطاقة 10$', priceYER: 5750, description: 'كود رقمي فوري' },
        ],
      },
      {
        id: 'wifi_cards',
        name: 'كروت شبكات واي فاي',
        targetLabel: 'اسم الشبكة والمنطقة',
        targetPlaceholder: 'مثال: شبكة النور - حدة',
        packages: [
          { id: 'wf_200', name: 'كرت 200 ريال', priceYER: 200, description: 'كود فوري' },
          { id: 'wf_500', name: 'كرت 500 ريال', priceYER: 500, description: 'كود فوري' },
          { id: 'wf_1000', name: 'كرت 1,000 ريال', priceYER: 1000, description: 'كود فوري' },
        ],
      },
    ],
  },
];
