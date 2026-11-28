import {
  BookOpen,
  ClipboardList,
  Fingerprint,
  FlaskConical,
  History,
  LayoutGrid,
  PackageSearch,
  Settings2,
  ShieldCheck,
} from 'lucide-react';

export const workspacePages = [
  { id: 'bench', label: 'Dispensing bench', title: 'Dispensing bench', icon: LayoutGrid },
  { id: 'register', label: 'Dispense register', title: 'Register', icon: BookOpen },
  { id: 'recall', label: 'Batch recall', title: 'Batch recall', icon: PackageSearch },
  { id: 'audit', label: 'Audit trail', title: 'Audit trail', icon: Fingerprint },
  { id: 'catalog', label: 'Medicine catalog', title: 'Catalog', icon: ClipboardList },
  { id: 'evidence', label: 'Evaluation lab', title: 'Evaluation', icon: FlaskConical },
] as const;
export type WorkspacePage = (typeof workspacePages)[number]['id'];

export function WorkspaceHeader({
  page,
  onNavigate,
  connected,
  operator,
  onOperator,
  onDayClose,
}: {
  page: WorkspacePage;
  onNavigate: (page: WorkspacePage) => void;
  connected: boolean;
  operator: string;
  onOperator: () => void;
  onDayClose: () => void;
}) {
  return (
    <header className="workspace-header">
      <div className="masthead">
        <a
          className="brand"
          href="#"
          aria-label="Aushadh home"
          onClick={(event) => {
            event.preventDefault();
            onNavigate('bench');
          }}
        >
          <span className="brand-mark" aria-hidden="true">
            <span />
            <span />
          </span>
          <span className="brand-wordmark">
            aushadh<span className="brand-period">.</span>
            <span>
              औषध <i /> THE RECORD, RECONSIDERED
            </span>
          </span>
        </a>
        <div className="header-actions">
          <span className={'connection ' + (connected ? '' : 'disconnected')}>
            <ShieldCheck size={15} />
            {connected ? 'Local service connected' : 'Connecting to local service'}
          </span>
          <button className="day-close-button" onClick={onDayClose} aria-label="Day close">
            <History size={16} />
            <span>Day close</span>
          </button>
          <button
            className="operator"
            onClick={onOperator}
            aria-label={operator ? `Operator details for ${operator}` : 'Set operator identity'}
          >
            <span className="operator-avatar">
              {operator ? operator.slice(0, 2).toUpperCase() : 'OP'}
            </span>
            <span className="operator-name">
              {operator || 'Set operator'}
              <small>Counter 01</small>
            </span>
            <Settings2 size={15} />
          </button>
        </div>
      </div>
      <nav className="workspace-nav" aria-label="Workspace navigation">
        <div>
          {workspacePages.map((item, index) => (
            <button
              key={item.id}
              aria-label={item.label}
              aria-current={page === item.id ? 'page' : undefined}
              onClick={() => onNavigate(item.id)}
            >
              <small className="nav-order" aria-hidden="true">
                {String(index + 1).padStart(2, '0')}
              </small>
              <item.icon size={17} strokeWidth={1.7} />
              <span className="nav-title">{item.title}</span>
              <span className="nav-title-compact">
                {item.id === 'bench' ? 'Bench' : item.id === 'recall' ? 'Recall' : item.title}
              </span>
            </button>
          ))}
        </div>
      </nav>
    </header>
  );
}
