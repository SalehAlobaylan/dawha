import type { ReactNode } from "react";

interface SectionHeadingProps {
  eyebrow: string;
  title: string;
  description?: string;
  subtitle?: string;
  action?: ReactNode;
  onAction?: () => void;
}

export function SectionHeading({
  eyebrow,
  title,
  description,
  subtitle,
  action,
  onAction,
}: SectionHeadingProps) {
  const copy = description ?? subtitle;
  return (
    <div className="section-heading">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h2>{title}</h2>
        {copy ? <p>{copy}</p> : null}
      </div>
      {typeof action === "string" ? (
        <button className="text-button" type="button" onClick={onAction}>
          {action}
          <ArrowIcon />
        </button>
      ) : (
        action ?? null
      )}
    </div>
  );
}

function ArrowIcon() {
  return <span aria-hidden="true">←</span>;
}
