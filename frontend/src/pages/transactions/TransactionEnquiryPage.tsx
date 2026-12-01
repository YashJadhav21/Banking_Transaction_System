import { useNavigate } from 'react-router-dom';
import { PageHeader } from '../../components/PageHeader';
import { Panel } from '../../components/Panel';
import { TransactionSearch } from '../../components/TransactionSearch';

/** Search every transaction: successful, rejected and failed. */
export function TransactionEnquiryPage() {
  const navigate = useNavigate();
  return (
    <>
      <PageHeader
        title="Transaction enquiry"
        description="Search all transactions by reference, account, type, status, reason or date. Open a row for its audit trail."
        breadcrumb={[{ label: 'Transactions' }]}
        actions={<button className="primary" onClick={() => navigate('/transactions/post?type=DEPOSIT')}>Post transaction</button>}
      />
      <Panel flush>
        <TransactionSearch />
      </Panel>
    </>
  );
}
