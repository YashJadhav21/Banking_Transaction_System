import { Fragment, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

export interface Crumb {
  label: string;
  /** Omit for the current page (the last crumb). */
  to?: string;
}

interface Props {
  title: string;
  description?: string;
  /** "Home / Customers / Meera Nair". Home is added automatically. */
  breadcrumb?: Crumb[];
  /** Buttons shown on the right. */
  actions?: ReactNode;
}

export function PageHeader({ title, description, breadcrumb = [], actions }: Props) {
  const crumbs: Crumb[] = [{ label: 'Home', to: '/' }, ...breadcrumb];
  return (
    <>
      <nav className="breadcrumb" aria-label="Breadcrumb">
        {crumbs.map((crumb, index) => (
          <Fragment key={index}>
            {index > 0 && <span className="sep">/</span>}
            {crumb.to ? <Link to={crumb.to}>{crumb.label}</Link> : <span>{crumb.label}</span>}
          </Fragment>
        ))}
      </nav>
      <div className="page-header">
        <div>
          <h1>{title}</h1>
          {description && <p>{description}</p>}
        </div>
        {actions && <div className="actions no-print">{actions}</div>}
      </div>
    </>
  );
}
