import { VehicleItem, formatDownloadName } from './vehicles';

export function triggerSingleDownload(item: VehicleItem): void {
  const link = document.createElement('a');
  link.href = item.src;
  link.download = formatDownloadName(item);
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export async function downloadAllVehicles(
  items: VehicleItem[],
  onProgress?: (completed: number, total: number) => void
): Promise<number> {
  const total = items.length;
  for (let i = 0; i < total; i += 1) {
    triggerSingleDownload(items[i]);
    if (onProgress) {
      onProgress(i + 1, total);
    }
    if (i < total - 1) {
      await new Promise((resolve) => window.setTimeout(resolve, 260));
    }
  }
  return total;
}
