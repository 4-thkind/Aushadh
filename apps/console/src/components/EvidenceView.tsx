import { FlaskConical, ArrowRight, ArrowDownToLine } from 'lucide-react';
import { Badge } from './primitives';
export function EvidenceView({
  evalReport,
  ruleData,
  saveJson,
}: {
  evalReport: any;
  ruleData: any;
  saveJson: (value: unknown, name: string) => void;
}) {
  return (
    <>
      <section className="lab-banner">
        <FlaskConical size={40} strokeWidth={1} />
        <div>
          <p className="eyebrow">NO MAGIC NUMBERS</p>
          <h2>The claims should survive a test.</h2>
          <p>
            Measured on the bundled synthetic corpus. This is an engineering check, not clinical
            validation.
          </p>
        </div>
      </section>
      {evalReport && (
        <>
          <div className="metric-grid four">
            <div className="metric-card">
              <span>UTTERANCES</span>
              <strong>{evalReport.utterances}</strong>
              <p>Bundled synthetic cases</p>
            </div>
            <div className="metric-card">
              <span>EXACT FIELDS</span>
              <strong>{(evalReport.exactFieldAccuracy * 100).toFixed(1)}%</strong>
              <p>Against explicit expected values</p>
            </div>
            <div className="metric-card">
              <span>SILENT WRONG</span>
              <strong className={evalReport.silentWrong === 0 ? 'green' : 'red'}>
                {evalReport.silentWrong}
              </strong>
              <p>Incorrect high-confidence fields</p>
            </div>
            <div className="metric-card">
              <span>REPLAY IDENTITY</span>
              <strong>
                {evalReport.replayIdentical}/{evalReport.replayTotal}
              </strong>
              <p>Same inputs and frozen clock</p>
            </div>
          </div>
          <section className="card">
            <div className="card-heading">
              <h2>Evaluation record</h2>
              <Badge kind={evalReport.passed ? 'success' : 'danger'}>
                {evalReport.passed ? 'Gates passed' : 'Review failures'}
              </Badge>
            </div>
            <div className="eval-details">
              <p>
                Generated <strong>{new Date(evalReport.generatedAt).toLocaleString()}</strong>
              </p>
              <p>
                Median parser latency <strong>{evalReport.medianLatencyMs.toFixed(2)} ms</strong>
              </p>
              <p>
                Unresolved field cases <strong>{evalReport.clarificationCases}</strong>
              </p>
              <p>
                Safety assertions{' '}
                <strong>
                  {evalReport.safetyAssertionsPassed}/{evalReport.safetyAssertions}
                </strong>
              </p>
            </div>
            <p className="panel-footnote">{evalReport.limitations}</p>
            <button
              className="text-button"
              onClick={() => saveJson(evalReport, 'aushadh-evaluation.json')}
            >
              Download evaluation evidence <ArrowDownToLine size={15} />
            </button>
          </section>
        </>
      )}
      {ruleData && (
        <section className="card rule-card">
          <div className="card-heading">
            <h2>Readable policy</h2>
            <a
              className="text-button"
              href={'/api/ruleset/' + ruleData.hash}
              target="_blank"
              rel="noreferrer"
            >
              Open archived YAML <ArrowRight size={15} />
            </a>
          </div>
          <p className="panel-footnote">
            The configuration hash and engine version are saved with every decision.
          </p>
          <pre>{ruleData.yaml}</pre>
        </section>
      )}
    </>
  );
}
