export function Card({ children, className = '' }) {
  return (
    <div
      className={`rounded-base border border-border bg-surface p-4 md:p-6 ${className}`}
    >
      {children}
    </div>
  );
}
