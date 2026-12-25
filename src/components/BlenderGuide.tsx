const GUIDE_STEPS = [
  {
    index: '۰۱',
    title: 'تناسبات پهن و کوتاه برای دریفت',
    detail:
      'کابین رو ۳۰ تا ۴۰ درصد کوتاه‌تر و بدنه رو پهن‌تر بساز تا هم دید دوربین تعقیبی باز باشه، هم حس چسبیدن به زمین در پیچ‌ها قوی‌تر بشه.',
  },
  {
    index: '۰۲',
    title: 'گلگیر بیرون‌زده و چرخ درشت',
    detail:
      'چرخ‌ها رو درشت‌تر و پهن‌تر بذار و با یک نیم‌استوانه Low-Poly روی گلگیر قابشون کن. همین یک حرکت حس دریفت آرکید رو خیلی بیشتر می‌کنه.',
  },
  {
    index: '۰۳',
    title: 'شیشه‌ی مات و قطعات جدا',
    detail:
      'داخل کابین مدل نکن و فقط شیشه‌ی آبی مات بذار. سپر، چرخ‌ها، آژیر و قیف یا جعبه‌ها رو جدا نگه دار تا هنگام برخورد توی Three.js تکون بخورن.',
  },
  {
    index: '۰۴',
    title: 'Body Roll و خروجی GLB سبک',
    detail:
      'موقع دریفت در Three.js فقط بدنه‌ی ماشین رو کمی کج کن و دود و جرقه از چرخ‌های عقب بده. هر ماشین رو زیر ۱,۶۰۰ مثلث با فرمت .glb خروجی بگیر.',
  },
];

export function BlenderGuide() {
  return (
    <section id="guide" className="scroll-mt-24 border-t border-[#1e2736] py-16">
      <div className="mb-8">
        <h2 className="text-2xl font-bold tracking-tight text-[#eef2f7] sm:text-3xl text-balance">
          چک‌لیست مدلینگ در بلندر
        </h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#9aa8bc]">
          خلاصه‌ی ورک‌فلو برای تبدیل همین کانسپت‌ها به فایل‌های سبک{' '}
          <span style={{ fontFamily: 'var(--font-latin)' }} dir="ltr">
            .glb
          </span>{' '}
          مناسب Poki و CrazyGames.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
        {GUIDE_STEPS.map((step) => (
          <div
            key={step.index}
            className="flex flex-col rounded-2xl border border-[#253042] bg-[#131924] p-6"
          >
            <span className="text-sm font-semibold text-[#f2b705] tabular-nums">
              {step.index}.
            </span>
            <h3 className="mt-3 text-base font-semibold text-[#eef2f7]">{step.title}</h3>
            <p className="mt-2.5 text-sm leading-relaxed text-[#a8b6ca]">{step.detail}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
