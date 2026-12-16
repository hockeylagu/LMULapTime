import { TablePagination } from '../../../common/table/TablePagination.js';

export interface CompareLapPagination { page: number; pageSize: number; total: number; onPageChange: (page: number) => void; }

/** The server's pages of laps, in the site's pagination; held while a page loads. One page needs none. */
export function CompareLapPaginationControls({ pagination, loading }: { pagination: CompareLapPagination; loading: boolean }) {
  const { page, pageSize, total, onPageChange } = pagination;
  if (total <= pageSize) return null;
  const start = (page - 1) * pageSize;
  return (
    <div className="px-4 pb-3">
      <TablePagination page={page} pageCount={Math.ceil(total / pageSize)} start={start} end={Math.min(total, start + pageSize)} total={total}
        noun="laps" label="Lap pages" onPageChange={onPageChange} disabled={loading} />
    </div>
  );
}
