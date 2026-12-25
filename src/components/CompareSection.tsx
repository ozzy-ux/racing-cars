import { Download, Maximize2 } from 'lucide-react';
import { VehicleItem, resolveComparePair } from '../utils/vehicles';
import { VehicleImage } from './VehicleImage';

interface CompareSectionProps {
  items: VehicleItem[];
  leftId: string;
  rightId: string;
  onChangeLeft: (id: string) => void;
  onChangeRight: (id: string) => void;
  onInspect: (item: VehicleItem) => void;
  onDownload: (item: VehicleItem) => void;
}

export function CompareSection({
  items,
  leftId,
  rightId,
  onChangeLeft,
  onChangeRight,
  onInspect,
  onDownload,
}: CompareSectionProps) {
  const pair = resolveComparePair(items, leftId, rightId);
  if (!pair) {
    return null;
  }

  const [left, right] = pair;

  const panels: Array<{
    key: string;
    label: string;
    item: VehicleItem;
    selectedId: string;
    onChange: (id: string) => void;
    selectId: string;
  }> = [
    {
      key: 'left',
      label: 'ماشین اول',
      item: left,
      selectedId: left.id,
      onChange: onChangeLeft,
      selectId: 'compare-select-left',
    },
    {
      key: 'right',
      label: 'ماشین دوم',
      item: right,
      selectedId: right.id,
      onChange: onChangeRight,
      selectId: 'compare-select-right',
    },
  ];

  return (
    <section id="compare" className="scroll-mt-24 border-t border-[#1e2736] py-16">
      <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#eef2f7] sm:text-3xl text-balance">
            مقایسه کنار هم
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#9aa8bc]">
            هر دو ماشین رو کنار هم بذار تا تفاوت اندازه (کوچک تا سنگین)، هماهنگی رنگ‌بندی و
            سیلوئت دریفت قبل از مدلینگ در بلندر مشخص باشه.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {panels.map((panel) => (
          <div
            key={panel.key}
            className="flex flex-col overflow-hidden rounded-2xl border border-[#253042] bg-[#131924]"
          >
            <div className="flex flex-col gap-2 border-b border-[#202a3a] p-4 sm:flex-row sm:items-center sm:justify-between">
              <label
                htmlFor={panel.selectId}
                className="whitespace-nowrap text-xs font-medium text-[#9aa8bc]"
              >
                {panel.label}
              </label>
              <select
                id={panel.selectId}
                value={panel.selectedId}
                onChange={(event) => panel.onChange(event.target.value)}
                className="w-full rounded-lg border border-[#303f57] bg-[#0e131c] px-3 py-2 text-sm text-[#eef2f7] transition-colors hover:border-[#4b5f80] sm:w-64"
              >
                {items.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.titleFa} ({option.sizeLabel})
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => onInspect(panel.item)}
              className="group relative aspect-[4/3] w-full cursor-zoom-in overflow-hidden bg-[#0a0e15]"
              aria-label={`بزرگ‌نمایی ${panel.item.titleFa}`}
            >
              <VehicleImage
                src={panel.item.src}
                alt={`${panel.item.titleFa} — ${panel.item.titleEn}`}
                title={panel.item.titleFa}
                accentHex={panel.item.accentHex}
                className="transition-transform duration-300 group-hover:scale-[1.02]"
              />
            </button>

            <div className="flex flex-1 flex-col justify-between gap-4 p-5">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-lg font-semibold text-[#eef2f7]">{panel.item.titleFa}</h3>
                  <span className="text-xs text-[#9aa8bc] tabular-nums" dir="ltr">
                    {panel.item.estimatedTris} tris
                  </span>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#8f9eb4]">
                  <span>{panel.item.sizeLabel}</span>
                  <span aria-hidden="true" className="text-[#4a5a73]">
                    ·
                  </span>
                  <span>{panel.item.roleLabel}</span>
                  <span aria-hidden="true" className="text-[#4a5a73]">
                    ·
                  </span>
                  <span>{panel.item.modelingMethod}</span>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-[#b4c0d2]">
                  {panel.item.rearFocus}
                </p>
              </div>

              <div className="flex items-center justify-between border-t border-[#202a3a] pt-4">
                <button
                  type="button"
                  onClick={() => onInspect(panel.item)}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-medium text-[#eef2f7] transition-colors hover:text-[#f2b705]"
                >
                  <Maximize2 className="h-4 w-4" aria-hidden="true" />
                  <span>بررسی کامل</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDownload(panel.item)}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#2f3d54] bg-[#192130] px-3 py-1.5 text-xs font-medium text-[#eef2f7] transition-colors hover:border-[#4b5f80]"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>دانلود</span>
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
