import { useState, useMemo, useEffect } from "react";
import AdminIcon from "./AdminIcon.jsx";
import { Empty } from "../ui.jsx";

export default function AdminTable({ rows, columns, rowKey = "id", empty = "No matching records", resetKey = "", defaultPageSize = 10 }) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(defaultPageSize);
  const [sort, setSort] = useState(null);

  useEffect(() => setPage(1), [resetKey, pageSize]);

  const sortedRows = useMemo(() => {
    const column = columns.find((item) => item.key === sort?.key);
    if (!column?.sortValue) return rows;
    return [...rows].sort((a, b) => {
      const x = column.sortValue(a);
      const y = column.sortValue(b);
      const result = typeof x === "number" && typeof y === "number"
        ? x - y
        : String(x ?? "").localeCompare(String(y ?? ""), undefined, { numeric: true });
      return sort.direction === "asc" ? result : -result;
    });
  }, [rows, columns, sort]);

  const pages = Math.max(1, Math.ceil(sortedRows.length / pageSize));
  const current = Math.min(page, pages);
  const start = (current - 1) * pageSize;
  const visible = sortedRows.slice(start, start + pageSize);

  function toggleSort(key) {
    setSort((previous) => ({ key, direction: previous?.key === key && previous.direction === "asc" ? "desc" : "asc" }));
    setPage(1);
  }

  return (
    <div className="admin-data-table">
      {columns.some((column) => column.sortValue) && <label className="admin-mobile-sort">Sort by
        <select aria-label="Sort records" value={sort ? `${sort.key}:${sort.direction}` : ""} onChange={(event) => {
          if (event.target.value) {
            const [key, direction] = event.target.value.split(":");
            setSort({ key, direction });
          } else setSort(null);
          setPage(1);
        }}>
          <option value="">Default order</option>
          {columns.filter((column) => column.sortValue).flatMap((column) => [
            <option key={`${column.key}:asc`} value={`${column.key}:asc`}>{column.label} ↑</option>,
            <option key={`${column.key}:desc`} value={`${column.key}:desc`}>{column.label} ↓</option>,
          ])}
        </select>
      </label>}
      {visible.length ? <div className="table-wrap"><table className="table">
        <thead><tr>{columns.map((column) => <th key={column.key} className={column.className} aria-sort={sort?.key === column.key ? (sort.direction === "asc" ? "ascending" : "descending") : undefined}>
          {column.sortValue ? <button className="admin-sort" type="button" onClick={() => toggleSort(column.key)}>{column.label}<AdminIcon name={sort?.key === column.key ? "down" : "sort"} className={sort?.key === column.key && sort.direction === "asc" ? "sort-up" : ""} /></button> : column.label}
        </th>)}</tr></thead>
        <tbody>{visible.map((row) => <tr key={row[rowKey]}>{columns.map((column) => <td key={column.key} className={column.className} data-label={column.label}><div className="admin-cell-content">{column.render ? column.render(row) : row[column.key]}</div></td>)}</tr>)}</tbody>
      </table></div> : <Empty title={empty} />}
      <div className="admin-table-footer">
        <span>{sortedRows.length ? `Showing ${start + 1}–${Math.min(start + pageSize, sortedRows.length)} of ${sortedRows.length}` : "0 records"}</span>
        <div><label className="admin-page-size">Rows <select aria-label="Rows per page" value={pageSize} onChange={(event) => setPageSize(Number(event.target.value))}>{[5, 10, 25, 50].map((size) => <option key={size}>{size}</option>)}</select></label>
          <button className="admin-icon-button" type="button" aria-label="Previous page" disabled={current <= 1} onClick={() => setPage(current - 1)}><AdminIcon name="back" /></button>
          <span className="admin-page-number">{current} / {pages}</span>
          <button className="admin-icon-button" type="button" aria-label="Next page" disabled={current >= pages} onClick={() => setPage(current + 1)}><AdminIcon name="chevron" /></button>
        </div>
      </div>
    </div>
  );
}
