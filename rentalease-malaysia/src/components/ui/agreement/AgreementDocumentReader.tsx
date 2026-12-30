'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useT } from '@/components/providers/LanguageProvider';

export interface DocSection {
  id: string;
  title: string;
}

export interface DocNode {
  type:
    | 'title'
    | 'section-header'
    | 'party-label'
    | 'structural'
    | 'sub-clause'
    | 'alpha-item'
    | 'meta'
    | 'para';
  text: string;
  sectionId?: string;
}

export function parseDocumentSections(raw: string): { nodes: DocNode[]; toc: DocSection[] } {
  const nodes: DocNode[] = [];
  const toc: DocSection[] = [];
  let secIdx = 0;

  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    if (trimmed.startsWith('AI-generated') || trimmed.startsWith('Note:')) {
      nodes.push({ type: 'meta', text: trimmed });
      continue;
    }

    // Numbered section header: "1. MOSTLY UPPERCASE TITLE"
    const numMatch = trimmed.match(/^(\d+)\.\s+(.+)$/);
    if (numMatch) {
      const titlePart = numMatch[2];
      const ups = (titlePart.match(/[A-Z]/g) ?? []).length;
      const alphas = (titlePart.match(/[a-zA-Z]/g) ?? []).length;
      if (alphas > 0 && ups / alphas > 0.6) {
        secIdx += 1;
        const id = `ds-${secIdx}`;
        toc.push({ id, title: trimmed });
        nodes.push({ type: 'section-header', text: trimmed, sectionId: id });
        continue;
      }
    }

    // Sub-clause: "1.1 ..." or "2.3.1 ..."
    if (/^\d+\.\d+/.test(trimmed)) {
      nodes.push({ type: 'sub-clause', text: trimmed });
      continue;
    }

    // Alpha recital items: "A. ..."
    if (/^[A-Z]\.\s+\S/.test(trimmed)) {
      nodes.push({ type: 'alpha-item', text: trimmed });
      continue;
    }

    // Lower alpha / roman list items
    if (/^[a-z]\)\s|^\([a-z]\)\s|^\(i+v?\)\s/.test(trimmed)) {
      nodes.push({ type: 'alpha-item', text: trimmed });
      continue;
    }

    // Structural keywords
    if (trimmed === 'BETWEEN' || trimmed === 'AND') {
      nodes.push({ type: 'party-label', text: trimmed });
      continue;
    }
    if (/^WHEREAS[:\s]|^NOW IT IS HEREBY/.test(trimmed)) {
      nodes.push({ type: 'structural', text: trimmed });
      continue;
    }

    // All-caps line -> title or unnamed section
    const stripped = trimmed.replace(/[^A-Za-z]/g, '');
    if (stripped.length > 0 && stripped === stripped.toUpperCase() && trimmed.length <= 80) {
      if (/AGREEMENT|TENANCY|RESIDENTIAL/.test(trimmed)) {
        nodes.push({ type: 'title', text: trimmed });
      } else {
        secIdx += 1;
        const id = `ds-${secIdx}`;
        toc.push({ id, title: trimmed });
        nodes.push({ type: 'section-header', text: trimmed, sectionId: id });
      }
      continue;
    }

    nodes.push({ type: 'para', text: trimmed });
  }

  return { nodes, toc };
}

export default function AgreementDocumentReader({ content }: { content: string }) {
  const { t } = useT();
  const { nodes, toc } = useMemo(() => parseDocumentSections(content), [content]);
  const [activeSection, setActiveSection] = useState<string | null>(toc[0]?.id ?? null);
  const [readProgress, setReadProgress] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const secElsRef = useRef<Record<string, HTMLDivElement>>({});
  const clickLockRef = useRef(false);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onScroll = () => {
      const { scrollTop, scrollHeight, clientHeight } = el;
      const progress =
        scrollHeight > clientHeight ? (scrollTop / (scrollHeight - clientHeight)) * 100 : 100;
      setReadProgress(progress);

      if (clickLockRef.current) return;

      const containerTop = el.getBoundingClientRect().top;
      let active: string | null = null;
      for (const [id, ref] of Object.entries(secElsRef.current)) {
        if (ref.getBoundingClientRect().top - containerTop <= 96) active = id;
      }
      if (progress >= 99 && toc.length > 0) active = toc[toc.length - 1].id;
      if (active !== null) setActiveSection(active);
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [toc]);

  const scrollTo = (id: string) => {
    const ref = secElsRef.current[id];
    const el = scrollRef.current;
    if (ref && el) {
      clickLockRef.current = true;
      setActiveSection(id);
      const offset =
        ref.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop - 52;
      el.scrollTo({ top: Math.max(0, offset), behavior: 'smooth' });
      setTimeout(() => {
        clickLockRef.current = false;
      }, 650);
    }
  };

  const makeRef = (id: string) => (el: HTMLDivElement | null) => {
    if (el) {
      secElsRef.current[id] = el;
    } else {
      delete secElsRef.current[id];
    }
  };

  return (
    <div>
      {/* Reading progress bar */}
      <div className="mb-5 flex items-center gap-3">
        <div className="h-0.5 flex-1 overflow-hidden rounded-full bg-[rgba(196,154,60,0.16)]">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#C49A3C] to-[#E8B84B] transition-all duration-300"
            style={{ width: `${readProgress}%` }}
          />
        </div>
        {readProgress > 0 && (
          <span className="shrink-0 text-[10px] font-semibold tabular-nums text-[#E8B84B]">
            {Math.round(readProgress)}%
          </span>
        )}
      </div>

      <div className="flex items-start gap-5">
        {/* Scrollable document body */}
        <div
          ref={scrollRef}
          className="min-w-0 flex-1 overflow-y-auto rounded-xl border border-white/10 bg-[#131C30] p-5 sm:p-6"
          style={{ maxHeight: '68vh' }}
        >
          <div className="pb-10">
            {nodes.map((node, idx) => {
              switch (node.type) {
                case 'title':
                  return (
                    <h1
                      key={idx}
                      className="mb-6 mt-1 text-center font-serif text-[21px] font-bold leading-tight tracking-wide text-white"
                    >
                      {node.text}
                    </h1>
                  );

                case 'section-header': {
                  const m = node.text.match(/^(\d+\.\s+)(.+)/);
                  return (
                    <div
                      key={idx}
                      id={node.sectionId}
                      ref={makeRef(node.sectionId!)}
                      className="mb-4 mt-9 scroll-mt-16"
                    >
                      <div className="mb-3 h-px bg-gradient-to-r from-[rgba(196,154,60,0.45)] to-transparent" />
                      <h2 className="font-serif text-[15px] font-bold leading-snug text-white">
                        {m ? (
                          <>
                            <span className="font-bold text-[#E8B84B]">{m[1]}</span>
                            {m[2]}
                          </>
                        ) : (
                          node.text
                        )}
                      </h2>
                    </div>
                  );
                }

                case 'party-label':
                  return (
                    <div key={idx} className="my-5 text-center">
                      <span className="font-serif text-[12px] font-semibold uppercase tracking-[0.25em] text-[#E8B84B]">
                        {node.text}
                      </span>
                    </div>
                  );

                case 'structural':
                  return (
                    <p
                      key={idx}
                      className="mb-2 mt-6 font-serif text-[14px] font-semibold text-white/90"
                    >
                      {node.text}
                    </p>
                  );

                case 'sub-clause': {
                  const m = node.text.match(/^([\d.]+)\s+(.+)/);
                  return (
                    <p key={idx} className="ml-5 mt-2.5 text-[13px] leading-[1.8] text-white/80">
                      {m ? (
                        <>
                          <span className="font-semibold text-[#E8B84B]">{m[1]} </span>
                          {m[2]}
                        </>
                      ) : (
                        node.text
                      )}
                    </p>
                  );
                }

                case 'alpha-item':
                  return (
                    <p key={idx} className="ml-7 mt-2 text-[13px] leading-[1.8] text-white/75">
                      {node.text}
                    </p>
                  );

                case 'meta':
                  return (
                    <div
                      key={idx}
                      className="mb-5 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-[11px] italic text-white/50"
                    >
                      {node.text}
                    </div>
                  );

                default:
                  return (
                    <p key={idx} className="mt-3 text-[13.5px] leading-[1.9] text-white/80">
                      {node.text}
                    </p>
                  );
              }
            })}
          </div>
        </div>

        {/* Sticky in-document TOC (2XL screens only) */}
        {toc.length > 0 && (
          <nav className="hidden w-40 shrink-0 2xl:block">
            <div className="sticky top-0 overflow-hidden rounded-xl border border-[rgba(196,154,60,0.2)] bg-[#131C30]">
              <div className="border-b border-[rgba(196,154,60,0.14)] px-3 py-2.5">
                <p className="text-[9px] font-bold uppercase tracking-[0.22em] text-[#C49A3C]">
                  {t('agree_sections_toc')}
                </p>
              </div>
              <div className="space-y-px p-1.5">
                {toc.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => scrollTo(item.id)}
                    className={`block w-full rounded-lg px-2 py-1.5 text-left text-[10px] leading-snug transition-colors ${
                      activeSection === item.id
                        ? 'bg-[rgba(196,154,60,0.18)] font-semibold text-[#E8B84B]'
                        : 'text-white/45 hover:bg-white/5 hover:text-white/80'
                    }`}
                  >
                    {item.title.length > 36 ? `${item.title.slice(0, 36)}…` : item.title}
                  </button>
                ))}
              </div>
            </div>
          </nav>
        )}
      </div>
    </div>
  );
}
