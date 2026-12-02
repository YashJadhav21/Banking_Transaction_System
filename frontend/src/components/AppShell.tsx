import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../auth';
import { initials } from '../format';
import { MODULES, moduleFor } from '../navigation';

/**
 * The console frame: top bar (brand, module tabs, business date, user) and the
 * current module's menu on the left. The page itself is rendered by <Outlet />.
 */
export function AppShell() {
  const { pathname, search } = useLocation();
  const { user } = useAuth();
  const active = moduleFor(pathname);
  const visibleModules = MODULES.filter((m) => !m.supervisorOnly || user?.role === 'SUPERVISOR');

  return (
    <>
      <header className="topbar">
        <Link to="/" className="brand" style={{ color: '#ffffff', textDecoration: 'none' }}>
          <BrandMark />
          <div>
            <div className="brand-name">TPS Core Banking</div>
            <div className="brand-sub">Transaction Processing System</div>
          </div>
        </Link>

        <nav className="module-tabs" aria-label="Modules">
          {visibleModules.map((module) => (
            <Link key={module.label} to={module.to} className={module === active ? 'active' : ''}>
              {module.label}
            </Link>
          ))}
        </nav>

        <div className="topbar-right">
          <div className="topbar-info">
            <small>Business date</small>
            {new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
          </div>
          <div className="topbar-info">
            <small>Branch</small>
            Head Office (0001)
          </div>
          <UserChip />
        </div>
      </header>

      <div className="shell">
        <aside className="side-menu" aria-label={`${active.menuTitle} menu`}>
          <div className="menu-title">{active.menuTitle}</div>
          {active.menu.map((item) => (
            <MenuLink key={item.to} to={item.to} label={item.label} currentPath={pathname} currentSearch={search} />
          ))}
        </aside>
        <main className="workspace">
          <Outlet />
        </main>
      </div>
    </>
  );
}

/**
 * A menu link is active when the path matches exactly (and, for links with a query
 * such as "?type=DEPOSIT", the query matches too). On detail pages such as
 * /customers/12 no menu item is highlighted; the module tab still is.
 */
function MenuLink({ to, label, currentPath, currentSearch }: {
  to: string; label: string; currentPath: string; currentSearch: string;
}) {
  const [path, query] = to.split('?');
  const isActive = query ? currentPath === path && currentSearch === `?${query}` : currentPath === path;
  return (
    <NavLink to={to} className={() => (isActive ? 'active' : '')} end>
      {label}
    </NavLink>
  );
}

function UserChip() {
  const { user, logout } = useAuth();
  if (!user) return null;
  return (
    <div className="user-chip">
      <div className="avatar" aria-hidden="true">{initials(user.displayName)}</div>
      <div className="topbar-info" style={{ textAlign: 'left' }}>
        {user.displayName}
        <small>{user.role === 'SUPERVISOR' ? 'Supervisor' : 'Teller'} · {user.username}</small>
      </div>
      <button className="logout" onClick={() => logout()}>Log out</button>
    </div>
  );
}

/** A simple bank-building mark, drawn in SVG (no image files needed). */
function BrandMark() {
  return (
    <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="4" fill="#ffffff" />
      <path d="M6 13 16 7l10 6v2H6z M8 17h3v7H8z M14.5 17h3v7h-3z M21 17h3v7h-3z M6 25h20v2H6z" fill="#16325a" />
    </svg>
  );
}
