import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { flexRender, getCoreRowModel, getFilteredRowModel, getSortedRowModel, useReactTable } from '@tanstack/react-table'
import { api } from '../api'
import './results.css'
import QuizoraObject from './QuizoraObject'

const columns = [
  { accessorKey: 'name', header: 'Name' },
  { accessorKey: 'email', header: 'Email' },
  { accessorKey: 'role', header: 'Role' },
  { accessorKey: 'quizCount', header: 'Quizzes' },
  { accessorKey: 'createdAt', header: 'Joined', cell: ({ getValue }) => new Date(getValue()).toLocaleDateString() },
]
const empty = []

export default function AdminPage() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('')
  // oxlint-disable-next-line react/incompatible-library -- TanStack Table supplies the interactive row model.
  const table = useReactTable({
    data: data?.accounts ?? empty,
    columns,
    state: { globalFilter: filter },
    onGlobalFilterChange: setFilter,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
  })

  useEffect(() => {
    const controller = new AbortController()
    api('/admin/overview', { auth: true, signal: controller.signal })
      .then(setData)
      .catch((failure) => { if (!controller.signal.aborted) setError(failure.message) })
    return () => controller.abort()
  }, [])

  return (
    <div className="join-card results admin-studio">
      <header className="admin-hero">
        <div><span className="eyebrow">QUIZORA / PLATFORM CONTROL</span><h1>Admin control centre</h1><p>Manage accounts, monitor platform activity and keep your assessment environment healthy.</p><span className="admin-health-pill"><i /> System operational</span></div>
        <QuizoraObject kind="admin" />
      </header>
      {!data && <p role="status">{error || 'Loading…'}</p>}
      {data && (
        <>
          <div className="stats">
            {Object.entries({ Accounts: data.accounts.length, Quizzes: data.totals.quizzes,
              Sessions: data.totals.sessions, Submissions: data.totals.submissions }).map(([label, value]) => (
              <div className="stat" key={label}>
                <div className="stat-number">{value}</div>
                <div className="stat-label">{label}</div>
              </div>
            ))}
          </div>
          <input aria-label="Search accounts" placeholder="Search accounts" value={filter} onChange={(event) => setFilter(event.target.value)} />
          <div className="table-wrap">
            <table className="results-table">
              <thead>
                {table.getHeaderGroups().map((group) => (
                  <tr key={group.id}>
                    {group.headers.map((header) => (
                      <th key={header.id} scope="col" aria-sort={
                        { asc: 'ascending', desc: 'descending' }[header.column.getIsSorted()] || 'none'
                      }>
                        <button className="small secondary" onClick={header.column.getToggleSortingHandler()}>
                          {flexRender(header.column.columnDef.header, header.getContext())}
                        </button>
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody>
                {table.getRowModel().rows.map((row) => (
                  <tr key={row.id}>
                    {row.getVisibleCells().map((cell) => (
                      <td key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!table.getRowModel().rows.length && <p>No matching accounts.</p>}
        </>
      )}
      <Link className="link" to="/teacher/dashboard">Back to dashboard</Link>
    </div>
  )
}
