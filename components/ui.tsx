"use client";

export const inputCls =
  "w-full border-b border-ink/30 bg-transparent py-2 text-[16px] outline-none transition-colors placeholder:text-ink-faint/80 focus:border-amber";

export function Field({
  label,
  children,
  className = "",
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={`block ${className}`}>
      <span className="font-sc text-[11px] text-ink-faint">{label}</span>
      {children}
    </label>
  );
}

export function Btn({
  children,
  onClick,
  disabled,
  tone = "ink",
  type = "button",
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  tone?: "ink" | "line" | "stamp";
  type?: "button" | "submit";
}) {
  const cls = tone === "ink" ? "btn-ink" : tone === "stamp" ? "btn-amber" : "btn-line";
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`${cls} btn-sm`}
    >
      {children}
    </button>
  );
}

export function Panel({ title, tag, children }: { title: string; tag?: string; children: React.ReactNode }) {
  return (
    <section aria-label={tag ? `${title}, ${tag}` : title}>{children}</section>
  );
}
