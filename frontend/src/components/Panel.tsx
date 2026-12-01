import type { ReactNode } from 'react';

interface Props {
  title?: string;
  /** Small grey text next to the title, e.g. "last 30 days". */
  subtitle?: string;
  /** Controls on the right of the title (buttons, links). */
  actions?: ReactNode;
  /** true = no inner padding, for tables and toolbars that touch the edges. */
  flush?: boolean;
  className?: string;
  children: ReactNode;
}

/** A titled white box. Every section of every page is a Panel. */
export function Panel({ title, subtitle, actions, flush = false, className = '', children }: Props) {
  return (
    <section className={`panel ${className}`}>
      {title && (
        <div className="panel-header">
          <h2>
            {title}
            {subtitle && <span className="panel-sub">{subtitle}</span>}
          </h2>
          {actions && <div className="actions no-print">{actions}</div>}
        </div>
      )}
      <div className={flush ? 'panel-body flush' : 'panel-body'}>{children}</div>
    </section>
  );
}
