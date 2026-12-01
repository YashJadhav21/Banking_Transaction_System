import type { ReactNode } from 'react';
import { Empty } from './Feedback';

export interface Column<T> {
  header: string;
  /** What to show in the cell for one row. */
  cell: (row: T) => ReactNode;
  /** Numbers and amounts are right-aligned. */
  numeric?: boolean;
  /** Long text (reasons, details) may wrap onto several lines. */
  wrap?: boolean;
}

interface Props<T> {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string | number;
  /** Makes rows clickable (e.g. open the details page). */
  onRowClick?: (row: T) => void;
  emptyText?: string;
  /** Optional totals row at the bottom. */
  footer?: ReactNode;
}

/**
 * The standard data grid used on every list page, so all tables look and behave
 * the same: header row, zebra rows, right-aligned amounts, optional row click.
 */
export function DataTable<T>({ columns, rows, rowKey, onRowClick, emptyText = 'No records found.', footer }: Props<T>) {
  if (rows.length === 0) {
    return <Empty text={emptyText} />;
  }
  return (
    <div className="table-wrap">
      <table className="grid-table">
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.header} className={column.numeric ? 'num' : undefined}>{column.header}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={rowKey(row)}
              className={onRowClick ? 'clickable' : undefined}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
            >
              {columns.map((column) => (
                <td key={column.header} className={column.numeric ? 'num' : column.wrap ? 'wrap' : undefined}>
                  {column.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {footer && <tfoot>{footer}</tfoot>}
      </table>
    </div>
  );
}
