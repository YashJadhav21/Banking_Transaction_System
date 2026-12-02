import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { RequireLogin, RequireSupervisor } from './auth';
import { AppShell } from './components/AppShell';
import { PageHeader } from './components/PageHeader';
import { AccountListPage } from './pages/accounts/AccountListPage';
import { AccountPage } from './pages/accounts/AccountPage';
import { OpenAccountPage } from './pages/accounts/OpenAccountPage';
import { CustomerListPage } from './pages/customers/CustomerListPage';
import { CustomerProfilePage } from './pages/customers/CustomerProfilePage';
import { NewCustomerPage } from './pages/customers/NewCustomerPage';
import { DashboardPage } from './pages/DashboardPage';
import { ExceptionsPage } from './pages/ExceptionsPage';
import { LoginPage } from './pages/LoginPage';
import { ReportPage } from './pages/reports/ReportPage';
import { PostTransactionPage } from './pages/transactions/PostTransactionPage';
import { TransactionDetailPage } from './pages/transactions/TransactionDetailPage';
import { TransactionEnquiryPage } from './pages/transactions/TransactionEnquiryPage';

/** Every page and its URL. Everything except /login needs a logged-in staff member; reports need a supervisor. */
export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<RequireLogin><AppShell /></RequireLogin>}>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/customers" element={<CustomerListPage />} />
        <Route path="/customers/new" element={<NewCustomerPage />} />
        <Route path="/customers/:customerId" element={<CustomerProfilePage />} />
        <Route path="/accounts" element={<AccountListPage />} />
        <Route path="/accounts/open" element={<OpenAccountPage />} />
        <Route path="/accounts/:accountId" element={<AccountPage />} />
        <Route path="/transactions" element={<TransactionEnquiryPage />} />
        <Route path="/transactions/post" element={<PostTransactionPage />} />
        <Route path="/transactions/:transactionId" element={<TransactionDetailPage />} />
        <Route path="/exceptions" element={<ExceptionsPage />} />
        <Route path="/reports" element={<Navigate to="/reports/top-accounts" replace />} />
        <Route path="/reports/:report" element={<RequireSupervisor><ReportPage /></RequireSupervisor>} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}

function NotFound() {
  return (
    <>
      <PageHeader title="Page not found" description="The address you opened does not exist." />
      <Link to="/">Return to the dashboard</Link>
    </>
  );
}
