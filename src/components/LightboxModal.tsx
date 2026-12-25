import { useEffect, useState } from 'react';
import {
  Box,
  ChevronLeft,
  ChevronRight,
  Download,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { has3DModel } from '../three/registry';
import { VehicleItem, toPersianDigits } from '../utils/vehicles';
import { VehicleImage } from './VehicleImage';

interface LightboxModalProps {
  item: VehicleItem | null;
  currentIndex: number;
  totalCount: number;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  onDownload: (item: VehicleItem) => void;
  onOpen3D?: (item: VehicleItem) => void;
}

export function LightboxModal({
  item,
  currentIndex,
  totalCount,
  onClose,
  onPrev,
  onNext,
  onDownload,
  onOpen3D,
}: LightboxModalProps) {
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    setZoomed(false);
  }, [item?.id]);

  useEffect(() => {
    if (!item) {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      } else if (event.key === 'ArrowRight') {
        onPrev();
      } else if (event.key === 'ArrowLeft') {
        onNext();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [item, onClose, onNext, onPrev]);

  if (!item) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#06090f]/90 p-3 backdrop-blur-sm sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lightbox-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-[#2a364b] bg-[#111722] shadow-2xl lg:flex-row">
        <div className="relative flex flex-1 flex-col bg-[#0a0e15] lg:min-h-[540px]">
          <div className="flex items-center justify-between gap-4 border-b border-[#1f293a] px-4 py-3">
            <div className="flex items-center gap-3 text-xs text-[#9aa8bc] tabular-nums">
              <span>
                {toPersianDigits(currentIndex + 1)} از {toPersianDigits(totalCount)}
              </span>
              <span aria-hidden="true" className="text-[#3f4f68]">
                ·
              </span>
              <span>{item.sizeLabel}</span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setZoomed((value) => !value)}
                aria-label={zoomed ? 'بازگشت به اندازه عادی' : 'بزرگ‌نمایی تصویر'}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#2a364b] bg-[#151d2b] px-3 py-1.5 text-xs font-medium text-[#eef2f7] transition-colors hover:border-[#495d7e]"
              >
                {zoomed ? (
                  <>
                    <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>۱۰۰٪</span>
                  </>
                ) : (
                  <>
                    <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>۱۷۵٪</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label="بستن نمایشگر"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#2a364b] bg-[#151d2b] text-[#eef2f7] transition-colors hover:border-[#f2b705] hover:text-[#f2b705]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="relative flex-1 overflow-auto p-3 sm:p-5">
            <div
              className={`mx-auto transition-transform duration-200 ${
                zoomed ? 'w-[175%] max-w-none cursor-zoom-out' : 'w-full max-w-3xl cursor-zoom-in'
              }`}
              onClick={() => setZoomed((value) => !value)}
            >
              <div className="aspect-[4/3] overflow-hidden rounded-xl bg-[#0e131c]">
                <VehicleImage
                  src={item.src}
                  alt={`${item.titleFa} — ${item.titleEn}`}
                  title={item.titleFa}
                  accentHex={item.accentHex}
                  className={zoomed ? 'object-contain' : 'object-cover'}
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-[#1f293a] px-4 py-3">
            <button
              type="button"
              onClick={onPrev}
              aria-label="ماشین قبلی"
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium text-[#d7e0ed] transition-colors hover:bg-[#192130] hover:text-[#f2b705]"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
              <span>قبلی</span>
            </button>

            <span className="hidden text-xs text-[#708098] sm:inline">
              کلیدهای جهت‌دار برای جابه‌جایی · Esc برای بستن
            </span>

            <button
              type="button"
              onClick={onNext}
              aria-label="ماشین بعدی"
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium text-[#d7e0ed] transition-colors hover:bg-[#192130] hover:text-[#f2b705]"
            >
              <span>بعدی</span>
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <aside className="flex w-full shrink-0 flex-col justify-between overflow-y-auto border-t border-[#1f293a] bg-[#131924] p-6 lg:w-[340px] lg:border-s lg:border-t-0">
          <div>
            <div className="flex items-center gap-2 text-xs text-[#9aa8bc]">
              <span>{item.roleLabel}</span>
              <span aria-hidden="true" className="text-[#4a5a73]">
                ·
              </span>
              <span>{item.modelingMethod}</span>
            </div>

            <h2
              id="lightbox-title"
              className="mt-2 text-2xl font-bold leading-tight text-[#eef2f7]"
            >
              {item.titleFa}
            </h2>
            <p
              className="mt-1 text-right text-xs text-[#7c8ca4]"
              style={{ fontFamily: 'var(--font-latin)' }}
              dir="ltr"
            >
              {item.titleEn}
            </p>

            <p className="mt-4 text-sm leading-relaxed text-[#c4cfdf]">{item.summary}</p>

            <div className="mt-5 border-t border-[#222d40] pt-4">
              <h3 className="text-xs font-semibold text-[#9aa8bc]">جزئیات مدلینگ در بلندر</h3>
              <ul className="mt-3 space-y-2.5 text-sm leading-relaxed text-[#d4dde9]">
                {item.baseParts.map((part) => (
                  <li key={part} className="flex items-start gap-2.5">
                    <span
                      className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#f2b705]"
                      aria-hidden="true"
                    />
                    <span>{part}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-5 border-t border-[#222d40] pt-4">
              <h3 className="text-xs font-semibold text-[#9aa8bc]">نکته نمای عقب در مسابقه</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#b4c0d2]">{item.rearFocus}</p>
            </div>

            <div className="mt-5 flex items-baseline justify-between border-t border-[#222d40] pt-4 text-xs">
              <span className="text-[#9aa8bc]">تخمین مثلث‌ها (Tris)</span>
              <span
                className="font-semibold text-[#eef2f7] tabular-nums"
                style={{ fontFamily: 'var(--font-latin)' }}
                dir="ltr"
              >
                {item.estimatedTris}
              </span>
            </div>
          </div>

          <div className="mt-6 flex flex-col gap-2.5">
            {has3DModel(item.id) && onOpen3D && (
              <button
                type="button"
                onClick={() => onOpen3D(item)}
                className="inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-[#f2b705]/50 bg-[#f2b705]/15 px-5 py-3 text-sm font-semibold text-[#f2b705] transition-colors duration-150 hover:bg-[#f2b705] hover:text-[#11151d]"
              >
                <Box className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>نمایش مدل سه‌بعدی (Three.js)</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onDownload(item)}
              className="inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#f2b705] px-5 py-3 text-sm font-semibold text-[#11151d] transition-colors duration-150 hover:bg-[#ffca28]"
            >
              <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>دانلود این تصویر</span>
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
