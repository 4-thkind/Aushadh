import {
  BookOpen,
  ClipboardList,
  Fingerprint,
  FlaskConical,
  LayoutGrid,
  PackageSearch,
} from 'lucide-react';

export const workspacePages = [
  { id: 'bench', label: 'Dispensing bench', shortLabel: 'Bench', icon: LayoutGrid },
  { id: 'register', label: 'Dispense register', shortLabel: 'Register', icon: BookOpen },
  { id: 'recall', label: 'Batch recall', shortLabel: 'Recall', icon: PackageSearch },
  { id: 'audit', label: 'Audit trail', shortLabel: 'Audit', icon: Fingerprint },
  { id: 'catalog', label: 'Medicine catalog', shortLabel: 'Catalog', icon: ClipboardList },
  { id: 'evidence', label: 'Evaluation lab', shortLabel: 'Evidence', icon: FlaskConical },
] as const;

export type WorkspacePage = (typeof workspacePages)[number]['id'];

export function NavigationDock({
  page,
  onNavigate,
}: {
  page: WorkspacePage;
  onNavigate: (page: WorkspacePage) => void;
}) {
  return (
    <nav className="navigation-dock" aria-label="Workspace navigation">
      {workspacePages.map((item) => (
        <button
          key={item.id}
          type="button"
          className="dock-item"
          aria-label={item.label}
          aria-current={page === item.id ? 'page' : undefined}
          title={item.label}
          onClick={() => onNavigate(item.id)}
        >
          <item.icon size={17} strokeWidth={1.6} aria-hidden="true" />
          <span>{item.shortLabel}</span>
          <span className="dock-indicator" aria-hidden="true" />
        </button>
      ))}
    </nav>
  );
}
