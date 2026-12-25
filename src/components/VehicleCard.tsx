import { Download, Maximize2 } from 'lucide-react';
import { VehicleItem } from '../utils/vehicles';
import { VehicleImage } from './VehicleImage';

interface VehicleCardProps {
  item: VehicleItem;
  onInspect: (item: VehicleItem) => void;
  onDownload: (item: VehicleItem) => void;
}

export function VehicleCard({ item, onInspect, onDownload }: VehicleCardProps) {
  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-[#253042] bg-[#131924] transition-colors duration-200 hover:border-[#374863]">
      <button
        type="button"
        onClick={() => onInspect(item)}
        className="relative block aspect-[4/3] w-full cursor-zoom-in overflow-hidden bg-[#0f141e] text-start"
        aria-label={`بزرگ‌نمایی ${item.titleFa}`}
      >
        <VehicleImage
          src={item.src}
          alt={`${item.titleFa} — ${item.titleEn}`}
          title={item.titleFa}
          accentHex={item.accentHex}
          className="transition-transform duration-300 ease-out group-hover:scale-[1.03]"
        />
        <span className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/55 to-transparent opacity-0 transition-opacity duration-200 group-hover:opacity-100" />
        <span className="pointer-events-none absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-lg bg-[#0c1017]/85 px-2.5 py-1.5 text-xs font-medium text-[#eef2f7] opacity-0 backdrop-blur-sm transition-opacity duration-200 group-hover:opacity-100">
          <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>بزرگ‌نمایی</span>
        </span>
      </button>

      <div className="flex flex-1 flex-col p-4">
        <div className="min-w-0">
          <h3 className="truncate text-base font-semibold leading-snug text-[#eef2f7]">
            {item.titleFa}
          </h3>
          <p
            className="mt-0.5 truncate text-right text-xs text-[#7c8ca4]"
            style={{ fontFamily: 'var(--font-latin)' }}
            dir="ltr"
          >
            {item.titleEn}
          </p>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-[#9aa8bc]">
          <span>{item.sizeLabel}</span>
          <span aria-hidden="true" className="text-[#4a5a73]">
            ·
          </span>
          <span>{item.roleLabel}</span>
        </div>

        <p className="mt-2.5 flex-1 text-xs leading-relaxed text-[#b4c0d2]">
          {item.summary}
        </p>

        <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#202a3a] pt-3">
          <button
            type="button"
            onClick={() => onInspect(item)}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-1.5 py-1 text-xs font-medium text-[#eef2f7] transition-colors duration-150 hover:text-[#f2b705]"
          >
            <Maximize2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>جزئیات</span>
          </button>

          <button
            type="button"
            onClick={() => onDownload(item)}
            aria-label={`دانلود تصویر ${item.titleFa}`}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#2f3d54] bg-[#192130] px-3 py-1.5 text-xs font-medium text-[#eef2f7] transition-colors duration-150 hover:border-[#4b5f80] hover:bg-[#222d42]"
          >
            <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>دانلود</span>
          </button>
        </div>
      </div>
    </article>
  );
}
