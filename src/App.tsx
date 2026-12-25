import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Box, Download } from 'lucide-react';
import {
  VEHICLES,
  VehicleFilter,
  VehicleItem,
  countBySize,
  filterVehicles,
  stepVehicleIndex,
  toPersianDigits,
} from './utils/vehicles';
import { downloadAllVehicles, triggerSingleDownload } from './utils/download';
import { VehicleCard } from './components/VehicleCard';
import { LightboxModal } from './components/LightboxModal';
import { CompareSection } from './components/CompareSection';
import { BlenderGuide } from './components/BlenderGuide';
import { Vehicle3DModal } from './components/Vehicle3DModal';

export default function App() {
  const [filter, setFilter] = useState<VehicleFilter>('all');
  const [activeVehicleId, setActiveVehicleId] = useState<string | null>(null);
  const [viewer3DVehicle, setViewer3DVehicle] = useState<VehicleItem | null>(null);
  const [compareLeftId, setCompareLeftId] = useState<string>('compact-hatch');
  const [compareRightId, setCompareRightId] = useState<string>('mini-tractor');
  const [downloadingAll, setDownloadingAll] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  const counts = useMemo(() => countBySize(VEHICLES), []);
  const visibleVehicles = useMemo(() => filterVehicles(VEHICLES, filter), [filter]);

  const activeIndex = useMemo(() => {
    if (!activeVehicleId) {
      return -1;
    }
    const inFiltered = visibleVehicles.findIndex((item) => item.id === activeVehicleId);
    if (inFiltered >= 0) {
      return inFiltered;
    }
    return VEHICLES.findIndex((item) => item.id === activeVehicleId);
  }, [activeVehicleId, visibleVehicles]);

  const lightboxList = useMemo(() => {
    if (!activeVehicleId) {
      return visibleVehicles;
    }
    return visibleVehicles.some((item) => item.id === activeVehicleId)
      ? visibleVehicles
      : VEHICLES;
  }, [activeVehicleId, visibleVehicles]);

  const activeItem = activeIndex >= 0 ? lightboxList[activeIndex] ?? null : null;

  const showNotice = useCallback((message: string) => {
    setNotice(message);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setNotice(null);
      noticeTimerRef.current = null;
    }, 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  const handleInspect = useCallback((item: VehicleItem) => {
    setActiveVehicleId(item.id);
  }, []);

  const handleOpen3D = useCallback((item: VehicleItem) => {
    setActiveVehicleId(null);
    setViewer3DVehicle(item);
  }, []);

  const handleClose3D = useCallback(() => {
    setViewer3DVehicle(null);
  }, []);

  const handleCloseLightbox = useCallback(() => {
    setActiveVehicleId(null);
  }, []);

  const handlePrev = useCallback(() => {
    if (activeIndex < 0) {
      return;
    }
    const nextIdx = stepVehicleIndex(activeIndex, -1, lightboxList.length);
    if (nextIdx >= 0) {
      setActiveVehicleId(lightboxList[nextIdx].id);
    }
  }, [activeIndex, lightboxList]);

  const handleNext = useCallback(() => {
    if (activeIndex < 0) {
      return;
    }
    const nextIdx = stepVehicleIndex(activeIndex, 1, lightboxList.length);
    if (nextIdx >= 0) {
      setActiveVehicleId(lightboxList[nextIdx].id);
    }
  }, [activeIndex, lightboxList]);

  const handleDownloadSingle = useCallback(
    (item: VehicleItem) => {
      triggerSingleDownload(item);
      showNotice(`دانلود «${item.titleFa}» شروع شد.`);
    },
    [showNotice]
  );

  const handleDownloadAll = useCallback(async () => {
    if (downloadingAll) {
      return;
    }
    setDownloadingAll(true);
    try {
      const downloaded = await downloadAllVehicles(VEHICLES, (done, total) => {
        showNotice(
          `در حال دانلود تصاویر (${toPersianDigits(done)} از ${toPersianDigits(total)})...`
        );
      });
      showNotice(`دانلود هر ${toPersianDigits(downloaded)} تصویر انجام شد.`);
    } finally {
      setDownloadingAll(false);
    }
  }, [downloadingAll, showNotice]);

  const filterOptions: Array<{ key: VehicleFilter; label: string; count: number }> = [
    { key: 'all', label: 'همه', count: counts.all },
    { key: 'small', label: 'کوچک', count: counts.small },
    { key: 'medium', label: 'متوسط', count: counts.medium },
    { key: 'heavy', label: 'سنگین', count: counts.heavy },
  ];

  return (
    <div className="min-h-screen bg-[#0c1017] text-[#eef2f7]">
      <header className="sticky top-0 z-30 border-b border-[#1f2838] bg-[#0c1017]/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          <a
            href="#gallery"
            className="shrink-0 whitespace-nowrap text-lg font-bold tracking-tight text-[#eef2f7]"
          >
            گاراژ کانسپت
          </a>

          <nav
            aria-label="ناوبری اصلی"
            className="hidden items-center gap-6 text-sm font-medium text-[#a4b2c6] md:flex"
          >
            <a
              href="#gallery"
              className="shrink-0 whitespace-nowrap transition-colors hover:text-[#eef2f7]"
            >
              گالری
            </a>
            <a
              href="#compare"
              className="shrink-0 whitespace-nowrap transition-colors hover:text-[#eef2f7]"
            >
              مقایسه
            </a>
            <a
              href="#guide"
              className="shrink-0 whitespace-nowrap transition-colors hover:text-[#eef2f7]"
            >
              راهنمای بلندر
            </a>
          </nav>

          <button
            type="button"
            onClick={handleDownloadAll}
            disabled={downloadingAll}
            className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-[#f2b705] px-4 py-2 text-xs font-semibold text-[#11151d] transition-colors duration-150 hover:bg-[#ffca28] disabled:cursor-wait disabled:opacity-70"
          >
            <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              {downloadingAll
                ? 'در حال دانلود...'
                : `دانلود همه (${toPersianDigits(counts.all)})`}
            </span>
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 pb-20 pt-10 sm:px-6 lg:px-8">
        <section id="gallery" className="scroll-mt-24">
          <div className="flex flex-col justify-between gap-6 border-b border-[#1e2736] pb-8 lg:flex-row lg:items-end">
            <div className="max-w-2xl">
              <h1 className="text-3xl font-bold leading-tight tracking-tight text-[#eef2f7] sm:text-4xl text-balance">
                گاراژ ۱۵ ماشین دریفت Low-Poly
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-[#9aa8bc] sm:text-base">
                هر ۱۵ ماشین با استایل یکدست سه‌بعدی وایدبادی در سه سایز کوچک، متوسط و سنگین
                آماده برای مسابقه‌ی ۸نفره روی وب.
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#7f8fa6] tabular-nums">
                <span>{toPersianDigits(counts.all)} رندر سه‌بعدی</span>
                <span aria-hidden="true" className="text-[#415069]">
                  ·
                </span>
                <span>{toPersianDigits(counts.small)} کوچک</span>
                <span aria-hidden="true" className="text-[#415069]">
                  ·
                </span>
                <span>{toPersianDigits(counts.medium)} متوسط</span>
                <span aria-hidden="true" className="text-[#415069]">
                  ·
                </span>
                <span>{toPersianDigits(counts.heavy)} سنگین</span>
                <span aria-hidden="true" className="text-[#415069]">
                  ·
                </span>
                <div className="inline-flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleOpen3D(VEHICLES[0])}
                    className="inline-flex items-center gap-1 font-semibold text-[#f2b705] transition-colors hover:text-[#ffca28]"
                  >
                    <Box className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>مدل 3D شماره ۱</span>
                  </button>
                  <span aria-hidden="true" className="text-[#415069]">
                    ·
                  </span>
                  <button
                    type="button"
                    onClick={() => handleOpen3D(VEHICLES[1])}
                    className="inline-flex items-center gap-1 font-semibold text-[#f2b705] transition-colors hover:text-[#ffca28]"
                  >
                    <Box className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>شماره ۲</span>
                  </button>
                  <span aria-hidden="true" className="text-[#415069]">
                    ·
                  </span>
                  <button
                    type="button"
                    onClick={() => handleOpen3D(VEHICLES[2])}
                    className="inline-flex items-center gap-1 font-semibold text-[#f2b705] transition-colors hover:text-[#ffca28]"
                  >
                    <Box className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>شماره ۳</span>
                  </button>
                  <span aria-hidden="true" className="text-[#415069]">
                    ·
                  </span>
                  <button
                    type="button"
                    onClick={() => handleOpen3D(VEHICLES[3])}
                    className="inline-flex items-center gap-1 font-semibold text-[#f2b705] transition-colors hover:text-[#ffca28]"
                  >
                    <Box className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>شماره ۴</span>
                  </button>
                  <span aria-hidden="true" className="text-[#415069]">
                    ·
                  </span>
                  <button
                    type="button"
                    onClick={() => handleOpen3D(VEHICLES[4])}
                    className="inline-flex items-center gap-1 font-semibold text-[#f2b705] transition-colors hover:text-[#ffca28]"
                  >
                    <Box className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>شماره ۵</span>
                  </button>
                  <span aria-hidden="true" className="text-[#415069]">
                    ·
                  </span>
                  <button
                    type="button"
                    onClick={() => handleOpen3D(VEHICLES[5])}
                    className="inline-flex items-center gap-1 font-semibold text-[#f2b705] transition-colors hover:text-[#ffca28]"
                  >
                    <Box className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>شماره ۶</span>
                  </button>
                  <span aria-hidden="true" className="text-[#415069]">
                    ·
                  </span>
                  <button
                    type="button"
                    onClick={() => handleOpen3D(VEHICLES[6])}
                    className="inline-flex items-center gap-1 font-semibold text-[#f2b705] transition-colors hover:text-[#ffca28]"
                  >
                    <Box className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>شماره ۷</span>
                  </button>
                  <span aria-hidden="true" className="text-[#415069]">
                    ·
                  </span>
                  <button
                    type="button"
                    onClick={() => handleOpen3D(VEHICLES[7])}
                    className="inline-flex items-center gap-1 font-semibold text-[#f2b705] transition-colors hover:text-[#ffca28]"
                  >
                    <Box className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>شماره ۸</span>
                  </button>
                </div>
              </div>
            </div>

            <div
              role="tablist"
              aria-label="فیلتر اندازه ماشین‌ها"
              className="inline-flex w-fit max-w-full shrink-0 items-center gap-1 overflow-x-auto rounded-xl border border-[#253042] bg-[#131924] p-1"
            >
              {filterOptions.map((option) => {
                const isActive = filter === option.key;
                return (
                  <button
                    key={option.key}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setFilter(option.key)}
                    className={`shrink-0 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-medium transition-colors duration-150 tabular-nums ${
                      isActive
                        ? 'bg-[#f2b705] text-[#11151d]'
                        : 'text-[#a4b2c6] hover:text-[#eef2f7]'
                    }`}
                  >
                    {option.label} ({toPersianDigits(option.count)})
                  </button>
                );
              })}
            </div>
          </div>

          <div
            data-testid="vehicle-grid"
            className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4"
          >
            {visibleVehicles.map((item) => (
              <VehicleCard
                key={item.id}
                item={item}
                onInspect={handleInspect}
                onDownload={handleDownloadSingle}
                onOpen3D={handleOpen3D}
              />
            ))}
          </div>
        </section>

        <CompareSection
          items={VEHICLES}
          leftId={compareLeftId}
          rightId={compareRightId}
          onChangeLeft={setCompareLeftId}
          onChangeRight={setCompareRightId}
          onInspect={handleInspect}
          onDownload={handleDownloadSingle}
        />

        <BlenderGuide />
      </main>

      <footer className="border-t border-[#1e2736] py-8">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 px-4 text-xs text-[#708098] sm:flex-row sm:px-6 lg:px-8">
          <span>گاراژ کانسپت — ۱۵ ماشین دریفت Low-Poly</span>
          <a href="#gallery" className="transition-colors hover:text-[#eef2f7]">
            بازگشت به بالا
          </a>
        </div>
      </footer>

      <LightboxModal
        item={activeItem}
        currentIndex={activeIndex}
        totalCount={lightboxList.length}
        onClose={handleCloseLightbox}
        onPrev={handlePrev}
        onNext={handleNext}
        onDownload={handleDownloadSingle}
        onOpen3D={handleOpen3D}
      />

      <Vehicle3DModal item={viewer3DVehicle} onClose={handleClose3D} />

      {notice && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-xl border border-[#34445e] bg-[#161e2c]/95 px-4 py-2.5 text-sm font-medium text-[#eef2f7] shadow-xl backdrop-blur-sm"
        >
          {notice}
        </div>
      )}
    </div>
  );
}
