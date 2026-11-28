import { useLocalSpeech } from './hooks/useLocalSpeech';
import { samples, initialContext } from './scenarios';
import { EvidenceView } from './components/EvidenceView';
import { Badge } from './components/primitives';
import { RecordTable } from './components/RecordTable';
import { PrescriptionDialog } from './components/PrescriptionDialog';
import { useEffect, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowRight,
  AudioLines,
  BookOpen,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  FileText,
  Fingerprint,
  FlaskConical,
  Headphones,
  History,
  LayoutGrid,
  Mic,
  PackageSearch,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import type {
  Candidate,
  Correction,
  Drug,
  Field,
  FieldName,
  LedgerRow,
  Verdict,
} from '../../../packages/core/types';
import { api, download } from './api';
const nav = [
  { id: 'bench', label: 'Dispensing bench', icon: LayoutGrid },
  { id: 'register', label: 'Dispense register', icon: BookOpen },
  { id: 'recall', label: 'Batch recall', icon: PackageSearch },
  { id: 'audit', label: 'Audit trail', icon: Fingerprint },
  { id: 'catalog', label: 'Medicine catalog', icon: ClipboardList },
  { id: 'evidence', label: 'Evaluation lab', icon: FlaskConical },
];
type Page = (typeof nav)[number]['id'];
function saveJson(value: unknown, name: string) {
  const u = URL.createObjectURL(
    new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }),
  );
  const a = document.createElement('a');
  a.href = u;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(u), 1000);
}
export function App() {
  const [page, setPage] = useState<Page>('bench');
  const [health, setHealth] = useState<any>(null);
  const [master, setMaster] = useState<Drug[]>([]);
  const [records, setRecords] = useState<LedgerRow[]>([]);
  const [text, setText] = useState(samples[0].text);
  const [example, setExample] = useState(true);
  const [context, setContext] = useState(initialContext);
  const [candidate, setCandidate] = useState<Candidate | null>(null);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [corrections, setCorrections] = useState<Correction[]>([]);
  const [queue, setQueue] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [rxOpen, setRxOpen] = useState(false);
  const [highlight, setHighlight] = useState<[number, number] | null>(null);
  const [edit, setEdit] = useState<FieldName | null>(null);
  const [editValue, setEditValue] = useState('');
  const [editReason, setEditReason] = useState('');
  const [blockOpen, setBlockOpen] = useState(false);
  const [reviewReason, setReviewReason] = useState('');
  const [reviewStep, setReviewStep] = useState(false);
  const [saved, setSaved] = useState<LedgerRow | null>(null);
  const [speechLang, setSpeechLang] = useState('en-US');
  const [recall, setRecall] = useState('');
  const [recallRows, setRecallRows] = useState<LedgerRow[] | null>(null);
  const [query, setQuery] = useState('');
  const [schedule, setSchedule] = useState('all');
  const [dayClose, setDayClose] = useState<any>(null);
  const [evalReport, setEvalReport] = useState<any>(null);
  const [ruleData, setRuleData] = useState<any>(null);
  const [verification, setVerification] = useState<any>(null);
  const [replay, setReplay] = useState<any>(null);
  const [retract, setRetract] = useState<LedgerRow | null>(null);
  const [retractReason, setRetractReason] = useState('');
  const key = useRef(crypto.randomUUID());
  const transcript = useRef<HTMLTextAreaElement>(null);
  const requestVersion = useRef(0);
  async function refresh() {
    const [h, r] = await Promise.all([api('/health'), api<LedgerRow[]>('/records')]);
    setHealth(h);
    setRecords(r);
  }
  useEffect(() => {
    Promise.all([refresh(), api<Drug[]>('/master').then(setMaster)]).catch((e) =>
      setError(e.message),
    );
  }, []);
  useEffect(() => {
    if (page === 'evidence') {
      api('/eval')
        .then(setEvalReport)
        .catch((e) => setError(e.message));
      api('/rules')
        .then(setRuleData)
        .catch((e) => setError(e.message));
    }
  }, [page]);
  useEffect(() => {
    if (!master.length || !text.trim()) {
      setCandidate(null);
      setVerdict(null);
      return;
    }
    const version = ++requestVersion.current;
    const timer = setTimeout(() => {
      api('/evaluate', { utterance: text, context, corrections })
        .then((r) => {
          if (requestVersion.current !== version) return;
          setCandidate(r.candidate);
          setVerdict(r.verdict);
        })
        .catch((e) => {
          if (requestVersion.current === version) setError(e.message);
        });
    }, 280);
    return () => {
      clearTimeout(timer);
      requestVersion.current++;
    };
  }, [text, context, corrections, master.length]);
  const drug = master.find((d) => d.id === candidate?.fields.drug?.value);
  const blockers =
    verdict?.checks.filter((c) => c.severity === 'BLOCK' || c.severity === 'CONFIRM') ?? [];
  const allowed = !!candidate && !!verdict && !blockers.length;
  const canOverride = blockers.length > 0 && blockers.every((b) => b.overridable);
  const activeRecords = records.filter((r) => !r.retracted);
  const update = (values: Partial<typeof context>) => {
    setContext((c) => ({ ...c, ...values }));
    setSaved(null);
    setVerdict(null);
    key.current = crypto.randomUUID();
  };
  function changeText(v: string) {
    setText(v);
    setContext((c) => ({ ...c, packReviewed: false }));
    setSaved(null);
    setCandidate(null);
    setVerdict(null);
    setCorrections([]);
    setExample(false);
    key.current = crypto.randomUUID();
  }
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function analyze(input = text) {
    await run(async () => {
      const normalized = input.toLowerCase().trim();
      if (normalized === 'day close') {
        setDayClose(await api('/day-close'));
        return;
      }
      if (normalized.startsWith('recall ')) {
        const batch = input.slice(7).trim();
        setRecall(batch);
        setRecallRows(await api('/recall/' + encodeURIComponent(batch)));
        setPage('recall');
        return;
      }
      if (normalized === 'undo') {
        const last = records.find((r) => !r.retracted);
        if (last) setRetract(last);
        else setMessage('There is no saved dispense to retract.');
        return;
      }
      const r = await api('/parse', { utterance: input, context });
      if (r.items.length > 1) {
        setQueue(r.items.slice(1).map((i: any) => i.candidate.raw));
        setText(r.items[0].candidate.raw);
        setCorrections([]);
        setMessage(`${r.items.length} items detected. Review and record each one separately.`);
      }
      const first = r.items[0];
      if (first) {
        setCandidate(first.candidate);
        setVerdict(first.verdict);
        if (
          first.verdict.checks.some(
            (c: any) => c.id === 'PRESCRIPTION_MISMATCH' && c.severity === 'BLOCK',
          )
        )
          setBlockOpen(true);
      }
    });
  }
  async function commit(withOverride = false) {
    await run(async () => {
      const failed = blockers.map((b) => b.id);
      const row = await api<LedgerRow>('/commit', {
        utterance: text,
        context,
        corrections,
        idempotencyKey: key.current,
        override: withOverride
          ? { reason: reviewReason, operator: context.operator, confirmed: true, ruleIds: failed }
          : undefined,
      });
      setSaved(row);
      setBlockOpen(false);
      setReviewReason('');
      setReviewStep(false);
      setMessage('Dispense recorded. The label is ready to open or print.');
      await refresh();
    });
  }
  const speech = useLocalSpeech({
    language: speechLang,
    onTranscript: changeText,
    onFinal: (value) => void analyze(value),
    onError: setError,
  });
  const { listening } = speech;
  function loadSample(index: number) {
    changeText(samples[index].text);
    setExample(true);
    setQueue([]);
    if (index === 2)
      update({
        prescriptionDrugId: 'amitriptyline',
        prescriptionSeen: true,
        prescriptionRef: 'SYNTHETIC-RX-01',
      });
    else
      update({
        prescriptionDrugId: '',
        prescriptionSeen: false,
        prescriptionRef: '',
        packReviewed: false,
      });
  }
  function clear() {
    changeText('');
    setQueue([]);
    setContext(initialContext);
    setExample(false);
    transcript.current?.focus();
  }
  const filteredRecords = records.filter(
    (r) =>
      (schedule === 'all' || r.payload.drug?.schedule === schedule) &&
      [
        r.payload.drug?.name,
        r.payload.candidate?.fields.batch?.value,
        r.payload.context?.patient,
      ].some((v) => v?.toLowerCase().includes(query.toLowerCase())),
  );
  const recordTable = (rows: LedgerRow[]) => <RecordTable rows={rows} onRetract={setRetract} />;
  const labelQuantity = candidate?.fields.quantity?.value;
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a
          className="brand"
          href="#"
          onClick={(e) => {
            e.preventDefault();
            setPage('bench');
          }}
        >
          <span className="brand-symbol">
            <i />
            <i />
          </span>
          <span>
            Aushadh<small>औषध · THE COUNTER, CONSIDERED</small>
          </span>
        </a>
        <div className="workspace">
          <div className="workspace-avatar">01</div>
          <div>
            Local pharmacy<small>Counter workspace</small>
          </div>
          <ChevronDown size={14} />
        </div>
        <p className="nav-label">WORKSPACE</p>
        <nav>
          {nav.map((n) => (
            <button
              key={n.id}
              className={page === n.id ? 'active' : ''}
              onClick={() => {
                setPage(n.id);
                setError('');
              }}
            >
              <n.icon size={18} />
              {n.label}
              {page === n.id && <span className="nav-dot" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="local-note">
            <ShieldCheck size={21} />
            <strong>Yours, by design.</strong>
            <p>
              Records stay on this computer.
              <br />
              No account. No cloud database.
            </p>
            <span>
              <i className="status-dot" /> Local-first workspace
            </span>
          </div>
          <button className="operator" onClick={() => setRxOpen(true)}>
            <span className="operator-avatar">
              {context.operator ? context.operator.slice(0, 2).toUpperCase() : 'OP'}
            </span>
            <span>
              {context.operator || 'Set operator identity'}
              <small>Pharmacist at the counter</small>
            </span>
            <Settings2 size={17} />
          </button>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <span>
            WORKSPACE <ChevronRight size={12} />{' '}
            <strong>{nav.find((n) => n.id === page)?.label.toUpperCase()}</strong>
          </span>
          <div>
            <span className={'connection ' + (!health ? 'disconnected' : '')}>
              <i className="status-dot" />
              {health ? 'Local service connected' : 'Connecting to local service'}
            </span>
            <button
              className="subtle-button"
              onClick={() =>
                run(async () => {
                  setDayClose(await api('/day-close'));
                })
              }
            >
              <History size={16} /> Day close
            </button>
          </div>
        </header>
        <main>
          <div className="page-heading">
            <div>
              <p className="eyebrow">A LITTLE MORE CERTAINTY. EVERY DISPENSE.</p>
              <h1>
                {page === 'bench'
                  ? 'The dispensing bench.'
                  : page === 'register'
                    ? 'Every dispense, accounted for.'
                    : page === 'recall'
                      ? 'Follow the batch.'
                      : page === 'audit'
                        ? 'A record you can verify.'
                        : page === 'catalog'
                          ? 'Know the source.'
                          : 'Show the working.'}
              </h1>
              <p>
                {page === 'bench'
                  ? 'Speak naturally. Check the details. Leave a record you can stand behind.'
                  : page === 'register'
                    ? 'A permanent record of what left the counter, and why.'
                    : page === 'recall'
                      ? 'Trace a pack identifier to the records that carry it.'
                      : page === 'audit'
                        ? 'Linked by SHA-256. Preserved in order. Independently verifiable.'
                        : page === 'catalog'
                          ? 'A small, transparent seed catalog. No borrowed certainty.'
                          : 'The parser, the policies, and the evidence behind the interface.'}
              </p>
            </div>
            <div className="heading-stamp">
              <span>
                {new Date().toLocaleDateString('en-IN', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                  timeZone: 'Asia/Kolkata',
                })}
              </span>
              <small>
                COUNTER 01 <span className="tiny-separator" /> LOCAL EDITION
              </small>
            </div>
          </div>
          {error && (
            <div className="notice error" role="alert">
              <span>{error}</span>
              <button aria-label="Dismiss error" onClick={() => setError('')}>
                <X size={16} />
              </button>
            </div>
          )}
          {message && (
            <div className="notice success" role="status">
              <Check size={17} />
              <span>{message}</span>
              <button aria-label="Dismiss message" onClick={() => setMessage('')}>
                <X size={16} />
              </button>
            </div>
          )}
          {page === 'bench' && (
            <>
              <div className="bench-layout">
                <section className="bench-primary">
                  <div className="dictation-panel">
                    <div className="panel-meta">
                      <span>
                        <i className={'record-dot ' + (listening ? 'pulsing' : '')} />
                        {listening ? 'LISTENING ON DEVICE' : 'VOICE IN. CERTAINTY OUT.'}
                      </span>
                      <select
                        aria-label="Speech language"
                        value={speechLang}
                        onChange={(e) => setSpeechLang(e.target.value)}
                      >
                        <option value="en-US">English / Local pack</option>
                        <option value="en-IN">English / India</option>
                        <option value="hi-IN">Hindi / India</option>
                      </select>
                    </div>
                    <div className="dictation-heading">
                      <div>
                        <h2>What’s leaving the counter?</h2>
                        <p>Medicine, batch, expiry, quantity. In your own words.</p>
                      </div>
                      <AudioLines size={32} strokeWidth={1} />
                    </div>
                    <label className="sr-only" htmlFor="dictation">
                      Dictate dispense
                    </label>
                    <textarea
                      id="dictation"
                      ref={transcript}
                      value={text}
                      onChange={(e) => changeText(e.target.value)}
                      placeholder="Try: amoxyclav six two five, batch B4471, expiry March 2028, one strip"
                    />
                    <div className="dictation-actions">
                      <button
                        className={'mic-button ' + (listening ? 'listening' : '')}
                        onClick={speech.start}
                        disabled={busy}
                      >
                        {listening ? <Square size={17} /> : <Mic size={18} />}{' '}
                        {listening ? 'Stop listening' : 'Start dictation'}
                      </button>
                      <button
                        className="parse-button"
                        onClick={() => analyze()}
                        disabled={busy || !text.trim()}
                      >
                        Review words <ArrowRight size={17} />
                      </button>
                    </div>
                    <div className="dictation-foot">
                      {speech.canInstall && (
                        <button
                          className="speech-install"
                          onClick={speech.install}
                          disabled={speech.installing}
                        >
                          {speech.installing
                            ? 'Installing local pack…'
                            : 'Install local speech pack'}
                        </button>
                      )}
                      <Headphones size={13} />
                      <span>Flow-ready input · On-device mic where supported</span>
                      <kbd>VOICE</kbd>
                    </div>
                  </div>
                  <div className="example-bar">
                    <span>{example ? 'EXAMPLE DICTATION' : 'TRY A SCENARIO'}</span>
                    <select
                      aria-label="Load an example"
                      defaultValue=""
                      onChange={(e) => {
                        if (e.target.value !== '') loadSample(Number(e.target.value));
                        e.target.value = '';
                      }}
                    >
                      <option value="">Choose an example</option>
                      {samples.map((s, i) => (
                        <option key={s.label} value={i}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                    <button onClick={clear}>
                      <RotateCcw size={13} /> Clear
                    </button>
                  </div>
                  <section className="card parsed-card">
                    <div className="card-heading">
                      <div className="section-title">
                        <span className="step-number">01</span>
                        <h2>The captured details</h2>
                      </div>
                      <Badge kind={candidate ? 'success' : 'muted'}>
                        {candidate ? 'Source-linked' : 'Awaiting words'}
                      </Badge>
                    </div>
                    <p className="card-intro">
                      Every value has a source. Select a field to inspect or correct it.
                    </p>
                    {candidate?.candidates.length ? (
                      <div className="ambiguity">
                        <strong>Which medicine did you mean?</strong>
                        <p>No candidate has been selected automatically.</p>
                        {candidate.candidates.map((id) => (
                          <button
                            key={id}
                            onClick={() => {
                              setEdit('drug');
                              setEditValue(id);
                              setEditReason('Explicit catalog selection after ambiguity');
                            }}
                          >
                            {master.find((d) => d.id === id)?.name}{' '}
                            {master.find((d) => d.id === id)?.strength}
                            <ArrowRight size={14} />
                          </button>
                        ))}
                      </div>
                    ) : null}
                    <div className="field-grid">
                      {(
                        ['drug', 'strength', 'batch', 'expiry', 'quantity', 'form'] as FieldName[]
                      ).map((name) => {
                        const f = candidate?.fields[name] as Field<any> | undefined;
                        const val = f
                          ? name === 'drug'
                            ? (master.find((d) => d.id === f.value)?.name ?? f.value)
                            : name === 'quantity'
                              ? `${f.value.amount} ${f.value.unit}`
                              : f.value
                          : null;
                        return (
                          <button
                            key={name}
                            className={'field-cell ' + (!f ? 'missing' : '')}
                            onMouseEnter={() =>
                              setHighlight(f && f.provenance !== 'human' ? f.span : null)
                            }
                            onMouseLeave={() => setHighlight(null)}
                            onFocus={() =>
                              setHighlight(f && f.provenance !== 'human' ? f.span : null)
                            }
                            onBlur={() => setHighlight(null)}
                            onClick={() => {
                              setEdit(name);
                              setEditValue(
                                name === 'drug'
                                  ? (f?.value ?? '')
                                  : name === 'quantity' && f
                                    ? `${f.value.amount} ${f.value.unit}`
                                    : (f?.value ?? ''),
                              );
                              setEditReason('');
                            }}
                          >
                            <span className="field-label">
                              {name === 'drug'
                                ? 'MEDICINE'
                                : name === 'quantity'
                                  ? 'QUANTITY'
                                  : name.toUpperCase()}
                              <SlidersHorizontal size={12} />
                            </span>
                            <strong>
                              {val ?? 'Not captured'}
                              {name === 'drug' && drug && <Badge>{drug.schedule}</Badge>}
                            </strong>
                            <small>
                              {f
                                ? f.provenance === 'human'
                                  ? 'Entered by pharmacist'
                                  : f.rule === 'CATALOG_PRESENTATION' || f.rule === 'CATALOG_FORM'
                                    ? 'From catalog · check the pack'
                                    : `“${candidate!.raw.slice(...f.span)}”`
                                : 'Say it or enter it explicitly'}
                            </small>
                          </button>
                        );
                      })}
                    </div>
                    {highlight && candidate && (
                      <p className="source-preview">
                        {candidate.raw.slice(0, highlight[0])}
                        <mark>{candidate.raw.slice(...highlight)}</mark>
                        {candidate.raw.slice(highlight[1])}
                      </p>
                    )}
                    {!!candidate?.superseded.length && (
                      <div className="correction-history">
                        <History size={14} />
                        {candidate.superseded.length} correction(s) preserved in the record
                      </div>
                    )}
                    {!!candidate?.orphans.length && (
                      <div className="orphan-list">
                        <strong>Unassigned numbers</strong>
                        {candidate.orphans.map((o, i) => (
                          <Badge key={i} kind="danger">
                            {o.text}
                          </Badge>
                        ))}
                        <small>Re-record the phrase to resolve these values.</small>
                      </div>
                    )}
                    <button className="prescription-row" onClick={() => setRxOpen(true)}>
                      <span className="prescription-icon">
                        <FileText size={18} />
                      </span>
                      <span>
                        <strong>
                          {context.prescriptionRef
                            ? `Prescription · ${context.prescriptionRef}`
                            : 'Add prescription & pack details'}
                        </strong>
                        <small>
                          {context.prescriptionDrugId
                            ? `${master.find((d) => d.id === context.prescriptionDrugId)?.name} · ${context.patient || 'Patient not captured'}`
                            : 'Operator, prescribed medicine, pack count and label directions'}
                        </small>
                      </span>
                      <Plus size={17} />
                    </button>
                  </section>
                </section>
                <aside className="bench-secondary">
                  <section className="card checks-card">
                    <div className="card-heading">
                      <div className="section-title">
                        <span className="step-number">02</span>
                        <h2>The safety check</h2>
                      </div>
                      <ShieldCheck size={19} />
                    </div>
                    <div className={'verdict-summary ' + (allowed ? 'ready' : 'pending')}>
                      <span className="verdict-icon">
                        {allowed ? <CheckCheck size={21} /> : <ShieldCheck size={21} />}
                      </span>
                      <div>
                        <strong>
                          {saved
                            ? 'Recorded & traceable'
                            : allowed
                              ? 'Ready for pharmacist approval'
                              : verdict
                                ? 'A few details to confirm'
                                : 'Waiting for a dispense'}
                        </strong>
                        <p>
                          {saved
                            ? 'The record is linked to the audit chain.'
                            : allowed
                              ? 'Required recording checks are complete.'
                              : (verdict?.clarification ??
                                'The checks run locally, from readable rules.')}
                        </p>
                      </div>
                    </div>
                    <div className="checks-list">
                      {(verdict?.checks ?? []).map((c) => (
                        <div className={'check-row ' + c.severity.toLowerCase()} key={c.id}>
                          <span className="check-symbol">
                            {c.severity === 'ALLOW' ? (
                              <Check size={12} />
                            ) : c.severity === 'WARN' ? (
                              '!'
                            ) : c.severity === 'CONFIRM' ? (
                              '?'
                            ) : (
                              '—'
                            )}
                          </span>
                          <div>
                            <strong>{c.id.toLowerCase().replaceAll('_', ' ')}</strong>
                            <p>{c.message}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="checks-footer">
                      <span>DETERMINISTIC POLICY</span>
                      <code>{health?.version ?? '2026.11.1'}</code>
                    </div>
                  </section>
                  <section className="label-card">
                    <div className="label-top">
                      <span>THE TAKEAWAY</span>
                      <Printer size={16} />
                    </div>
                    <div className="paper-label">
                      <div className="paper-brand">
                        औषध <span>AUSHADH</span>
                        <small>DISPENSING RECORD</small>
                      </div>
                      <h3>
                        {drug
                          ? `${drug.name} ${candidate?.fields.strength?.value ?? drug.strength}`
                          : 'Your next dispense'}
                      </h3>
                      <p>{drug?.generic ?? 'Clear details. A traceable record.'}</p>
                      <div className="label-directions">
                        {context.timesPerDay && context.durationDays
                          ? `${context.timesPerDay} time(s) daily · ${context.durationDays} days${context.food === 'unspecified' ? '' : ` · ${context.food} food`}`
                          : 'Directions not recorded. Follow the prescription.'}
                      </div>
                      <div className="label-data">
                        <span>
                          QTY
                          <strong>
                            {labelQuantity ? `${labelQuantity.amount} ${labelQuantity.unit}` : '—'}
                          </strong>
                        </span>
                        <span>
                          BATCH<strong>{candidate?.fields.batch?.value ?? '—'}</strong>
                        </span>
                        <span>
                          EXPIRY<strong>{candidate?.fields.expiry?.value ?? '—'}</strong>
                        </span>
                      </div>
                      {drug && (
                        <div className="label-warning">
                          {drug.schedule === 'OTC'
                            ? 'Catalog classification · pack review required'
                            : `Schedule ${drug.schedule} · Prescription required`}
                        </div>
                      )}
                      <div className="label-hash">
                        {saved
                          ? 'AUDIT ' + saved.rowHash.slice(0, 16)
                          : 'DRAFT · NOT YET COMMITTED'}
                      </div>
                    </div>
                    {saved ? (
                      <a
                        className="primary-button print-button"
                        href={'/api/label/' + saved.payload.id + '.pdf'}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <Printer size={17} /> Open & print label <ArrowRight size={16} />
                      </a>
                    ) : (
                      <button
                        className="primary-button print-button"
                        disabled={busy || (!allowed && !canOverride)}
                        onClick={() => (canOverride ? setBlockOpen(true) : commit())}
                      >
                        <Printer size={17} />
                        {canOverride ? 'Review & record' : 'Approve & create label'}
                        <ArrowRight size={16} />
                      </button>
                    )}
                    <p className="label-note">
                      A label follows a saved record. Missing information is never filled in for
                      you.
                    </p>
                    {queue.length > 0 && saved && (
                      <button
                        className="secondary-button"
                        onClick={() => {
                          changeText(queue[0]);
                          setQueue((q) => q.slice(1));
                          update({
                            packReviewed: false,
                            packSize: null,
                            prescriptionDrugId: '',
                            prescriptionSeen: false,
                          });
                        }}
                      >
                        Next item ({queue.length}) <ArrowRight size={15} />
                      </button>
                    )}
                  </section>
                </aside>
              </div>
              <section className="card recent-card">
                <div className="card-heading">
                  <div className="section-title">
                    <History size={17} />
                    <h2>Recently at the counter</h2>
                    <Badge>{activeRecords.length} recorded</Badge>
                  </div>
                  <button className="text-button" onClick={() => setPage('register')}>
                    View register <ArrowRight size={14} />
                  </button>
                </div>
                {recordTable(records.slice(0, 4))}
              </section>
              <div className="bench-footnote">
                <span>
                  <Fingerprint size={15} /> Every committed record extends the audit chain.
                </span>
                <span>Speech is input. The pharmacist makes the decision.</span>
              </div>
            </>
          )}
          {page === 'register' && (
            <section className="card">
              <div className="card-heading">
                <h2>Dispense register</h2>
                <button
                  className="secondary-button"
                  onClick={() =>
                    download('/register.csv' + (schedule === 'all' ? '' : '?schedule=' + schedule))
                  }
                >
                  <ArrowDownToLine size={16} /> Export {schedule === 'all' ? 'all' : schedule} CSV
                </button>
              </div>
              <div className="filter-row">
                <div className="search-input">
                  <Search size={17} />
                  <input
                    aria-label="Search register"
                    placeholder="Medicine, batch or patient"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </div>
                <select
                  aria-label="Filter by schedule"
                  value={schedule}
                  onChange={(e) => setSchedule(e.target.value)}
                >
                  <option value="all">All schedules</option>
                  {['OTC', 'H', 'H1', 'X'].map((s) => (
                    <option key={s} value={s}>
                      Schedule {s}
                    </option>
                  ))}
                </select>
              </div>
              {recordTable(filteredRecords)}
              <p className="panel-footnote">
                Retractions remain visible. H1 exports include prescriber address. Retention
                obligations require a shop backup policy.
              </p>
            </section>
          )}
          {page === 'recall' && (
            <>
              <section className="recall-hero">
                <div className="recall-illustration">
                  <PackageSearch size={60} strokeWidth={0.8} />
                  <span>BATCH → RECORD → RECIPIENT</span>
                </div>
                <div>
                  <p className="eyebrow">FROM ONE IDENTIFIER TO THE WHOLE PICTURE</p>
                  <h2>Find where a batch went.</h2>
                  <p>
                    Exact batch matching across the local ledger. Patient names are shown only when
                    they were captured.
                  </p>
                  <form
                    className="recall-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      run(async () =>
                        setRecallRows(await api('/recall/' + encodeURIComponent(recall.trim()))),
                      );
                    }}
                  >
                    <input
                      aria-label="Batch number"
                      placeholder="e.g. B4471"
                      value={recall}
                      onChange={(e) => setRecall(e.target.value.toUpperCase())}
                      required
                      maxLength={32}
                    />
                    <button className="primary-button" disabled={busy}>
                      Trace batch <ArrowRight size={17} />
                    </button>
                  </form>
                </div>
              </section>
              {recallRows !== null && (
                <section className="card">
                  <div className="card-heading">
                    <h2>
                      {recallRows.length} matching record(s) · {recall}
                    </h2>
                    <button
                      className="secondary-button"
                      onClick={() => download('/register.csv?batch=' + encodeURIComponent(recall))}
                    >
                      <ArrowDownToLine size={16} /> Export recall CSV
                    </button>
                  </div>
                  {recordTable(recallRows)}
                </section>
              )}
            </>
          )}
          {page === 'audit' && (
            <>
              <div className="metric-grid">
                <div className="metric-card">
                  <span>CHAIN HEIGHT</span>
                  <strong>{health?.height ?? '—'}</strong>
                  <p>Permanent events, including retractions</p>
                </div>
                <div className="metric-card">
                  <span>INTEGRITY STATUS</span>
                  <strong className={health?.valid ? 'green' : 'red'}>
                    {health?.valid ? 'Intact' : 'Check needed'}
                  </strong>
                  <p>Recomputed from locally stored events</p>
                </div>
                <div className="metric-card">
                  <span>HASH FUNCTION</span>
                  <strong>SHA-256</strong>
                  <p>Canonical payload + previous hash</p>
                </div>
              </div>
              <section className="card audit-card">
                <div className="card-heading">
                  <h2>Trust, with working attached.</h2>
                  <div className="button-group">
                    <button
                      className="secondary-button"
                      disabled={busy}
                      onClick={() =>
                        run(async () => {
                          const r = await api('/verify-chain', {});
                          setVerification(r);
                          await refresh();
                        })
                      }
                    >
                      <ShieldCheck size={16} /> Verify chain
                    </button>
                    <button
                      className="secondary-button"
                      disabled={busy}
                      onClick={() => run(async () => setReplay(await api('/replay', {})))}
                    >
                      <RotateCcw size={16} /> Replay decisions
                    </button>
                  </div>
                </div>
                {verification && (
                  <div className={'notice ' + (verification.valid ? 'success' : 'error')}>
                    {verification.valid
                      ? `All ${verification.height} events verified.`
                      : `Divergence at event ${verification.firstDivergence}.`}
                    <code>{verification.head.slice(0, 20)}…</code>
                  </div>
                )}
                {replay && (
                  <div className={'notice ' + (replay.passed ? 'success' : 'error')}>
                    {replay.identical} / {replay.total} historical decisions replayed identically.
                  </div>
                )}
                <div className="audit-explainer">
                  <div>
                    <Fingerprint size={30} />
                    <h3>Tamper-evident, precisely.</h3>
                    <p>
                      Editing an individual event breaks the links after it. Someone with full
                      filesystem access can rewrite an entire ledger. Keep the latest trusted head
                      hash in a separate backup to detect that.
                    </p>
                  </div>
                  <div>
                    <span className="eyebrow">CURRENT HEAD</span>
                    <code className="hash-block">
                      {health?.head ?? 'Waiting for local service'}
                    </code>
                    <button
                      className="text-button"
                      onClick={() =>
                        run(async () => saveJson(await api('/export/manifest'), 'MANIFEST.json'))
                      }
                    >
                      Save a head checkpoint <ArrowDownToLine size={14} />
                    </button>
                  </div>
                </div>
                <div className="export-strip">
                  <span>Independently inspect your data.</span>
                  <button
                    className="secondary-button"
                    onClick={() =>
                      run(async () => saveJson(await api('/export/chain'), 'chain.json'))
                    }
                  >
                    Export chain.json <ArrowDownToLine size={15} />
                  </button>
                  <button className="secondary-button" onClick={() => download('/register.csv')}>
                    Export register.csv <ArrowDownToLine size={15} />
                  </button>
                </div>
                <p className="panel-footnote">
                  Use the bundled tools/verify.mjs against chain.json. Exports are hash-verifiable;
                  they do not carry a digital signature.
                </p>
              </section>
            </>
          )}
          {page === 'catalog' && (
            <>
              <div className="catalog-notice">
                <PackageSearch size={22} />
                <div>
                  <strong>40 illustrative presentations. Zero claimed verifications.</strong>
                  <p>
                    Review every entry against the actual pack and current primary sources. The
                    catalog supplies no clinical dose limits. Sound-alike pairs are illustrative;
                    prescription comparison is exact.
                  </p>
                </div>
              </div>
              <section className="card">
                <div className="card-heading">
                  <h2>The medicine master</h2>
                  <Badge kind="warning">Review required</Badge>
                </div>
                <div className="filter-row">
                  <div className="search-input">
                    <Search size={17} />
                    <input
                      aria-label="Search medicine catalog"
                      placeholder="Search by medicine, generic or brand alias"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                  </div>
                  <span className="soft">{master.length} presentations</span>
                </div>
                <div className="catalog-grid">
                  {master
                    .filter((d) =>
                      [d.name, d.generic, ...d.aliases].some((s) =>
                        s.toLowerCase().includes(query.toLowerCase()),
                      ),
                    )
                    .map((d) => (
                      <article className="catalog-entry" key={d.id}>
                        <div>
                          <span className="medicine-initial">{d.name[0]}</span>
                          <Badge>{d.schedule}</Badge>
                        </div>
                        <h3>
                          {d.name} <span>{d.strength}</span>
                        </h3>
                        <p>{d.generic}</p>
                        <small>{d.form} · Pack count required at the counter</small>
                        <div className="catalog-entry-foot">
                          <span className="amber-dot" /> Unverified seed entry
                          <button
                            onClick={() => {
                              setPage('bench');
                              changeText(d.aliases[0] ?? d.name.toLowerCase());
                            }}
                          >
                            Use at bench <ArrowRight size={13} />
                          </button>
                        </div>
                      </article>
                    ))}
                </div>
              </section>
            </>
          )}
          {page === 'evidence' && (
            <EvidenceView evalReport={evalReport} ruleData={ruleData} saveJson={saveJson} />
          )}
          <footer className="page-footer">
            <span>
              AUSHADH <span className="footer-divider">/</span> The dispensing bench that refuses to
              guess.
            </span>
            <span>Prototype · Local records · Human decisions</span>
          </footer>
        </main>
      </div>
      {rxOpen && (
        <PrescriptionDialog
          context={context}
          master={master}
          update={update}
          onClose={() => setRxOpen(false)}
        />
      )}
      {edit && (
        <div className="modal-backdrop">
          <form
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="correct-title"
            onSubmit={(e) => {
              e.preventDefault();
              setCorrections((cs) => [
                ...cs,
                { field: edit, value: editValue, reason: editReason },
              ]);
              if (['drug', 'strength', 'form'].includes(edit))
                setContext((c) => ({ ...c, packReviewed: false }));
              setSaved(null);
              setVerdict(null);
              key.current = crypto.randomUUID();
              setEdit(null);
            }}
          >
            <div className="modal-heading">
              <div>
                <p className="eyebrow">EXPLICIT, ATTRIBUTABLE CORRECTION</p>
                <h2 id="correct-title">Correct {edit}</h2>
              </div>
              <button
                type="button"
                className="icon-button"
                aria-label="Cancel correction"
                onClick={() => setEdit(null)}
              >
                <X size={20} />
              </button>
            </div>
            <label className="form-label">
              Value
              {edit === 'drug' ? (
                <select required value={editValue} onChange={(e) => setEditValue(e.target.value)}>
                  <option value="">Select a medicine</option>
                  {master.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} {d.strength}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  autoFocus
                  required
                  value={editValue}
                  onChange={(e) => setEditValue(e.target.value)}
                  placeholder={
                    edit === 'expiry'
                      ? '2028-03'
                      : edit === 'quantity'
                        ? '2 strip'
                        : 'Exact value from the pack'
                  }
                />
              )}
            </label>
            <label className="form-label">
              Reason
              <input
                required
                minLength={3}
                maxLength={500}
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                placeholder="Why is this being corrected?"
              />
            </label>
            <p className="modal-intro">
              The original value and your correction will both be preserved. Unassigned numbers
              require a fresh dictation.
            </p>
            <button className="primary-button">
              Keep correction <Check size={16} />
            </button>
          </form>
        </div>
      )}
      {blockOpen && (
        <div className="modal-backdrop critical-backdrop">
          <section
            className="modal block-modal"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="block-title"
          >
            <span className="block-kicker">PAUSE AT THE COUNTER</span>
            <h2 id="block-title">This needs a pharmacist’s decision.</h2>
            <p>{verdict?.clarification}</p>
            <div className="block-reasons">
              {blockers.map((c) => (
                <div key={c.id}>
                  <strong>{c.id.replaceAll('_', ' ')}</strong>
                  <p>{c.message}</p>
                </div>
              ))}
            </div>
            {context.prescriptionDrugId && (
              <button
                className="primary-button"
                onClick={() => {
                  setCorrections((cs) => [
                    ...cs,
                    {
                      field: 'drug',
                      value: context.prescriptionDrugId,
                      reason: 'Pharmacist selected the medicine recorded on the prescription',
                    },
                  ]);
                  setBlockOpen(false);
                  setContext((c) => ({ ...c, packReviewed: false }));
                  setSaved(null);
                  key.current = crypto.randomUUID();
                }}
              >
                Use prescribed medicine <ArrowRight size={16} />
              </button>
            )}
            <button
              className="secondary-button"
              onClick={() => {
                setBlockOpen(false);
                clear();
              }}
            >
              Re-record this dispense
            </button>
            {canOverride && (
              <>
                <label className="form-label">
                  Pharmacist review reason
                  <textarea
                    value={reviewReason}
                    minLength={10}
                    onChange={(e) => {
                      setReviewReason(e.target.value);
                      setReviewStep(false);
                    }}
                    placeholder="Explain why this mismatch is being overridden (at least 10 characters)."
                  />
                </label>
                <button
                  className="danger-button"
                  disabled={reviewReason.trim().length < 10 || busy}
                  onClick={() => (reviewStep ? commit(true) : setReviewStep(true))}
                >
                  {reviewStep ? 'Confirm attributed override & record' : 'Review override details'}
                </button>
                {reviewStep && (
                  <p className="override-confirm">
                    Recorded as {context.operator}. The failed rules and reason will be permanent,
                    and the label will show pharmacist review.
                  </p>
                )}
              </>
            )}
          </section>
        </div>
      )}
      {dayClose && (
        <div className="modal-backdrop">
          <section className="modal" role="dialog" aria-modal="true" aria-labelledby="close-title">
            <div className="modal-heading">
              <div>
                <p className="eyebrow">CLOSE WITH A CLEAR COUNTER</p>
                <h2 id="close-title">Day close · {dayClose.date}</h2>
              </div>
              <button
                className="icon-button"
                aria-label="Close day summary"
                onClick={() => setDayClose(null)}
              >
                <X size={20} />
              </button>
            </div>
            <div className="close-stats">
              <div>
                <strong>{dayClose.dispenses}</strong>
                <span>dispenses</span>
              </div>
              <div>
                <strong>{dayClose.h1}</strong>
                <span>H1 entries</span>
              </div>
              <div>
                <strong>{dayClose.overrides}</strong>
                <span>overrides</span>
              </div>
              <div>
                <strong>{dayClose.retractions}</strong>
                <span>retractions</span>
              </div>
            </div>
            <p>
              {dayClose.reviewNeeded
                ? 'Override rate exceeds 5%. Review policy and near-misses before the next session.'
                : 'No override-rate review triggered.'}
            </p>
            <p className="soft">
              {dayClose.note} Chain: {dayClose.chain.valid ? 'intact' : 'verification failed'}.
            </p>
            <button
              className="secondary-button"
              onClick={() => {
                if ('speechSynthesis' in window) {
                  speechSynthesis.speak(
                    new SpeechSynthesisUtterance(
                      `${dayClose.dispenses} dispenses. ${dayClose.h1} H1 entries. ${dayClose.overrides} overrides. ${dayClose.retractions} retractions.`,
                    ),
                  );
                }
              }}
            >
              <Volume2 size={16} /> Read summary aloud
            </button>
          </section>
        </div>
      )}
      {retract && (
        <div className="modal-backdrop">
          <form
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="retract-title"
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                await api('/retract', {
                  id: retract.payload.id,
                  operator: context.operator,
                  reason: retractReason,
                  idempotencyKey: crypto.randomUUID(),
                });
                setRetract(null);
                setRetractReason('');
                setSaved(null);
                await refresh();
                setMessage('Retraction appended. The original dispense is preserved.');
              });
            }}
          >
            <div className="modal-heading">
              <h2 id="retract-title">Retract {retract.payload.drug?.name}?</h2>
              <button
                type="button"
                className="icon-button"
                aria-label="Cancel retraction"
                onClick={() => setRetract(null)}
              >
                <X size={20} />
              </button>
            </div>
            <p className="modal-intro">
              This appends a retraction; it never deletes the original record.
            </p>
            <label className="form-label">
              Operator identity
              <input
                required
                value={context.operator}
                onChange={(e) => update({ operator: e.target.value })}
              />
            </label>
            <label className="form-label">
              Reason
              <input
                required
                minLength={3}
                value={retractReason}
                onChange={(e) => setRetractReason(e.target.value)}
              />
            </label>
            <button className="danger-button" disabled={busy}>
              Append retraction <RotateCcw size={16} />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
