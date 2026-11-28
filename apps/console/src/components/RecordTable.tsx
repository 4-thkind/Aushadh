import { FileText, RotateCcw } from 'lucide-react';
import type { LedgerRow } from '../../../../packages/core/types';
import { Badge, Empty } from './primitives';
export function RecordTable({
  rows,
  onRetract,
}: {
  rows: LedgerRow[];
  onRetract: (row: LedgerRow) => void;
}) {
  return rows.length ? (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Medicine / recorded</th>
            <th>Batch & expiry</th>
            <th>Quantity</th>
            <th>Patient / prescriber</th>
            <th>Status</th>
            <th>Record</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.payload.id}>
              <td>
                <strong>
                  {r.payload.drug!.name} <span className="soft">{r.payload.drug!.strength}</span>
                </strong>
                <small>
                  {new Date(r.payload.createdAt).toLocaleString('en-IN', {
                    timeZone: 'Asia/Kolkata',
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                </small>
              </td>
              <td>
                <code>{r.payload.candidate!.fields.batch!.value}</code>
                <small>{r.payload.candidate!.fields.expiry!.value}</small>
              </td>
              <td>
                {r.payload.candidate!.fields.quantity!.value.amount}{' '}
                {r.payload.candidate!.fields.quantity!.value.unit}
              </td>
              <td>
                {r.payload.context!.patient || 'Not captured'}
                <small>{r.payload.context!.prescriber || 'Not captured'}</small>
              </td>
              <td>
                <Badge kind={r.retracted ? 'danger' : r.payload.override ? 'warning' : 'success'}>
                  {r.retracted ? 'Retracted' : r.payload.override ? 'Reviewed' : 'Recorded'}
                </Badge>
              </td>
              <td>
                <div className="row-actions">
                  <a
                    title="Open full label"
                    aria-label={`Label for ${r.payload.drug!.name}`}
                    href={'/api/label/' + r.payload.id + '.pdf'}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <FileText size={16} />
                  </a>
                  {!r.retracted && (
                    <button
                      title="Retract record"
                      aria-label={`Retract ${r.payload.drug!.name}`}
                      onClick={() => onRetract(r)}
                    >
                      <RotateCcw size={15} />
                    </button>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <Empty
      title="The register starts here"
      detail="Committed dispenses will appear here with their batch, prescription context and audit reference."
    />
  );
}
