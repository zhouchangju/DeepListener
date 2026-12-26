import type { ComponentProps, ReactNode } from "react";

type Content = { children: ReactNode };

export function Page({ children, className = "", ...props }: ComponentProps<"div">) {
  return (
    <div className={`dl-page container ${className}`} {...props}>
      {children}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="dl-header">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions}
    </header>
  );
}

export function Section({ title, children }: Content & { title: ReactNode }) {
  return (
    <section className="dl-section">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

export function FilterBar({ children }: Content) {
  return <div className="dl-filters">{children}</div>;
}

export function EmptyState({ children }: Content) {
  return (
    <div role="status" className="dl-empty">
      {children}
    </div>
  );
}

export function ErrorState({ children }: Content) {
  return (
    <div role="alert" className="dl-error">
      {children}
    </div>
  );
}

export function SaveStatus({
  children,
  warning,
  onRetry,
}: Content & {
  warning?: boolean;
  onRetry?: () => void;
}) {
  return onRetry ? (
    <button
      type="button"
      className="dl-save"
      data-warning={warning}
      aria-live="polite"
      onClick={onRetry}
    >
      {children}
    </button>
  ) : (
    <small className="dl-save" data-warning={warning} role="status">
      {children}
    </small>
  );
}

export function WorkspaceLayout({ children, sidebar }: Content & { sidebar?: ReactNode }) {
  return (
    <div className={sidebar ? "dl-workspace" : "dl-focus"}>
      {children}
      {sidebar}
    </div>
  );
}
