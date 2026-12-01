import { formatNumber } from '../format';

interface Props {
  page: number;   // starts at 0
  size: number;
  total: number;
  onPageChange: (page: number) => void;
}

/** "Showing 26–50 of 1,000"  [Previous] Page 2 of 40 [Next] */
export function Pagination({ page, size, total, onPageChange }: Props) {
  const pageCount = Math.max(1, Math.ceil(total / size));
  const first = total === 0 ? 0 : page * size + 1;
  const last = Math.min(total, (page + 1) * size);

  return (
    <div className="pagination">
      <span>
        Showing {formatNumber(first)}–{formatNumber(last)} of {formatNumber(total)}
      </span>
      <div className="controls">
        <button disabled={page === 0} onClick={() => onPageChange(page - 1)}>
          Previous
        </button>
        <span>
          Page {page + 1} of {formatNumber(pageCount)}
        </span>
        <button disabled={page + 1 >= pageCount} onClick={() => onPageChange(page + 1)}>
          Next
        </button>
      </div>
    </div>
  );
}
