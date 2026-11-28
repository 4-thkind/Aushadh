import { ArrowRight, Check, ChevronDown, CircleAlert, CircleHelp, ShieldCheck } from 'lucide-react';
import type { Check as CheckResult, Verdict } from '../../../../packages/core/types';

const titles: Record<string, string> = {
  COMPLETENESS: 'Required information',
  PARSE_INTEGRITY: 'Transcript clarity',
  PRESENTATION_MATCH: 'Medicine presentation',
  MASTER_UNVERIFIED: 'Pack review',
  PACK_SIZE: 'Units per strip',
  PRESCRIPTION_REQUIRED: 'Prescription details',
  PRESCRIPTION_MISMATCH: 'Prescription comparison',
  SCHEDULE_H1_REGISTER: 'H1 register details',
  SCHEDULE_X_RETENTION: 'Schedule X retention',
  EXPIRY: 'Batch expiry',
  DIRECTIONS: 'Label directions',
};

function CheckRow({ check }: { check: CheckResult }) {
  return (
    <div className={'check-row ' + check.severity.toLowerCase()}>
      <span className="check-symbol" aria-hidden="true">
        {check.severity === 'ALLOW' ? (
          <Check size={13} />
        ) : check.severity === 'CONFIRM' ? (
          <CircleHelp size={15} />
        ) : (
          <CircleAlert size={15} />
        )}
      </span>
      <div>
        <strong>{titles[check.id] ?? check.id.replaceAll('_', ' ').toLowerCase()}</strong>
        <p>{check.message}</p>
      </div>
    </div>
  );
}

export function ReviewChecks({
  verdict,
  allowed,
  saved,
  version,
  onReviewDetails,
}: {
  verdict: Verdict | null;
  allowed: boolean;
  saved: boolean;
  version: string;
  onReviewDetails: () => void;
}) {
  const attention = verdict?.checks.filter((check) => check.severity !== 'ALLOW') ?? [];
  const passed = verdict?.checks.filter((check) => check.severity === 'ALLOW') ?? [];
  const required = attention.filter(
    (check) => check.severity === 'BLOCK' || check.severity === 'CONFIRM',
  );
  return (
    <section className="card checks-card" aria-labelledby="review-heading">
      <div className="card-heading">
        <div className="section-title">
          <span className="step-number">02</span>
          <h2 id="review-heading">Review checks</h2>
        </div>
        <ShieldCheck size={19} />
      </div>
      <div className={'verdict-summary ' + (allowed ? 'ready' : 'pending')}>
        <span className="verdict-icon">
          {allowed ? <Check size={20} /> : <CircleAlert size={20} />}
        </span>
        <div>
          <strong>
            {saved
              ? 'Recorded and traceable'
              : allowed
                ? 'Ready for approval'
                : verdict
                  ? `${required.length} ${required.length === 1 ? 'detail needs' : 'details need'} attention`
                  : 'Waiting for a dispense'}
          </strong>
          <p>
            {saved
              ? 'This dispense has a permanent audit reference.'
              : allowed
                ? 'All required recording checks are complete.'
                : (verdict?.clarification ?? 'Checks appear as the transcript is captured.')}
          </p>
          {required.some((check) =>
            [
              'MASTER_UNVERIFIED',
              'PACK_SIZE',
              'PRESCRIPTION_REQUIRED',
              'SCHEDULE_H1_REGISTER',
              'SCHEDULE_X_RETENTION',
            ].includes(check.id),
          ) && (
            <button className="review-details-action" onClick={onReviewDetails}>
              Complete pack and prescription details <ArrowRight size={13} />
            </button>
          )}
        </div>
      </div>
      {attention.length > 0 && (
        <div className="checks-list">
          {attention.map((check) => (
            <CheckRow key={check.id} check={check} />
          ))}
        </div>
      )}
      {passed.length > 0 && (
        <details className="completed-checks">
          <summary>
            <span>
              <Check size={14} />
              {passed.length} checks completed
            </span>
            <ChevronDown size={15} />
          </summary>
          <div className="checks-list">
            {passed.map((check) => (
              <CheckRow key={check.id} check={check} />
            ))}
          </div>
        </details>
      )}
      <div className="checks-footer">
        <span>Versioned recording policy</span>
        <code>{version}</code>
      </div>
    </section>
  );
}
