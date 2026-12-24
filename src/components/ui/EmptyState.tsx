import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

/** Shown instead of a blank area: what will be here, how it gets here, and what to do now. */
export function EmptyState({ icon: Icon, title, body, children }: { icon: LucideIcon; title: string; body: string; children?: ReactNode }) {
  return (
    <section className="card grid justify-items-center gap-2 px-5 py-8 text-center">
      <span className="mb-2 grid size-16 place-items-center rounded-full bg-hider-glow text-hider"><Icon size={30} aria-hidden /></span>
      <h2 className="text-[1.25rem] font-bold">{title}</h2>
      <p className="max-w-sm text-secondary">{body}</p>
      {children && <div className="mt-4 grid w-full max-w-sm gap-2.5">{children}</div>}
    </section>
  );
}
