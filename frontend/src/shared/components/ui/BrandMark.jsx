import { shortName } from '../../config/brand.js';

export function BrandMark() {
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <img
        src="/brand/logo-192.png"
        alt=""
        width="36"
        height="36"
        className="h-9 w-9 shrink-0"
      />
      <span className="truncate text-[14px] font-semibold text-ink">
        {shortName}
      </span>
    </span>
  );
}
