import { shortName } from '../../config/brand.js';

export function BrandMark({ subtitle }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-2.5">
      <img
        src="/brand/logo-192.png"
        alt=""
        width="36"
        height="36"
        className="h-9 w-9 shrink-0"
      />
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-[14px] font-semibold leading-tight text-ink">
          {shortName}
        </span>
        {subtitle && (
          <span className="truncate font-mono text-[11px] leading-tight text-text-muted">
            {subtitle}
          </span>
        )}
      </span>
    </span>
  );
}
