import { BookOpen } from 'lucide-react';
export function Badge({ kind = 'muted', children }: { kind?: string; children: React.ReactNode }) {
  return <span className={'badge ' + kind}>{children}</span>;
}
export function Empty({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="empty">
      <div className="empty-mark">
        <BookOpen size={25} />
      </div>
      <h3>{title}</h3>
      <p>{detail}</p>
    </div>
  );
}
