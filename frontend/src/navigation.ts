// The console's modules (top bar) and each module's menu (left side).
// The active module is the one whose path prefix matches the current URL.

export interface MenuItem {
  label: string;
  to: string;
}

export interface Module {
  label: string;
  /** Where the top-bar tab goes. */
  to: string;
  /** URLs starting with these belong to this module. */
  prefixes: string[];
  menuTitle: string;
  menu: MenuItem[];
  /** Only supervisors (branch managers) see this module. The server enforces the same rule. */
  supervisorOnly?: boolean;
}

export const MODULES: Module[] = [
  {
    label: 'Dashboard',
    to: '/',
    prefixes: ['/dashboard'],
    menuTitle: 'Quick actions',
    menu: [
      { label: 'Cash deposit', to: '/transactions/post?type=DEPOSIT' },
      { label: 'Cash withdrawal', to: '/transactions/post?type=WITHDRAWAL' },
      { label: 'Fund transfer', to: '/transactions/post?type=TRANSFER' },
      { label: 'New customer', to: '/customers/new' },
      { label: 'Open account', to: '/accounts/open' },
    ],
  },
  {
    label: 'Customers',
    to: '/customers',
    prefixes: ['/customers'],
    menuTitle: 'Customers',
    menu: [
      { label: 'Customer search', to: '/customers' },
      { label: 'New customer', to: '/customers/new' },
    ],
  },
  {
    label: 'Accounts',
    to: '/accounts',
    prefixes: ['/accounts'],
    menuTitle: 'Accounts',
    menu: [
      { label: 'Account search', to: '/accounts' },
      { label: 'Open account', to: '/accounts/open' },
    ],
  },
  {
    label: 'Transactions',
    to: '/transactions',
    prefixes: ['/transactions'],
    menuTitle: 'Transactions',
    menu: [
      { label: 'Cash deposit', to: '/transactions/post?type=DEPOSIT' },
      { label: 'Cash withdrawal', to: '/transactions/post?type=WITHDRAWAL' },
      { label: 'Fund transfer', to: '/transactions/post?type=TRANSFER' },
      { label: 'Transaction enquiry', to: '/transactions' },
    ],
  },
  {
    label: 'Exceptions',
    to: '/exceptions',
    prefixes: ['/exceptions'],
    menuTitle: 'Exceptions',
    menu: [
      { label: 'Exception queue', to: '/exceptions' },
    ],
  },
  {
    label: 'Reports',
    to: '/reports/top-accounts',
    prefixes: ['/reports'],
    menuTitle: 'Reports',
    supervisorOnly: true,
    menu: [
      { label: 'Top accounts by volume', to: '/reports/top-accounts' },
      { label: 'Failures by reason', to: '/reports/failures' },
      { label: 'Daily amount by type', to: '/reports/daily-amounts' },
      { label: 'Accounts above N transactions', to: '/reports/busy-accounts' },
      { label: 'Customer transaction history', to: '/reports/customer-history' },
    ],
  },
];

/** The module a URL belongs to. "/" and unknown paths belong to the dashboard. */
export function moduleFor(pathname: string): Module {
  return MODULES.find((m) => m.prefixes.some((prefix) => pathname.startsWith(prefix))) ?? MODULES[0];
}
